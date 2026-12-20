(function (root) {
  'use strict';

  /**
   * 纯 Web Audio 拟真折纸与玻璃星愿瓶音效器
   * - 全部调用包在 try/catch 内，在不支持音频或权限受限环境静默兜底
   * - 首次用户触控后再惰性创建并 resume() AudioContext
   */
  function createAudioController() {
    var ctx = null;
    var noiseBuffer = null;
    var muted = false;
    var lastClinkTime = 0;

    function getAudioCtor() {
      if (typeof window === 'undefined') {
        return null;
      }
      return window.AudioContext || window.webkitAudioContext || null;
    }

    function ensureContext() {
      if (muted) {
        return null;
      }
      try {
        if (!ctx) {
          var Ctor = getAudioCtor();
          if (!Ctor) {
            return null;
          }
          ctx = new Ctor();
        }
        if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
          var p = ctx.resume();
          if (p && typeof p.catch === 'function') {
            p.catch(function () {});
          }
        }
        return ctx;
      } catch (_err) {
        return null;
      }
    }

    function getNoiseBuffer(ac) {
      if (noiseBuffer && noiseBuffer.sampleRate === ac.sampleRate) {
        return noiseBuffer;
      }
      var len = Math.floor(ac.sampleRate * 0.35);
      var buf = ac.createBuffer(1, len, ac.sampleRate);
      var data = buf.getChannelData(0);
      var last = 0;
      for (var i = 0; i < len; i += 1) {
        var white = Math.random() * 2 - 1;
        last = (last + 0.38 * white) / 1.38;
        data[i] = white * 0.65 + last * 0.35;
      }
      noiseBuffer = buf;
      return buf;
    }

    function playFilteredNoise(freqStart, freqEnd, q, duration, gainPeak, delay) {
      try {
        var ac = ensureContext();
        if (!ac || ac.state === 'closed') {
          return;
        }
        var t0 = ac.currentTime + (delay || 0);
        var src = ac.createBufferSource();
        src.buffer = getNoiseBuffer(ac);

        var filter = ac.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(freqStart, t0);
        filter.frequency.exponentialRampToValueAtTime(Math.max(120, freqEnd), t0 + duration);
        filter.Q.value = q;

        var gain = ac.createGain();
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.014, duration * 0.25));
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(ac.destination);
        src.start(t0);
        src.stop(t0 + duration + 0.02);
      } catch (_err) {
        // 静音兜底
      }
    }

    function playTone(type, freqStart, freqEnd, duration, gainPeak, delay) {
      try {
        var ac = ensureContext();
        if (!ac || ac.state === 'closed') {
          return;
        }
        var t0 = ac.currentTime + (delay || 0);
        var osc = ac.createOscillator();
        osc.type = type;
        osc.frequency.setValueAtTime(freqStart, t0);
        if (freqEnd !== freqStart) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);
        }
        var gain = ac.createGain();
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.012, duration * 0.22));
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(t0);
        osc.stop(t0 + duration + 0.02);
      } catch (_err) {
        // 静音兜底
      }
    }

    function unlock() {
      try {
        ensureContext();
      } catch (_err) {
        // 静音兜底
      }
    }

    function setMuted(nextMuted) {
      muted = Boolean(nextMuted);
    }

    function isMuted() {
      return muted;
    }

    // 五角打结轻拉纸条声
    function playKnotPull(progress) {
      var p = typeof progress === 'number' ? progress : 0.5;
      playFilteredNoise(1100 + p * 600, 1900 + p * 900, 1.8, 0.09, 0.08, 0);
    }

    // 顺边缠折脆响“沙咔”
    function playPaperFold(stepIndex) {
      var boost = (stepIndex || 0) * 140;
      playFilteredNoise(1500 + boost, 2900 + boost, 1.6, 0.065, 0.14, 0);
      playFilteredNoise(2800 + boost, 1650 + boost, 2.4, 0.08, 0.11, 0.036);
      playTone('triangle', 340 + (stepIndex || 0) * 35, 220 + (stepIndex || 0) * 20, 0.05, 0.025, 0.01);
    }

    // 撤回轻翻声
    function playUndo() {
      playFilteredNoise(2200, 1100, 1.9, 0.07, 0.09, 0);
    }

    // 指腹捏凹棱边微响
    function playPinchDent(pinchedCount) {
      var idx = pinchedCount || 1;
      playFilteredNoise(1400 + idx * 120, 2400 + idx * 140, 2.6, 0.055, 0.11, 0);
      playTone('sine', 290 + idx * 52, 410 + idx * 62, 0.07, 0.045, 0.008);
    }

    // 鼓起成星“啵噜”治愈气音
    function playStarPuff() {
      playTone('sine', 260, 620, 0.11, 0.14, 0);
      playTone('sine', 620, 520, 0.13, 0.07, 0.085);
      playFilteredNoise(1700, 3400, 2.2, 0.075, 0.06, 0.01);
      playTone('triangle', 880, 1320, 0.18, 0.04, 0.09);
    }

    // 折纸星轻磕玻璃瓶底清脆微响（节流防吵闹）
    function playGlassClink(intensity) {
      var now = Date.now();
      if (now - lastClinkTime < 75) {
        return;
      }
      lastClinkTime = now;
      var amp = Math.max(0.18, Math.min(1, typeof intensity === 'number' ? intensity : 0.6));
      var base = 1580 + Math.random() * 580;
      playTone('sine', base, base * 0.96, 0.11, 0.055 * amp, 0);
      playTone('sine', base * 2.12, base * 2.04, 0.065, 0.02 * amp, 0.004);
      playFilteredNoise(2400, 3600, 4.0, 0.028, 0.022 * amp, 0);
    }

    // 软木塞塞紧“咚”声
    function playCorkSeal() {
      playTone('sine', 165, 76, 0.18, 0.22, 0);
      playTone('triangle', 260, 120, 0.08, 0.09, 0);
      playFilteredNoise(580, 260, 1.4, 0.09, 0.11, 0);
      playTone('sine', 523.25, 523.25, 0.22, 0.045, 0.12);
    }

    // 八音盒收官旋律
    function playMusicBoxFinish() {
      var notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1318.5];
      var gaps = [0, 0.12, 0.24, 0.36, 0.56, 0.72];
      for (var i = 0; i < notes.length; i += 1) {
        playTone('sine', notes[i], notes[i] * 0.998, 0.65, 0.065, gaps[i]);
        playTone('triangle', notes[i] * 2, notes[i] * 2, 0.26, 0.018, gaps[i]);
      }
    }

    // 轻柔按钮反馈
    function playUiTick() {
      playTone('sine', 540, 640, 0.045, 0.035, 0);
    }

    // 释放/暂停（页面失焦或切换后台）
    function suspend() {
      try {
        if (ctx && ctx.state === 'running' && typeof ctx.suspend === 'function') {
          var p = ctx.suspend();
          if (p && typeof p.catch === 'function') {
            p.catch(function () {});
          }
        }
      } catch (_err) {
        // 静音兜底
      }
    }

    return {
      unlock: unlock,
      suspend: suspend,
      setMuted: setMuted,
      isMuted: isMuted,
      playKnotPull: playKnotPull,
      playPaperFold: playPaperFold,
      playUndo: playUndo,
      playPinchDent: playPinchDent,
      playStarPuff: playStarPuff,
      playGlassClink: playGlassClink,
      playCorkSeal: playCorkSeal,
      playMusicBoxFinish: playMusicBoxFinish,
      playUiTick: playUiTick
    };
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { createAudioController: createAudioController };
  } else {
    root.OrigamiStarAudio = { createAudioController: createAudioController };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
