(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FilmAudio = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  function create(enabled) {
    let context;
    let master;
    let rub;
    let band;
    let noise;
    let low;

    // 音频被系统中断或节点创建失败时，释放半初始化的音频图，下一次手势再试。
    function safe(action) {
      return (...args) => {
        try {
          action(...args);
        } catch {
          const failed = context;
          context = master = rub = band = noise = low = null;
          try {
            failed?.close?.()?.catch(() => {});
          } catch {
            // 浏览器已经回收音频上下文。
          }
        }
      };
    }

    const unlock = safe(() => {
      const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!enabled || !Audio) return;
      const fresh = !context || context.state === 'closed';
      if (fresh) context = new Audio();
      if (fresh || context.state === 'suspended' || context.state === 'interrupted') {
        // 保留手势调用栈。异步拒绝时继续静音，随后在抬指或下一次操作时重试。
        context.resume()?.catch(() => {});
      }
      if (fresh) {
        master = context.createGain();
        master.gain.value = 0.5;
        master.connect(context.destination);
        noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
        const samples = noise.getChannelData(0);
        let smooth = 0;
        for (let i = 0; i < samples.length; i++) {
          smooth = smooth * 0.68 + (Math.random() * 2 - 1) * 0.32;
          samples[i] = smooth;
        }
        const source = context.createBufferSource();
        source.buffer = noise;
        source.loop = true;
        band = context.createBiquadFilter();
        band.type = 'bandpass';
        band.frequency.value = 280;
        band.Q.value = 0.75;
        rub = context.createGain();
        rub.gain.value = 0;
        source.connect(band).connect(rub).connect(master);
        source.start();
        low = context.createOscillator();
        low.type = 'sine';
        low.frequency.value = 47;
        const level = context.createGain();
        level.gain.value = 0.056;
        low.connect(level).connect(rub);
        low.start();
      }
    });

    function setEnabled(value) {
      enabled = value;
      if (enabled) unlock();
      else friction(0);
      if (master) master.gain.setTargetAtTime(enabled ? 0.5 : 0, context.currentTime, 0.018);
    }

    function friction(speed, mode) {
      if (!rub) return;
      const now = context.currentTime;
      const strength = enabled ? Math.min(speed / 850, 1) : 0;
      const warm = mode === 'heat';
      rub.gain.setTargetAtTime(strength * (warm ? 0.078 : 0.39), now, 0.039);
      band.frequency.setTargetAtTime((warm ? 590 : 195) + strength * 560, now, 0.05);
      low.frequency.setTargetAtTime(42 + strength * 38, now, 0.05);
    }

    function tone(start, end, length, volume, offset = 0, type = 'sine') {
      const osc = context.createOscillator();
      const envelope = context.createGain();
      const now = context.currentTime + offset;
      osc.type = type;
      osc.frequency.setValueAtTime(start, now);
      osc.frequency.exponentialRampToValueAtTime(end, now + length);
      envelope.gain.setValueAtTime(0.001, now);
      envelope.gain.exponentialRampToValueAtTime(volume, now + 0.012);
      envelope.gain.exponentialRampToValueAtTime(0.001, now + length);
      osc.connect(envelope).connect(master);
      osc.start(now);
      osc.stop(now + length + 0.01);
    }

    function click(volume) {
      const source = context.createBufferSource();
      source.buffer = noise;
      const filter = context.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 1250;
      const envelope = context.createGain();
      const now = context.currentTime;
      envelope.gain.setValueAtTime(volume, now);
      envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      source.connect(filter).connect(envelope).connect(master);
      source.start(now, Math.random());
      source.stop(now + 0.08);
    }

    function play(type, radius = 12) {
      if (!enabled || !context || context.state !== 'running') return;
      const pitch = 1.25 - Math.min(radius, 50) / 120;
      if (type === 'merge') {
        tone(174 * pitch, 92 * pitch, 0.17, 0.26);
        tone(385 * pitch, 169 * pitch, 0.13, 0.13, 0.019, 'triangle');
      } else if (type === 'pop') {
        click(0.31);
        tone(560 * pitch, 95 * pitch, 0.14, 0.32);
      } else if (type === 'heat') {
        click(0.12);
        tone(660, 460, 0.16, 0.11);
      } else if (type === 'complete') {
        [523.25, 659.25, 783.99, 1046.5].forEach((note, index) => {
          tone(note, note * 0.999, 0.56, 0.13, index * 0.084);
          tone(note * 2.01, note * 2, 0.27, 0.034, index * 0.084);
        });
      }
    }

    return { unlock, setEnabled: safe(setEnabled), friction: safe(friction), play: safe(play) };
  }

  return { create };
});
