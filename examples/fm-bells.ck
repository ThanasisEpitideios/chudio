// FM bells. "strike" (global Event) rings a note when you press it,
// "auto" (global int) plays by itself at the tempo.
global float ratio;   1.4 => ratio;     // knob 0.5..4
global float index;   300 => index;     // knob 0..1500
global float decay;   800 => decay;     // knob 50..3000
global float tempo;   100 => tempo;     // 40..240
global float volume;  0.4 => volume;    // vslider 0..1
global int   auto;    1 => auto;
global Event strike;

SinOsc mod => SinOsc car => ADSR env => NRev rev => Gain g => dac;
2 => car.sync;          // FM
0.08 => rev.mix;
[60, 63, 67, 70, 72, 75] @=> int notes[];

fun void ring()
{
    Std.mtof(notes[Math.random2(0, notes.size() - 1)]) => float f;
    f => car.freq;
    f * ratio => mod.freq;
    index => mod.gain;
    volume => g.gain;
    env.set(2::ms, decay::ms, 0.0, 10::ms);
    env.keyOn();
}

fun void onStrike() { while (true) { strike => now; ring(); } }
spork ~ onStrike();

while (true)
{
    if (auto) ring();
    (60.0 / tempo)::second => now;
}
