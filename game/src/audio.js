// Procedural sound, no audio files: engine hum, wind, a touchdown thump
// and a delivery chime, all from WebAudio oscillators. Silent until the
// player first interacts, as browsers require.
let ctx = null;
let engineOsc = null;
let engineGain = null;
let windGain = null;
let started = false;

export function ensureAudio() {
  if (ctx) {
    // A context made before the first gesture starts suspended; resume it
    // now that the player has interacted instead of staying silent.
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return;
  }
  if (started) return;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 320;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(low).connect(engineGain).connect(ctx.destination);
    engineOsc.start();

    // Wind: looped noise through a bandpass.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 500;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(band).connect(windGain).connect(ctx.destination);
    noise.start();
    started = true;
  } catch {
    started = false;
  }
}

/** Call every frame: hum follows throttle, wind follows airspeed. */
export function updateAudio(throttle, speed) {
  if (!started || !ctx) return;
  const t = ctx.currentTime;
  engineOsc.frequency.setTargetAtTime(48 + throttle * 55 + speed * 0.25, t, 0.1);
  engineGain.gain.setTargetAtTime(0.02 + throttle * 0.05, t, 0.1);
  windGain.gain.setTargetAtTime(Math.min(0.09, speed * 0.0012), t, 0.2);
}

function blip(freq, dur, type, vol, when = 0) {
  if (!started || !ctx) return;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, ctx.currentTime + when);
  g.gain.linearRampToValueAtTime(vol, ctx.currentTime + when + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + when + dur);
  o.connect(g).connect(ctx.destination);
  o.start(ctx.currentTime + when);
  o.stop(ctx.currentTime + when + dur + 0.05);
}

export function playThump(hard) {
  blip(hard ? 70 : 95, 0.25, 'sine', hard ? 0.35 : 0.2);
}

export function playChime() {
  blip(660, 0.5, 'sine', 0.18);
  blip(880, 0.6, 'sine', 0.15, 0.12);
  blip(1320, 0.7, 'sine', 0.1, 0.24);
}

export function playStallWarning() {
  blip(220, 0.18, 'square', 0.06);
}
