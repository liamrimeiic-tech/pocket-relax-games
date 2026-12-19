(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else if (typeof define === 'function' && define.amd) define([], () => factory(root));
  else root.PipetteAudio = factory(root);
}(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const SCALE = [523.25, 587.33, 659.25, 783.99, 880];

  function create(enabled = true) {
    let context;
    let output;
    let compressor;
    let noise;
    let active = enabled;

    function unlock() {
      const AudioContext = root.AudioContext || root.webkitAudioContext;
      if (!active || !AudioContext) return;
      try {
        if (!context || context.state === 'closed') {
          context = new AudioContext();
          compressor = context.createDynamicsCompressor();
          compressor.threshold.value = -20;
          compressor.knee.value = 16;
          compressor.ratio.value = 5;
          compressor.attack.value = .004;
          compressor.release.value = .18;
          output = context.createGain();
          output.gain.value = .65;
          compressor.connect(output).connect(context.destination);
          noise = context.createBuffer(1, Math.floor(context.sampleRate * .24), context.sampleRate);
          const samples = noise.getChannelData(0);
          for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
        }
      } catch {
        context = output = compressor = null;
        return;
      }
      // 部分设备要等抬手才允许播放。失败时沿用同一个上下文，下一次手势再试。
      if (context.state !== 'running') {
        try { Promise.resolve(context.resume()).catch(() => {}); } catch {}
      }
    }

    function setEnabled(value) {
      active = value;
      if (output) {
        try {
          output.gain.cancelScheduledValues(context.currentTime);
          output.gain.setTargetAtTime(value ? .65 : 0, context.currentTime, .008);
        } catch {
          context = output = compressor = null;
        }
      }
      if (value) unlock();
    }

    function envelope(node, at, duration, amplitude, attack = .005) {
      const gain = context.createGain();
      gain.gain.setValueAtTime(.0001, at);
      gain.gain.exponentialRampToValueAtTime(amplitude, at + attack);
      gain.gain.exponentialRampToValueAtTime(.0001, at + duration);
      node.connect(gain).connect(compressor);
      node.start(at);
      node.stop(at + duration + .01);
      node.onended = () => { node.disconnect(); gain.disconnect(); };
    }

    function tone(at, pitch, endPitch, duration, volume, type = 'sine') {
      const oscillator = context.createOscillator();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(pitch, at);
      oscillator.frequency.exponentialRampToValueAtTime(endPitch, at + duration);
      envelope(oscillator, at, duration, volume);
    }

    function texture(at, pitch, endPitch, duration, volume, q, attack) {
      const source = context.createBufferSource();
      source.buffer = noise;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = q;
      filter.frequency.setValueAtTime(pitch, at);
      filter.frequency.exponentialRampToValueAtTime(endPitch, at + duration);
      const gain = context.createGain();
      gain.gain.setValueAtTime(.0001, at);
      gain.gain.exponentialRampToValueAtTime(volume, at + attack);
      gain.gain.exponentialRampToValueAtTime(.0001, at + duration);
      source.connect(filter).connect(gain).connect(compressor);
      source.start(at);
      source.stop(at + duration);
      source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
    }

    function play(kind, index = 0, delay = 0) {
      if (!active || context?.state !== 'running' || !output) return;
      try { synthesize(kind, index, delay); } catch {
        // 音频设备中断时仍继续结算画板。
      }
    }

    function synthesize(kind, index, delay) {
      const at = context.currentTime + delay;
      if (kind === 'sip') {
        texture(at, 490, 2200, .19, .13, 4, .027);
        tone(at + .028, 380, 720, .11, .068);
      } else if (kind === 'tile') {
        const pitch = SCALE[index % SCALE.length] * 2 ** Math.min(2, Math.floor(index / SCALE.length));
        texture(at, 3800, 1650, .05, .078, .9, .002);
        tone(at, pitch, pitch * .985, .14, .105, 'triangle');
        tone(at + .002, pitch * 2.73, pitch * 2.66, .075, .032);
      } else if (kind === 'gold') {
        tone(at, 1318.51, 1310, .36, .13);
        tone(at + .019, 1975.53, 1970, .29, .075);
        tone(at + .037, 2637.02, 2630, .23, .045);
      } else if (kind === 'glaze') {
        const soft = index === 1;
        const notes = soft ? [1046.5, 1567.98] : [1046.5, 1318.51, 1567.98];
        notes.forEach((pitch, i) => {
          const strike = at + i * .019;
          tone(strike, pitch, pitch * .994, (soft ? .24 : .36) - i * .045, (soft ? .08 : .115) / (1 + i * .35));
          tone(strike, pitch * 2.71, pitch * 2.7, .082, soft ? .019 : .032);
        });
      } else if (kind === 'full') {
        tone(at, 600, 1050, .21, .15);
        tone(at + .075, 1318.51, 1304, .32, .13);
        tone(at + .12, 1567.98, 1555, .29, .088);
      }
    }

    return { unlock, setEnabled, play };
  }

  return { create };
}));
