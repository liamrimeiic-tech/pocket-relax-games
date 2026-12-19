(function (root) {
  'use strict';

  let context;
  let master;
  let waterNoise;
  let muted = false;

  function unlock() {
    if (muted) return;
    if (!context) {
      const AudioContext = root.AudioContext || root.webkitAudioContext;
      if (!AudioContext) return;
      try {
        context = new AudioContext();
        master = context.createGain();
        master.gain.value = 0.65;
        master.connect(context.destination);
        waterNoise = context.createBuffer(1, Math.ceil(context.sampleRate * 0.9), context.sampleRate);
        const samples = waterNoise.getChannelData(0);
        let previous = 0;
        for (let i = 0; i < samples.length; i++) {
          previous = previous * 0.72 + (Math.random() * 2 - 1) * 0.28;
          samples[i] = previous;
        }
      } catch {
        context = null;
        return;
      }
    }
    if (context.state === 'suspended') context.resume().catch(() => {});
  }

  function setMuted(value) {
    muted = value;
    if (master) master.gain.setTargetAtTime(value ? 0 : 0.65, context.currentTime, 0.015);
  }

  function tone(time, frequency, end, length, volume, type = 'sine') {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, time);
    oscillator.frequency.exponentialRampToValueAtTime(end, time + length);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + Math.min(0.013, length * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
    oscillator.connect(gain).connect(master);
    oscillator.start(time);
    oscillator.stop(time + length + 0.015);
  }

  function glass(time, pitch, volume) {
    tone(time, pitch, pitch * 0.993, 0.30, volume);
    tone(time, pitch * 2.01, pitch * 1.99, 0.17, volume * 0.28);
    tone(time, pitch * 2.76, pitch * 2.74, 0.11, volume * 0.13);
  }

  function lift() {
    if (!context || muted) return;
    glass(context.currentTime + 0.006, 1175, 0.11);
  }

  function pour(delay, duration, startingLevel, count) {
    if (!context || muted || !waterNoise) return;
    const time = context.currentTime + delay;
    const noise = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();
    noise.buffer = waterNoise;
    filter.type = 'bandpass';
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(520 + startingLevel * 140, time);
    filter.frequency.exponentialRampToValueAtTime(880 + (startingLevel + count) * 155, time + duration);
    envelope.gain.setValueAtTime(0.0001, time);
    envelope.gain.linearRampToValueAtTime(0.20, time + duration * 0.15);
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    noise.connect(filter).connect(envelope).connect(master);
    noise.start(time);
    noise.stop(time + duration + 0.01);

    const bubbles = Math.max(2, Math.round(duration * 16));
    for (let i = 0; i < bubbles; i++) {
      const fraction = i / bubbles;
      const pitch = 210 + (startingLevel + count * fraction) * 48 + (i % 3) * 31;
      tone(time + fraction * duration, pitch, pitch * 1.57, 0.061, 0.047);
    }
  }

  function seal() {
    if (!context || muted) return;
    const time = context.currentTime + 0.006;
    tone(time, 235, 83, 0.16, 0.21);
    tone(time + 0.012, 470, 177, 0.073, 0.053, 'triangle');
    glass(time + 0.065, 1568, 0.034);
  }

  function rewind() {
    if (!context || muted) return;
    const time = context.currentTime + 0.006;
    tone(time, 560, 355, 0.15, 0.075);
    tone(time + 0.095, 365, 262, 0.21, 0.035);
  }

  function win() {
    if (!context || muted) return;
    const time = context.currentTime + 0.02;
    [784, 987.77, 1174.66, 1568].forEach((pitch, index) => {
      glass(time + index * 0.075, pitch, 0.075);
    });
    tone(time + 0.16, 523.25, 523.25, 0.48, 0.047, 'triangle');
  }

  root.ColorPourAudio = { unlock, setMuted, lift, pour, seal, rewind, win };
})(window);
