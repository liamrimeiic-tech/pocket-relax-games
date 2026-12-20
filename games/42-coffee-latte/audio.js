(function () {
  'use strict';

  class CoffeeAudio {
    constructor(muted = false) {
      this.muted = muted;
      this.context = null;
      this.flow = null;
    }

    unlock() {
      if (this.muted) return false;
      try {
        if (!this.context || this.context.state === 'closed') {
          const AudioContext = window.AudioContext || window.webkitAudioContext;
          if (!AudioContext) return false;
          const ctx = new AudioContext();
          this.master = ctx.createGain();
          this.master.gain.value = 0.55;
          this.master.connect(ctx.destination);
          this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
          const samples = this.noise.getChannelData(0);
          for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
          this.context = ctx;
        }
        const ctx = this.context;
        if (ctx.state !== 'running' && !this.resuming) {
          this.resuming = Promise.resolve(ctx.resume())
            .catch(() => this.stopStroke(true))
            .finally(() => { this.resuming = null; });
        }
        return true;
      } catch {
        return false;
      }
    }

    setMuted(muted) {
      this.muted = muted;
      if (!this.context) return;
      this.master.gain.setTargetAtTime(muted ? 0 : 0.55, this.context.currentTime, 0.035);
      if (muted) this.stopStroke();
    }

    startStroke(tool) {
      this.stopStroke();
      if (!this.unlock()) return;
      try { this.startFlow(tool); }
      catch { this.stopStroke(true); }
    }

    startFlow(tool) {
      const ctx = this.context;
      const liquid = tool === 'pour';
      const noise = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const volume = ctx.createGain();
      const ripple = ctx.createOscillator();
      const depth = ctx.createGain();
      noise.buffer = this.noise;
      noise.loop = true;
      filter.type = liquid ? 'lowpass' : 'bandpass';
      filter.frequency.value = liquid ? 570 : tool === 'cocoa' ? 1050 : 2330;
      filter.Q.value = liquid ? 0.65 : 0.85;
      ripple.frequency.value = liquid ? 7.5 : 15;
      depth.gain.value = liquid ? 28 : 95;
      volume.gain.value = 0.0001;
      noise.connect(filter).connect(volume).connect(this.master);
      ripple.connect(depth).connect(filter.frequency);
      this.flow = { tool, noise, ripple, volume, filter };
      noise.start(0, Math.random());
      ripple.start();
      volume.gain.setTargetAtTime(liquid ? 0.22 : 0.018, ctx.currentTime, 0.05);
    }

    motion(speed) {
      if (!this.flow) return;
      const { tool, volume, filter } = this.flow;
      const now = this.context.currentTime;
      const movement = Math.min(1, speed / 0.22);
      if (tool === 'pour') {
        filter.frequency.setTargetAtTime(480 + movement * 380, now, 0.08);
        volume.gain.setTargetAtTime(0.22 + movement * 0.12, now, 0.06);
      } else {
        volume.gain.setTargetAtTime(0.013 + movement * 0.16, now, 0.045);
      }
    }

    stopStroke(immediate = false) {
      if (!this.flow) return;
      const { noise, ripple, volume } = this.flow;
      this.flow = null;
      const now = this.context.currentTime;
      const cut = immediate || this.context.state !== 'running';
      if (cut) volume.disconnect();
      else volume.gain.setTargetAtTime(0.0001, now, 0.038);
      for (const source of [noise, ripple]) {
        try { source.stop(cut ? now : now + 0.24); } catch { /* 音源尚未开始。 */ }
      }
    }

    tone(hz, time, peak, decay, type = 'sine') {
      const ctx = this.context;
      const oscillator = ctx.createOscillator();
      const volume = ctx.createGain();
      oscillator.type = type;
      oscillator.frequency.value = hz;
      volume.gain.setValueAtTime(0.0001, time);
      volume.gain.exponentialRampToValueAtTime(peak, time + 0.014);
      volume.gain.exponentialRampToValueAtTime(0.0001, time + decay);
      oscillator.connect(volume).connect(this.master);
      oscillator.start(time);
      oscillator.stop(time + decay + 0.03);
    }

    serve(chord = true) {
      if (!this.unlock() || this.context.state !== 'running') return;
      try { this.playCup(chord); } catch { /* 静音时仍可正常出杯。 */ }
    }

    playCup(chord) {
      const now = this.context.currentTime;
      // 瓷杯落在碟上的清响，以及柔和分解的爵士大九和弦。
      this.tone(538, now, 0.1, 0.21, 'triangle');
      this.tone(1746, now + 0.016, 0.09, 0.17);
      this.tone(2740, now + 0.023, 0.035, 0.12);
      if (!chord) return;
      const notes = [130.81, 196.0, 246.94, 329.63, 440.0];
      notes.forEach((hz, i) => {
        const time = now + 0.11 + i * 0.047;
        this.tone(hz, time, i ? 0.075 : 0.105, 1.1, 'triangle');
        this.tone(hz * 2.002, time, 0.021, 0.82);
      });
    }
  }

  window.CoffeeLatteAudio = CoffeeAudio;
}());
