// The code writes to a global too: "lfo" moves by itself in the panel.
global float rate;   0.3 => rate;     // knob 0.05..4
global float depth;  600 => depth;    // knob 0..2000
global float lfo;                     // knob -1..1

TriOsc s => LPF f => dac;
110 => s.freq;
0.3 => s.gain;
4 => f.Q;
0.0 => float phase;

while (true)
{
    rate * 2 * pi * (5::ms / second) +=> phase;
    Math.sin(phase) => lfo;               // the panel follows
    // the filter rejects negative frequencies: with depth > 800, 800 - depth would be < 0
    Math.max(40.0, 800 + lfo * depth) => f.freq;
    5::ms => now;
}
