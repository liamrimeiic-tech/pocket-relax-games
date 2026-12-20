/* 茶筅点茶打沫 — 纯离线 Web Audio 拟真音效合成器（完整异常兜底） */
(function (root) {
  'use strict';

  function createAudioEngine() {
    var ctx = null;
    var noiseBuffer = null;
    var masterGain = null;
    var pourSource = null;
    var pourFilter = null;
    var pourGain = null;
    var pourBubbleTimer = 0;
    var muted = false;
    var broken = false;
    var lastSiftAt = 0;
    var lastWhiskAt = 0;
    var lastGatherAt = 0;

    function getAudioCtor() {
      if (typeof window === 'undefined') return null;
      return window.AudioContext || window.webkitAudioContext || null;
    }

    function ensureNoiseBuffer(audioCtx) {
      if (noiseBuffer) return noiseBuffer;
      var length = Math.max(1, Math.floor(audioCtx.sampleRate * 1.5));
      var buf = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
      var data = buf.getChannelData(0);
      var last = 0;
      /* 柔和粉红化白噪声，避免高频刺耳 */
      for (var i = 0; i < length; i++) {
        var white = Math.random() * 2 - 1;
        last = (last + 0.06 * white) / 1.06;
        data[i] = last * 2.4 + white * 0.25;
      }
      noiseBuffer = buf;
      return buf;
    }

    function unlock() {
      if (broken) return false;
      try {
        if (!ctx) {
          var Ctor = getAudioCtor();
          if (!Ctor) return false;
          ctx = new Ctor();
          masterGain = ctx.createGain();
          masterGain.gain.value = muted ? 0 : 0.72;
          masterGain.connect(ctx.destination);
          ensureNoiseBuffer(ctx);
        }
        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
          var res = ctx.resume();
          if (res && typeof res.catch === 'function') {
            res.catch(function () {});
          }
        }
        return true;
      } catch (_err) {
        broken = true;
        ctx = null;
        return false;
      }
    }

    function setMuted(nextMuted) {
      muted = Boolean(nextMuted);
      try {
        if (masterGain && ctx) {
          masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, ctx.currentTime, 0.03);
        }
        if (muted) {
          stopPour();
        }
      } catch (_err) {
        /* 静音切换失败时静默忽略 */
      }
    }

    function isMuted() {
      return muted;
    }

    function nowMs() {
      return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    }

    /* 茶筛“沙沙”细落茶粉声 */
    function playSift(intensity) {
      if (muted || broken) return;
      var tNow = nowMs();
      if (tNow - lastSiftAt < 65) return;
      lastSiftAt = tNow;
      if (!ctx && !unlock()) return;
      try {
        if (!ctx || !masterGain || ctx.state === 'suspended') return;
        var t = ctx.currentTime;
        var src = ctx.createBufferSource();
        src.buffer = ensureNoiseBuffer(ctx);

        var filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(3400 + Math.random() * 900, t);
        filter.Q.value = 1.6;

        var g = ctx.createGain();
        var vol = Math.min(0.11, 0.04 + (Number(intensity) || 0.8) * 0.045);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(vol, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);

        src.connect(filter);
        filter.connect(g);
        g.connect(masterGain);
        src.start(t, Math.random() * 0.9, 0.11);
      } catch (_err) {
        /* 忽略音频瞬态异常 */
      }
    }

    function playBloop(levelNorm) {
      if (!ctx || !masterGain || muted || broken) return;
      try {
        var t = ctx.currentTime;
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        var baseFreq = 260 + (Number(levelNorm) || 0) * 290 + Math.random() * 75;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq * 0.78, t);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.18, t + 0.055);

        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.042, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);

        osc.connect(g);
        g.connect(masterGain);
        osc.start(t);
        osc.stop(t + 0.095);
      } catch (_err) {
        /* 忽略 */
      }
    }

    /* 停止注汤连续音 */
    function stopPour() {
      try {
        if (pourGain && ctx) {
          pourGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
        }
        if (pourSource) {
          var s = pourSource;
          pourSource = null;
          setTimeout(function () {
            try { s.stop(); } catch (_e) {}
            try { s.disconnect(); } catch (_e) {}
          }, 120);
        }
        pourFilter = null;
        pourGain = null;
      } catch (_err) {
        pourSource = null;
        pourFilter = null;
        pourGain = null;
      }
    }

    /* 陶壶注汤连续温润“咕嘟”声，随水位缓缓升调 */
    function updatePour(active, levelNorm, dt) {
      if (!active || muted || broken) {
        stopPour();
        return;
      }
      if (!ctx && !unlock()) return;
      try {
        if (!ctx || !masterGain || ctx.state === 'suspended') return;
        var norm = Math.max(0, Math.min(1, Number(levelNorm) || 0));
        if (!pourSource) {
          pourSource = ctx.createBufferSource();
          pourSource.buffer = ensureNoiseBuffer(ctx);
          pourSource.loop = true;

          pourFilter = ctx.createBiquadFilter();
          pourFilter.type = 'bandpass';
          pourFilter.frequency.value = 520 + norm * 620;
          pourFilter.Q.value = 2.2;

          pourGain = ctx.createGain();
          pourGain.gain.value = 0.0001;

          pourSource.connect(pourFilter);
          pourFilter.connect(pourGain);
          pourGain.connect(masterGain);
          pourSource.start();
        }
        pourFilter.frequency.setTargetAtTime(480 + norm * 780, ctx.currentTime, 0.08);
        pourGain.gain.setTargetAtTime(0.11, ctx.currentTime, 0.06);

        pourBubbleTimer += Number(dt) || 0.016;
        if (pourBubbleTimer >= 0.14 + Math.random() * 0.08) {
          pourBubbleTimer = 0;
          playBloop(norm);
        }
      } catch (_err) {
        stopPour();
      }
    }

    /* 竹茶筅击拂“刷刷——嚓嚓”动态滤波声 */
    function playWhiskStroke(speed, fineness, isWBurst) {
      if (muted || broken) return;
      var tNow = nowMs();
      if (!isWBurst && tNow - lastWhiskAt < 58) return;
      lastWhiskAt = tNow;
      if (!ctx && !unlock()) return;
      try {
        if (!ctx || !masterGain || ctx.state === 'suspended') return;
        var t = ctx.currentTime;
        var f = Math.max(0, Math.min(1, Number(fineness) || 0));
        var s = Math.max(0.2, Math.min(3.5, Number(speed) || 1));

        var src = ctx.createBufferSource();
        src.buffer = ensureNoiseBuffer(ctx);

        var filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        /* 初期湿润低频“刷刷”，细腻乳沫期转清脆高频“嚓嚓” */
        var freq = 950 + f * 2450 + Math.min(900, s * 220) + (isWBurst ? 420 : 0);
        filter.frequency.setValueAtTime(freq * 0.85, t);
        filter.frequency.exponentialRampToValueAtTime(freq * 1.15, t + 0.06);
        filter.Q.value = 1.8 + f * 2.4;

        var g = ctx.createGain();
        var vol = Math.min(0.18, (0.045 + s * 0.028) * (isWBurst ? 1.3 : 1));
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(vol, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + (isWBurst ? 0.095 : 0.075));

        src.connect(filter);
        filter.connect(g);
        g.connect(masterGain);
        src.start(t, Math.random() * 0.8, 0.11);

        if (isWBurst) {
          /* 折返处轻添一记竹筅清脆轻弹 */
          var tick = ctx.createOscillator();
          var tg = ctx.createGain();
          tick.type = 'triangle';
          tick.frequency.setValueAtTime(780 + f * 520, t);
          tick.frequency.exponentialRampToValueAtTime(420 + f * 260, t + 0.04);
          tg.gain.setValueAtTime(0.035, t);
          tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
          tick.connect(tg);
          tg.connect(masterGain);
          tick.start(t);
          tick.stop(t + 0.05);
        }
      } catch (_err) {
        /* 忽略 */
      }
    }

    /* 工序就绪轻鸣 */
    function playStageReady() {
      if (muted || broken) return;
      if (!ctx && !unlock()) return;
      try {
        if (!ctx || !masterGain || ctx.state === 'suspended') return;
        var t = ctx.currentTime;
        var notes = [587.33, 880.0]; /* D5 - A5 温润五声 */
        for (var i = 0; i < notes.length; i++) {
          var osc = ctx.createOscillator();
          var g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(notes[i], t + i * 0.08);
          g.gain.setValueAtTime(0.0001, t + i * 0.08);
          g.gain.linearRampToValueAtTime(0.08, t + i * 0.08 + 0.018);
          g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.08 + 0.65);
          osc.connect(g);
          g.connect(masterGain);
          osc.start(t + i * 0.08);
          osc.stop(t + i * 0.08 + 0.7);
        }
      } catch (_err) {
        /* 忽略 */
      }
    }

    /* 收筅聚丘水滴轻音 */
    function playGatherTick(progress) {
      if (muted || broken) return;
      var tNow = nowMs();
      if (tNow - lastGatherAt < 180) return;
      lastGatherAt = tNow;
      if (!ctx && !unlock()) return;
      try {
        if (!ctx || !masterGain || ctx.state === 'suspended') return;
        var t = ctx.currentTime;
        var p = Math.max(0, Math.min(1, Number(progress) || 0));
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440 + p * 300, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.032, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        osc.connect(g);
        g.connect(masterGain);
        osc.start(t);
        osc.stop(t + 0.24);
      } catch (_err) {
        /* 忽略 */
      }
    }

    /* 奉茶收官：温润钵鸣和弦 */
    function playServeChord(stars) {
      if (muted || broken) return;
      if (!ctx && !unlock()) return;
      try {
        if (!ctx || !masterGain || ctx.state === 'suspended') return;
        var t = ctx.currentTime;
        var count = Number(stars) >= 3 ? 4 : (Number(stars) >= 2 ? 3 : 2);
        var freqs = [293.66, 440.0, 587.33, 739.99]; /* D4 - A4 - D5 - F#5 */
        for (var i = 0; i < count; i++) {
          var osc = ctx.createOscillator();
          var over = ctx.createOscillator();
          var g = ctx.createGain();
          var delay = i * 0.09;
          osc.type = 'sine';
          over.type = 'sine';
          osc.frequency.setValueAtTime(freqs[i], t + delay);
          over.frequency.setValueAtTime(freqs[i] * 2.003, t + delay);

          g.gain.setValueAtTime(0.0001, t + delay);
          g.gain.linearRampToValueAtTime(0.095 / (1 + i * 0.22), t + delay + 0.04);
          g.gain.exponentialRampToValueAtTime(0.0001, t + delay + 2.1);

          var og = ctx.createGain();
          og.gain.value = 0.2;

          osc.connect(g);
          over.connect(og);
          og.connect(g);
          g.connect(masterGain);

          osc.start(t + delay);
          over.start(t + delay);
          osc.stop(t + delay + 2.2);
          over.stop(t + delay + 2.2);
        }
      } catch (_err) {
        /* 忽略 */
      }
    }

    function playUiTap() {
      if (muted || broken) return;
      if (!ctx && !unlock()) return;
      try {
        if (!ctx || !masterGain || ctx.state === 'suspended') return;
        var t = ctx.currentTime;
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, t);
        osc.frequency.exponentialRampToValueAtTime(280, t + 0.035);
        g.gain.setValueAtTime(0.045, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
        osc.connect(g);
        g.connect(masterGain);
        osc.start(t);
        osc.stop(t + 0.05);
      } catch (_err) {
        /* 忽略 */
      }
    }

    function pause() {
      stopPour();
      try {
        if (ctx && ctx.state === 'running' && typeof ctx.suspend === 'function') {
          var p = ctx.suspend();
          if (p && typeof p.catch === 'function') {
            p.catch(function () {});
          }
        }
      } catch (_err) {
        /* 忽略 */
      }
    }

    return {
      unlock: unlock,
      setMuted: setMuted,
      isMuted: isMuted,
      playSift: playSift,
      updatePour: updatePour,
      stopPour: stopPour,
      playWhiskStroke: playWhiskStroke,
      playStageReady: playStageReady,
      playGatherTick: playGatherTick,
      playServeChord: playServeChord,
      playUiTap: playUiTap,
      pause: pause
    };
  }

  root.MatchaWhiskAudio = {
    createAudioEngine: createAudioEngine
  };
})(typeof self !== 'undefined' ? self : this);
