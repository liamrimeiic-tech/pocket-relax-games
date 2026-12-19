(function (root) {
  'use strict';

  let context;
  let master;
  let texture;
  let muted = false;

  function wake() {
    if (muted) return;
    const AudioContext = root.AudioContext || root.webkitAudioContext;
    if (!AudioContext) return;
    if (!context) {
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = .59;
      master.connect(context.destination);
      texture = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
      const samples = texture.getChannelData(0);
      let grain = 0;
      for (let index = 0; index < samples.length; index += 1) {
        grain = grain * .57 + (Math.random() * 2 - 1) * .43;
        samples[index] = grain;
      }
    }
    if (context.state === 'suspended') context.resume().catch(() => {});
  }

  function noise(start, duration, frequency, endFrequency, volume, spread = 0) {
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();
    source.buffer = texture;
    filter.type = 'bandpass';
    filter.Q.value = .7;
    filter.frequency.setValueAtTime(frequency, start);
    filter.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
    envelope.gain.setValueAtTime(.001, start);
    envelope.gain.linearRampToValueAtTime(volume, start + Math.min(.018, duration * .22));
    envelope.gain.exponentialRampToValueAtTime(.001, start + duration);
    source.connect(filter);
    filter.connect(envelope);
    if (context.createStereoPanner) {
      const stereo = context.createStereoPanner();
      stereo.pan.value = spread;
      envelope.connect(stereo);
      stereo.connect(master);
    } else envelope.connect(master);
    source.start(start, Math.random());
    source.stop(start + duration);
  }

  function note(start, frequency, duration, volume, type = 'sine') {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    envelope.gain.setValueAtTime(.0002, start);
    envelope.gain.linearRampToValueAtTime(volume, start + .012);
    envelope.gain.exponentialRampToValueAtTime(.0002, start + duration);
    oscillator.connect(envelope);
    envelope.connect(master);
    oscillator.start(start);
    oscillator.stop(start + duration + .015);
  }

  function play(kind, delay = 0) {
    if (muted || !context) return;
    const time = context.currentTime + .013 + delay;
    switch (kind) {
      case 'fold':
        noise(time, .32, 960, 320, .25, -.16);
        noise(time + .09, .17, 2250, 720, .19, .2);
        noise(time + .22, .1, 620, 200, .12);
        break;
      case 'cut': {
        const variation = 1 + Math.random() * .22;
        noise(time, .084, 3150 * variation, 920, .45);
        noise(time + .032, .095, 1750, 510, .23, .11);
        note(time + .019, 930 * variation, .053, .074, 'triangle');
        break;
      }
      case 'undo':
        noise(time, .14, 510, 1450, .19);
        break;
      case 'unfold':
        noise(time, .37, 570, 1700, .22, -.28);
        noise(time + .06, .31, 2050, 570, .16, .24);
        break;
      case 'mount':
        noise(time, .18, 820, 390, .18);
        [392, 493.88, 587.33, 659.25, 783.99].forEach((frequency, index) => {
          const start = time + .07 + index * .095;
          note(start, frequency, .63, .115, 'triangle');
          note(start + .006, frequency * 2.01, .29, .045);
          note(start + .016, frequency * 3.02, .18, .018);
        });
        break;
    }
  }

  function setMuted(value) {
    muted = value;
    if (master) master.gain.setTargetAtTime(muted ? 0 : .59, context.currentTime, .014);
  }

  root.PaperCutAudio = { wake, play, setMuted };
}(window));
