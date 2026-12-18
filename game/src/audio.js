// TIDEBOUND sound: tiny WebAudio bleeps, waves and chimes synthesised live.
// No audio files, no network — every sound is an oscillator envelope shaped
// to feel like water, wood and brass on the flooded court table.

let audioContext = null;
let muted = false;

function ensureContext() {
  if (!audioContext) {
    const Factory = window.AudioContext || window.webkitAudioContext;
    if (Factory) audioContext = new Factory();
  }
  if (audioContext && audioContext.state === "suspended") audioContext.resume().catch(() => {});
  return audioContext;
}

// One shaped tone: frequency glide, gain envelope, optional second harmonic.
function tone({ from, to = from, seconds = 0.18, type = "sine", gain = 0.12, delay = 0 }) {
  if (muted) return;
  const ctx = ensureContext();
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), start + seconds);
  amp.gain.setValueAtTime(0, start);
  amp.gain.linearRampToValueAtTime(gain, start + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  osc.connect(amp).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + seconds + 0.05);
}

// Filtered noise wash for splashes and the tide turning.
function splash(seconds = 0.5, gain = 0.08, delay = 0) {
  if (muted) return;
  const ctx = ensureContext();
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(1400, start);
  filter.frequency.exponentialRampToValueAtTime(300, start + seconds);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(gain, start);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  source.connect(filter).connect(amp).connect(ctx.destination);
  source.start(start);
}

export const sounds = {
  select() { tone({ from: 660, to: 880, seconds: 0.09, type: "triangle", gain: 0.07 }); },
  play() { splash(0.25, 0.06); tone({ from: 220, to: 330, seconds: 0.14, type: "triangle", gain: 0.1 }); },
  recall() { tone({ from: 440, to: 300, seconds: 0.12, type: "triangle", gain: 0.07 }); },
  clash() { tone({ from: 140, to: 60, seconds: 0.3, type: "square", gain: 0.08 }); splash(0.4, 0.1, 0.02); },
  hurt() { tone({ from: 300, to: 120, seconds: 0.35, type: "sawtooth", gain: 0.07 }); },
  combo() { [523, 659, 784, 1047].forEach((f, i) => tone({ from: f, seconds: 0.22, type: "triangle", gain: 0.1, delay: i * 0.09 })); },
  tide() { splash(0.9, 0.12); tone({ from: 196, to: 392, seconds: 0.8, type: "sine", gain: 0.08 }); },
  win() { [392, 523, 659, 784, 1047].forEach((f, i) => tone({ from: f, seconds: 0.4, type: "triangle", gain: 0.11, delay: i * 0.14 })); splash(0.8, 0.05, 0.5); },
  loss() { [392, 330, 262, 196].forEach((f, i) => tone({ from: f, to: f * 0.94, seconds: 0.45, type: "sine", gain: 0.11, delay: i * 0.2 })); splash(1.2, 0.1, 0.3); },
  denied() { tone({ from: 180, to: 150, seconds: 0.14, type: "square", gain: 0.05 }); },
};

export function toggleMute() {
  muted = !muted;
  return muted;
}

export function isMuted() {
  return muted;
}
