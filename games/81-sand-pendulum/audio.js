(function (root) {
  'use strict';

  function create() {
    const AudioContext = root.AudioContext || root.webkitAudioContext;
    let context;
    let output;
    let noiseBuffer;
    let sandFilter;
    let sandGain;
    let muted = false;

    function unlock() {
      if (!AudioContext || muted) return;
      if (!context) {
        context = new AudioContext();
        output = context.createGain();
        output.gain.value = 0.65;
        output.connect(context.destination);
        noiseBuffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let index = 0; index < data.length; index++) data[index] = Math.random() * 2 - 1;

        const grains = context.createBufferSource();
        grains.buffer = noiseBuffer;
        grains.loop = true;
        sandFilter = context.createBiquadFilter();
        sandFilter.type = 'bandpass';
        sandFilter.frequency.value = 1800;
        sandFilter.Q.value = 0.63;
        sandGain = context.createGain();
        sandGain.gain.value = 0;
        grains.connect(sandFilter).connect(sandGain).connect(output);
        grains.start();
      }
      if (context.state === 'suspended' || context.state === 'interrupted') {
        context.resume().catch(() => {});
      }
    }

    function mute(value) {
      muted = value;
      if (output) output.gain.setTargetAtTime(muted ? 0 : 0.65, context.currentTime, 0.025);
    }

    function sand(flow, speed) {
      if (!context) return;
      const now = context.currentTime;
      const velocity = Math.min(3.5, speed);
      sandFilter.frequency.setTargetAtTime(1150 + velocity * 790, now, 0.05);
      sandGain.gain.setTargetAtTime(flow > 0 ? flow * (0.013 + velocity * 0.004) : 0, now, 0.04);
    }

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

    function play(event) {
      if (!context || muted) return;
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
    }

    return { unlock, mute, sand, play };
  }

  root.SandPendulumAudio = { create };
}(window));
