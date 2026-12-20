(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FruitPeelAudio = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
  'use strict';

  /**
   * 创建果皮一刀削 Web Audio 拟真音效器。
   * 全部调用包裹 try/catch，在无 AudioContext 或受限环境下静默降级，绝不抛错。
   */
  function createAudio(options) {
    var opts = options || {};
    var ctx = null;
    var masterGain = null;
    var noiseBuffer = null;
    var scrapeSource = null;
    var scrapeBand = null;
    var scrapeHigh = null;
    var scrapeGain = null;
    var scraping = false;
    var muted = Boolean(opts.muted);
    var unlocked = false;

    function getAudioCtor() {
      var host = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null);
      if (!host) return null;
      return host.AudioContext || host.webkitAudioContext || null;
    }

    /** 预生成带有纤维颗粒感的循环白噪声缓冲，用于刀刃“沙嚓”声 */
    function buildNoiseBuffer(audioCtx) {
      var sampleRate = audioCtx.sampleRate || 44100;
      var length = Math.floor(sampleRate * 1.8);
      var buffer = audioCtx.createBuffer(1, length, sampleRate);
      var data = buffer.getChannelData(0);
      var last = 0;
      for (var i = 0; i < length; i++) {
        var white = Math.random() * 2 - 1;
        // 掺入轻微低频波动模拟刀锋切过果皮纤维的细腻质感
        var grain = 0.72 + 0.28 * Math.sin(i * 0.0042);
        last = last * 0.25 + white * 0.75;
        data[i] = last * grain;
      }
      return buffer;
    }

    /** 首次用户手势时安全初始化并恢复 AudioContext */
    function unlock() {
      try {
        var Ctor = getAudioCtor();
        if (!Ctor) return false;
        if (!ctx) {
          ctx = new Ctor();
          masterGain = ctx.createGain();
          masterGain.gain.value = muted ? 0 : 0.72;
          masterGain.connect(ctx.destination);
          noiseBuffer = buildNoiseBuffer(ctx);
        }
        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
          var p = ctx.resume();
          if (p && typeof p.catch === 'function') {
            p.catch(function () {});
          }
        }
        unlocked = true;
        return true;
      } catch (_err) {
        return false;
      }
    }

    function setMuted(nextMuted) {
      muted = Boolean(nextMuted);
      try {
        if (masterGain && ctx) {
          var now = ctx.currentTime || 0;
          if (typeof masterGain.gain.setTargetAtTime === 'function') {
            masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, now, 0.03);
          } else {
            masterGain.gain.value = muted ? 0 : 0.72;
          }
        }
        if (muted) {
          stopScrape();
        }
      } catch (_err) {
        // 静音兜底
      }
      return muted;
    }

    function isMuted() {
      return muted;
    }

    function isReady() {
      return Boolean(ctx && unlocked);
    }

    /** 开始连续的“沙嚓——”刀锋划皮音轨 */
    function startScrape() {
      if (muted || scraping) return;
      try {
        if (!ctx && !unlock()) return;
        if (!ctx || !noiseBuffer || !masterGain) return;

        var src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        src.loop = true;

        var high = ctx.createBiquadFilter();
        high.type = 'highpass';
        high.frequency.value = 920;

        var band = ctx.createBiquadFilter();
        band.type = 'bandpass';
        band.frequency.value = 1850;
        band.Q.value = 1.65;

        var gain = ctx.createGain();
        gain.gain.value = 0.0001;

        src.connect(high);
        high.connect(band);
        band.connect(gain);
        gain.connect(masterGain);

        src.start(0);
        scrapeSource = src;
        scrapeHigh = high;
        scrapeBand = band;
        scrapeGain = gain;
        scraping = true;
      } catch (_err) {
        scraping = false;
      }
    }

    /** 随旋削角速度平滑调整划皮滤波频率与响度 */
    function updateScrape(speedNorm) {
      if (muted) {
        stopScrape();
        return;
      }
      var s = Math.max(0, Math.min(1, Number(speedNorm) || 0));
      if (s <= 0.02) {
        stopScrape();
        return;
      }
      if (!scraping) {
        startScrape();
      }
      try {
        if (!ctx || !scrapeBand || !scrapeGain || !scrapeHigh) return;
        var now = ctx.currentTime || 0;
        var targetFreq = 1480 + s * 1760;
        var targetHigh = 780 + s * 620;
        var targetVol = 0.055 + s * 0.145;
        scrapeBand.frequency.setTargetAtTime(targetFreq, now, 0.035);
        scrapeBand.Q.setTargetAtTime(1.4 + s * 0.9, now, 0.04);
        scrapeHigh.frequency.setTargetAtTime(targetHigh, now, 0.04);
        scrapeGain.gain.setTargetAtTime(targetVol, now, 0.03);
      } catch (_err) {
        // 静音兜底
      }
    }

    /** 停止连续划皮声，保留自然极短收尾淡出 */
    function stopScrape() {
      if (!scraping) return;
      scraping = false;
      var oldSource = scrapeSource;
      var oldGain = scrapeGain;
      scrapeSource = null;
      scrapeBand = null;
      scrapeHigh = null;
      scrapeGain = null;
      try {
        if (ctx && oldGain) {
          var now = ctx.currentTime || 0;
          if (typeof oldGain.gain.setTargetAtTime === 'function') {
            oldGain.gain.setTargetAtTime(0.0001, now, 0.02);
          } else {
            oldGain.gain.value = 0;
          }
        }
        if (oldSource) {
          var stopAt = ctx ? (ctx.currentTime || 0) + 0.06 : 0;
          if (typeof oldSource.stop === 'function') {
            oldSource.stop(stopAt);
          }
        }
      } catch (_err) {
        // 静音兜底
      }
    }

    /** 轻点起刀清脆“咔”声 */
    function playStart() {
      if (muted) return;
      try {
        if (!ctx && !unlock()) return;
        if (!ctx || !masterGain) return;
        var now = ctx.currentTime || 0;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(860, now + 0.045);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.16, now + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(now);
        osc.stop(now + 0.085);
      } catch (_err) {
        // 静音兜底
      }
    }

    /** 断皮轻“啪”反馈声 */
    function playBreak() {
      if (muted) return;
      stopScrape();
      try {
        if (!ctx && !unlock()) return;
        if (!ctx || !masterGain) return;
        var now = ctx.currentTime || 0;

        // 弹性“啪”俯冲音
        var osc = ctx.createOscillator();
        var g1 = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(340, now);
        osc.frequency.exponentialRampToValueAtTime(118, now + 0.09);
        g1.gain.setValueAtTime(0.001, now);
        g1.gain.linearRampToValueAtTime(0.24, now + 0.006);
        g1.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(g1);
        g1.connect(masterGain);
        osc.start(now);
        osc.stop(now + 0.13);

        // 短促脆响噪点
        if (noiseBuffer) {
          var nSrc = ctx.createBufferSource();
          nSrc.buffer = noiseBuffer;
          var bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 1650;
          bp.Q.value = 1.2;
          var g2 = ctx.createGain();
          g2.gain.setValueAtTime(0.18, now);
          g2.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
          nSrc.connect(bp);
          bp.connect(g2);
          g2.connect(masterGain);
          nSrc.start(now);
          nSrc.stop(now + 0.08);
        }
      } catch (_err) {
        // 静音兜底
      }
    }

    /** 最后薄皮丝滑卷起轻扬音效 */
    function playFinishCurl() {
      if (muted) return;
      stopScrape();
      try {
        if (!ctx && !unlock()) return;
        if (!ctx || !masterGain) return;
        var now = ctx.currentTime || 0;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.exponentialRampToValueAtTime(840, now + 0.24);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.09, now + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(now);
        osc.stop(now + 0.36);
      } catch (_err) {
        // 静音兜底
      }
    }

    /** 果肉落入白瓷果盘温润瓷响 + 清亮通关和弦（一刀不断加金铃） */
    function playPlateDrop(flawless) {
      if (muted) return;
      stopScrape();
      try {
        if (!ctx && !unlock()) return;
        if (!ctx || !masterGain) return;
        var now = ctx.currentTime || 0;

        // 温润白瓷双泛音轻碰
        var ceramicFreqs = [615, 1290];
        for (var i = 0; i < ceramicFreqs.length; i++) {
          var cOsc = ctx.createOscillator();
          var cGain = ctx.createGain();
          cOsc.type = 'sine';
          cOsc.frequency.setValueAtTime(ceramicFreqs[i], now);
          cGain.gain.setValueAtTime(0.001, now);
          cGain.gain.linearRampToValueAtTime(i === 0 ? 0.16 : 0.075, now + 0.006);
          cGain.gain.exponentialRampToValueAtTime(0.001, now + (i === 0 ? 0.26 : 0.18));
          cOsc.connect(cGain);
          cGain.connect(masterGain);
          cOsc.start(now);
          cOsc.stop(now + 0.28);
        }

        // 清亮五声音阶通关和弦（C5 - E5 - G5 - C6）
        var chord = flawless ? [523.25, 659.25, 783.99, 1046.5, 1318.51] : [523.25, 659.25, 783.99, 1046.5];
        for (var j = 0; j < chord.length; j++) {
          var startT = now + 0.09 + j * 0.075;
          var osc = ctx.createOscillator();
          var g = ctx.createGain();
          osc.type = j === 4 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(chord[j], startT);
          g.gain.setValueAtTime(0.001, startT);
          g.gain.linearRampToValueAtTime(j === 4 ? 0.09 : 0.11, startT + 0.015);
          g.gain.exponentialRampToValueAtTime(0.001, startT + (j === 4 ? 0.85 : 0.62));
          osc.connect(g);
          g.connect(masterGain);
          osc.start(startT);
          osc.stop(startT + 0.9);
        }
      } catch (_err) {
        // 静音兜底
      }
    }

    /** 释放资源并关闭上下文 */
    function destroy() {
      stopScrape();
      try {
        if (ctx && typeof ctx.close === 'function') {
          var p = ctx.close();
          if (p && typeof p.catch === 'function') {
            p.catch(function () {});
          }
        }
      } catch (_err) {
        // 忽略关闭异常
      }
      ctx = null;
      masterGain = null;
      noiseBuffer = null;
      unlocked = false;
    }

    return {
      unlock: unlock,
      setMuted: setMuted,
      isMuted: isMuted,
      isReady: isReady,
      startScrape: startScrape,
      updateScrape: updateScrape,
      stopScrape: stopScrape,
      playStart: playStart,
      playBreak: playBreak,
      playFinishCurl: playFinishCurl,
      playPlateDrop: playPlateDrop,
      destroy: destroy
    };
  }

  return {
    createAudio: createAudio
  };
});
