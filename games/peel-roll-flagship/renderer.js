(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine'))
  else root.PeelRenderer = factory(root.PeelEngine)
})(typeof globalThis === 'object' ? globalThis : this, function (Engine) {
  'use strict'

  const TAU = Math.PI * 2
  const FINISHES = {
    wood: { base: '#e6decd', tile: '#eee7d8', dot: '#cec4af88', shine: '#fff1c9', rim: '#ffe3a199' },
    sakura: { base: '#42324d', tile: '#4a3855', dot: '#ad84b97a', shine: '#ffd3ed', rim: '#f7b0e0b0' },
    mint: { base: '#d4e8dc', tile: '#e2efe6', dot: '#a0c4b299', shine: '#dbfff1', rim: '#b2fff2ac' }
  }
  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value))
  const mix = (a, b, part) => a + (b - a) * part

  function tone(hex, target, part) {
    const value = parseInt(hex.slice(1), 16)
    const tint = parseInt(target.slice(1), 16)
    return 'rgb(' + [16, 8, 0].map(shift =>
      Math.round(mix((value >> shift) & 255, (tint >> shift) & 255, part))).join(',') + ')'
  }

  function thumbnail(canvas, level, unlocked) {
    const ctx = canvas.getContext('2d')
    canvas.width = canvas.height = level.size
    if (!unlocked) {
      ctx.fillStyle = '#e7e4d8'
      ctx.fillRect(0, 0, level.size, level.size)
      const step = level.size / 2
      ctx.fillStyle = '#dedacf'
      ctx.fillRect(0, 0, Math.floor(step), Math.floor(step))
      ctx.fillRect(Math.ceil(step), Math.ceil(step), Math.floor(step), Math.floor(step))
      ctx.fillStyle = '#a5ac99'
      ctx.fillRect(step - 2, step - 1, 4, 3)
      ctx.fillRect(step - 1, step - 3, 2, 1)
      return
    }
    for (let cell = 0; cell < level.top.length; cell++) {
      ctx.fillStyle = level.palette[level.top[cell]]
      ctx.fillRect(cell % level.size, Math.floor(cell / level.size), 1, 1)
    }
  }

  function path(ctx, points) {
    ctx.beginPath()
    ctx.moveTo(points[0], points[1])
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1])
    ctx.closePath()
  }

  function frost(ctx, x, y, tile) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(tile, tile)
    ctx.fillStyle = '#d6f7fbba'
    ctx.fillRect(0, 0, 1, 1)
    ctx.fillStyle = '#f4feffd9'
    path(ctx, [.02, .02, .96, .02, .02, .76])
    ctx.fill()
    ctx.fillStyle = '#69b8d197'
    path(ctx, [.98, .25, .98, .98, .21, .98])
    ctx.fill()
    ctx.strokeStyle = '#f5feff'
    ctx.lineWidth = .062
    ctx.beginPath()
    for (let index = 0; index < 3; index++) {
      const angle = Math.PI * index / 3
      const dx = .23 * Math.cos(angle)
      const dy = .23 * Math.sin(angle)
      ctx.moveTo(.5 - dx, .5 - dy)
      ctx.lineTo(.5 + dx, .5 + dy)
    }
    ctx.stroke()
    ctx.restore()
  }

  function spiral(ctx, x, y, radius, color, rotation, finish) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(1, .88)
    ctx.shadowColor = '#2b182279'
    ctx.shadowBlur = radius * .32
    ctx.shadowOffsetY = radius * .26
    const glaze = ctx.createRadialGradient(-radius * .3, -radius * .46, 0, 0, 0, radius)
    glaze.addColorStop(0, tone(color, finish.shine, .68))
    glaze.addColorStop(.58, color)
    glaze.addColorStop(1, tone(color, '#331c28', .38))
    ctx.fillStyle = glaze
    ctx.beginPath()
    ctx.arc(0, 0, radius, 0, TAU)
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.strokeStyle = finish.rim
    ctx.lineWidth = Math.max(.7, radius * .075)
    ctx.stroke()
    ctx.rotate(rotation)
    const end = TAU * 2.66
    function winding(offset) {
      ctx.beginPath()
      for (let angle = 0; angle < end; angle += .08) {
        const distance = (offset + angle / end * .8) * radius
        ctx.lineTo(Math.cos(angle) * distance, Math.sin(angle) * distance)
      }
      ctx.stroke()
    }
    ctx.lineWidth = Math.max(1, radius * .12)
    ctx.lineCap = 'round'
    ctx.strokeStyle = tone(color, '#1a1a1a', .38)
    winding(.07)
    ctx.strokeStyle = tone(color, finish.shine, .68)
    winding(.17)
    ctx.restore()
  }

  function blade(ctx, tile, pressure) {
    ctx.save()
    ctx.scale(tile * (1 - .12 * pressure), tile * (1 + .07 * pressure))
    ctx.shadowColor = '#29372c58'
    ctx.shadowBlur = 5
    ctx.shadowOffsetY = 3
    ctx.fillStyle = '#436d58'
    ctx.beginPath()
    ctx.roundRect(-1.03, -.17, .78, .34, .12)
    ctx.fill()
    const metal = ctx.createLinearGradient(0, -.58, 0, .58)
    for (const [position, shade] of [[0, '#849b9b'], [.3, '#dbe9e7'], [.48, '#fcfffa'], [.72, '#afc8c7'], [1, '#718b8d']]) {
      metal.addColorStop(position, shade)
    }
    ctx.fillStyle = metal
    path(ctx, [-.43, -.31, .02, -.58, .11, -.58, .11, .58, .02, .58, -.43, .31])
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.fillStyle = '#ffffe9'
    ctx.fillRect(.08, -.57, .034, 1.14)
    ctx.restore()
  }

  function create(canvas) {
    const ctx = canvas.getContext('2d')
    const doc = canvas.ownerDocument
    const view = doc.defaultView
    const motion = view.matchMedia('(prefers-reduced-motion: reduce)')
    const surface = canvas.width
    let state
    let level
    let preview
    let pressed
    let active
    let finish = FINISHES.wood

    function corner(cell) {
      const tile = surface / state.size
      return [cell % state.size * tile, Math.floor(cell / state.size) * tile]
    }

    function draw(board = state) {
      const tile = surface / state.size
      ctx.fillStyle = finish.base
      ctx.fillRect(0, 0, surface, surface)
      for (let cell = 0; cell < state.top.length; cell++) {
        const [x, y] = corner(cell)
        const paint = Engine.colorAt(board, cell)
        if (paint >= 0) {
          ctx.fillStyle = level.palette[paint]
          ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(x + tile) - Math.floor(x),
            Math.ceil(y + tile) - Math.floor(y))
          if (board.top[cell] < 0) {
            ctx.fillStyle = '#fff4d929'
            ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(tile), Math.ceil(tile))
          }
          if (state.ice[cell]) frost(ctx, x, y, tile)
        } else {
          const alternating = (cell + Math.floor(cell / state.size) * (1 - state.size % 2)) % 2
          if (alternating) {
            ctx.fillStyle = finish.tile
            ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(x + tile) - Math.floor(x),
              Math.ceil(y + tile) - Math.floor(y))
          }
          ctx.fillStyle = finish.dot
          ctx.fillRect(x + tile / 2 - 1, y + tile / 2 - 1, 2, 2)
        }
      }
    }

    function drawPreview() {
      if (!preview?.cells.length) return
      const { cells, dir, side } = preview
      const tile = surface / state.size
      const [x, y] = corner(cells[0])
      const [lastX, lastY] = corner(cells.at(-1))
      const horizontal = dir === 'h'
      const inset = side < 0 ? tile * .11 : tile * .89
      const sx = horizontal ? x + tile * .12 : x + inset
      const sy = horizontal ? y + inset : y + tile * .12
      const ex = horizontal ? lastX + tile * .88 : lastX + inset
      const ey = horizontal ? lastY + inset : lastY + tile * .88
      ctx.save()
      ctx.fillStyle = pressed ? '#fffbe695' : '#fffbe65c'
      for (const cell of cells) {
        const [cx, cy] = corner(cell)
        ctx.fillRect(cx, cy, tile, tile)
      }
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(sx, sy)
      ctx.lineTo(ex, ey)
      ctx.lineWidth = 5
      ctx.strokeStyle = '#2e514c'
      ctx.stroke()
      ctx.setLineDash([7, 5])
      ctx.lineWidth = 2.5
      ctx.strokeStyle = '#fffdf4'
      ctx.stroke()
      ctx.setLineDash([])
      for (const [px, py] of [[sx, sy], [ex, ey]]) {
        path(ctx, [px, py - 5, px + 5, py, px, py + 5, px - 5, py])
        ctx.strokeStyle = '#2e514c'
        ctx.lineWidth = 2
        ctx.stroke()
        ctx.fillStyle = '#fffdf4'
        ctx.fill()
      }
      // 刀线两侧都能起铲，箭头落在彩条中央，避免被画框裁掉。
      ctx.translate((x + lastX + tile) / 2, (y + lastY + tile) / 2)
      if (!horizontal) ctx.rotate(Math.PI / 2)
      const span = cells.length === 1 ? tile * .44 : tile * .84
      ctx.fillStyle = '#17392ee6'
      ctx.beginPath()
      ctx.roundRect(-span, -tile * .29, span * 2, tile * .58, tile * .29)
      ctx.fill()
      ctx.strokeStyle = '#fffdf4'
      ctx.lineWidth = tile * .07
      ctx.lineJoin = 'round'
      ctx.beginPath()
      for (const sign of [-1, 1]) {
        const tip = sign * (span - tile * .16)
        ctx.moveTo(0, 0)
        ctx.lineTo(tip, 0)
        ctx.moveTo(tip - sign * tile * .14, -tile * .13)
        ctx.lineTo(tip, 0)
        ctx.lineTo(tip - sign * tile * .14, tile * .13)
      }
      ctx.stroke()
      ctx.restore()
    }

    function show(board, artwork, line) {
      pressed = null
      state = board
      level = artwork
      preview = line
      if (!active) {
        draw()
        drawPreview()
      }
    }

    function setTheme(theme) {
      finish = FINISHES[theme]
      if (state && !active) show(state, level, preview)
    }

    function particles(cells, t) {
      if (motion.matches || t <= 0 || t >= 1) return
      const tile = surface / state.size
      ctx.save()
      ctx.globalAlpha = 1 - t
      cells.forEach(cell => {
        const [x, y] = corner(cell)
        for (let shard = 0; shard < 6; shard++) {
          const angle = TAU * shard / 6 + cell % 5
          const distance = tile * (.2 + t * (.68 + (cell + shard) % 5 / 8))
          const px = x + tile / 2 + Math.cos(angle) * distance
          const py = y + tile / 2 + Math.sin(angle) * distance + t * t * tile * .66
          const r = tile * (.055 + shard % 3 * .025)
          ctx.fillStyle = ['#dffbff', '#72bbd9', '#fffefa'][shard % 3]
          path(ctx, [px - r, py, px + r * .55, py - r * 1.7, px + r, py + r])
          ctx.fill()
        }
      })
      ctx.restore()
    }

    function flecks(tile, sweep, color) {
      const shades = [color, tone(color, finish.shine, .65), tone(color, '#40231b', .32)]
      ctx.save()
      ctx.scale(tile, tile)
      for (let i = 0; i < 14; i++) {
        const t = (sweep * 3 + i * .37) % 1
        const x = .12 - t * (.55 + (i % 4) * .23)
        const y = (i % 2 ? 1 : -1) * (.26 + t * (.56 + (i % 3) * .21))
        ctx.globalAlpha = (1 - t * t) * Math.min(1, sweep * 18)
        ctx.fillStyle = shades[i % 3]
        path(ctx, [x, y, x + .16, y - .09, x + .095, y + .07])
        ctx.fill()
      }
      ctx.restore()
    }

    // 预览与松手后的收卷共用同一段刀程。局部横轴始终指向推铲方向。
    function sweepStrip(line, fraction, reverse, color) {
      const { cells, dir } = line
      const tile = surface / state.size
      const [x, y] = corner(reverse ? cells.at(-1) : cells[0])
      const length = cells.length * tile
      const edge = mix(tile * .38, length, fraction)
      const pressure = Math.sin(Math.PI * fraction)
      const radius = tile * (.22 + .34 * Math.sqrt(fraction))
      ctx.save()
      ctx.translate(x + tile / 2, y + tile / 2)
      if (dir === 'v') ctx.rotate(Math.PI / 2)
      if (reverse) ctx.scale(-1, 1)
      ctx.translate(-tile / 2, 0)
      ctx.fillStyle = color
      ctx.fillRect(edge, -tile / 2, length - edge, tile)
      ctx.translate(edge, 0)
      const lip = ctx.createLinearGradient(-tile * .12, 0, tile * .76, 0)
      lip.addColorStop(0, '#26132100')
      lip.addColorStop(.19, '#26132188')
      lip.addColorStop(.52, finish.rim)
      lip.addColorStop(1, '#fffbee00')
      ctx.fillStyle = lip
      ctx.fillRect(-tile * .12, -tile / 2, Math.min(length - edge + tile * .12, tile * .88), tile)
      blade(ctx, tile, pressure)
      flecks(tile, fraction, color)
      const center = Math.min(radius * .68, length - edge - radius * .62)
      ctx.scale(1 - pressure * .11, 1 + pressure * .09)
      spiral(ctx, center, 0, radius, color, fraction * TAU * 1.6, finish)
      ctx.restore()
    }

    function press(line) {
      preview = line
      const under = Engine.makeBoard(state)
      Engine.lift(under, line.cells)
      pressed = { under, color: level.palette[Engine.colorAt(state, line.cells[0])] }
      push({ fraction: 0, reverse: false })
    }

    function push({ fraction, reverse }) {
      if (!pressed) return
      if (motion.matches || fraction === 0) {
        draw()
        drawPreview()
        return
      }
      draw(pressed.under)
      sweepStrip(preview, fraction, reverse, pressed.color)
    }

    function cancel() {
      if (!active) return
      view.cancelAnimationFrame(active.frame)
      active.roll?.remove()
      active.resolve(false)
      active = null
    }

    function motionRun(length, drawFrame, roll) {
      cancel()
      return new Promise(resolve => {
        const start = view.performance.now()
        const run = { roll, resolve, frame: 0 }
        active = run
        function tick(time) {
          const t = clamp((time - start) / length)
          drawFrame(t)
          if (t < 1) run.frame = view.requestAnimationFrame(tick)
          else {
            roll?.remove()
            active = null
            draw()
            drawPreview()
            resolve(true)
          }
        }
        run.frame = view.requestAnimationFrame(tick)
      })
    }

    function cut(result, target, speed, suction = false, stroke = null) {
      preview = pressed = null
      const { cells, thawed } = result
      const color = level.palette[result.color]
      const tile = surface / state.size
      const reverse = stroke?.reverse ?? false
      const start = stroke?.fraction ?? 0
      const [lastX, lastY] = corner(reverse ? cells[0] : cells.at(-1))
      if (motion.matches) {
        draw()
        return Promise.resolve(true)
      }
      const roll = doc.createElement('canvas')
      roll.className = 'flying-roll'
      roll.width = roll.height = 116
      roll.setAttribute('aria-hidden', 'true')
      roll.hidden = true
      doc.body.append(roll)
      const rollCtx = roll.getContext('2d')
      const radius = clamp(8 + Math.sqrt(cells.length) * 3.6, 12, 25)
      const duration = (530 + Math.min(cells.length, 16) * 12) / speed
      const offset = start * .51

      return motionRun(duration * (1 - offset), elapsed => {
        const t = mix(offset, 1, elapsed)
        draw()
        if (motion.matches) { roll.hidden = true; return }
        particles(thawed, (t - .23) / .67)
        if (t < .51 && !suction) {
          sweepStrip(result, t / .51, reverse, color)
        }
        if (t >= .51) {
          const boardBox = canvas.getBoundingClientRect()
          const slotBox = target.getBoundingClientRect()
          const phase = clamp((t - .51) / .38)
          const impact = clamp((t - .89) / .11)
          const sx = boardBox.left + (lastX + tile * .5) / surface * boardBox.width
          const sy = boardBox.top + (lastY + tile * .5) / surface * boardBox.height
          const ex = slotBox.left + slotBox.width / 2
          const ey = slotBox.top + slotBox.height / 2
          const arc = 58 * 4 * phase * (1 - phase)
          const bounce = 13 * Math.sin(impact * Math.PI) * (1 - impact)
          const squash = Math.sin(impact * Math.PI * 2) * .21
          roll.hidden = false
          roll.style.transform = 'translate(' + (mix(sx, ex, phase) - 29) + 'px,' +
            (mix(sy, ey, phase) - arc - bounce - 29) + 'px) scale(' +
            (1 + squash) + ',' + (1 - squash) + ')'
          rollCtx.clearRect(0, 0, 116, 116)
          spiral(rollCtx, 58, 58, mix(radius * 1.7, 19, phase), color, t * TAU * 4, finish)
        }
      }, roll)
    }

    function breakIce(cells, speed) {
      return motionRun((motion.matches ? 170 : 410) / speed, t => {
        draw()
        particles(cells, t)
      })
    }

    return { show, setTheme, press, push, cut, breakIce, cancel }
  }

  return { create, thumbnail }
})
