// Synthesised rink audio: granite rumble, broom swish, collision clacks and
// a small crowd. Everything is WebAudio oscillators and filtered noise —
// no audio files, nothing loaded.

let ctx = null;
let master = null;
let rumbleGain = null;
let sweepGain = null;
let muted = false;

function noiseBuffer(seconds) {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    last = last * 0.72 + white * 0.28; // brown-ish, like ice under granite
    data[i] = last * 2.4;
  }
  return buffer;
}

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.9;
  master.connect(ctx.destination);

  // Rolling rumble loop, gain follows the thrown stone's speed.
  const rumble = ctx.createBufferSource();
  rumble.buffer = noiseBuffer(2.5);
  rumble.loop = true;
  const rumbleFilter = ctx.createBiquadFilter();
  rumbleFilter.type = 'lowpass';
  rumbleFilter.frequency.value = 320;
  rumbleGain = ctx.createGain();
  rumbleGain.gain.value = 0;
  rumble.connect(rumbleFilter).connect(rumbleGain).connect(master);
  rumble.start();

  // Broom swish loop, gain follows sweeping.
  const sweep = ctx.createBufferSource();
  sweep.buffer = noiseBuffer(1.4);
  sweep.loop = true;
  sweep.playbackRate.value = 1.7;
  const sweepFilter = ctx.createBiquadFilter();
  sweepFilter.type = 'bandpass';
  sweepFilter.frequency.value = 2400;
  sweepFilter.Q.value = 0.8;
  sweepGain = ctx.createGain();
  sweepGain.gain.value = 0;
  sweep.connect(sweepFilter).connect(sweepGain).connect(master);
  sweep.start();
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.9;
  return muted;
}

export function isMuted() { return muted; }

// Called every frame while a stone slides.
export function slideAudio(speed, sweeping) {
  if (!ctx) return;
  const t = ctx.currentTime;
  rumbleGain.gain.setTargetAtTime(Math.min(0.34, speed * 0.11), t, 0.08);
  sweepGain.gain.setTargetAtTime(sweeping ? 0.16 : 0, t, 0.05);
}

export function clack(power) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(1900 + Math.random() * 500, t);
  osc.frequency.exponentialRampToValueAtTime(620, t + 0.07);
  const gain = ctx.createGain();
  const peak = Math.min(0.5, 0.12 + power * 0.22);
  gain.gain.setValueAtTime(peak, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
  osc.connect(gain).connect(master);
  osc.start(t);
  osc.stop(t + 0.16);
}

export function releaseWhoosh() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(0.5);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.4;
  filter.frequency.setValueAtTime(500, t);
  filter.frequency.exponentialRampToValueAtTime(1800, t + 0.28);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.001, t);
  gain.gain.exponentialRampToValueAtTime(0.14, t + 0.1);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
  src.connect(filter).connect(gain).connect(master);
  src.start(t);
}

function tone(freq, at, dur, peak, type = 'triangle') {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.001, at + dur);
  osc.connect(gain).connect(master);
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

export function scoreChime(points) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  for (let i = 0; i < Math.min(4, 1 + points); i++) tone(notes[i], t + i * 0.13, 0.55, 0.16);
  crowdSwell(0.5 + points * 0.15);
}

export function crowdSwell(strength = 0.6) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(2.2);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 900;
  filter.Q.value = 0.5;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.001, t);
  gain.gain.exponentialRampToValueAtTime(0.11 * strength, t + 0.35);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 2.0);
  src.connect(filter).connect(gain).connect(master);
  src.start(t);
}

export function uiClick() {
  if (!ctx) return;
  tone(880, ctx.currentTime, 0.09, 0.07, 'sine');
}
