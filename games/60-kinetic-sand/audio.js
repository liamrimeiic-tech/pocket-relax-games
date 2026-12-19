(function () {
  'use strict';

  let context;
  let master;
  let grainBuffer;
  let enabled = true;

  // 直接在用户手势中恢复音频，来电中断或系统拒绝后可再次尝试。
  function unlock() {
    if (!enabled) return;
    try {
      if (!context || context.state === 'closed') {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return;
        context = new Audio();
        grainBuffer = null;
      }
      if (context.state !== 'running') context.resume()?.catch(() => {});
      if (grainBuffer) return;
      master = context.createGain();
      master.gain.value = 0.57;
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -19;
      compressor.ratio.value = 3;
      master.connect(compressor).connect(context.destination);
      const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
      const data = buffer.getChannelData(0);
      let dark = 0;
      let grit = 0;
      for (let index = 0; index < data.length; index++) {
        const white = Math.random() * 2 - 1;
        dark = dark * 0.9 + white * 0.1;
        if (Math.random() < 0.027) grit = Math.random() * 0.7;
        grit *= 0.8;
        data[index] = (white * 0.58 + dark * 0.96) * (0.58 + grit);
      }
      grainBuffer = buffer;
    } catch {
      // 音频不可用时保持静音，手势仍正常交给游戏处理。
    }
  }

  function output(pan) {
    if (!context.createStereoPanner) return master;
    const stereo = context.createStereoPanner();
    stereo.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    stereo.connect(master);
    return stereo;
  }

  function noise({ type = 'bandpass', from, to = from, q = 0.75, time, length, gain, attack = 0.025, pan = 0 }) {
    const source = context.createBufferSource();
    source.buffer = grainBuffer;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, time);
    filter.frequency.exponentialRampToValueAtTime(to, time + length);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0.0001, time);
    envelope.gain.exponentialRampToValueAtTime(gain, time + attack);
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + length);
    const destination = output(pan);
    source.connect(filter).connect(envelope).connect(destination);
    source.start(time, Math.random() * 0.85, length);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      envelope.disconnect();
      if (destination !== master) destination.disconnect();
    };
  }

  function ring(hz, time, length, volume, pan = 0, finish = hz) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.setValueAtTime(hz, time);
    oscillator.frequency.exponentialRampToValueAtTime(finish, time + length * 0.68);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + 0.009);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
    const destination = output(pan);
    oscillator.connect(gain).connect(destination);
    oscillator.start(time);
    oscillator.stop(time + length);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
      if (destination !== master) destination.disconnect();
    };
  }

  function play(action, amount = 0.5, pan = 0) {
    if (!enabled) return;
    unlock();
    if (!grainBuffer || context.state !== 'running') return;
    try {
      synthesize(action, amount, pan);
    } catch {
      // 个别浏览器不支持某些音频节点，跳过本次音效。
    }
  }

  function synthesize(action, amount, pan) {
    const time = context.currentTime + 0.012;
    if (action === 'fill') {
      noise({ from: 2350, to: 680, time, length: 0.37, gain: 0.26, attack: 0.039, pan });
      noise({ from: 380, to: 175, time: time + 0.08, length: 0.27, gain: 0.16, pan });
    } else if (action === 'press') {
      ring(126, time, 0.23, 0.14, pan, 56);
      noise({ type: 'lowpass', from: 820, to: 155, time, length: 0.32, gain: 0.55, pan });
      noise({ from: 3200, to: 740, time: time + 0.013, length: 0.18, gain: 0.17, pan });
    } else if (action === 'unmold') {
      noise({ from: 810, to: 2200, time, length: 0.24, gain: 0.14, attack: 0.055, pan });
      ring(240, time + 0.16, 0.17, 0.055, pan, 126);
    } else if (action === 'straight' || action === 'wave' || action === 'scoop') {
      const length = 0.26 + 0.41 * Math.sqrt(amount);
      noise({ from: 585, to: 210, time, length: length + 0.16, gain: 0.29, attack: 0.075, pan });
      noise({ from: action === 'scoop' ? 1060 : 1840, to: 670, time, length, gain: 0.47, attack: 0.052, pan });
      const strokes = action === 'wave' ? 7 : 4;
      for (let index = 0; index < strokes; index++) {
        noise({
          from: 2550 + index * 200, to: 1570, q: 1.4,
          time: time + (index + 1) * length / (strokes + 1), length: 0.095,
          gain: (0.12 + index * 0.018) * (action === 'scoop' ? 0.68 : 1), attack: 0.014, pan
        });
      }
    } else if (action === 'gem') {
      for (const [index, frequency] of [1174.66, 1877, 2890].entries()) {
        ring(frequency * (1 + amount * 0.18), time + index * 0.012, 0.32 + index * 0.045, 0.17 / (index + 1), pan);
      }
    } else if (action === 'complete') {
      for (const [index, frequency] of [523.25, 659.25, 783.99, 1046.5].entries()) {
        const note = time + 0.13 + index * 0.095;
        ring(frequency, note, 0.61, 0.105);
        ring(frequency * 2, note, 0.43, 0.024);
      }
    }
  }

  function setEnabled(value) {
    enabled = value;
    if (enabled) unlock();
    try {
      if (master) master.gain.setTargetAtTime(value ? 0.57 : 0, context.currentTime, 0.02);
    } catch {
      // 切换静音时系统可能已经关闭音频设备。
    }
  }

  window.KineticSandAudio = { unlock, play, setEnabled };
})();
