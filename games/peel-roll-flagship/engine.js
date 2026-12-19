(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory()
  else root.PeelEngine = factory()
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict'

  const FREE_SLOTS = 4
  const SIDES = [-1, 1]

  function neighbor(size, index, dx, dy) {
    if (index < 0 || index >= size * size) return -1
    const x = index % size + dx
    const y = Math.floor(index / size) + dy
    return x < 0 || y < 0 || x >= size || y >= size ? -1 : y * size + x
  }

  function makeBoard(level) {
    return {
      size: level.size,
      top: Int8Array.from(level.top),
      lower: Int8Array.from(level.lower),
      ice: Uint8Array.from(level.ice),
      left: level.top.filter(color => color >= 0).length +
        level.lower.filter(color => color >= 0).length
    }
  }

  function colorAt(board, index) {
    return board.top[index] >= 0 ? board.top[index] : board.lower[index]
  }

  function heightAt(board, index) {
    return Number(board.top[index] >= 0) + Number(board.lower[index] >= 0)
  }

  function exposed(board, index, dir, side) {
    if (index < 0 || index >= board.top.length || board.ice[index]) return false
    const height = heightAt(board, index)
    if (!height) return false
    const adjacent = dir === 'h'
      ? neighbor(board.size, index, 0, side)
      : neighbor(board.size, index, side, 0)
    return heightAt(board, adjacent) < height
  }

  function strip(board, index, dir, side, limit = Infinity) {
    if ((dir !== 'h' && dir !== 'v') || !SIDES.includes(side) || limit < 1 ||
        !exposed(board, index, dir, side)) return []
    const color = colorAt(board, index)
    const height = heightAt(board, index)
    const dx = Number(dir === 'h')
    const dy = Number(dir === 'v')
    const matches = cell => exposed(board, cell, dir, side) &&
      colorAt(board, cell) === color && heightAt(board, cell) === height
    let start = index
    while (matches(neighbor(board.size, start, -dx, -dy))) {
      start = neighbor(board.size, start, -dx, -dy)
    }
    const run = []
    let cell = start
    while (matches(cell)) {
      run.push(cell)
      cell = neighbor(board.size, cell, dx, dy)
    }
    const offset = Math.max(0, Math.min(run.indexOf(index), run.length - limit))
    return run.slice(offset, offset + limit)
  }

  function strips(board, directions = ['h', 'v']) {
    const result = []
    for (const dir of directions) {
      for (const side of SIDES) {
        const dx = Number(dir === 'h')
        const dy = Number(dir === 'v')
        for (let index = 0; index < board.top.length; index++) {
          if (!exposed(board, index, dir, side)) continue
          const previous = neighbor(board.size, index, -dx, -dy)
          const color = colorAt(board, index)
          const height = heightAt(board, index)
          if (exposed(board, previous, dir, side) &&
              colorAt(board, previous) === color && heightAt(board, previous) === height) continue
          const cells = []
          let cell = index
          while (exposed(board, cell, dir, side) && colorAt(board, cell) === color &&
                 heightAt(board, cell) === height) {
            cells.push(cell)
            cell = neighbor(board.size, cell, dx, dy)
          }
          result.push({ index, dir, side, color, cells })
        }
      }
    }
    return result
  }

  function lift(board, cells) {
    const thawed = new Set()
    for (const cell of cells) {
      if (board.top[cell] >= 0) board.top[cell] = -1
      else board.lower[cell] = -1
      board.left--
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const adjacent = neighbor(board.size, cell, dx, dy)
        if (board.ice[adjacent]) thawed.add(adjacent)
      }
    }
    for (const cell of thawed) board.ice[cell] = 0
    return Array.from(thawed)
  }

  function revealHeads(state) {
    for (const lane of state.queues) {
      if (lane[0]) state.revealed.add(lane[0].id)
    }
  }

  function create(level) {
    const state = {
      ...makeBoard(level),
      queues: level.queues.map(lane => lane.slice()),
      slots: Array(FREE_SLOTS + 1).fill(null),
      revealed: new Set(),
      extra: false,
      used: { suction: false, reorder: false, hammer: false },
      cuts: 0
    }
    revealHeads(state)
    return state
  }

  function isHidden(state, card) {
    return Boolean(card.blind && !state.revealed.has(card.id))
  }

  function seat(state, lane, slot, dir) {
    if ((dir !== 'h' && dir !== 'v') || !Number.isInteger(slot) || slot < 0 ||
        slot >= FREE_SLOTS + Number(state.extra) || state.slots[slot]) return null
    const card = state.queues[lane]?.[0]
    if (!card) return null
    state.queues[lane].shift()
    state.slots[slot] = { ...card, dir, remaining: card.quota }
    revealHeads(state)
    return state.slots[slot]
  }

  function preview(state, tool, index, side) {
    if (!tool || colorAt(state, index) !== tool.color) return []
    return strip(state, index, tool.dir, side, tool.remaining ?? tool.quota)
  }

  function finishCut(state, slot, cells) {
    const tool = state.slots[slot]
    const thawed = lift(state, cells)
    tool.remaining -= cells.length
    const full = tool.remaining === 0
    if (full) state.slots[slot] = null
    state.cuts++
    return { slot, color: tool.color, dir: tool.dir, cells, thawed, full }
  }

  function peel(state, slot, index, side) {
    const cells = preview(state, state.slots[slot], index, side)
    return cells.length ? finishCut(state, slot, cells) : null
  }

  function unlock(state) {
    if (state.extra) return false
    state.extra = true
    return true
  }

  function suction(state, slot) {
    const tool = state.slots[slot]
    if (!tool || state.used.suction) return null
    const cells = []
    for (let index = 0; index < state.top.length && cells.length < tool.remaining; index++) {
      if (!state.ice[index] && colorAt(state, index) === tool.color) cells.push(index)
    }
    if (!cells.length) return null
    state.used.suction = true
    return finishCut(state, slot, cells)
  }

  function reorder(state) {
    if (state.used.reorder) return false
    const cards = state.queues.flat()
    if (cards.length < 2) return false
    // 每列原有的长度保持一致，列内深处的工具也能提前来到队首。
    cards.unshift(cards.pop())
    for (let lane = 0; lane < state.queues.length; lane++) {
      state.queues[lane] = cards.splice(0, state.queues[lane].length)
    }
    state.used.reorder = true
    revealHeads(state)
    return true
  }

  function hammer(state) {
    if (state.used.hammer) return []
    const thawed = []
    for (let index = 0; index < state.ice.length; index++) {
      if (state.ice[index]) thawed.push(index)
    }
    if (!thawed.length) return thawed
    state.ice.fill(0)
    state.used.hammer = true
    return thawed
  }

  function quotaByColor(level) {
    const paint = Array(level.palette.length).fill(0)
    const tools = paint.slice()
    for (const layer of [level.top, level.lower]) {
      for (const color of layer) if (color >= 0) paint[color]++
    }
    for (const card of level.queues.flat()) tools[card.color] += card.quota
    return { paint, tools }
  }

  // 沿给定的几何刮剥顺序，广度优先搜索三列取牌、四槽分配和刮刀方向。
  // 取牌可以推迟到某列的工具首次需要时，期间经过的队首仍必须逐一入槽。
  function solve(level) {
    const board = makeBoard(level)
    const route = level.route
    const demand = Array(route.length + 1)
    demand[route.length] = Array(level.palette.length * 2).fill(0)
    for (let step = route.length - 1; step >= 0; step--) {
      const cut = route[step]
      demand[step] = demand[step + 1].slice()
      demand[step][cut.color * 2 + Number(cut.dir === 'v')] += cut.count
    }
    let frontier = [{ heads: [0, 0, 0], slots: Array(FREE_SLOTS).fill(null), parent: null }]
    let expanded = 0

    for (let step = 0; step < route.length; step++) {
      const cut = route[step]
      if (colorAt(board, cut.index) !== cut.color) return null
      const cells = strip(board, cut.index, cut.dir, cut.side)
      if (cells.length !== cut.count) return null
      lift(board, cells)
      const next = new Map()

      function take(node, slot, actions) {
        const tool = node.slots[slot]
        if (tool.color !== cut.color || tool.dir !== cut.dir || tool.remaining < cut.count) return
        const slots = node.slots.slice()
        const remaining = tool.remaining - cut.count
        slots[slot] = remaining ? { ...tool, remaining } : null
        const key = node.heads.join(',') + '|' + slots.filter(Boolean)
          .map(item => item.id + item.dir + item.remaining).sort().join(',')
        if (!next.has(key)) next.set(key, {
          heads: node.heads, slots, parent: node.origin ?? node,
          actions: [...actions, { type: 'peel', slot, index: cut.index, side: cut.side }]
        })
      }

      function throughLane(node, lane, actions) {
        const slot = node.slots.indexOf(null)
        const card = level.queues[lane][node.heads[lane]]
        if (!card || slot < 0) return
        const heads = node.heads.slice()
        heads[lane]++
        for (const dir of ['h', 'v']) {
          const alreadySeated = node.slots.reduce((total, tool) =>
            total + (tool && tool.color === card.color && tool.dir === dir ? tool.remaining : 0), 0)
          if (card.quota + alreadySeated > demand[step][card.color * 2 + Number(dir === 'v')]) continue
          const slots = node.slots.slice()
          slots[slot] = { ...card, remaining: card.quota, dir }
          const seated = { heads, slots, origin: node.origin ?? node }
          const path = [...actions, { type: 'seat', lane, slot, dir }]
          take(seated, slot, path)
          throughLane(seated, lane, path)
        }
      }

      for (const node of frontier) {
        expanded++
        node.slots.forEach((tool, slot) => { if (tool) take(node, slot, []) })
        for (let lane = 0; lane < level.queues.length; lane++) throughLane(node, lane, [])
      }
      frontier = Array.from(next.values())
      if (!frontier.length) return null
    }

    let node = frontier.find(item => item.slots.every(tool => !tool) &&
      item.heads.every((head, lane) => head === level.queues[lane].length))
    if (!node || board.left) return null
    const batches = []
    while (node.parent) {
      batches.push(node.actions)
      node = node.parent
    }
    return { actions: batches.reverse().flat(), expanded }
  }

  return {
    FREE_SLOTS, neighbor, makeBoard, colorAt, heightAt, strip, strips, lift,
    create, isHidden, seat, preview, peel, unlock, suction, reorder, hammer,
    quotaByColor, solve
  }
})
