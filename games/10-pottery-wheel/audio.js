(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PotteryAudio = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  function createAudio() {
    let context, master, wheel, slide, slideFilter;
    let enabled = false;
    let running = false;

    // 系统中断、设备占用或节点创建失败时，丢弃未完成的音路，下次手势再试。
    function safe(play) {
      return (...args) => {
        try {
          play(...args);
        } catch {
          const failed = context;
          context = master = wheel = slide = slideFilter = null;
          try { failed?.close()?.catch(() => {}); } catch { /* 音频设备已不可用。 */ }
        }
      };
    }

    function start() {
      const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AudioContext || context) return;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0;
      master.connect(context.destination);
      wheel = context.createGain();
      wheel.gain.value = 0;
      wheel.connect(master);
      for (const [frequency, volume] of [[49, 0.72], [98.5, 0.22], [147, 0.06]]) {
        const voice = context.createOscillator();
        const mix = context.createGain();
        voice.frequency.value = frequency;
        voice.type = 'sine';
        mix.gain.value = volume;
        voice.connect(mix).connect(wheel);
        voice.start();
      }
      const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      const source = context.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      slideFilter = context.createBiquadFilter();
      slideFilter.type = 'lowpass';
      slideFilter.frequency.value = 310;
      slide = context.createGain();
      slide.gain.value = 0;
      source.connect(slideFilter).connect(slide).connect(master);
      source.start();
    }

    function set(param, value, time = 0.08) {
      param.setTargetAtTime(value, context.currentTime, time);
    }

    function configure(on, spinning) {
      enabled = on;
      running = spinning;
      if (!context) return;
      set(master.gain, enabled ? 0.45 : 0);
      set(wheel.gain, running ? 0.069 : 0, 0.23);
      if (!enabled || !running) {
        slide.gain.cancelScheduledValues(context.currentTime);
        set(slide.gain, 0);
      }
    }

    function unlock() {
      if (!enabled || context?.state === 'running') return;
      if (context?.state === 'closed') context = null;
      start();
      // Safari 从后台回来也可能处于系统中断状态，须在用户手势内同步发起恢复。
      if (!context) return;
      if (context.state !== 'running') context.resume()?.catch(() => {});
      configure(enabled, running);
    }

    function movement(strength) {
      if (!enabled || !running || context?.state !== 'running') return;
      slide.gain.cancelScheduledValues(context.currentTime);
      set(slide.gain, Math.min(0.42, strength * 13), 0.03);
      set(slideFilter.frequency, 260 + Math.min(340, strength * 5500), 0.05);
      slide.gain.setTargetAtTime(0, context.currentTime + 0.09, 0.12);
    }

    function chime(frequencies, duration, volume) {
      // 中断期间不积压提示音，避免恢复后多次同时响起。
      if (!enabled || context?.state !== 'running') return;
      frequencies.forEach((frequency, i) => {
        const now = context.currentTime + i * 0.09;
        const voice = context.createOscillator();
        const envelope = context.createGain();
        voice.type = 'sine';
        voice.frequency.setValueAtTime(frequency, now);
        envelope.gain.setValueAtTime(0.0001, now);
        envelope.gain.exponentialRampToValueAtTime(volume, now + 0.06);
        envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        voice.connect(envelope).connect(master);
        voice.start(now);
        voice.stop(now + duration + 0.1);
      });
    }

    return { configure: safe(configure), unlock: safe(unlock), movement: safe(movement),
      pour: safe(() => chime([225, 190, 155], 0.43, 0.054)),
      fire: safe(() => chime([294, 440, 587], 0.77, 0.11)),
    };
  }

  return { createAudio };
});
