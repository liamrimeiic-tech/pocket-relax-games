/**
 * 高压洗砖去苔 —— Web Audio API 拟真水声与解压提示音效
 * 纯离线程序化合成，无任何外部音频文件；全链路 try/catch 静音兜底
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TileCleanAudio = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SPARKLE_NOTES = [1046.5, 1174.66, 1318.51, 1567.98, 1760.0, 2093.0];

  function createAudioEngine(options) {
    const opts = options || {};
    const hostWin = opts.windowRef || (typeof window !== 'undefined' ? window : null);

    let ctx = null;
    let masterGain = null;
    let noiseBuffer = null;

    // 持续喷水循环节点
    let spraySrc = null;
    let sprayFilter = null;
    let sprayHighpass = null;
    let sprayGain = null;
    let turboLfo = null;
    let turboLfoGain = null;
    let isSpraying = false;
    let currentNozzle = 'wide';

    let muted = Boolean(opts.muted);
    let broken = false;
    let lastSparkleAt = 0;
    let sparkleCursor = 0;

    function getAudioCtor() {
      if (opts.audioContextCtor) return opts.audioContextCtor;
      if (!hostWin) return null;
      return hostWin.AudioContext || hostWin.webkitAudioContext || null;
    }

    function createNoiseBuffer(audioCtx) {
      const length = Math.max(1, Math.floor((audioCtx.sampleRate || 44100) * 1.5));
      const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate || 44100);
      const data = buffer.getChannelData(0);
      // 轻度粉噪加白噪，水雾听感更细腻柔和不刺耳
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.08 * white) / 1.08;
        data[i] = white * 0.62 + lastOut * 1.35;
      }
      return buffer;
    }

    function ensureContext() {
      if (broken) return null;
      if (ctx) return ctx;
      const Ctor = getAudioCtor();
      if (!Ctor) return null;
      try {
        ctx = new Ctor();
        masterGain = ctx.createGain();
        masterGain.gain.value = muted ? 0 : 0.72;
        masterGain.connect(ctx.destination);
        noiseBuffer = createNoiseBuffer(ctx);
        return ctx;
      } catch (_err) {
        broken = true;
        ctx = null;
        masterGain = null;
        noiseBuffer = null;
        return null;
      }
    }

    function unlock() {
      try {
        const audioCtx = ensureContext();
        if (!audioCtx) return false;
        if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
          const maybePromise = audioCtx.resume();
          if (maybePromise && typeof maybePromise.catch === 'function') {
            maybePromise.catch(function () {});
          }
        }
        return true;
      } catch (_err) {
        return false;
      }
    }

    function setMuted(nextMuted) {
      muted = Boolean(nextMuted);
      try {
        if (masterGain && ctx) {
          const now = ctx.currentTime || 0;
          if (typeof masterGain.gain.setTargetAtTime === 'function') {
            masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, now, 0.03);
          } else {
            masterGain.gain.value = muted ? 0 : 0.72;
          }
        }
        if (muted) {
          stopSpray();
        }
      } catch (_err) {
        // 静音兜底：忽略音频状态异常
      }
      return muted;
    }

    function teardownSprayNodes() {
      try {
        if (spraySrc) {
          if (typeof spraySrc.stop === 'function') spraySrc.stop();
          if (typeof spraySrc.disconnect === 'function') spraySrc.disconnect();
        }
      } catch (_err) {}
      try {
        if (turboLfo) {
          if (typeof turboLfo.stop === 'function') turboLfo.stop();
          if (typeof turboLfo.disconnect === 'function') turboLfo.disconnect();
        }
      } catch (_err) {}
      try {
        if (turboLfoGain && typeof turboLfoGain.disconnect === 'function') turboLfoGain.disconnect();
        if (sprayFilter && typeof sprayFilter.disconnect === 'function') sprayFilter.disconnect();
        if (sprayHighpass && typeof sprayHighpass.disconnect === 'function') sprayHighpass.disconnect();
        if (sprayGain && typeof sprayGain.disconnect === 'function') sprayGain.disconnect();
      } catch (_err) {}
      spraySrc = null;
      sprayFilter = null;
      sprayHighpass = null;
      sprayGain = null;
      turboLfo = null;
      turboLfoGain = null;
      isSpraying = false;
    }

    function startSpray(nozzleId) {
      currentNozzle = nozzleId === 'turbo' ? 'turbo' : 'wide';
      if (muted) return false;
      const audioCtx = ensureContext();
      if (!audioCtx || !masterGain || !noiseBuffer) return false;

      try {
        if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
          const p = audioCtx.resume();
          if (p && typeof p.catch === 'function') p.catch(function () {});
        }
        if (!isSpraying) {
          const src = audioCtx.createBufferSource();
          src.buffer = noiseBuffer;
          src.loop = true;

          const hp = audioCtx.createBiquadFilter();
          hp.type = 'highpass';

          const bp = audioCtx.createBiquadFilter();
          bp.type = 'bandpass';

          const gain = audioCtx.createGain();
          gain.gain.value = 0.0001;

          // 旋喷专用 LFO 旋转冲击脉动
          const lfo = audioCtx.createOscillator();
          lfo.type = 'sine';
          lfo.frequency.value = 15;
          const lfoGain = audioCtx.createGain();
          lfoGain.gain.value = 0;

          lfo.connect(lfoGain);
          lfoGain.connect(bp.frequency);

          src.connect(hp);
          hp.connect(bp);
          bp.connect(gain);
          gain.connect(masterGain);

          src.start();
          lfo.start();

          spraySrc = src;
          sprayHighpass = hp;
          sprayFilter = bp;
          sprayGain = gain;
          turboLfo = lfo;
          turboLfoGain = lfoGain;
          isSpraying = true;
        }
        updateSpray(currentNozzle, 0.85, false);
        return true;
      } catch (_err) {
        teardownSprayNodes();
        return false;
      }
    }

    function updateSpray(nozzleId, intensity, mossHit) {
      currentNozzle = nozzleId === 'turbo' ? 'turbo' : 'wide';
      if (!isSpraying || !ctx || !sprayFilter || !sprayHighpass || !sprayGain) return;
      try {
        const now = ctx.currentTime || 0;
        const level = Math.max(0.15, Math.min(1.2, intensity === undefined ? 0.85 : intensity));
        if (currentNozzle === 'wide') {
          // 宽扇水雾：柔“沙——”
          sprayHighpass.frequency.setTargetAtTime(420, now, 0.04);
          sprayFilter.frequency.setTargetAtTime(mossHit ? 1580 : 1280, now, 0.04);
          sprayFilter.Q.setTargetAtTime(0.65, now, 0.04);
          if (turboLfoGain) turboLfoGain.gain.setTargetAtTime(22, now, 0.05);
          if (turboLfo) turboLfo.frequency.setTargetAtTime(4.5, now, 0.05);
          sprayGain.gain.setTargetAtTime(0.18 * level, now, 0.03);
        } else {
          // 强力旋喷：高压“滋嗤——”冲击旋转水声
          sprayHighpass.frequency.setTargetAtTime(860, now, 0.03);
          sprayFilter.frequency.setTargetAtTime(mossHit ? 2680 : 2180, now, 0.03);
          sprayFilter.Q.setTargetAtTime(1.85, now, 0.03);
          if (turboLfoGain) turboLfoGain.gain.setTargetAtTime(460, now, 0.04);
          if (turboLfo) turboLfo.frequency.setTargetAtTime(17.5, now, 0.04);
          sprayGain.gain.setTargetAtTime((mossHit ? 0.28 : 0.23) * level, now, 0.025);
        }
      } catch (_err) {
        teardownSprayNodes();
      }
    }

    function stopSpray() {
      if (!isSpraying) return;
      try {
        if (ctx && sprayGain) {
          const now = ctx.currentTime || 0;
          if (typeof sprayGain.gain.setTargetAtTime === 'function') {
            sprayGain.gain.setTargetAtTime(0.0001, now, 0.025);
          } else {
            sprayGain.gain.value = 0.0001;
          }
        }
      } catch (_err) {}
      teardownSprayNodes();
    }

    function playSparkle(progress) {
      if (muted) return false;
      const nowMs = Date.now();
      if (nowMs - lastSparkleAt < 95) return false;
      lastSparkleAt = nowMs;

      const audioCtx = ensureContext();
      if (!audioCtx || !masterGain) return false;
      try {
        const now = audioCtx.currentTime || 0;
        const osc = audioCtx.createOscillator();
        const overtone = audioCtx.createOscillator();
        const gain = audioCtx.createGain();

        const baseIdx = Math.min(SPARKLE_NOTES.length - 1, sparkleCursor % SPARKLE_NOTES.length);
        sparkleCursor++;
        const lift = progress ? progress * 0.08 : 0;
        const freq = SPARKLE_NOTES[baseIdx] * (1 + lift);

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(freq * 2, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.09, now + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

        osc.connect(gain);
        overtone.connect(gain);
        gain.connect(masterGain);

        osc.start(now);
        overtone.start(now);
        osc.stop(now + 0.28);
        overtone.stop(now + 0.28);
        return true;
      } catch (_err) {
        return false;
      }
    }

    function playFinishSweep() {
      if (muted) return false;
      const audioCtx = ensureContext();
      if (!audioCtx || !masterGain || !noiseBuffer) return false;
      try {
        const now = audioCtx.currentTime || 0;
        const src = audioCtx.createBufferSource();
        src.buffer = noiseBuffer;

        const filter = audioCtx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.setValueAtTime(0.9, now);
        filter.frequency.setValueAtTime(620, now);
        filter.frequency.exponentialRampToValueAtTime(2800, now + 0.45);
        filter.frequency.exponentialRampToValueAtTime(980, now + 0.95);

        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.28, now + 0.14);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.0);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(masterGain);

        src.start(now);
        src.stop(now + 1.04);
        return true;
      } catch (_err) {
        return false;
      }
    }

    function playCompleteChord() {
      if (muted) return false;
      const audioCtx = ensureContext();
      if (!audioCtx || !masterGain) return false;
      try {
        const now = audioCtx.currentTime || 0;
        // 温暖阳光大九和弦琶音
        const chord = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
        for (let i = 0; i < chord.length; i++) {
          const t = now + i * 0.065;
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = i % 2 === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(chord[i], t);

          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.exponentialRampToValueAtTime(0.11 - i * 0.009, t + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);

          osc.connect(gain);
          gain.connect(masterGain);
          osc.start(t);
          osc.stop(t + 1.0);
        }
        return true;
      } catch (_err) {
        return false;
      }
    }

    function playClick() {
      if (muted) return false;
      const audioCtx = ensureContext();
      if (!audioCtx || !masterGain) return false;
      try {
        const now = audioCtx.currentTime || 0;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(640, now);
        osc.frequency.exponentialRampToValueAtTime(920, now + 0.04);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.065, now + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(now);
        osc.stop(now + 0.085);
        return true;
      } catch (_err) {
        return false;
      }
    }

    function suspend() {
      stopSpray();
      try {
        if (ctx && ctx.state === 'running' && typeof ctx.suspend === 'function') {
          const p = ctx.suspend();
          if (p && typeof p.catch === 'function') p.catch(function () {});
        }
      } catch (_err) {}
    }

    function dispose() {
      stopSpray();
      try {
        if (ctx && typeof ctx.close === 'function') {
          const p = ctx.close();
          if (p && typeof p.catch === 'function') p.catch(function () {});
        }
      } catch (_err) {}
      ctx = null;
      masterGain = null;
      noiseBuffer = null;
    }

    return {
      unlock,
      setMuted,
      isMuted: function () { return muted; },
      isSpraying: function () { return isSpraying; },
      isBroken: function () { return broken; },
      startSpray,
      updateSpray,
      stopSpray,
      playSparkle,
      playFinishSweep,
      playCompleteChord,
      playClick,
      suspend,
      dispose
    };
  }

  return {
    createAudioEngine
  };
});
