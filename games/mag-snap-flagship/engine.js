(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MagnetEngine = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const COLORS = [null,
    { name: '玫红', ink: '#f75486', light: '#ffb1cb', dark: '#802048', glyph: '●' },
    { name: '琥珀', ink: '#ffb44c', light: '#ffe1a1', dark: '#925126', glyph: '◆' },
    { name: '薄荷', ink: '#43dcb7', light: '#b0ffe6', dark: '#1b7063', glyph: '✦' },
    { name: '湖蓝', ink: '#5a9eff', light: '#a8d4ff', dark: '#254f9b', glyph: '▲' },
    { name: '藤紫', ink: '#a986ff', light: '#dfcaff', dark: '#563795', glyph: '✚' },
    { name: '柠黄', ink: '#e6ec69', light: '#faffbb', dark: '#747a2d', glyph: '■' },
  ];
  const TYPES = ['storm', 'clear', 'shuffle'];

  function geometry(size) {
    const neighbors = Array.from({ length: size * size }, (_, i) => {
      const list = [];
      if (i >= size) list.push(i - size);
      if (i % size < size - 1) list.push(i + 1);
      if (i < size * (size - 1)) list.push(i + size);
      if (i % size > 0) list.push(i - 1);
      return list;
    });
    const rim = neighbors.map((list, i) => list.length < 4 ? i : -1).filter(i => i >= 0);
    return { size, neighbors, rim };
  }

  function layout(size, pixels, pairs = []) {
    const geo = geometry(size);
    const partner = new Int16Array(pixels.length).fill(-1);
    const source = new Int16Array(pixels.length).fill(-1);
    for (const [a, b] of pairs) {
      if (!geo.neighbors[a]?.includes(b) || !pixels[a] || pixels[a] !== pixels[b] ||
          partner[a] >= 0 || source[a] >= 0 || partner[b] >= 0 || source[b] >= 0) {
        throw new Error('双极共振配对必须是互不重叠的同色四邻铁片');
      }
      partner[a] = b;
      source[b] = a;
    }
    return { ...geo, pixels: Uint8Array.from(pixels), partner, source, pairs };
  }

  function exposed(level, board) {
    const flags = new Uint8Array(board.length);
    const empty = [];
    for (const i of level.rim) {
      flags[i] = 1;
      if (!board[i]) empty.push(i);
    }
    for (let head = 0; head < empty.length; head++) {
      for (const i of level.neighbors[empty[head]]) {
        if (flags[i]) continue;
        flags[i] = 1;
        if (!board[i]) empty.push(i);
      }
    }
    return flags;
  }

  function distance(a, b, size) {
    return Math.abs(a % size - b % size) + Math.abs(Math.floor(a / size) - Math.floor(b / size));
  }

  function changes(level, board, picked) {
    const bonus = [];
    for (const index of picked) {
      const other = level.partner[index];
      if (other >= 0 && board[other]) bonus.push({ index: other, from: index });
    }
    return bonus;
  }

  function scan(level, board, color, quota = 3, flags = exposed(level, board)) {
    const picked = [];
    const held = [];
    const limit = Math.min(3, quota);
    if (!COLORS[color] || limit <= 0) return { picked, held, bonus: [] };
    for (let i = 0; i < board.length; i++) {
      if (!flags[i] || board[i] !== color || level.source[i] >= 0) continue;
      if (picked.some(index => distance(index, i, level.size) < 3)) held.push(i);
      else if (picked.length < limit) picked.push(i);
    }
    return { picked, held, bonus: changes(level, board, picked) };
  }

  function remove(board, picked, bonus) {
    for (const index of picked) board[index] = 0;
    for (const { index } of bonus) board[index] = 0;
  }

  function create(level) {
    return {
      level, board: level.pixels.slice(), queues: level.queues.map(queue => queue.slice()),
      remaining: Uint16Array.from(level.cards, card => card.quota), slots: [-1, -1, -1, -1, -1],
      tools: { storm: true, clear: true, shuffle: true }, extra: false,
    };
  }

  function clone(state) {
    return {
      ...state, board: state.board.slice(), queues: state.queues.map(queue => queue.slice()),
      remaining: state.remaining.slice(), slots: state.slots.slice(), tools: { ...state.tools },
    };
  }

  function emptySlot(state) {
    const slot = state.slots.indexOf(-1);
    return slot === 4 && !state.extra ? -1 : slot;
  }

  function cardView(state, column, row = 0) {
    if (!Number.isInteger(column) || !Number.isInteger(row)) return null;
    const id = state.queues[column]?.[row];
    if (id === undefined) return null;
    const { blind, color } = state.level.cards[id];
    return { id, blind: blind && row > 0, color: blind && row > 0 ? 0 : color, quota: state.remaining[id] };
  }

  function preview(state, column) {
    const card = cardView(state, column);
    return card ? scan(state.level, state.board, card.color, card.quota) : null;
  }

  function settle(state, waves) {
    let flags;
    let fired;
    do {
      fired = false;
      for (let slot = 0; slot < state.slots.length; slot++) {
        const id = state.slots[slot];
        if (id < 0) continue;
        const color = state.level.cards[id].color;
        flags ??= exposed(state.level, state.board);
        const { picked, bonus } = scan(state.level, state.board, color, state.remaining[id], flags);
        if (!picked.length) continue;
        remove(state.board, picked, bonus);
        state.remaining[id] -= picked.length;
        if (!state.remaining[id]) state.slots[slot] = -1;
        if (waves) waves.push({ slot, id, color, picked, bonus, remaining: state.remaining[id] });
        flags = null;
        fired = true;
      }
    } while (fired);
  }

  function revealed(before, after) {
    return after.queues.flatMap((queue, column) => {
      const id = queue[0];
      return id !== undefined && id !== before.queues[column][0] && after.level.cards[id].blind ? [column] : [];
    });
  }

  function play(state, column, trace = true) {
    if (!Number.isInteger(column)) return null;
    const slot = emptySlot(state);
    if (slot < 0 || !state.queues[column]?.length) return null;
    const next = clone(state);
    const id = next.queues[column].shift();
    next.slots[slot] = id;
    const waves = trace ? [] : null;
    settle(next, waves);
    return trace ? { state: next, waves, seat: { slot, id }, reveals: revealed(state, next) } : next;
  }

  function status(state) {
    if (!state.board.some(Boolean)) return 'won';
    if (emptySlot(state) < 0 || !state.queues.some(queue => queue.length)) return 'blocked';
    return 'playing';
  }

  function unlock(state) {
    if (state.extra || status(state) === 'won') return null;
    return { state: { ...state, extra: true }, waves: [], reveals: [] };
  }

  function debit(state, color, count) {
    const ids = [...state.slots.filter(id => id >= 0), ...state.queues.flat()];
    for (const id of ids) {
      if (!count) break;
      if (state.level.cards[id].color !== color) continue;
      const paid = Math.min(state.remaining[id], count);
      state.remaining[id] -= paid;
      count -= paid;
    }
    if (count) throw new Error('铁片与配额不守恒');
    state.slots = state.slots.map(id => id >= 0 && state.remaining[id] ? id : -1);
    state.queues = state.queues.map(queue => queue.filter(id => state.remaining[id]));
  }

  function removeByTool(state, picked, waves) {
    const colors = new Map();
    for (const index of picked) {
      const color = state.board[index];
      if (!colors.has(color)) colors.set(color, []);
      colors.get(color).push(index);
    }
    for (const [color, targets] of colors) {
      const bonus = changes(state.level, state.board, targets);
      remove(state.board, targets, bonus);
      debit(state, color, targets.length);
      waves.push({ slot: -1, color, picked: targets, bonus });
    }
  }

  function reorder(state) {
    const queue = state.queues.flat();
    if (queue.length < 2) return false;
    const flags = exposed(state.level, state.board);
    const ranked = queue.map((id, order) => {
      const { color } = state.level.cards[id];
      return { id, order, ready: scan(state.level, state.board, color, state.remaining[id], flags).picked.length };
    }).sort((a, b) => b.ready - a.ready || a.order - b.order);
    const next = [[], [], []];
    ranked.forEach(({ id }, index) => next[index % 3].push(id));
    if (next.every((column, i) => column.join() === state.queues[i].join())) {
      const [a, b] = next.map((column, i) => column.length ? i : -1).filter(i => i >= 0);
      [next[a][0], next[b][0]] = [next[b][0], next[a][0]];
    }
    state.queues = next;
    return true;
  }

  function useTool(state, type, color) {
    if (!TYPES.includes(type) || !state.tools[type] || status(state) === 'won') return null;
    const next = clone(state);
    const waves = [];
    if (type === 'shuffle') {
      if (!reorder(next)) return null;
    } else {
      const flags = exposed(next.level, next.board);
      const targets = [];
      for (let i = 0; i < next.board.length; i++) {
        if (!next.board[i] || next.level.source[i] >= 0) continue;
        if (type === 'clear' ? next.board[i] === color : flags[i]) targets.push(i);
      }
      if (!targets.length) return null;
      removeByTool(next, type === 'storm' ? targets.slice(0, 6) : targets, waves);
      settle(next, waves);
    }
    next.tools[type] = false;
    return { state: next, waves, reveals: revealed(state, next) };
  }

  function ledger(state) {
    const tiles = new Uint16Array(COLORS.length);
    const reserve = new Uint16Array(COLORS.length);
    const quotas = new Uint16Array(COLORS.length);
    state.board.forEach((color, i) => {
      if (!color) return;
      tiles[color]++;
      if (state.level.source[i] >= 0) reserve[color]++;
    });
    state.remaining.forEach((quota, id) => { quotas[state.level.cards[id].color] += quota; });
    return { tiles, reserve, quotas };
  }

  function key(state) {
    return `${String.fromCharCode(...state.board)}|${state.queues.map(queue => queue.join()).join('/')}|${state.slots.join()}|${String.fromCharCode(...state.remaining)}`;
  }

  // 广度优先遍历三列合法入座动作。等价状态只保留第一次到达的路径。
  function solve(start, maxStates = 30000) {
    const nodes = [{ state: start, parent: -1, column: -1 }];
    const seen = new Set([key(start)]);
    for (let head = 0; head < nodes.length; head++) {
      const { state } = nodes[head];
      nodes[head].state = null;
      const result = status(state);
      if (result === 'won') {
        const path = [];
        for (let node = nodes[head]; node.parent >= 0; node = nodes[node.parent]) path.push(node.column);
        return { path: path.reverse(), visited: seen.size, exhausted: false };
      }
      if (result === 'blocked') continue;
      for (let column = 0; column < state.queues.length; column++) {
        const next = play(state, column, false);
        if (!next) continue;
        const id = key(next);
        if (seen.has(id)) continue;
        if (seen.size >= maxStates) return { path: null, visited: seen.size, exhausted: true };
        seen.add(id);
        nodes.push({ state: next, parent: head, column });
      }
    }
    return { path: null, visited: seen.size, exhausted: false };
  }

  return { COLORS, layout, exposed, distance, scan, remove, create, emptySlot, cardView, preview,
    play, status, unlock, useTool, ledger, solve };
});
