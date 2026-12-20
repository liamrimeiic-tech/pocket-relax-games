(function (root) {
  'use strict';

  function create(muted = false) {
    let context;
    let master;
    let noise;
    let breeze;
    let lastPuff = -1;
    let fanOn = false;

    function unlock() {
      if (muted) return;
      if (!context) {
        const Audio = root.AudioContext || root.webkitAudioContext;
        if (!Audio) return;
        context = new Audio();
        master = context.createGain();
        master.gain.value = 0.52;
        master.connect(context.destination);
        noise = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
        const samples = noise.getChannelData(0);
        let soft = 0;
        for (let i = 0; i < samples.length; i += 1) {
          soft = soft * 0.91 + (Math.random() * 2 - 1) * 0.09;
          samples[i] = soft;
        }

        // 低通后的底噪由慢速振荡器起伏，听感像风在远处一阵一阵掠过。
        const air = context.createBufferSource();
        air.buffer = noise;
        air.loop = true;
        const filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 460;
        breeze = context.createGain();
        breeze.gain.value = 0.083;
        const flutter = context.createOscillator();
        const sway = context.createGain();
        flutter.frequency.value = 0.19;
        sway.gain.value = 0.024;
        flutter.connect(sway).connect(breeze.gain);
        air.connect(filter).connect(breeze).connect(master);
        air.start();
        flutter.start();
      }
      if (context.state === 'suspended' || context.state === 'interrupted') {
        // 个别浏览器要等抬手才允许播放，失败后下次手势再试。
        try { context.resume()?.catch(() => {}); } catch { /* 保持静音 */ }
      }
    }

    function setMuted(value) {
      muted = value;
      if (master) master.gain.setTargetAtTime(value ? 0 : 0.52, context.currentTime, 0.04);
      if (!value) unlock();
    }

    function wind(active) {
      if (active === fanOn) return;
      fanOn = active;
      if (breeze) breeze.gain.setTargetAtTime(active ? 0.47 : 0.083, context.currentTime, active ? 0.085 : 0.24);
    }

    function tone(time, duration, from, to, volume, type = 'sine') {
      const wave = context.createOscillator();
      const gain = context.createGain();
      wave.type = type;
      wave.frequency.setValueAtTime(from, time);
      wave.frequency.exponentialRampToValueAtTime(to, time + duration * 0.82);
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.exponentialRampToValueAtTime(volume, time + Math.min(0.062, duration * 0.28));
      gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
      wave.connect(gain).connect(master);
      wave.start(time);
      wave.stop(time + duration + 0.01);
    }

    function puff(light = false) {
      if (muted || !context || context.currentTime - lastPuff < 0.085) return;
      const time = context.currentTime;
      lastPuff = time;
      const burst = context.createBufferSource();
      burst.buffer = noise;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 0.78;
      filter.frequency.setValueAtTime(light ? 1150 : 630, time);
      filter.frequency.exponentialRampToValueAtTime(245, time + 0.19);
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(light ? 0.27 : 0.45, time + 0.036);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);
      burst.connect(filter).connect(gain).connect(master);
      burst.start(time, Math.random() * 2.8, 0.24);
      tone(time, 0.14, light ? 260 : 190, 95, light ? 0.028 : 0.051);
    }

    function bird() {
      if (muted || !context) return;
      const now = context.currentTime;
      tone(now, 0.105, 1390, 2190, 0.027);
      tone(now + 0.10, 0.12, 2180, 1530, 0.026);
      tone(now + 0.24, 0.15, 1780, 2550, 0.019);
    }

    function bloom() {
      if (muted || !context) return;
      const now = context.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((pitch, index) => {
        const time = now + index * 0.15;
        tone(time, 0.8, pitch, pitch * 0.998, 0.053);
        tone(time, 0.39, pitch * 2.006, pitch * 2.003, 0.011);
      });
      tone(now + 0.23, 1.18, 261.63, 261.4, 0.04, 'triangle');
      bird();
    }

    // 部分内嵌浏览器只有不完整的音频接口，建图或播放失败都不打断手势。
    function safe(play) {
      return (...args) => {
        try { play(...args); } catch {
          try { context?.close()?.catch(() => {}); } catch { /* 音频不可用 */ }
          context = master = breeze = noise = null;
          fanOn = false;
          muted = true;
        }
      };
    }
    return { unlock: safe(unlock), setMuted: safe(setMuted), wind: safe(wind), puff: safe(puff), bird: safe(bird), bloom: safe(bloom) };
  }

  root.CloudSculptAudio = { create };
}(window));
