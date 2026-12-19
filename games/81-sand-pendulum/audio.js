(function (root) {
  'use strict';

  function create() {
    let context;
    let output;
    let noiseBuffer;
    let sandFilter;
    let sandGain;
    let loop;
    let muted = false;
    let paused = false;
    let disabled = false;

    // 音频设备不可用时，绘沙和存档照常运行。
    function safely(action) {
      return (...args) => {
        if (disabled) return;
        try {
          action(...args);
        } catch {
          disabled = true;
          try { context?.close()?.catch(() => {}); } catch {}
        }
      };
    }

    const unlock = safely((restore = false) => {
      if (muted || paused) return;
      if (!context || context.state === 'closed') {
        const AudioContext = root.AudioContext || root.webkitAudioContext;
        if (!AudioContext) return;
        context = new AudioContext();
        loop = null;
        output = context.createGain();
        output.gain.value = 0.65;
        output.connect(context.destination);
        noiseBuffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let index = 0; index < data.length; index++) data[index] = Math.random() * 2 - 1;

        sandFilter = context.createBiquadFilter();
        sandFilter.type = 'bandpass';
        sandFilter.frequency.value = 1800;
        sandFilter.Q.value = 0.63;
        sandGain = context.createGain();
        sandGain.gain.value = 0;
        sandFilter.connect(sandGain).connect(output);
      }
      if (restore || context.state === 'suspended' || context.state === 'interrupted') {
        // 恢复被系统拒绝时，下次真实触控仍可重试。
        try { context.resume()?.catch(() => {}); } catch {}
      }
    });

    function silence() {
      if (!context || context.state === 'closed') return;
      const now = context.currentTime;
      output.gain.cancelScheduledValues(now);
      output.gain.setValueAtTime(0, now);
      sandGain.gain.cancelScheduledValues(now);
      sandGain.gain.setValueAtTime(0, now);
      if (loop) {
        loop.stop();
        loop = null;
      }
      // 断开尚未结束的短音，返回页面时不续播旧的定格声。
      output.disconnect();
      sandGain.disconnect();
      output = context.createGain();
      output.gain.value = 0;
      output.connect(context.destination);
      sandGain.connect(output);
      try { context.suspend()?.catch(() => {}); } catch {}
    }

    function syncOutput() {
      if (muted || paused) return silence();
      if (context) {
        unlock(true);
        output.gain.setTargetAtTime(0.65, context.currentTime, 0.025);
      }
    }

    const mute = safely((value) => {
      muted = value;
      syncOutput();
    });

    const pause = safely((value) => {
      paused = value;
      syncOutput();
    });

    const sand = safely((flow, speed) => {
      if (!context || muted || paused || context.state !== 'running') return;
      const now = context.currentTime;
      if (flow <= 0) {
        if (loop) {
          sandGain.gain.setTargetAtTime(0, now, 0.018);
          loop.stop(now + 0.1);
          loop = null;
        }
        return;
      }
      if (!loop) {
        loop = context.createBufferSource();
        loop.buffer = noiseBuffer;
        loop.loop = true;
        loop.connect(sandFilter);
        loop.start();
      }
      const velocity = Math.min(3.5, speed);
      sandFilter.frequency.setTargetAtTime(1150 + velocity * 790, now, 0.05);
      sandGain.gain.setTargetAtTime(flow * (0.013 + velocity * 0.004), now, 0.04);
    });

    function noise(length, startFrequency, endFrequency, volume) {
      const now = context.currentTime;
      const grains = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      grains.buffer = noiseBuffer;
      filter.type = 'bandpass';
      filter.Q.value = 0.74;
      filter.frequency.setValueAtTime(startFrequency, now);
      filter.frequency.exponentialRampToValueAtTime(endFrequency, now + length);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + length * 0.19);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
      grains.connect(filter).connect(gain).connect(output);
      grains.start(now, Math.random() * (2 - length), length);
    }

    function tone(start, from, to, volume, length, type = 'sine') {
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(from, start);
      oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
      envelope.gain.setValueAtTime(0.0001, start);
      envelope.gain.exponentialRampToValueAtTime(volume, start + 0.009);
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);
      oscillator.connect(envelope).connect(output);
      oscillator.start(start);
      oscillator.stop(start + length);
    }

    const play = safely((event) => {
      // 系统中断期间不排队，避免解锁后一次响起多次操作声。
      if (!context || muted || paused || context.state !== 'running') return;
      const now = context.currentTime;
      if (event === 'release') {
        tone(now, 245, 72, 0.29, 0.13, 'triangle');
        noise(0.060, 970, 460, 0.09);
      } else if (event === 'fill') {
        noise(0.31, 3600, 1500, 0.15);
      } else if (event === 'rake') {
        noise(0.72, 920, 390, 0.30);
      } else if (event === 'frame') {
        [[224, 0.19, 2.5], [449, 0.09, 2.0], [662, 0.05, 1.4], [1011, 0.025, 0.9]]
          .forEach(([frequency, volume, length]) => {
            tone(now, frequency, frequency * 0.999, volume, length);
          });
      }
    });

    return { unlock, mute, pause, sand, play };
  }

  root.SandPendulumAudio = { create };
}(window));
