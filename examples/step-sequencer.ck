// A step sequencer you can change while it plays.
// Global arrays become a row of controls in the panel: change a note, a gate
// or a velocity and the pattern goes on, without Replace and without starting over.
// "group a" puts the three arrays in one group with a shared size: its − / + change
// the length of the whole pattern. (It is only a comment: in miniAudicle or WebChucK
// nothing changes.) Choose another group, or none, in an array's ⚙ to size it on its
// own: each array is read with its own size(), every step, so e.g. a 5-note melody
// over 8 gates gives patterns that shift against each other.
global int notes[8];                    // boxes group a
global int gates[8];                    // pads group a
global float velocity[8];               // steps 0..1 group a
global int pos;                         // playhead a  (the panel shows the step being played)
global float tempo;   132 => tempo;     // knob 60..240
global float cutoff;  1800 => cutoff;   // knob 200..8000

// starting pattern (written element by element: the panel keeps working with this array)
[57, 60, 64, 67, 69, 67, 64, 60] @=> int start[];
for (0 => int i; i < notes.size(); i++)
{
    start[i] => notes[i];
    1 => gates[i];
    (i % 4 == 0 ? 1.0 : 0.6) => velocity[i];
}
0 => gates[3];

SawOsc s => LPF f => ADSR env => dac;
env.set(5::ms, 80::ms, 0.4, 60::ms);
3 => f.Q;
0.4 => s.gain;

0 => int step;
while (true)
{
    (60.0 / tempo / 2)::second => dur T;          // eighth notes
    cutoff => f.freq;
    step % notes.size() => pos;
    if (gates[step % gates.size()])
    {
        Std.mtof(notes[step % notes.size()]) => s.freq;
        0.4 * velocity[step % velocity.size()] => s.gain;
        env.keyOn();
    }
    T * 0.6 => now;
    env.keyOff();
    T * 0.4 => now;
    step++;
}
