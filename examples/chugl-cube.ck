// ChuGL: a spinning cube that pulses with the sound.
// ChuGL comes with the ChucK installer. The graphics open in their own window;
// closing that window stops all shreds.

global float speed;    // knob 0..5
global float pitch;    // slider 100..1000
global int colorful;   // toggle
1.5 => speed;
220 => pitch;
1 => colorful;

// sound: a sine whose loudness follows a slow LFO
SinOsc s => Gain g => dac;
0.1 => g.gain;
SinOsc lfo => blackhole;
0.5 => lfo.freq;

// graphics
GCube cube --> GG.scene();
GG.camera().posZ(5);

while (true)
{
    // wait for the next graphics frame
    GG.nextFrame() => now;

    pitch => s.freq;
    0.1 + 0.08 * lfo.last() => g.gain;

    cube.sca(1.0 + 0.4 * lfo.last());
    cube.rotateY(GG.dt() * speed);
    cube.rotateX(GG.dt() * speed * 0.5);
    if (colorful) Color.hsv2rgb(@((now / second * 40) % 360, 0.7, 1.0)) => cube.color;
    else @(0.8, 0.8, 0.8) => cube.color;
}
