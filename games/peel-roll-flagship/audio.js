(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(globalThis)
  else root.PeelAudio = factory(root)
})(typeof globalThis === 'object' ? globalThis : this, function (root) {
  'use strict'

  const notes = [261.63, 293.66, 329.63, 392, 440]

  function create(enabled = true) {
    let context

    async function wake() {
      if (!enabled) return
      try {
        const AudioContext = root.AudioContext || root.webkitAudioContext
        if (!AudioContext) return
        if (!context || context.state === 'closed') context = new AudioContext()
        if (context.state !== 'running') await context.resume()
      } catch {
        // 系统中断或拒绝播放时，等下次手势再试。
      }
    }

    function note(index, delay = 0, duration = .13, volume = .065, octave = 1, type = 'sine') {
      try {
        if (!enabled || !context || context.state !== 'running') return
        const time = context.currentTime + delay
        const oscillator = context.createOscillator()
        const gain = context.createGain()
        oscillator.type = type
        oscillator.frequency.value = notes[index % notes.length] * octave
        gain.gain.setValueAtTime(.0001, time)
        gain.gain.exponentialRampToValueAtTime(volume, time + .011)
        gain.gain.exponentialRampToValueAtTime(.0001, time + duration)
        oscillator.connect(gain)
        gain.connect(context.destination)
        oscillator.start(time)
        oscillator.stop(time + duration + .02)
      } catch {
        // 部分浏览器能创建音频上下文，却无法创建或播放音符。
      }
    }

    return {
      wake,
      enable(value) { enabled = value; if (value) wake() },
      seat() { note(1, 0, .1, .06, 2) },
      cut(length, combo) {
        const pitch = (length + combo) % notes.length
        note(pitch, 0, .16, .035, .5, 'triangle')
        note(pitch, .07, .14, .045, 1)
        if (length >= 8) note((pitch + 2) % 5, .13, .24, .035, 2)
      },
      frenzy() {
        note(3, .12, .16, .029, 2)
        note(0, .19, .24, .032, 3)
      },
      land(full) {
        note(full ? 4 : 2, 0, .14, .075, .5, 'triangle')
        if (full) note(0, .045, .19, .04, 2)
      },
      ice() { note(4, 0, .11, .025, 4); note(2, .043, .15, .02, 4) },
      win() { [0, 1, 2, 3, 4, 0].forEach((pitch, index) => note(pitch, .082 * index, .28, .065, index === 5 ? 2 : 1)) }
    }
  }

  return { create }
})
