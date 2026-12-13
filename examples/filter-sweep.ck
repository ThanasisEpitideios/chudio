// A sawtooth wave through a filter. The globals become controls in Chudio;
// the comment sets the form/range (optional). Also runs in chuck / miniAudicle.
global float cutoff;  1200 => cutoff;   // knob 100..8000
global float reso;    3 => reso;        // knob 0.5..12
global float pitch;   45 => pitch;      // 24..72
global float reverb;  0.1 => reverb;    // vslider 0..0.5
global float volume;  0.3 => volume;    // vslider 0..1
global int   play;    1 => play;

SawOsc s => LPF f => NRev r => Gain g => dac;

while (true)
{
    cutoff => f.freq;
    reso => f.Q;
    Std.mtof(pitch) => s.freq;
    reverb => r.mix;
    (play ? volume : 0.0) => g.gain;
    1::ms => now;   // read the controls often: Chudio glides them smoothly
}
