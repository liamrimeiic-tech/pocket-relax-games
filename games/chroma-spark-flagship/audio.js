(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else if (typeof define === 'function' && define.amd) define([], function () { return factory(root); });
  else root.SparkAudio = factory(root);
}(typeof globalThis === 'object' ? globalThis : this, function (root) {
  'use strict';

  const scale = [0, 2, 4, 7, 9];

  function create() {
    let context;
    let master;
    let noise;
    let muted = false;

    function wake() {
      if (muted) return;
      try {
        const Context = root.AudioContext || root.webkitAudioContext;
        if (!Context) return;
        if (!context || context.state === 'closed') {
          context = new Context();
          master = context.createGain();
          master.gain.value = 0.32;
          master.connect(context.destination);
          noise = context.createBuffer(1, Math.floor(context.sampleRate * 0.24), context.sampleRate);
          const data = noise.getChannelData(0);
          for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
        }
      } catch {
        try { context?.close()?.catch(() => {}); } catch {}
        context = master = noise = undefined;
        return;
      }
      try {
        if (context.state === 'suspended' || context.state === 'interrupted') {
          context.resume()?.catch(() => {});
        }
      } catch { /* 下一次用户手势再尝试唤醒。 */ }
    }

    function tone(degree, time, duration, volume, octave = 0, shape = 'sine') {
      const voice = context.createOscillator();
      const envelope = context.createGain();
      const semitone = scale[degree % scale.length] + 12 * (Math.floor(degree / scale.length) + octave);
      voice.type = shape;
      voice.frequency.value = 261.626 * 2 ** (semitone / 12);
      envelope.gain.setValueAtTime(0.001, time);
      envelope.gain.exponentialRampToValueAtTime(volume, time + 0.018);
      envelope.gain.exponentialRampToValueAtTime(0.001, time + duration);
      voice.connect(envelope).connect(master);
      voice.start(time);
      voice.stop(time + duration + 0.01);
    }

    function crack(time, volume) {
      const source = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const envelope = context.createGain();
      source.buffer = noise;
      filter.type = 'bandpass';
      filter.frequency.value = 700 + Math.random() * 2600;
      filter.Q.value = 0.74;
      envelope.gain.setValueAtTime(volume, time);
      envelope.gain.exponentialRampToValueAtTime(0.001, time + 0.10);
      source.connect(filter).connect(envelope).connect(master);
      source.start(time, Math.random() * 0.10);
      source.stop(time + 0.11);
    }

    function play(cue, weight = 0, speed = 1) {
      if (!context || muted || context.state !== 'running') return;
      try { schedule(cue, weight, speed); } catch { /* 音频设备中断时仍可继续点火。 */ }
    }

    function schedule(cue, weight, speed) {
      const now = context.currentTime + 0.015;
      if (cue === '燃烧') {
        for (let i = 0; i < Math.min(6, 2 + weight); i += 1) crack(now + i * 0.027 / speed, 0.15 - i * 0.011);
        tone(weight % 5, now, 0.28, 0.12);
      } else if (cue === '烛光') {
        const chord = weight === 2 ? [0, 3] : [0, 2, 3, 5];
        chord.forEach((note, i) => tone(note, now + i * 0.028 / speed, (0.25 + i * 0.038) / speed,
          weight === 2 ? 0.075 : 0.105, 1, i === 0 ? 'sine' : 'triangle'));
      } else if (cue === '通关') {
        [0, 2, 3, 5, 7].forEach((note, i) => tone(note, now + i * 0.06 / speed, 0.45 + i * 0.05, 0.13));
      } else {
        tone(cue === '显色' ? 6 : 2, now, 0.19, 0.09);
      }
    }

    function setMuted(value) {
      muted = Boolean(value);
      try {
        if (master) master.gain.setTargetAtTime(muted ? 0 : 0.32, context.currentTime, 0.025);
      } catch { /* 切换音频输出时，节点可能已经失效。 */ }
    }

    return { wake, play, setMuted };
  }

  return { create };
}));
