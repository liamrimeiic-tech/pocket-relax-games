(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.MagnetAudio = factory(root);
})(typeof globalThis === 'object' ? globalThis : this, function (root) {
  'use strict';

  const notes = [261.63, 293.66, 329.63, 392, 440];

  function create(initiallyMuted = false) {
    let muted = initiallyMuted;
    let ctx, master, input, noise;
    let paused = false;
    let failed = false;

    function activate() {
      if (muted || failed) return;
      try {
        if (!ctx) initialize();
        if (!ctx) return;
        if (paused) {
          master.gain.setTargetAtTime(0.64, ctx.currentTime, 0.015);
          paused = false;
        }
        if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
          // 某些手机要到抬手时才允许恢复，失败后下次手势再试。
          Promise.resolve(ctx.resume()).catch(() => {});
        }
      } catch {
        if (!master || !noise) failed = true;
      }
    }

    function initialize() {
      const AudioContext = root.AudioContext || root.webkitAudioContext;
      if (!AudioContext) return;
      ctx = new AudioContext();
      input = ctx.createDynamicsCompressor();
      input.threshold.value = -18;
      input.knee.value = 14;
      input.ratio.value = 7;
      input.attack.value = 0.003;
      input.release.value = 0.12;
      master = ctx.createGain();
      master.gain.value = 0.64;
      input.connect(master).connect(ctx.destination);

      noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.28), ctx.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }

    function pause() {
      paused = true;
      if (master) {
        try { master.gain.setTargetAtTime(0, ctx.currentTime, 0.01); } catch { failed = true; }
      }
    }

    function setMuted(value) {
      muted = value;
      if (muted) pause();
    }

    function envelope(source, time, duration, volume) {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(volume, time + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
      source.connect(gain).connect(input);
    }

    function tone(time, type, start, end, duration, volume, cutoff) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(start, time);
      osc.frequency.exponentialRampToValueAtTime(end, time + duration);
      if (cutoff) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.value = 2.4;
        filter.frequency.setValueAtTime(cutoff, time);
        filter.frequency.exponentialRampToValueAtTime(cutoff * 1.7, time + duration);
        osc.connect(filter);
        envelope(filter, time, duration, volume);
      } else envelope(osc, time, duration, volume);
      osc.start(time);
      osc.stop(time + duration);
    }

    function burst(time, frequency, duration, volume) {
      const source = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      source.buffer = noise;
      filter.type = 'bandpass';
      filter.frequency.value = frequency;
      filter.Q.value = 1.1;
      source.connect(filter);
      envelope(filter, time, duration, volume);
      source.start(time);
      source.stop(time + duration);
    }

    function play(event, value = 0) {
      if (muted || paused || failed || ctx?.state !== 'running') return;
      try { synthesize(event, value); } catch { failed = true; }
    }

    function synthesize(event, value) {
      const t = ctx.currentTime + 0.004;
      switch (event) {
        case 'charge':
          for (let i = 0; i < 3; i++) {
            const beat = Math.max(0.017, value / 3);
            tone(t + i * beat, 'sawtooth', 37 + i * 7, 54 + i * 11, beat, 0.15, 140 + i * 42);
          }
          break;
        case 'hit': {
          const note = notes[value % notes.length];
          burst(t, 2200, 0.025, 0.3);
          burst(t + 0.016, 4300, 0.035, 0.16);
          tone(t + 0.008, 'triangle', note * 2, note * 1.96, 0.10, 0.16);
          break;
        }
        case 'resonance':
          if (!value) burst(t, 3600, 0.065, 0.20);
          [0, 2, 3].forEach((note, i) => {
            const frequency = notes[note] * 2;
            const start = t + i * 0.008;
            tone(start, value ? 'sine' : 'triangle', frequency, frequency, value ? 0.13 : 0.26, value ? 0.075 : 0.14);
            if (!value) tone(start, 'sine', frequency * 2.76, frequency * 2.72, 0.12, 0.055);
          });
          break;
        case 'seat':
          burst(t, 850, 0.046, 0.19);
          tone(t, 'triangle', 145, 72, 0.10, 0.24);
          break;
        case 'release':
        case 'reveal':
        case 'unlock':
        case 'win': {
          const chime = { release: [0, 3], reveal: [1, 4], unlock: [0, 2, 4], win: [0, 1, 2, 3, 4] }[event];
          chime.forEach((note, i) => tone(t + i * 0.055, 'triangle', notes[note] * 2, notes[note] * 2, 0.19, 0.13));
          break;
        }
        case 'blocked':
          tone(t, 'square', 142, 116, 0.13, 0.19, 235);
          tone(t + 0.14, 'square', 100, 59, 0.22, 0.18, 190);
          break;
        case 'storm':
          burst(t, 530, 0.26, 0.36);
          tone(t, 'sawtooth', 89, 44, 0.22, 0.24, 350);
          break;
        case 'clear':
          tone(t, 'sine', 690, 158, 0.23, 0.23);
          burst(t, 3000, 0.115, 0.16);
          break;
        case 'shuffle':
          [1200, 2400, 1700].forEach((frequency, i) => burst(t + i * 0.037, frequency, 0.056, 0.23));
          break;
      }
    }

    return { activate, setMuted, pause, play };
  }

  return { create };
});
