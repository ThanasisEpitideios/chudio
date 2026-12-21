#include "ChuckEngine.h"

#include <algorithm>
#include <cmath>
#include <cctype>
#include <cstdlib>
#include <list>

#include "chuck.h"
#include "chuck_dl.h"
#include "chuck_vm.h"
#include "chuck_compile.h"
#include "chuck_type.h"
#include "chuck_errmsg.h"
#include "util_string.h"

#include "chuck_globals.h"

#ifdef _WIN32
 #define WIN32_LEAN_AND_MEAN
 #include <windows.h>
#else
 #include <dlfcn.h>
#endif

namespace
{
// ChucK's callbacks are plain function pointers without user data
ChuckEngine* g_engine = nullptr;

void consoleOut (const char* text)
{
    if (g_engine) g_engine->appendConsole (text);
}

void globalsListCb (const std::vector<Chuck_Globals_TypeValue>& list, void* data)
{
    auto* self = static_cast<ChuckEngine*> (data);
    if (! self) return;
    std::vector<ChuckEngine::GlobalVar> out;
    for (auto& g : list)
        if (g.type == "int" || g.type == "float" || g.type == "Event" || g.type == "@array")
            out.push_back ({ g.type, g.name, 0.0 });
    self->onGlobalsList (std::move (out));
}

void floatCb (const char* name, t_CKFLOAT v) { if (g_engine) g_engine->onGlobalValue (name, (double) v); }
void intCb (const char* name, t_CKINT v)     { if (g_engine) g_engine->onGlobalValue (name, (double) v); }

// arrays: called only if the array exists in the VM (a script has declared it)
// ChucK lists every array as "@array": we ask for both kinds and only the right one answers
void floatArrayCb (const char* name, t_CKFLOAT v[], t_CKUINT n)
{
    if (! g_engine) return;
    std::vector<double> d (v, v + std::min<size_t> (n, ChuckEngine::kMaxArray));
    g_engine->onGlobalArray (name, "float[]", d.data(), (size_t) n);
}
void intArrayCb (const char* name, t_CKINT v[], t_CKUINT n)
{
    if (! g_engine) return;
    std::vector<double> d (std::min<size_t> (n, ChuckEngine::kMaxArray));
    for (size_t i = 0; i < d.size(); ++i) d[i] = (double) v[i];
    g_engine->onGlobalArray (name, "int[]", d.data(), (size_t) n);
}

std::list<std::string> paths (const char* s)
{
    std::list<std::string> raw, out;
    parse_path_list (std::string (s), raw);
    for (auto& p : raw) out.push_back (expand_filepath (p));
    return out;
}
} // namespace

ChuckEngine::ChuckEngine() = default;

std::vector<std::string> ChuckEngine::defaultChuginFolders()
{
    std::vector<std::string> out;
    for (auto* s : { g_default_path_system, g_default_path_packages, g_default_path_user })
        for (auto& p : paths (s)) out.push_back (p);
    return out;
}

ChuckEngine::~ChuckEngine()
{
    shutdown();
    if (g_engine == this) g_engine = nullptr;
}

bool ChuckEngine::init (int sampleRate, int inChannels, int outChannels, const std::string& workingDir)
{
    if (m_chuck) return true;
    g_engine = this;
    m_sampleRate = sampleRate;
    m_inCh = inChannels;
    m_outCh = outChannels;

    // the VM is set up completely here and then "handed over" to the audio thread
    auto ck = std::make_unique<ChucK>();
    ck->setParam (CHUCK_PARAM_SAMPLE_RATE, sampleRate);
    ck->setParam (CHUCK_PARAM_INPUT_CHANNELS, inChannels);
    ck->setParam (CHUCK_PARAM_OUTPUT_CHANNELS, outChannels);
    ck->setParam (CHUCK_PARAM_VM_HALT, (t_CKINT) FALSE);
    ck->setParam (CHUCK_PARAM_IS_REALTIME_AUDIO_HINT, (t_CKINT) TRUE);
    ck->setParam (CHUCK_PARAM_TTY_COLOR, (t_CKINT) FALSE);
    ck->setParam (CHUCK_PARAM_WORKING_DIRECTORY, workingDir);
    ck->setParam (CHUCK_PARAM_CHUGIN_ENABLE, (t_CKINT) TRUE);
    // same folders as the command-line chuck; the user's chugin folders join the system
    // folders, so their chugins load automatically (as in miniAudicle)
    auto system = paths (g_default_path_system);
    for (auto& f : m_chuginFolders)
        if (! f.empty()) system.push_back (expand_filepath (f));
    ck->setParam (CHUCK_PARAM_IMPORT_PATH_SYSTEM, system);
    ck->setParam (CHUCK_PARAM_IMPORT_PATH_PACKAGES, paths (g_default_path_packages));
    ck->setParam (CHUCK_PARAM_IMPORT_PATH_USER, paths (g_default_path_user));

    ChucK::setStdoutCallback (consoleOut);
    ChucK::setStderrCallback (consoleOut);

    if (! ck->init()) return false;
    ck->setChoutCallback (consoleOut);
    ck->setCherrCallback (consoleOut);
    ck->start();

    m_silentIn.assign ((size_t) std::max (1, inChannels) * 4096, 0.f);
    {
        std::lock_guard<std::mutex> lock (m_lifeMutex);
        m_chuck = std::move (ck);
        m_chuglHook = nullptr;
    }
    return true;
}

void ChuckEngine::shutdown()
{
    std::unique_ptr<ChucK> old;
    {
        // waits for the current audio block to finish
        std::lock_guard<std::mutex> lock (m_lifeMutex);
        old = std::move (m_chuck);
        m_keeperOn = false;
        m_ramps.clear();   // they point into the old VM
    }
    {
        std::lock_guard<std::mutex> lock (m_rampMutex);
        m_rampRequests.clear();
    }
    old.reset();
    {
        std::lock_guard<std::mutex> lock (m_statusMutex);
        m_shreds.clear();
        m_names.clear();
    }
    {
        std::lock_guard<std::mutex> lock (m_globalsMutex);
        m_globals.clear();
    }
    m_globalsVersion++;
    m_vmSeconds.store (0);
}

void ChuckEngine::process (const float* in, float* out, int frames)
{
    // if the UI thread is stopping/starting the VM right now, output silence
    std::unique_lock<std::mutex> life (m_lifeMutex, std::try_to_lock);
    if (! life.owns_lock() || ! m_chuck)
    {
        std::fill (out, out + (size_t) frames * m_outCh, 0.f);
        return;
    }
    if (! in && m_inCh > 0)
    {
        if (m_silentIn.size() < (size_t) frames * m_inCh) m_silentIn.assign ((size_t) frames * m_inCh, 0.f);
        in = m_silentIn.data();
    }
    takeRampRequests();
    if (m_ramps.empty())
        m_chuck->run (in, out, frames);
    else
    {
        // while a ramp runs: one sample at a time, the ramped values written in between
        // (ChucK reads its globals once per sample, so the code sees a smooth line)
        for (int i = 0; i < frames; ++i)
        {
            for (auto& r : m_ramps)
            {
                if (--r.left <= 0) *r.value = r.target;
                else *r.value += r.step;
            }
            m_chuck->run (in + (size_t) i * m_inCh, out + (size_t) i * m_outCh, 1);
            m_ramps.erase (std::remove_if (m_ramps.begin(), m_ramps.end(), [] (const Ramp& r) { return r.left <= 0; }),
                           m_ramps.end());
            if (m_ramps.empty() && i + 1 < frames)
            {
                m_chuck->run (in + (size_t) (i + 1) * m_inCh, out + (size_t) (i + 1) * m_outCh, frames - i - 1);
                break;
            }
        }
    }

    // oscilloscope (mono mix) and peaks
    float pl = 0, pr = 0;
    int w = m_scopeWrite.load (std::memory_order_relaxed);
    for (int i = 0; i < frames; ++i)
    {
        float l = out[(size_t) i * m_outCh];
        float r = m_outCh > 1 ? out[(size_t) i * m_outCh + 1] : l;
        pl = std::max (pl, std::fabs (l));
        pr = std::max (pr, std::fabs (r));
        m_scope[(size_t) w] = 0.5f * (l + r);
        w = (w + 1) % kScopeSize;
    }
    m_scopeWrite.store (w, std::memory_order_release);
    if (pl > m_peakL.load (std::memory_order_relaxed)) m_peakL.store (pl, std::memory_order_relaxed);
    if (pr > m_peakR.load (std::memory_order_relaxed)) m_peakR.store (pr, std::memory_order_relaxed);
}

ChuckEngine::CompileResult ChuckEngine::add (const std::string& code, const std::string& path, const std::string& args)
{
    CompileResult r;
    if (! m_chuck) { r.errors = "VM not running"; return r; }

    // whatever the compiler prints goes to the console; we also keep a copy for errors
    size_t before;
    {
        std::lock_guard<std::mutex> lock (m_consoleMutex);
        before = m_console.size();
    }
    std::vector<t_CKUINT> ids;
    r.ok = m_chuck->compileCode (code, args, 1, FALSE, &ids, path);
    std::string name = path.empty() ? std::string ("untitled") : path.substr (path.find_last_of ("/\\") + 1);
    for (auto id : ids)
    {
        r.shredIds.push_back ((uint64_t) id);
        std::lock_guard<std::mutex> lock (m_statusMutex);
        m_names[(uint64_t) id] = { name, path, std::chrono::steady_clock::now() };
    }
    {
        std::lock_guard<std::mutex> lock (m_consoleMutex);
        if (m_console.size() > before)
        {
            // the compiler says "<compiled.code>": put in the file name
            static const std::string anon = "<compiled.code>";
            for (size_t pos; (pos = m_console.find (anon, before)) != std::string::npos;)
                m_console.replace (pos, anon.size(), name);
            r.errors = m_console.substr (before);
        }
    }
    return r;
}

// removes from the scene everything that is not the initial light or the camera
static const char* kClearScene =
    "GG.scene() @=> GScene scene;\n"
    "for (scene.numChildren() - 1 => int j; j >= 0; j--)\n"
    "{\n"
    "    scene.child(j) @=> GGen c;\n"
    "    if (c != scene.light() && c != GG.camera()) c.detachParent();\n"
    "}\n";

// a shred for `code`, ready for a CK_MSG_ADD / CK_MSG_REPLACE (as Chuck_VM::spork() makes it)
static Chuck_VM_Shred* makeShred (Chuck_VM* vm, Chuck_VM_Code* code)
{
    auto* shred = new Chuck_VM_Shred;
    shred->vm_ref = vm;
    shred->initialize (code);
    shred->name = CHUCK_CODE_LITERAL_SIGNIFIER;   // the console and the shred list put in the file name
    shred->base_ref = shred->mem;
    return shred;
}

ChuckEngine::CompileResult ChuckEngine::replace (uint64_t shredId, const std::string& code,
                                                 const std::string& path, const std::string& args,
                                                 bool clearScene, const std::string& owner)
{
    // does the shred still belong to this file? If not, a plain add
    if (! m_chuck || isKeeper (shredId) || ! ownsShred (shredId, owner.empty() ? path : owner))
        return add (code, path, args);

    // compile only (no spork): if it fails, the old shred keeps running
    CompileResult r;
    size_t before;
    {
        std::lock_guard<std::mutex> lock (m_consoleMutex);
        before = m_console.size();
    }
    std::string name = path.empty() ? std::string ("untitled") : path.substr (path.find_last_of ("/\\") + 1);
    r.ok = m_chuck->compileCode (code, args, 0, FALSE, nullptr, path);
    {
        std::lock_guard<std::mutex> lock (m_consoleMutex);
        if (m_console.size() > before)
        {
            static const std::string anon = "<compiled.code>";
            for (size_t pos; (pos = m_console.find (anon, before)) != std::string::npos;)
                m_console.replace (pos, anon.size(), name);
            r.errors = m_console.substr (before);
        }
    }
    if (! r.ok) return r;

    auto* vm = m_chuck->vm();
    auto* shred = makeShred (vm, m_chuck->compiler()->output());
    std::string file;
    extract_args ("code:" + args, file, shred->args);

    // Both steps are VM messages, which run in order: clear the scene, then replace
    // (a spork request could run after the replace and clear the new shred's objects).
    if (clearScene && m_keeperOn && m_chuck->compileCode (kClearScene, "", 0, FALSE, nullptr, "[chugl]"))
    {
        auto* msg = new Chuck_Msg;   // the VM deletes it
        msg->type = CK_MSG_ADD;
        msg->shred = makeShred (vm, m_chuck->compiler()->output());
        msg->shred->xid = vm->next_id();
        {
            std::lock_guard<std::mutex> lock (m_statusMutex);
            m_names[(uint64_t) msg->shred->xid] = { "[chugl]", "[chugl]", std::chrono::steady_clock::now() };
        }
        vm->queue_msg (msg);
    }

    {
        std::lock_guard<std::mutex> lock (m_statusMutex);
        m_names[shredId] = { name, path, std::chrono::steady_clock::now() };
    }
    // like miniAudicle: the new shred takes the id of the old one
    auto* msg = new Chuck_Msg;
    msg->type = CK_MSG_REPLACE;
    msg->param = (t_CKUINT) shredId;
    msg->shred = shred;
    msg->alwaysAdd = TRUE;   // the old shred may have ended in the meantime
    vm->queue_msg (msg);

    r.shredIds.push_back (shredId);
    r.replaced = true;
    return r;
}

std::string ChuckEngine::pathOf (uint64_t shredId)
{
    std::lock_guard<std::mutex> lock (m_statusMutex);
    auto it = m_names.find (shredId);
    return it != m_names.end() ? it->second.path : std::string();
}

bool ChuckEngine::ownsShred (uint64_t shredId, const std::string& path)
{
    std::lock_guard<std::mutex> lock (m_statusMutex);
    auto it = m_names.find (shredId);
    return it != m_names.end() && it->second.path == path;
}

bool ChuckEngine::remove (uint64_t shredId, const std::string& path)
{
    if (! m_chuck || isKeeper (shredId)) return false;
    if (! path.empty() && ! ownsShred (shredId, path)) return false;
    auto* msg = new Chuck_Msg;   // the VM deletes it
    msg->type = CK_MSG_REMOVE;
    msg->param = (t_CKUINT) shredId;
    m_chuck->vm()->queue_msg (msg);
    return true;
}

static const char* kWindowed = "GWindow.windowed();\n";

void ChuckEngine::removeAll (bool exitFullscreen)
{
    // (asynchronous; ids start again from 1 and add() rewrites m_names)
    if (! m_chuck) return;
    if (! m_keeperOn) { m_chuck->removeAllShreds(); return; }
    // with ChuGL: everything except the keeper (if the last graphics shred stops, ChuGL
    // closes its window and never reopens it). From the highest id, so that children
    // (spork) stop before their parents. The same shred also clears the scene
    // (a second helper shred would be stopped by the remove as well).
    add ("Machine.shreds() @=> int ids[];\n"
         "for (ids.size() - 1 => int i; i >= 0; i--)\n"
         "    if (ids[i] != " + std::to_string (m_keeperId) + " && ids[i] != me.id()) Machine.remove(ids[i]);\n"
         + std::string (kClearScene) + (exitFullscreen ? kWindowed : ""),
         "[chugl]");
}

void ChuckEngine::clearChuglScene (bool exitFullscreen)
{
    if (! m_chuck || ! m_keeperOn) return;
    add (std::string (kClearScene) + (exitFullscreen ? kWindowed : ""), "[chugl]");
}

void ChuckEngine::chuglWindowed()
{
    if (m_chuck && m_keeperOn) add (kWindowed, "[chugl]");
}

void ChuckEngine::closeChuglWindow()
{
    // ends ChuGL's loop (for Quit)
    if (m_chuck) add ("GWindow.closeable(true);\nGWindow.close();\n", "[chugl]");
}

void ChuckEngine::startChuglKeeper()
{
    if (m_keeperOn || ! m_chuck) return;
    // closeable(false): Esc and the close button do not end the loop (which cannot restart)
    auto r = add ("GWindow.closeable(false);\nwhile (true) GG.nextFrame() => now;\n", "[chugl]");
    if (r.ok && ! r.shredIds.empty())
    {
        m_keeperId = r.shredIds.front();
        m_keeperOn = true;
    }
}

void ChuckEngine::requestStatus()
{
    if (! m_chuck) return;
    auto* msg = new Chuck_Msg;
    msg->type = CK_MSG_STATUS;
    msg->status = new Chuck_VM_Status();
    msg->reply_cb = statusCallback;
    m_chuck->vm()->queue_msg (msg);
}

// (audio thread) the VM's answer
void ChuckEngine::statusCallback (const Chuck_Msg* msg)
{
    ChuckEngine* self = g_engine;
    Chuck_VM_Status* status = msg->status;
    if (self && status)
    {
        std::vector<ShredInfo> list;
        std::vector<uint64_t> live;
        double sr = status->srate > 0 ? (double) status->srate : 48000.0;
        for (auto* s : status->list)
        {
            list.push_back ({ (uint64_t) s->xid, s->name, (status->now_system - s->start) / sr });
            live.push_back ((uint64_t) s->xid);
        }
        self->m_vmSeconds.store (status->now_system / sr);
        {
            std::lock_guard<std::mutex> lock (self->m_statusMutex);
            for (auto& sh : list)
            {
                auto it = self->m_names.find (sh.id);
                if (it != self->m_names.end()) sh.name = it->second.name;
            }
            // forget names of shreds that ended (not ones just added: the VM may not have seen them yet)
            auto old = std::chrono::steady_clock::now() - std::chrono::seconds (2);
            for (auto it = self->m_names.begin(); it != self->m_names.end();)
                it = (it->second.born < old && std::find (live.begin(), live.end(), it->first) == live.end())
                         ? self->m_names.erase (it) : std::next (it);
            self->m_shreds = std::move (list);
        }
    }
    CK_SAFE_DELETE (status);
    delete const_cast<Chuck_Msg*> (msg);
}

std::vector<ChuckEngine::ShredInfo> ChuckEngine::shreds()
{
    std::lock_guard<std::mutex> lock (m_statusMutex);
    std::vector<ShredInfo> list;
    for (auto& s : m_shreds)
        if (! isKeeper (s.id) && s.name != "[chugl]") list.push_back (s);   // ChuGL's helpers
    return list;
}

void ChuckEngine::appendConsole (const char* text)
{
    if (! text) return;
    std::string t (text);
    // runtime messages say "shred[id=3:<compiled.code>]": put in the file name
    static const std::string anon = "<compiled.code>";
    if (t.find (anon) != std::string::npos)
    {
        std::lock_guard<std::mutex> lock (m_statusMutex);
        for (size_t pos = 0; (pos = t.find (anon, pos)) != std::string::npos;)
        {
            // the shred number just before: "id=3:<compiled.code>" or "shred: 3 (<compiled.code>)"
            size_t end = pos;
            if (end >= 1 && t[end - 1] == ':') end -= 1;
            else if (end >= 2 && t.compare (end - 2, 2, " (") == 0) end -= 2;
            size_t start = end;
            while (start > 0 && std::isdigit ((unsigned char) t[start - 1])) --start;
            std::string name = "untitled";
            if (end != pos && start < end)
            {
                auto it = m_names.find (std::strtoull (t.c_str() + start, nullptr, 10));
                if (it != m_names.end()) name = it->second.name;
            }
            else
            {
                pos += anon.size();   // something else (e.g. a compile error): add() handles it
                continue;
            }
            t.replace (pos, anon.size(), name);
            pos += name.size();
        }
    }
    std::lock_guard<std::mutex> lock (m_consoleMutex);
    m_console += t;
    if (m_console.size() > 1 << 20) m_console.erase (0, m_console.size() - (1 << 19));
}

std::string ChuckEngine::drainConsole()
{
    std::lock_guard<std::mutex> lock (m_consoleMutex);
    std::string s;
    s.swap (m_console);
    return s;
}

void ChuckEngine::readScope (float* dst, int n) const
{
    n = std::min (n, kScopeSize);
    int w = m_scopeWrite.load (std::memory_order_acquire);
    int start = (w - n + kScopeSize) % kScopeSize;
    for (int i = 0; i < n; ++i) dst[i] = m_scope[(size_t) ((start + i) % kScopeSize)];
}

void ChuckEngine::readPeaks (float& left, float& right)
{
    left = m_peakL.exchange (0.f);
    right = m_peakR.exchange (0.f);
}

//-----------------------------------------------------------------------------
// globals
//-----------------------------------------------------------------------------
void ChuckEngine::requestGlobals()
{
    if (! m_chuck) return;
    auto* gm = m_chuck->globals();
    gm->getAllGlobalVariables (globalsListCb, this);
    std::lock_guard<std::mutex> lock (m_globalsMutex);
    for (auto& g : m_globals)
    {
        if (g.type == "float")    gm->getGlobalFloat (g.name.c_str(), floatCb);
        else if (g.type == "int") gm->getGlobalInt (g.name.c_str(), intCb);
        else if (g.type == "float[]") gm->getGlobalFloatArray (g.name.c_str(), floatArrayCb);
        else if (g.type == "int[]")   gm->getGlobalIntArray (g.name.c_str(), intArrayCb);
        else if (g.type == "@array")
        {
            gm->getGlobalIntArray (g.name.c_str(), intArrayCb);
            gm->getGlobalFloatArray (g.name.c_str(), floatArrayCb);
        }
    }
}

void ChuckEngine::onGlobalsList (std::vector<GlobalVar> list)
{
    std::lock_guard<std::mutex> lock (m_globalsMutex);
    bool changed = list.size() != m_globals.size();
    for (auto& g : list)
    {
        // an "@array" from the list is the same as an int[] / float[] whose kind we already know
        auto it = std::find_if (m_globals.begin(), m_globals.end(), [&] (const GlobalVar& o)
                                { return o.name == g.name && (o.type == g.type || (g.type == "@array" && o.isArray())); });
        if (it == m_globals.end()) changed = true;
        else { g = *it; }   // keep the last known value (and the array's kind)
    }
    if (changed)
    {
        // the values of new globals are read at the next requestGlobals()
        // (ChucK's request queue is filled only from the UI thread)
        m_globals = std::move (list);
        m_globalsVersion++;
    }
}

void ChuckEngine::onGlobalValue (const char* name, double v)
{
    std::lock_guard<std::mutex> lock (m_globalsMutex);
    for (auto& g : m_globals)
        if (g.name == name && (g.type == "int" || g.type == "float")) { g.value = v; g.hasValue = true; }
}

void ChuckEngine::onGlobalArray (const char* name, const char* type, const double* v, size_t n)
{
    std::lock_guard<std::mutex> lock (m_globalsMutex);
    for (auto& g : m_globals)
        if (g.name == name && (g.type == "@array" || g.type == type))
        {
            if (g.type != type) { g.type = type; m_globalsVersion++; }
            g.values.assign (v, v + std::min (n, kMaxArray));
            g.value = (double) n;   // the real size
            g.hasValue = true;
        }
}

std::vector<ChuckEngine::GlobalVar> ChuckEngine::globals()
{
    std::lock_guard<std::mutex> lock (m_globalsMutex);
    return m_globals;
}

void ChuckEngine::setGlobal (const std::string& name, double value, double rampMs)
{
    if (! m_chuck) return;
    std::string type;
    {
        std::lock_guard<std::mutex> lock (m_globalsMutex);
        for (auto& g : m_globals)
            if (g.name == name) { type = g.type; g.value = type == "int" ? std::round (value) : value; }
    }
    if (type == "float")
    {
        // every float goes through the ramps (0 samples: at once), so that a value set without
        // a ramp also stops a ramp still running for it
        int samples = rampMs > 0 ? (int) std::lround (rampMs * 0.001 * m_sampleRate) : 0;
        std::lock_guard<std::mutex> lock (m_rampMutex);
        m_rampRequests.push_back ({ name, value, samples });
    }
    else if (type == "int") m_chuck->globals()->setGlobalInt (name.c_str(), (t_CKINT) std::llround (value));
}

void ChuckEngine::takeRampRequests()
{
    std::vector<RampRequest> req;
    {
        std::unique_lock<std::mutex> lock (m_rampMutex, std::try_to_lock);
        if (! lock.owns_lock() || m_rampRequests.empty()) return;   // busy: next block
        req.swap (m_rampRequests);
    }
    auto* gm = m_chuck->globals();
    for (auto& r : req)
    {
        auto it = std::find_if (m_ramps.begin(), m_ramps.end(), [&] (const Ramp& x) { return x.name == r.name; });
        double* v;
        if (it != m_ramps.end()) v = it->value;
        else
        {
            gm->init_global_float (r.name);   // (exists already: the UI only sets globals the VM listed)
            v = gm->get_ptr_to_global_float (r.name);
        }
        if (r.samples <= 0)
        {
            *v = r.target;
            if (it != m_ramps.end()) m_ramps.erase (it);
            continue;
        }
        // from wherever the value is now (the code may have changed it too)
        Ramp ramp { r.name, v, r.target, (r.target - *v) / r.samples, r.samples };
        if (it != m_ramps.end()) *it = ramp;
        else m_ramps.push_back (ramp);
    }
}

void ChuckEngine::setGlobalElement (const std::string& name, int index, double value)
{
    if (! m_chuck || index < 0) return;
    std::string type;
    {
        std::lock_guard<std::mutex> lock (m_globalsMutex);
        for (auto& g : m_globals)
            if (g.name == name && g.isArray())
            {
                type = g.type;
                if (type == "int[]") value = std::round (value);
                if ((size_t) index < g.values.size()) g.values[(size_t) index] = value;
            }
    }
    if (type == "float[]")    m_chuck->globals()->setGlobalFloatArrayValue (name.c_str(), (t_CKUINT) index, value);
    else if (type == "int[]") m_chuck->globals()->setGlobalIntArrayValue (name.c_str(), (t_CKUINT) index, (t_CKINT) std::llround (value));
}

void ChuckEngine::setGlobalArray (const std::string& name, std::vector<double> values)
{
    if (! m_chuck || values.empty()) return;
    if (values.size() > kMaxArray) values.resize (kMaxArray);
    std::string type;
    {
        std::lock_guard<std::mutex> lock (m_globalsMutex);
        for (auto& g : m_globals)
            if (g.name == name && g.isArray())
            {
                type = g.type;
                if (type == "int[]") for (auto& v : values) v = std::round (v);
                g.values = values;
                g.value = (double) values.size();
            }
    }
    // ChucK resizes the same array object, so the running code sees the new size()
    if (type == "float[]")
    {
        std::vector<t_CKFLOAT> v (values.begin(), values.end());
        m_chuck->globals()->setGlobalFloatArray (name.c_str(), v.data(), (t_CKUINT) v.size());
    }
    else if (type == "int[]")
    {
        std::vector<t_CKINT> v;
        for (double x : values) v.push_back ((t_CKINT) std::llround (x));
        m_chuck->globals()->setGlobalIntArray (name.c_str(), v.data(), (t_CKUINT) v.size());
    }
}

void ChuckEngine::triggerEvent (const std::string& name)
{
    if (m_chuck) m_chuck->globals()->broadcastGlobalEvent (name.c_str());
}

//==============================================================================
// ChuGL (main thread hook)
//==============================================================================
// Is this function inside ChuGL.chug? Other chugins (e.g. PluginHost) also register a
// main thread hook, and ChucK keeps only one: the last one registered.
static bool functionInChugl (const void* fn)
{
    std::string path;
   #ifdef _WIN32
    HMODULE module = nullptr;
    char buf[MAX_PATH] = {};
    if (GetModuleHandleExA (GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
                            (LPCSTR) fn, &module)
        && GetModuleFileNameA (module, buf, MAX_PATH) > 0)
        path = buf;
   #else
    Dl_info info {};
    if (dladdr (fn, &info) != 0 && info.dli_fname != nullptr) path = info.dli_fname;
   #endif
    std::transform (path.begin(), path.end(), path.begin(), [] (unsigned char c) { return (char) std::tolower (c); });
    return path.find ("chugl") != std::string::npos;
}

// ChuGL's hook: the current one if it belongs to ChuGL, otherwise the last ChuGL hook seen
// (a chugin loaded later may have replaced it in ChucK)
Chuck_DL_MainThreadHook* ChuckEngine::chuglHook()
{
    if (m_chuck == nullptr) return nullptr;
    Chuck_DL_MainThreadHook* hook = m_chuck->getMainThreadHook();
    if (hook != nullptr && hook != m_chuglHook && functionInChugl ((const void*) hook->m_hook))
        m_chuglHook = hook;
    return m_chuglHook;
}

bool ChuckEngine::hasMainThreadHook()
{
    return chuglHook() != nullptr;
}

bool ChuckEngine::runMainThreadHook()
{
    if (! hasMainThreadHook() || m_hookRunning) return false;
    Chuck_DL_MainThreadHook* hook = chuglHook();
    m_hookRunning = true;
    hook->m_hook (hook->m_bindle);   // blocks while the window is open
    m_hookRunning = false;
    return true;
}

//==============================================================================
// Type catalog (for the editor)
//==============================================================================
namespace
{
std::string jsonStr (const std::string& s)
{
    std::string o = "\"";
    for (unsigned char c : s)
    {
        switch (c)
        {
            case '"':  o += "\\\""; break;
            case '\\': o += "\\\\"; break;
            case '\n': o += "\\n"; break;
            case '\r': break;
            case '\t': o += "\\t"; break;
            default:
                if (c < 0x20) { char b[8]; std::snprintf (b, sizeof b, "\\u%04x", c); o += b; }
                else o += (char) c;
        }
    }
    return o + "\"";
}

std::string typeName (const Chuck_Type* t)
{
    if (! t) return "void";
    std::string s = t->base_name;
    for (t_CKUINT i = 0; i < t->array_depth; ++i) s += "[]";
    return s;
}

// as CKDoc (ulib_doc.cpp): entries marked "(hidden)" are not shown
bool hidden (const std::string& doc) { return doc.find ("(hidden)") != std::string::npos; }

// a class worth showing: has a name, is not an array type, not an internal '@' type
bool listable (const Chuck_Type* t)
{
    return t && ! t->base_name.empty() && t->array_depth == 0 && t->base_name.find ('@') == std::string::npos
        && ! hidden (t->doc);
}
// built-in and chugin classes (global namespace) and public classes of scripts (user namespace)
std::vector<Chuck_Type*> allTypes (Chuck_Env* env)
{
    std::vector<Chuck_Type*> types, user;
    env->global()->get_types (types);
    if (env->user()) env->user()->get_types (user);
    for (auto* t : user)
        if (std::find (types.begin(), types.end(), t) == types.end()) types.push_back (t);
    return types;
}
} // namespace

int ChuckEngine::typeCount()
{
    if (! m_chuck || ! m_chuck->compiler() || ! m_chuck->compiler()->env()) return 0;
    return (int) allTypes (m_chuck->compiler()->env()).size();
}

std::string ChuckEngine::typeCatalogJson()
{
    if (! m_chuck || ! m_chuck->compiler() || ! m_chuck->compiler()->env()) return "[]";
    return catalogOf (m_chuck->compiler()->env());
}

std::string ChuckEngine::builtinCatalogJson()
{
    // a VM of its own, never started, without chugins: only ChucK's own classes, in a few ms
    ChucK ck;
    ck.setParam (CHUCK_PARAM_CHUGIN_ENABLE, (t_CKINT) FALSE);
    ck.setParam (CHUCK_PARAM_IMPORT_PATH_SYSTEM, std::list<std::string>());
    ck.setParam (CHUCK_PARAM_IMPORT_PATH_PACKAGES, std::list<std::string>());
    ck.setParam (CHUCK_PARAM_IMPORT_PATH_USER, std::list<std::string>());
    ck.setParam (CHUCK_PARAM_TTY_COLOR, (t_CKINT) FALSE);
    if (! ck.init() || ! ck.compiler() || ! ck.compiler()->env()) return "[]";
    return catalogOf (ck.compiler()->env());
}

std::string ChuckEngine::catalogOf (Chuck_Env* env)
{
    auto types = allTypes (env);

    std::string out = "[";
    bool firstType = true;
    for (auto* t : types)
    {
        if (! listable (t)) continue;
        if (! firstType) out += ",";
        firstType = false;
        out += "{\"name\":" + jsonStr (t->base_name);
        out += ",\"parent\":" + jsonStr (t->parent_type ? t->parent_type->base_name : "");
        out += ",\"doc\":" + jsonStr (t->doc);
        out += std::string (",\"ugen\":") + (t->ugen_info ? "true" : "false");

        out += ",\"funcs\":[";
        bool first = true;
        if (t->nspc)
        {
            std::vector<Chuck_Func*> funcs;
            t->nspc->get_funcs (funcs);
            std::vector<std::string> seen;   // each overload once (name includes the signature)
            for (auto* f : funcs)
            {
                if (! f || f->is_dtor || hidden (f->doc) || ! f->def()) continue;
                if (std::find (seen.begin(), seen.end(), f->name) != seen.end()) continue;
                seen.push_back (f->name);
                std::string name = f->base_name;
                if (name.empty() || name[0] == '@') continue;
                if (! first) out += ",";
                first = false;
                out += "{\"name\":" + jsonStr (name);
                out += ",\"ret\":" + jsonStr (typeName (f->def()->ret_type));
                out += ",\"args\":[";
                bool firstArg = true;
                for (a_Arg_List a = f->def()->arg_list; a; a = a->next)
                {
                    std::string an = a->var_decl && a->var_decl->xid ? S_name (a->var_decl->xid) : "";
                    if (! firstArg) out += ",";
                    firstArg = false;
                    out += jsonStr (typeName (a->type) + (an.empty() ? "" : " " + an));
                }
                out += "]";
                out += std::string (",\"static\":") + (f->is_static ? "true" : "false");
                out += std::string (",\"ctor\":") + (f->is_ctor ? "true" : "false");
                out += ",\"doc\":" + jsonStr (f->doc) + "}";
            }
        }
        out += "],\"vars\":[";
        first = true;
        if (t->nspc)
        {
            std::vector<Chuck_Value*> vars;
            t->nspc->get_values (vars);
            for (auto* v : vars)
            {
                if (! v || v->name.empty() || v->name[0] == '@' || hidden (v->doc) || ! v->type) continue;
                if (isa (v->type, env->ckt_function)) continue;
                if (! first) out += ",";
                first = false;
                out += "{\"name\":" + jsonStr (v->name);
                out += ",\"type\":" + jsonStr (typeName (v->type));
                out += std::string (",\"static\":") + (v->is_static ? "true" : "false");
                out += ",\"doc\":" + jsonStr (v->doc) + "}";
            }
        }
        out += "]}";
    }
    return out + "]";
}
