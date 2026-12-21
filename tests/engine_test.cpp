// Engine tests without an audio device: we run the VM by hand.
// Ends with "failures: N" (like the project's .ck tests).
#include <cmath>
#include <cstdio>
#include <filesystem>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>

#include "ChuckEngine.h"

static int failures = 0;
static void check (const char* label, bool ok, const std::string& info = "")
{
    if (! ok) failures++;
    std::printf ("%s %s %s\n", ok ? "OK  " : "FAIL", label, info.c_str());
}

static const int SR = 48000, BLOCK = 256;

// runs for `seconds` seconds, returns the output peak
static float runFor (ChuckEngine& e, double seconds)
{
    std::vector<float> out (BLOCK * 2);
    float peak = 0;
    int blocks = std::max (1, (int) (seconds * SR / BLOCK));
    for (int b = 0; b < blocks; ++b)
    {
        e.process (nullptr, out.data(), BLOCK);
        for (float s : out) peak = std::fmax (peak, std::fabs (s));
    }
    return peak;
}

static void statusRound (ChuckEngine& e)
{
    e.requestStatus();
    runFor (e, 0.01);
}

// two rounds: the globals list, then their values (as the app's timer does)
static std::vector<ChuckEngine::GlobalVar> pollGlobals (ChuckEngine& e)
{
    for (int i = 0; i < 2; ++i) { e.requestGlobals(); runFor (e, 0.01); }
    return e.globals();
}

static const ChuckEngine::GlobalVar* find (const std::vector<ChuckEngine::GlobalVar>& v, const std::string& name)
{
    for (auto& g : v) if (g.name == name) return &g;
    return nullptr;
}

int main (int argc, char** argv)
{
    ChuckEngine e;
    check ("init", e.init (SR, 0, 2, "."));

    // ---- 1. globals: float -> amplitude, int -> on/off, Event -> bang ----
    const char* code1 = R"(
        global float gain;  0.5 => gain;
        global int on;      1 => on;
        global Event hit;
        SinOsc s => dac;
        fun void listen() { while (true) { hit => now; <<< "hit!", "" >>>; } }
        spork ~ listen();
        <<< "hello from shred", "" >>>;
        while (true) { (on ? gain : 0.0) => s.gain; 1::ms => now; }
    )";
    auto r1 = e.add (code1, "/tmp/test1.ck");
    check ("compile ok", r1.ok, r1.errors);
    check ("one shred id", r1.shredIds.size() == 1);
    float peak = runFor (e, 0.2);
    check ("sound at gain 0.5", std::fabs (peak - 0.5f) < 0.02f, std::to_string (peak));

    auto gl = pollGlobals (e);
    check ("three globals", gl.size() == 3, std::to_string (gl.size()));
    auto* g = find (gl, "gain");
    auto* on = find (gl, "on");
    auto* hit = find (gl, "hit");
    check ("gain is float = 0.5", g && g->type == "float" && g->hasValue && std::fabs (g->value - 0.5) < 1e-9,
           g ? g->type + " " + std::to_string (g->value) : "missing");
    check ("on is int = 1", on && on->type == "int" && on->hasValue && on->value == 1);
    check ("hit is Event", hit && hit->type == "Event");

    e.setGlobal ("gain", 0.1);
    runFor (e, 0.05);
    peak = runFor (e, 0.2);
    check ("gain from UI -> 0.1", std::fabs (peak - 0.1f) < 0.01f, std::to_string (peak));
    gl = pollGlobals (e);
    check ("read back 0.1", find (gl, "gain") && std::fabs (find (gl, "gain")->value - 0.1) < 1e-6);

    e.setGlobal ("on", 0);
    runFor (e, 0.05);
    peak = runFor (e, 0.1);
    check ("int toggle off -> silence", peak < 1e-6f, std::to_string (peak));
    e.setGlobal ("on", 1);
    runFor (e, 0.05);

    e.drainConsole();
    e.triggerEvent ("hit");
    runFor (e, 0.05);
    std::string con = e.drainConsole();
    check ("event broadcast reaches shred", con.find ("hit!") != std::string::npos, con);

    // the code changes the value: the UI sees it
    auto rSet = e.add ("global float gain; 0.25 => gain;", "/tmp/set.ck");
    check ("second file shares the global", rSet.ok, rSet.errors);
    runFor (e, 0.05);
    gl = pollGlobals (e);
    check ("value set from code is read", find (gl, "gain") && std::fabs (find (gl, "gain")->value - 0.25) < 1e-6);
    peak = runFor (e, 0.2);
    check ("sound follows code value 0.25", std::fabs (peak - 0.25f) < 0.02f, std::to_string (peak));

    // ---- 2. compile error ----
    e.drainConsole();
    auto bad = e.add ("SinOsc s => dac\n1::second => now;", "bad.ck");
    check ("bad code fails", ! bad.ok);
    check ("error text has file name and line", bad.errors.find ("bad.ck:2:") != std::string::npos, bad.errors);
    e.drainConsole();

    // runtime exception: the message shows the file name, not <compiled.code>
    auto neg = e.add ("SinOsc s => LPF f => blackhole; 1::ms => now; -100 => f.freq; 1::second => now;", "neg.ck");
    check ("exception script compiles", neg.ok, neg.errors);
    runFor (e, 0.05);
    con = e.drainConsole();
    std::string want = "id=" + std::to_string (neg.shredIds.empty() ? 0 : neg.shredIds[0]) + ":neg.ck]";
    check ("exception names the file", con.find (want) != std::string::npos && con.find ("<compiled.code>") == std::string::npos, con);

    // ---- 3. status and replace ----
    statusRound (e);
    auto sh = e.shreds();
    check ("status: 2 shreds (main + sporked listen)", sh.size() == 2, std::to_string (sh.size()));
    check ("shred named after file", ! sh.empty() && sh[0].name == "test1.ck", sh.empty() ? "" : sh[0].name);
    check ("shred time > 0", ! sh.empty() && sh[0].seconds > 0.3);

    const char* code2 = R"(
        global float level; 0.25 => level;
        SinOsc s => dac;
        while (true) { level => s.gain; 1::ms => now; }
    )";
    auto r2 = e.replace (r1.shredIds[0], code2, "/tmp/test1.ck");
    check ("replace ok", r2.ok && r2.replaced && r2.shredIds.size() == 1 && r2.shredIds[0] == r1.shredIds[0]);
    runFor (e, 0.05);
    peak = runFor (e, 0.2);
    check ("replaced shred sounds 0.25", std::fabs (peak - 0.25f) < 0.02f, std::to_string (peak));
    gl = pollGlobals (e);
    check ("new global appears", find (gl, "level") != nullptr);

    auto r3 = e.replace (r2.shredIds[0], "this is not chuck", "/tmp/test1.ck");
    check ("bad replace fails", ! r3.ok);
    statusRound (e);
    check ("old shred still running", e.shreds().size() == 1);
    e.drainConsole();

    // ---- 4. remove all: globals stay in the VM (as in chuck) ----
    e.removeAll();
    runFor (e, 0.02);
    statusRound (e);
    check ("no shreds", e.shreds().empty());
    peak = runFor (e, 0.1);
    check ("silence", peak < 1e-6f, std::to_string (peak));
    check ("globals persist in VM", find (pollGlobals (e), "level") != nullptr);

    // ---- 4b. replace without waiting for the shred list, and reused ids ----
    {
        const char* tone = "SinOsc s => dac; 0.1 => s.gain; while (true) 1::ms => now;";
        auto count = [&] (const std::string& name) {
            statusRound (e);
            int n = 0;
            for (auto& s : e.shreds()) if (s.name == name) ++n;
            return n;
        };
        // two replaces in a row, right after add (the VM has not run yet)
        auto a = e.add (tone, "/tmp/rep.ck");
        auto b = e.replace (a.shredIds[0], tone, "/tmp/rep.ck");
        auto c = e.replace (b.shredIds[0], tone, "/tmp/rep.ck");
        check ("fast replace reports replaced", b.replaced && c.replaced);
        runFor (e, 0.05);
        check ("fast replace leaves one shred", count ("rep.ck") == 1, std::to_string (count ("rep.ck")));
        check ("replace keeps the shred id", b.shredIds == a.shredIds && c.shredIds == a.shredIds);

        // shreds it sporked stop too, the ids of other scripts stay free
        e.removeAll();
        runFor (e, 0.05);
        const char* parent = "fun void w() { while (true) 1::ms => now; } spork ~ w(); while (true) 1::ms => now;";
        auto p1 = e.add (parent, "/tmp/par.ck");
        runFor (e, 0.05);
        auto p2 = e.replace (p1.shredIds[0], parent, "/tmp/par.ck");
        auto o2 = e.add (tone, "/tmp/other.ck");
        runFor (e, 0.05);
        statusRound (e);
        check ("replace stops sporked children", e.shreds().size() == 3, std::to_string (e.shreds().size()));
        check ("another script gets its own id", p2.shredIds == p1.shredIds && o2.shredIds[0] != p1.shredIds[0]);

        // a tab added before it was saved: the shred is known by the old name
        auto u1 = e.add (tone, "untitled-3.ck");
        runFor (e, 0.05);
        auto u2 = e.replace (u1.shredIds[0], tone, "/tmp/saved.ck", "", false, "untitled-3.ck");
        runFor (e, 0.05);
        check ("replace after save under a new name", u2.replaced && u2.shredIds == u1.shredIds
               && count ("untitled-3.ck") == 0 && count ("saved.ck") == 1);
        auto u3 = e.replace (u2.shredIds[0], tone, "/tmp/saved.ck");
        runFor (e, 0.05);
        check ("and again with the new name", u3.replaced && count ("saved.ck") == 1);

        // the shred ended by itself just before the replace: the new one still starts
        auto s1 = e.add ("1::ms => now;", "/tmp/short.ck");
        runFor (e, 0.05);
        auto s2 = e.replace (s1.shredIds[0], tone, "/tmp/short.ck");
        runFor (e, 0.05);
        check ("replace of a shred that just ended", s2.ok && count ("short.ck") == 1);
        auto s3 = e.add (tone, "/tmp/next.ck");
        runFor (e, 0.05);
        check ("ids stay unique after it", s3.shredIds[0] != s2.shredIds[0] && count ("next.ck") == 1 && count ("short.ck") == 1);

        // ChucK reuses ids from 1 when no shred is left
        e.removeAll();
        runFor (e, 0.05);
        auto old = e.add (tone, "/tmp/rep.ck");   // rep.ck's tab keeps this id
        runFor (e, 0.05);
        e.removeAll();                            // Stop all
        runFor (e, 0.05);
        auto x = e.add (tone, "/tmp/other.ck");   // another script gets the same id
        runFor (e, 0.05);
        bool reused = ! x.shredIds.empty() && x.shredIds[0] == old.shredIds[0];
        check ("ChucK reuses the shred id (premise)", reused,
               std::to_string (x.shredIds.empty() ? 0 : x.shredIds[0]) + " vs " + std::to_string (old.shredIds[0]));
        // replace from rep.ck's tab with the old id: must not stop other.ck
        auto y = e.replace (old.shredIds[0], tone, "/tmp/rep.ck");
        runFor (e, 0.05);
        check ("stale id: replace becomes add", y.ok && ! y.replaced);
        check ("stale id: other script keeps running", count ("other.ck") == 1);
        check ("stale id: rep.ck runs", count ("rep.ck") == 1);
        check ("remove with wrong file refused", ! e.remove (x.shredIds[0], "/tmp/rep.ck"));
        check ("remove with right file", e.remove (x.shredIds[0], "/tmp/other.ck"));
        runFor (e, 0.05);
        check ("other.ck removed", count ("other.ck") == 0);
        e.removeAll();
        runFor (e, 0.05);
        e.drainConsole();
    }

    // ---- 4c. ChuGL keeper: a hidden shred that keeps the render loop alive ----
    {
        auto probe = [&] {
            e.drainConsole();
            e.add ("chout <= \"shreds=\" <= Machine.shreds().size() <= IO.newline();", "probe.ck");
            runFor (e, 0.05);
            return e.drainConsole();
        };
        e.startChuglKeeper();
        runFor (e, 0.05);
        statusRound (e);
        bool haveChugl = false;
        for (auto id : { 1, 2, 3, 4, 5 }) haveChugl = haveChugl || e.isKeeper ((uint64_t) id);
        if (! haveChugl)
            std::printf ("SKIP ChuGL keeper (ChuGL not installed?)\n");
        else
        {
            check ("keeper hidden from shred list", e.shreds().empty(), std::to_string (e.shreds().size()));
            std::string c = probe();
            check ("keeper runs in the VM", c.find ("shreds=2") != std::string::npos, c);
            uint64_t kid = 0;
            for (uint64_t id = 1; id < 10; ++id) if (e.isKeeper (id)) kid = id;
            check ("remove refuses the keeper", ! e.remove (kid));
            auto other = e.add ("fun void w() { 1::day => now; } spork ~ w(); 1::day => now;", "other.ck");
            runFor (e, 0.05);
            e.removeAll();
            runFor (e, 0.05);
            c = probe();
            check ("remove all keeps only the keeper", c.find ("shreds=2") != std::string::npos, c);
            check ("remove all printed no errors", c.find ("cannot") == std::string::npos && c.find ("rror") == std::string::npos, c);

            // ChuGL objects stay in the scene when their shred stops
            auto scene = [&] {
                e.drainConsole();
                e.add ("chout <= \"children=\" <= GG.scene().numChildren() <= IO.newline();", "probe.ck");
                runFor (e, 0.05);
                return e.drainConsole();
            };
            const char* cube = "GCube c --> GG.scene(); 1::day => now;";
            auto g = e.add (cube, "/tmp/cube.ck");
            runFor (e, 0.05);
            c = scene();
            check ("cube in scene (light + camera + cube)", c.find ("children=3") != std::string::npos, c);
            auto g2 = e.replace (g.shredIds[0], cube, "/tmp/cube.ck", "", true);
            runFor (e, 0.05);
            c = scene();
            check ("replace with clearScene: one cube", g2.ok && g2.replaced && c.find ("children=3") != std::string::npos, c);
            auto bad = e.replace (g2.shredIds[0], "GCube c --> ;", "/tmp/cube.ck", "", true);
            runFor (e, 0.05);
            c = scene();
            check ("bad replace keeps the old cube", ! bad.ok && c.find ("children=3") != std::string::npos, c);
            check ("bad replace error names the file", bad.errors.find ("cube.ck") != std::string::npos, bad.errors);
            e.add (cube, "/tmp/cube2.ck");
            runFor (e, 0.05);
            e.removeAll();
            runFor (e, 0.05);
            c = scene();
            check ("remove all clears the scene", c.find ("children=2") != std::string::npos, c);
            g2 = e.add (cube, "/tmp/cube.ck");
            runFor (e, 0.05);
            e.remove (g2.shredIds[0]);
            e.clearChuglScene();
            runFor (e, 0.05);
            c = scene();
            check ("clear scene keeps light + camera", c.find ("children=2") != std::string::npos, c);
            e.removeAll();
            runFor (e, 0.05);
        }
        e.drainConsole();
    }

    // ---- 4d. arrays: int[] / float[] are read whole and changed one element at a time ----
    {
        e.removeAll();
        runFor (e, 0.02);
        const char* codeA = R"(
            global int notes[4];   [60, 64, 67, 72] @=> int init[];
            for (0 => int i; i < 4; i++) init[i] => notes[i];
            global float amps[3];  0.25 => amps[0];
            global int pos;
            SinOsc s => dac;
            while (true) {
                for (0 => int i; i < 4; i++) { i => pos; Std.mtof(notes[i]) => s.freq; amps[0] => s.gain; 50::ms => now; }
            }
        )";
        auto ra = e.add (codeA, "/tmp/arrays.ck");
        check ("arrays compile", ra.ok, ra.errors);
        runFor (e, 0.05);
        auto ga = pollGlobals (e);
        auto* notes = find (ga, "notes");
        auto* amps = find (ga, "amps");
        check ("int[] listed", notes && notes->type == "int[]", notes ? notes->type : "missing");
        check ("float[] listed", amps && amps->type == "float[]", amps ? amps->type : "missing");
        check ("int[] values read", notes && notes->values == std::vector<double> ({ 60, 64, 67, 72 }));
        check ("float[] size 3", amps && amps->values.size() == 3 && std::fabs (amps->values[0] - 0.25) < 1e-9);
        float pa = runFor (e, 0.1);
        check ("array drives gain 0.25", std::fabs (pa - 0.25f) < 0.02f, std::to_string (pa));

        e.setGlobalElement ("notes", 2, 69.4);   // rounded to 69
        e.setGlobalElement ("amps", 0, 0.5);
        e.setGlobalElement ("notes", 9, 1);      // out of range: ignored
        runFor (e, 0.05);
        ga = pollGlobals (e);
        notes = find (ga, "notes");
        amps = find (ga, "amps");
        check ("int[] element set", notes && notes->values == std::vector<double> ({ 60, 64, 69, 72 }));
        check ("size unchanged", notes && notes->values.size() == 4 && notes->value == 4.0);
        check ("float[] element set", amps && std::fabs (amps->values[0] - 0.5) < 1e-9);
        pa = runFor (e, 0.1);
        check ("new gain heard without replace", std::fabs (pa - 0.5f) < 0.02f, std::to_string (pa));

        // the shred did not restart: pos keeps counting through the pattern
        statusRound (e);
        auto sh = e.shreds();
        check ("same shred still running", sh.size() == 1 && ! ra.shredIds.empty() && sh[0].id == ra.shredIds[0]);
        e.removeAll();
        runFor (e, 0.02);
    }

    // ---- 4e. arrays change size while the code plays (the code reads size() every step) ----
    {
        const char* codeR = R"(
            global int seq[4];
            for (0 => int i; i < 4; i++) 60 + i => seq[i];
            global int seen;
            SinOsc s => dac; 0.3 => s.gain;
            0 => int step;
            while (true) { seq.size() => seen; Std.mtof(seq[step % seq.size()]) => s.freq; step++; 10::ms => now; }
        )";
        auto rr = e.add (codeR, "/tmp/resize.ck");
        check ("resize code compiles", rr.ok, rr.errors);
        runFor (e, 0.05);
        pollGlobals (e);
        e.setGlobalArray ("seq", { 60, 62, 64, 65, 67, 69.6 });   // grow
        runFor (e, 0.1);
        auto gr = pollGlobals (e);
        auto* seq = find (gr, "seq");
        auto* seen = find (gr, "seen");
        check ("array grew to 6", seq && seq->values == std::vector<double> ({ 60, 62, 64, 65, 67, 70 }), seq ? std::to_string (seq->values.size()) : "missing");
        check ("code sees size 6", seen && seen->value == 6.0, seen ? std::to_string (seen->value) : "missing");
        e.setGlobalArray ("seq", { 72, 74 });                    // shrink below the old step
        float pr = runFor (e, 0.2);
        gr = pollGlobals (e);
        seen = find (gr, "seen");
        check ("code sees size 2", seen && seen->value == 2.0, seen ? std::to_string (seen->value) : "missing");
        check ("still sounds after shrink", pr > 0.2f, std::to_string (pr));
        statusRound (e);
        auto sh = e.shreds();
        check ("shred survived resizes", sh.size() == 1 && ! rr.shredIds.empty() && sh[0].id == rr.shredIds[0]);
        e.setGlobalArray ("seq", {});                            // empty: ignored
        runFor (e, 0.05);
        check ("empty resize ignored", find (pollGlobals (e), "seq")->values.size() == 2);
        e.removeAll();
        runFor (e, 0.02);
    }

    // ---- 5. scope ----
    e.add ("SinOsc s => dac; 0.5 => s.gain; 1::day => now;", "scope.ck");
    runFor (e, 0.1);
    float sc[512];
    e.readScope (sc, 512);
    float m = 0;
    for (float v : sc) m = std::fmax (m, std::fabs (v));
    check ("scope sees signal", std::fabs (m - 0.5f) < 0.02f, std::to_string (m));
    float l, r;
    e.readPeaks (l, r);
    check ("peaks", l > 0.45f && r > 0.45f);

    // ---- 5b. VM stop / start ----
    e.shutdown();
    check ("vm stopped", ! e.isInit());
    peak = runFor (e, 0.05);
    check ("stopped vm is silent", peak == 0.f, std::to_string (peak));
    check ("no globals after stop", e.globals().empty());
    check ("add fails while stopped", ! e.add ("1::second => now;", "x.ck").ok);
    check ("restart at 44100", e.init (44100, 0, 2, "."));
    check ("new rate", e.sampleRate() == 44100);
    auto rr = e.add ("SinOsc s => dac; 0.3 => s.gain; 1::day => now;", "again.ck");
    check ("compile after restart", rr.ok, rr.errors);
    peak = runFor (e, 0.1);
    check ("sound after restart", std::fabs (peak - 0.3f) < 0.02f, std::to_string (peak));
    check ("old globals gone after restart", find (pollGlobals (e), "level") == nullptr);
    statusRound (e);
    check ("vm time restarted", e.vmSeconds() < 1.0, std::to_string (e.vmSeconds()));

    // ---- 5b2. ramps of float globals (smooth controls, as Pd's line~) ----
    {
        e.removeAll();
        runFor (e, 0.01);
        // the output is the global itself, read every sample
        auto rr2 = e.add ("global float level; 0.0 => level; Step one => Gain amp => dac; 1.0 => one.next;\n"
                          "while (true) { level => amp.gain; 1::samp => now; }", "ramp.ck");
        check ("ramp code compiles", rr2.ok, rr2.errors);
        pollGlobals (e);
        // the output of one block, sample by sample
        auto block = [&] (int n) { std::vector<float> o ((size_t) n * 2); e.process (nullptr, o.data(), n); return o; };
        block (BLOCK);
        e.setGlobal ("level", 1.0, 20.0);   // 20 ms (the VM runs at e.sampleRate())
        const int ms10 = e.sampleRate() / 100;
        float maxJump = 0, prev = block (1)[0], at10 = 0;
        for (int i = 1; i < 5 * ms10; ++i)  // 50 ms
        {
            float v = block (1)[0];
            maxJump = std::fmax (maxJump, std::fabs (v - prev));
            prev = v;
            if (i == ms10 - 1) at10 = v;
        }
        check ("ramp: halfway after 10 ms", std::fabs (at10 - 0.5f) < 0.02f, std::to_string (at10));
        check ("ramp: reaches the target", std::fabs (prev - 1.0f) < 1e-6f, std::to_string (prev));
        check ("ramp: no jumps (line~)", maxJump < 0.002f, std::to_string (maxJump));
        e.setGlobal ("level", 0.25);        // no ramp: at once
        block (2);
        check ("no ramp: value at once", std::fabs (block (1)[0] - 0.25f) < 1e-6f);
        // a slider dragged: a new value every 16 ms, each with a 20 ms ramp
        maxJump = 0; prev = block (1)[0];
        for (int k = 0; k < 30; ++k)
        {
            e.setGlobal ("level", 0.25 + 0.5 * std::sin (k * 0.3), 20.0);
            for (int i = 0; i < 768; ++i) { float v = block (1)[0]; maxJump = std::fmax (maxJump, std::fabs (v - prev)); prev = v; }
        }
        check ("dragged slider: no jumps", maxJump < 0.002f, std::to_string (maxJump));
        // CPU: one second with a ramp running all the time, in normal blocks
        auto t0 = std::chrono::steady_clock::now();
        for (int b = 0; b < SR / BLOCK; ++b)
        {
            if (b % 3 == 0) e.setGlobal ("level", (b % 2) ? 0.2 : 0.8, 20.0);
            block (BLOCK);
        }
        double ms = std::chrono::duration<double, std::milli> (std::chrono::steady_clock::now() - t0).count();
        check ("ramps are cheap (1 s of audio)", ms < 250.0, std::to_string (ms) + " ms");
        e.removeAll();
        runFor (e, 0.01);
    }

    // ---- 5c. type catalog (editor autocomplete / hover) ----
    {
        auto cat = e.typeCatalogJson();
        auto has = [&] (const std::string& s) { return cat.find (s) != std::string::npos; };
        check ("catalog is a JSON array", cat.size() > 1000 && cat.front() == '[' && cat.back() == ']',
               std::to_string (cat.size()) + " bytes");
        check ("catalog has SinOsc (a UGen)", has ("{\"name\":\"SinOsc\",\"parent\":\"Osc\""));
        check ("catalog has Math.sin (static)", has ("\"name\":\"sin\",\"ret\":\"float\",\"args\":[\"float x\"],\"static\":true"));
        check ("catalog has Std.mtof", has ("\"name\":\"mtof\""));
        check ("catalog has no array types", ! has ("[]\",\"parent\""));
        // CHUDIO_TYPES_OUT=file: writes the catalog (to try the editor in a browser)
        if (const char* outPath = std::getenv ("CHUDIO_TYPES_OUT")) std::ofstream (outPath) << cat;
        auto bi = ChuckEngine::builtinCatalogJson();   // VM off: ChucK's own classes, no chugins
        check ("builtin catalog has Math.sin", bi.find ("\"name\":\"sin\",\"ret\":\"float\"") != std::string::npos,
               std::to_string (bi.size()) + " bytes");
        check ("builtin catalog has no chugins (ChuGL)", bi.find ("\"name\":\"GCube\"") == std::string::npos
                                                        && has ("\"name\":\"GCube\""));
        int before = e.typeCount();
        auto pc = e.add ("public class ChudioCatTest { fun float twice(float x) { return 2 * x; } }", "cat.ck");
        check ("public class compiles", pc.ok, pc.errors);
        runFor (e, 0.01);
        cat = e.typeCatalogJson();
        check ("new public class in catalog", has ("{\"name\":\"ChudioCatTest\"") && has ("\"name\":\"twice\",\"ret\":\"float\",\"args\":[\"float x\"]"));
        check ("type count grows", e.typeCount() > before, std::to_string (before) + " -> " + std::to_string (e.typeCount()));
    }

    // ---- 5d. chugin folders: added to the system paths (chugins load, .ck can be @import-ed) ----
    {
        auto dir = std::filesystem::temp_directory_path() / "chudio-chugin-test";
        std::filesystem::create_directories (dir);
        std::ofstream (dir / "ChudioLibTest.ck") << "public class ChudioLibTest { fun int answer() { return 42; } }\n";
        const char* use = "@import \"ChudioLibTest\"\nChudioLibTest t; <<< \"answer\", t.answer() >>>;";
        e.shutdown();
        e.setChuginFolders ({});
        e.init (SR, 0, 2, ".");
        check ("without the folder: import fails", ! e.add (use, "use1.ck").ok);
        e.shutdown();
        e.setChuginFolders ({ dir.string() });
        check ("restart with a chugin folder", e.init (SR, 0, 2, "."));
        auto ur = e.add (use, "use2.ck");
        check ("with the folder: import works", ur.ok, ur.errors);
        runFor (e, 0.01);
        check ("imported class runs", e.drainConsole().find ("answer 42") != std::string::npos);
        check ("default folders known", ! ChuckEngine::defaultChuginFolders().empty());
        // a folder chuck already searches (e.g. the system chugins) must not load its chugins twice
        e.shutdown();
        auto sys = ChuckEngine::defaultChuginFolders().front();
        e.setChuginFolders ({ sys, sys + "/", dir.string(), dir.string() });
        e.drainConsole();
        check ("restart with a default folder listed again", e.init (SR, 0, 2, "."));
        auto dupOut = e.drainConsole();
        check ("no duplicate class errors", dupOut.find ("already") == std::string::npos
                                            && dupOut.find ("duplicate") == std::string::npos, dupOut.substr (0, 300));
        check ("sound after duplicate folders", e.add ("SinOsc s => dac; 0.2 => s.gain; 1::day => now;", "dup.ck").ok);
        float dp = runFor (e, 0.1);
        check ("duplicate folders: VM runs", std::fabs (dp - 0.2f) < 0.02f, std::to_string (dp));
        e.removeAll();
        e.shutdown();
        e.setChuginFolders ({});
        e.init (SR, 0, 2, ".");
        std::filesystem::remove_all (dir);
    }

    // ---- 6. the examples (folder as argv[1]): compile, audio, globals ----
    if (argc > 1)
    {
        for (auto& entry : std::filesystem::directory_iterator (argv[1]))
        {
            if (entry.path().extension() != ".ck") continue;
            e.removeAll();
            runFor (e, 0.02);
            e.drainConsole();
            std::ifstream in (entry.path());
            std::stringstream ss; ss << in.rdbuf();
            auto name = entry.path().filename().string();
            auto res = e.add (ss.str(), entry.path().string());
            check (("example compiles: " + name).c_str(), res.ok, res.errors);
            float pk = runFor (e, 2.0);
            check (("example sounds: " + name).c_str(), pk > 0.01f && pk < 1.5f, std::to_string (pk));
            size_t declared = 0;
            for (size_t p = 0; (p = ss.str().find ("global ", p)) != std::string::npos; ++p) declared++;
            check (("example has globals: " + name).c_str(), declared > 0 && pollGlobals (e).size() >= 1);
        }
    }

    std::printf ("failures: %d\n", failures);
    return failures == 0 ? 0 : 1;
}
