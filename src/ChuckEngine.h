// ChuckEngine: a ChucK VM inside the app, with no dependency on JUCE.
//
// Threads:
//   - process() is called from the audio thread (the VM runs there too).
//   - everything else from the UI thread. Compiling with a deferred spork is
//     thread-safe (the shred enters the VM at the next audio step).
#pragma once

#include <atomic>
#include <chrono>
#include <map>
#include <cstdint>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

class ChucK;
struct Chuck_Env;
struct Chuck_DL_MainThreadHook;

class ChuckEngine
{
public:
    struct ShredInfo
    {
        uint64_t id;
        std::string name;
        double seconds;     // how long it has been running
    };

    // a global variable of the VM (int, float, Event, int[] or float[])
    struct GlobalVar
    {
        std::string type;   // "int" | "float" | "Event" | "int[]" | "float[]" ("@array" until the kind is known)
        std::string name;
        double value = 0;
        bool hasValue = false;   // has been read at least once
        std::vector<double> values;   // arrays: the elements (at most kMaxArray)
        bool isArray() const { return type == "int[]" || type == "float[]"; }
    };
    static constexpr size_t kMaxArray = 256;   // longer arrays: only the first kMaxArray elements

    struct CompileResult
    {
        bool ok = false;
        std::vector<uint64_t> shredIds;
        std::string errors;  // whatever the compiler printed
        bool replaced = false;   // (replace) the new shred took the place of the old one
    };

    ChuckEngine();
    ~ChuckEngine();

    // extra chugin folders (like miniAudicle's ChuGin search paths): chugins in them load
    // automatically, .ck files in them can be @import-ed. Takes effect at the next init().
    void setChuginFolders (std::vector<std::string> folders) { m_chuginFolders = std::move (folders); }
    const std::vector<std::string>& chuginFolders() const { return m_chuginFolders; }
    // the folders the command-line chuck searches (system, packages, user)
    static std::vector<std::string> defaultChuginFolders();

    // starts the VM (once)
    bool init (int sampleRate, int inChannels, int outChannels, const std::string& workingDir);
    // stops the VM: all shreds and globals are lost (init() starts it again)
    void shutdown();
    bool isInit() const { return m_chuck != nullptr; }
    int sampleRate() const { return m_sampleRate; }
    int outChannels() const { return m_outCh; }
    int inChannels() const { return m_inCh; }

    // (audio thread) interleaved float buffers
    void process (const float* in, float* out, int frames);

    // (UI thread) shreds
    CompileResult add (const std::string& code, const std::string& path, const std::string& args = "");
    // replace: the new shred takes the id of the old one, as in miniAudicle.
    // ChucK reuses ids from 1 when no shred is left, so an old id may
    // now belong to another script. replace/remove with a path stop the shred only if
    // it comes from the same file; otherwise replace is a plain add.
    // owner: the path the running shred was added with, if the file was saved under a new one since.
    // clearScene (ChuGL): clears the scene between the old and the new shred
    // (ChuGL objects stay in the scene when the shred that made them stops)
    CompileResult replace (uint64_t shredId, const std::string& code, const std::string& path,
                           const std::string& args = "", bool clearScene = false, const std::string& owner = "");
    bool remove (uint64_t shredId, const std::string& path = "");
    bool ownsShred (uint64_t shredId, const std::string& path);
    std::string pathOf (uint64_t shredId);
    // exitFullscreen (ChuGL): the graphics window returns to normal size
    void removeAll (bool exitFullscreen = false);

    // (UI thread) asks the VM for its status; the answer comes asynchronously
    void requestStatus();
    std::vector<ShredInfo> shreds();
    double vmSeconds() const { return m_vmSeconds.load(); }

    // (UI thread) new console text since the last call
    std::string drainConsole();

    // (UI thread) the last n samples (mono mix) for the oscilloscope
    void readScope (float* dst, int n) const;
    // (UI thread) peak per channel (L, R) since the last call
    void readPeaks (float& left, float& right);

    // (UI thread) globals: asks for the list and the values; the answers come asynchronously
    void requestGlobals();
    std::vector<GlobalVar> globals();
    uint32_t globalsVersion() const { return m_globalsVersion.load(); }   // changes when the list changes
    // int or float. rampMs > 0 (floats): the value glides there in a straight line, sample by
    // sample, like Pd's [line~]; the audio thread writes it into the VM (no zipper noise from
    // a slider sending a new value every few ms)
    void setGlobal (const std::string& name, double value, double rampMs = 0);
    // one element of an int[] or float[] (the size of the array does not change)
    void setGlobalElement (const std::string& name, int index, double value);
    // a whole int[] or float[]: the array takes the new size (1..kMaxArray elements)
    void setGlobalArray (const std::string& name, std::vector<double> values);
    void triggerEvent (const std::string& name);                         // broadcast

    // (UI thread, like compiling) every public class the VM knows, chugins and public
    // classes of running scripts included, as JSON for the editor (autocomplete, hover):
    // [{ "name", "parent", "doc", "ugen", "funcs": [{ "name", "ret", "args": ["float freq"], "static", "ctor", "doc" }],
    //    "vars": [{ "name", "type", "static", "doc" }] }]
    std::string typeCatalogJson();
    // the same for ChucK's built-in classes only (no chugins), without a running VM
    static std::string builtinCatalogJson();
    // changes when the set of classes may have changed (VM start, a new public class)
    int typeCount();

    ChucK* chuck() { return m_chuck.get(); }

    // (main thread) ChuGL: the chugin asks for its render loop to run on the main thread.
    // runMainThreadHook() blocks until the ChuGL window closes.
    bool hasMainThreadHook();
    bool runMainThreadHook();
    bool mainThreadHookRunning() const { return m_hookRunning.load(); }
    // ChuGL's loop always waits for some shred to call GG.nextFrame(): if there is
    // none, the main thread (and so the UI) freezes. A hidden shred ("keeper") always does it.
    // It is not shown in the shred list, is not stopped by remove, and is kept by removeAll.
    void startChuglKeeper();
    void closeChuglWindow();
    // from fullscreen to a normal window (Esc or a click on another window)
    void chuglWindowed();
    // removes from the ChuGL scene whatever the scripts added (the light and camera stay)
    void clearChuglScene (bool exitFullscreen = false);
    bool isKeeper (uint64_t shredId) const { return m_keeperOn && shredId == m_keeperId; }

    // for ChucK's static callbacks
    void appendConsole (const char* text);

private:
    static void statusCallback (const struct Chuck_Msg* msg);
    static std::string catalogOf (Chuck_Env* env);
public:
    // (VM thread) answers about globals; called by callbacks in the .cpp
    void onGlobalsList (std::vector<GlobalVar> list);
    void onGlobalValue (const char* name, double v);
    void onGlobalArray (const char* name, const char* type, const double* v, size_t n);
private:

    std::unique_ptr<ChucK> m_chuck;
    std::mutex m_lifeMutex;   // process() vs init()/shutdown()
    int m_sampleRate = 48000, m_inCh = 0, m_outCh = 2;
    std::vector<std::string> m_chuginFolders;

    std::mutex m_consoleMutex;
    std::string m_console;

    std::mutex m_statusMutex;
    std::vector<ShredInfo> m_shreds;
    struct ShredName { std::string name, path; std::chrono::steady_clock::time_point born; };
    std::map<uint64_t, ShredName> m_names;   // shred id -> file (from add)
    std::atomic<double> m_vmSeconds { 0 };

    std::mutex m_globalsMutex;
    std::vector<GlobalVar> m_globals;

    // ramps of float globals: requested from the UI thread, run by the audio thread
    struct RampRequest { std::string name; double target; int samples; };
    struct Ramp { std::string name; double* value; double target, step; int left; };
    std::mutex m_rampMutex;                 // only m_rampRequests (try_lock on the audio thread)
    std::vector<RampRequest> m_rampRequests;
    std::vector<Ramp> m_ramps;              // audio thread only (and shutdown, under m_lifeMutex)
    void takeRampRequests();                // (audio thread)
    std::atomic<uint32_t> m_globalsVersion { 0 };

    static constexpr int kScopeSize = 8192;
    std::vector<float> m_scope = std::vector<float> (kScopeSize, 0.f);
    std::atomic<int> m_scopeWrite { 0 };
    std::atomic<float> m_peakL { 0 }, m_peakR { 0 };
    std::vector<float> m_silentIn;
    std::atomic<bool> m_hookRunning { false };
    Chuck_DL_MainThreadHook* m_chuglHook = nullptr;   // ChuGL's main thread hook, once seen
    Chuck_DL_MainThreadHook* chuglHook();
    bool m_keeperOn = false;
    uint64_t m_keeperId = 0;
};
