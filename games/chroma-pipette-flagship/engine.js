(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else if (typeof define === 'function' && define.amd) define([], factory);
  else root.PipetteEngine = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const BATCH_LIMIT = 6;
  const COLORS = [
    null,
    { name: '松石青', hex: '#318d85', light: '#77c3b2', dark: '#216b66' },
    { name: '海沫蓝', hex: '#79b4b9', light: '#addaD7', dark: '#4c929f' },
    { name: '朱砂红', hex: '#cd614b', light: '#f19478', dark: '#a54438' },
    { name: '蜜金黄', hex: '#e2ab54', light: '#f4cf83', dark: '#bc8033' },
    { name: '苔藓绿', hex: '#71945b', light: '#a6bd78', dark: '#50763f' },
    { name: '烟紫', hex: '#8d80ae', light: '#baabd5', dark: '#6b5b92' },
    { name: '杏仁白', hex: '#e4ceaa', light: '#f7e7ca', dark: '#c5a781' },
    { name: '陶土褐', hex: '#ad765b', light: '#d3a183', dark: '#865644' },
    { name: '薄荷绿', hex: '#a0bc91', light: '#c6dab1', dark: '#74966d' },
    { name: '靛青', hex: '#4e6f87', light: '#82a0b3', dark: '#36566f' },
    { name: '浅霁蓝', hex: '#a9ccda', light: '#d0e8ec', dark: '#80aabf' },
    { name: '藕粉', hex: '#cd8d98', light: '#edb7bc', dark: '#aa6679' }
  ];

  function makeGrid(width, height) {
    const size = width * height;
    const links = Array.from({ length: size }, (_, i) => {
      const x = i % width;
      return [i >= width ? i - width : -1, x + 1 < width ? i + 1 : -1,
        i + width < size ? i + width : -1, x > 0 ? i - 1 : -1];
    });
    const rim = links.flatMap((neighbors, i) => neighbors.includes(-1) ? [i] : []);
    return { width, height, size, links, rim };
  }

  function edgeMask(board, grid) {
    const seen = new Uint8Array(grid.size);
    const edges = new Uint8Array(grid.size);
    const queue = [];
    for (const i of grid.rim) {
      if (board[i]) edges[i] = 1;
      else {
        seen[i] = 1;
        queue.push(i);
      }
    }
    for (let cursor = 0; cursor < queue.length; cursor++) {
      for (const next of grid.links[queue[cursor]]) {
        if (next < 0 || seen[next]) continue;
        if (board[next]) edges[next] = 1;
        else {
          seen[next] = 1;
          queue.push(next);
        }
      }
    }
    return edges;
  }

  function largestEdgeGroup(board, grid, color, edges) {
    const seen = new Uint8Array(grid.size);
    let largest = [];
    for (let i = 0; i < grid.size; i++) {
      if (!edges[i] || board[i] !== color || seen[i]) continue;
      const group = [i];
      seen[i] = 1;
      for (let cursor = 0; cursor < group.length; cursor++) {
        for (const next of grid.links[group[cursor]]) {
          if (next < 0 || seen[next] || !edges[next] || board[next] !== color) continue;
          seen[next] = 1;
          group.push(next);
        }
      }
      if (group.length > largest.length) largest = group;
    }
    return largest;
  }

  function crackGlaze(working, gold, grid, point, events, reserved) {
    let pivot = point;
    while (gold[pivot]) {
      const neighbors = grid.links[pivot].filter(i => i >= 0 && working[i] && !reserved?.has(i));
      let next = neighbors.find(i => working[i] === events[events.length - 1].color);
      if (next === undefined && neighbors.length) {
        const edges = edgeMask(working, grid);
        next = neighbors.find(i => edges[i]);
      }
      if (next === undefined) break;
      events.push({ index: next, from: pivot, color: working[next], free: true, gold: !!gold[next] });
      working[next] = 0;
      pivot = next;
    }
    return pivot;
  }

  function planBatch(board, gold, grid, color, quota = BATCH_LIMIT, options = {}) {
    const limit = Math.min(BATCH_LIMIT, Math.floor(quota));
    if (!color || limit < 1) return null;
    const edges = options.edges || edgeMask(board, grid);
    const forced = options.start !== undefined;
    if (forced && (!edges[options.start] || board[options.start] !== color)) return null;
    const group = forced ? [] : largestEdgeGroup(board, grid, color, edges);
    if (!forced && !group.length) return null;

    const eligible = new Uint8Array(grid.size);
    if (forced) {
      for (let i = 0; i < grid.size; i++) eligible[i] = Number(edges[i] && board[i] === color);
    } else {
      for (const i of group) eligible[i] = 1;
    }
    const working = board.slice();
    const degree = (i) => grid.links[i].filter(next => next >= 0 && eligible[next] && working[next]).length;
    let point = forced ? options.start : group.reduce((best, i) => {
      const difference = degree(i) - degree(best);
      return difference < 0 || (difference === 0 && i < best) ? i : best;
    });
    let direction = -1;
    let previous = -1;
    let paid = 0;
    const events = [];

    while (point >= 0 && paid < limit) {
      events.push({ index: point, from: previous, color, free: false, gold: !!gold[point] });
      working[point] = 0;
      paid++;
      const pivot = crackGlaze(working, gold, grid, point, events);
      if (pivot !== point) {
        direction = grid.links[events[events.length - 1].from].indexOf(pivot);
        if (events[events.length - 1].color === color) {
          const opened = edgeMask(working, grid);
          for (const next of grid.links[pivot]) {
            if (next >= 0 && opened[next] && working[next] === color) eligible[next] = 1;
          }
        }
      }
      previous = pivot;
      if (paid === limit) break;
      const neighbors = grid.links[pivot];
      const straight = neighbors[direction];
      if (straight >= 0 && eligible[straight] && working[straight]) {
        point = straight;
        continue;
      }
      point = -1;
      for (let side = 0; side < neighbors.length; side++) {
        const next = neighbors[side];
        if (next < 0 || !eligible[next] || !working[next]) continue;
        if (point < 0 || degree(next) < degree(point) ||
            (degree(next) === degree(point) && next < point)) point = next;
      }
      direction = neighbors.indexOf(point);
    }
    return { color, paid, events };
  }

  function colorCounts(board) {
    const counts = Array(COLORS.length).fill(0);
    for (const color of board) if (color) counts[color]++;
    return counts;
  }

  function revealHeads(queues) {
    for (const queue of queues) {
      if (queue[0]?.blind) queue[0] = { ...queue[0], blind: false };
    }
  }

  function createState(level) {
    const counts = colorCounts(level.tiles);
    const initial = counts.reduce((sum, count) => sum + count, 0);
    const queues = level.queues.map(queue => queue.slice());
    revealHeads(queues);
    return {
      level, grid: level.grid || makeGrid(level.width, level.height),
      board: level.tiles.slice(), gold: level.gold, counts, initial, remaining: initial,
      queues, slots: Array(4).fill(null), cursor: 0, moves: 0,
      uses: { super: 1, targeted: 1, shuffle: 1 },
      paid: Array(COLORS.length).fill(0), free: Array(COLORS.length).fill(0),
      assisted: Array(COLORS.length).fill(0), waste: 0
    };
  }

  function cloneState(state) {
    return {
      ...state, board: state.board.slice(), counts: state.counts.slice(),
      queues: state.queues.map(queue => queue.slice()), slots: state.slots.slice(),
      uses: { ...state.uses }, paid: state.paid.slice(), free: state.free.slice(),
      assisted: state.assisted.slice()
    };
  }

  function visibleCard(state, column, depth = 0) {
    const card = state.queues[column]?.[depth];
    if (!card) return null;
    if (depth > 0 && card.blind) return { id: card.id, blind: true };
    return { ...card, blind: false };
  }

  function seatCard(state, column) {
    const queue = state.queues[column];
    const slot = state.slots.indexOf(null);
    if (slot < 0 || !queue?.length || !state.remaining) return null;
    const card = queue.shift();
    state.slots[slot] = { ...card, blind: false, remaining: card.capacity };
    state.moves++;
    revealHeads(state.queues);
    return { slot, card };
  }

  function clearEvents(state, events, assist = false) {
    for (const event of events) {
      state.board[event.index] = 0;
      state.counts[event.color]--;
      state.remaining--;
      const ledger = assist ? state.assisted : event.free ? state.free : state.paid;
      ledger[event.color]++;
    }
  }

  function releaseEmptySlots(state) {
    for (let i = 0; i < state.slots.length; i++) {
      const card = state.slots[i];
      if (!card || state.counts[card.color]) continue;
      state.waste += card.remaining;
      state.slots[i] = null;
    }
  }

  function nextWork(state) {
    const edges = edgeMask(state.board, state.grid);
    for (let offset = 0; offset < state.slots.length; offset++) {
      const slot = (state.cursor + offset) % state.slots.length;
      const card = state.slots[slot];
      if (!card) continue;
      if (!state.counts[card.color]) return { slot, color: card.color, paid: 0, events: [] };
      const plan = planBatch(state.board, state.gold, state.grid, card.color, card.remaining, { edges });
      if (plan) return { ...plan, slot };
    }
    return null;
  }

  function applyWork(state, work) {
    const card = state.slots[work.slot];
    clearEvents(state, work.events);
    const remaining = card.remaining - work.paid;
    state.slots[work.slot] = remaining ? { ...card, remaining } : null;
    state.cursor = (work.slot + 1) % state.slots.length;
    releaseEmptySlots(state);
  }

  function drain(state) {
    let work;
    while ((work = nextWork(state))) applyWork(state, work);
    return state;
  }

  function playCard(state, column) {
    const next = cloneState(state);
    return seatCard(next, column) ? drain(next) : null;
  }

  function unlockSlot(state) {
    if (state.slots.length !== 4 || !state.remaining) return false;
    state.slots.push(null);
    return true;
  }

  function planTool(state, tool, target) {
    if (!state.uses[tool] || !state.remaining) return null;
    if (tool === 'shuffle') {
      const cards = state.queues.flat().concat(state.slots.filter(Boolean));
      return cards.length > 1 || state.slots.some(Boolean) ? { tool, events: [] } : null;
    }
    const edges = edgeMask(state.board, state.grid);
    if (tool === 'targeted') {
      if (!Number.isInteger(target) || !edges[target]) return null;
      const plan = planBatch(state.board, state.gold, state.grid, state.board[target], BATCH_LIMIT,
        { edges, start: target });
      return { tool, ...plan };
    }
    if (tool !== 'super' || !COLORS[target]) return null;
    const selection = new Set();
    for (let i = 0; i < state.grid.size; i++) {
      if (edges[i] && state.board[i] === target) selection.add(i);
    }
    if (!selection.size) return null;
    const working = state.board.slice();
    const events = [];
    for (const index of selection) {
      events.push({ index, color: target, from: -1, free: false, gold: !!state.gold[index] });
      working[index] = 0;
      crackGlaze(working, state.gold, state.grid, index, events, selection);
    }
    return { tool, color: target, events };
  }

  function applyTool(state, plan) {
    if (!plan || !state.uses[plan.tool] || !state.remaining) return false;
    if (plan.tool === 'shuffle') {
      const edges = edgeMask(state.board, state.grid);
      const exposed = new Set(state.board.filter((color, i) => color && edges[i]));
      const cards = state.queues.flat().concat(state.slots.filter(Boolean).map(card => ({
        id: card.id, color: card.color, capacity: card.remaining, blind: false
      })));
      cards.sort((a, b) => Number(exposed.has(b.color)) - Number(exposed.has(a.color)) || b.id - a.id);
      state.queues = [[], [], []];
      state.slots.fill(null);
      state.cursor = 0;
      cards.forEach((card, i) => state.queues[i % 3].push(card));
      revealHeads(state.queues);
    } else {
      clearEvents(state, plan.events, true);
      releaseEmptySlots(state);
    }
    state.uses[plan.tool]--;
    return true;
  }

  function exactFinish(state) {
    return !state.remaining && !state.waste && state.queues.every(queue => !queue.length) &&
      state.slots.every(slot => !slot);
  }

  function stateKey(state, exact) {
    const heads = state.queues.map(queue => queue[0]?.id || 0).join('.');
    const slots = state.slots.map(card => card ? card.id + ':' + card.remaining : '-').join('.');
    return String.fromCharCode(...state.board) + '|' + heads + '|' + slots + '|' + state.cursor +
      (exact ? '|' + state.waste : '');
  }

  function breadthFirst(start, options = {}) {
    const width = options.width ?? 24;
    const exact = !!options.exact;
    const finished = exact ? exactFinish : (state) => state.remaining === 0;
    if (finished(start)) return { moves: [], state: start, visited: 1 };
    const score = (state) => state.remaining * 8 + state.slots.filter(Boolean).length * 7 +
      (exact ? state.waste * 300 : 0);
    let frontier = [{ state: start, moves: [] }];
    const seen = new Set([stateKey(start, exact)]);
    let visited = 1;
    while (frontier.length) {
      const layer = [];
      for (const { state, moves } of frontier) {
        for (let column = 0; column < 3; column++) {
          if (!state.queues[column].length || !state.slots.includes(null)) continue;
          const next = playCard(state, column);
          visited++;
          const nextMoves = moves.concat(column);
          if (finished(next)) return { moves: nextMoves, state: next, visited };
          if ((exact && next.waste) || !next.remaining || !next.slots.includes(null)) continue;
          const key = stateKey(next, exact);
          if (seen.has(key)) continue;
          seen.add(key);
          layer.push({ state: next, moves: nextMoves, score: score(next) });
        }
      }
      layer.sort((a, b) => a.score - b.score);
      frontier = layer.slice(0, width);
    }
    return null;
  }

  return {
    BATCH_LIMIT, COLORS, makeGrid, edgeMask, largestEdgeGroup, planBatch, colorCounts,
    createState, cloneState, visibleCard, seatCard, nextWork, applyWork, drain, playCard,
    unlockSlot, planTool, applyTool, exactFinish, breadthFirst
  };
}));
