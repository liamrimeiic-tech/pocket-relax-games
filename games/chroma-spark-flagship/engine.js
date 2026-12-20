(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else if (typeof define === 'function' && define.amd) define([], factory);
  else root.SparkEngine = factory();
}(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const BATCH = 8;
  const FREE_LAMPS = 4;
  const PALETTE = [
    { name: '朱砂', ink: '#ff716e', light: '#ffc0a1', shade: '#af3e58' },
    { name: '蜜金', ink: '#ffb95f', light: '#ffdda0', shade: '#ae6843' },
    { name: '青黛', ink: '#64c9cf', light: '#b4f3ed', shade: '#367d92' },
    { name: '藤紫', ink: '#ad92f2', light: '#e4c9ff', shade: '#6952a1' },
    { name: '苔绿', ink: '#a6cd85', light: '#e1efad', shade: '#5e875c' },
    { name: '月白', ink: '#edd5b7', light: '#ffeed4', shade: '#a98a85' }
  ];

  function random(seed) {
    let x = seed >>> 0;
    return function () {
      x = (x + 0x6d2b79f5) >>> 0;
      let n = Math.imul(x ^ (x >>> 15), 1 | x);
      n ^= n + Math.imul(n ^ (n >>> 7), 61 | n);
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeBoard(size, cells, fuses = []) {
    const neighbors = cells.map((_, id) => {
      const row = Math.floor(id / size);
      const col = id % size;
      const links = [];
      if (row > 0) links.push(id - size);
      if (col > 0) links.push(id - 1);
      if (col < size - 1) links.push(id + 1);
      if (row < size - 1) links.push(id + size);
      return links;
    });
    return {
      size, cells: cells.slice(), neighbors, fuses: new Set(fuses),
      live: cells.filter(color => color >= 0).length
    };
  }

  function colorCounts(board) {
    const counts = PALETTE.map(() => 0);
    board.cells.forEach(color => { if (color >= 0) counts[color] += 1; });
    return counts;
  }

  function exterior(board) {
    const { cells, neighbors } = board;
    const air = new Uint8Array(cells.length);
    const edge = new Uint8Array(cells.length);
    const queue = [];
    function visit(id) {
      if (cells[id] >= 0) edge[id] = 1;
      else if (!air[id]) {
        air[id] = 1;
        queue.push(id);
      }
    }
    neighbors.forEach((links, id) => { if (links.length < 4) visit(id); });
    for (let i = 0; i < queue.length; i += 1) neighbors[queue[i]].forEach(visit);
    return { air, edge };
  }

  function entrances(board) {
    const { edge } = exterior(board);
    const first = PALETTE.map(() => -1);
    board.cells.forEach((color, id) => {
      if (color >= 0 && edge[id] && first[color] < 0) first[color] = id;
    });
    return first;
  }

  function buildPlan(board, color, quota, entry, mode) {
    const plan = { entry, color, quota, paid: 0, free: 0, steps: [], cuts: [], dark: [] };
    if (entry < 0 || quota < 1) return plan;

    const { cells, neighbors, fuses } = board;
    const visited = new Uint8Array(cells.length);
    const hit = new Uint8Array(cells.length);
    const frontier = [{ id: entry, parent: -1, depth: 0 }];
    visited[entry] = 1;
    let charged = 0;

    function ignite(id, parent, depth, kind) {
      hit[id] = 1;
      const fuse = fuses.has(id);
      plan.steps.push({ id, parent, depth, color: cells[id], kind, fuse });
      if (kind === '火种') plan.paid += 1;
      if (kind === '引信') plan.free += 1;
      else charged += 1;
      if (!fuse) return;

      // 同色邻格优先，其余沿十字按格号取位。每颗星最多送出两格火。
      const links = neighbors[id].slice().sort((a, b) => (
        Number(cells[b] === cells[id]) - Number(cells[a] === cells[id]) || a - b
      ));
      let donated = 0;
      for (const next of links) {
        if (cells[next] < 0 || hit[next]) continue;
        donated += 1;
        ignite(next, id, depth + 1, '引信');
        if (donated === 2) break;
      }
    }

    for (let i = 0; i < frontier.length; i += 1) {
      const { id, parent, depth } = frontier[i];
      if (charged < quota && !hit[id]) {
        ignite(id, parent, depth, mode === '吸清' ? '吸清' : '火种');
      }
      for (const next of neighbors[id]) {
        if (cells[next] !== color || visited[next]) continue;
        visited[next] = 1;
        frontier.push({ id: next, parent: id, depth: depth + 1 });
      }
      if (mode !== '外缘' && i + 1 === frontier.length) {
        if (charged >= quota) break;
        const next = cells.findIndex((value, id) => value === color && !visited[id] && !hit[id]);
        if (next >= 0) {
          visited[next] = 1;
          frontier.push({ id: next, parent: -1, depth: depth + 1 });
        }
      }
    }

    const remaining = new Set();
    for (const node of frontier) {
      if (hit[node.id]) continue;
      remaining.add(node.id);
    }
    for (const step of plan.steps) {
      for (const next of neighbors[step.id]) {
        if (cells[next] < 0 || hit[next]) continue;
        if (charged === quota && cells[next] === color && step.color === color && (mode !== '外缘' || visited[next])) {
          plan.cuts.push({ from: step.id, to: next });
        }
        remaining.add(next);
      }
    }
    plan.dark = [...remaining];
    return plan;
  }

  function planBurn(board, color, quota, options = {}) {
    const requested = Math.min(BATCH, Math.max(0, Math.floor(quota) || 0));
    const outer = options.entry ?? entrances(board)[color] ?? -1;
    const candidate = outer === -1 && options.through ? board.cells.indexOf(color) : outer;
    const entry = Number.isInteger(candidate) && Number.isInteger(color) && color >= 0 && board.cells[candidate] === color
      ? candidate : -1;
    return buildPlan(board, color, requested, entry, options.through ? '贯通' : '外缘');
  }

  function planSuction(board, target) {
    const color = Number.isInteger(target) ? board.cells[target] ?? -1 : -1;
    return buildPlan(board, color, BATCH, color >= 0 ? target : -1, '吸清');
  }

  function applyPlan(board, plan) {
    for (const { id } of plan.steps) {
      if (board.cells[id] < 0) continue;
      board.cells[id] = -1;
      board.live -= 1;
    }
  }

  function revealHeads(state, result) {
    for (const lane of state.lanes) {
      const head = lane[0];
      if (!head || head.revealed) continue;
      head.revealed = true;
      result?.reveals.push(head.id);
    }
  }

  function createGame(level) {
    const state = {
      level, board: makeBoard(level.size, level.cells, level.fuses),
      lamps: Array(FREE_LAMPS + 1).fill(null), extra: false,
      lanes: level.lanes.map(lane => lane.map(card => ({ ...card, revealed: !card.blind }))),
      tools: { through: 1, suction: 1, shuffle: 1 },
      history: [], burned: { paid: PALETTE.map(() => 0), free: PALETTE.map(() => 0), aid: PALETTE.map(() => 0) }
    };
    revealHeads(state);
    return state;
  }

  function visibleCard(card) {
    if (!card) return null;
    if (card.blind && !card.revealed) return { id: card.id, hidden: true };
    return { id: card.id, color: card.color, quota: card.quota, hidden: false };
  }

  function openLamp(state) {
    return state.lamps.slice(0, FREE_LAMPS + Number(state.extra)).indexOf(null);
  }

  function status(state) {
    if (state.board.live === 0) return 'cleared';
    if (openLamp(state) < 0 || state.lanes.every(lane => lane.length === 0)) return 'stalled';
    return 'playing';
  }

  function resultFor(state, ok, reason = '') {
    return { ok, reason, batches: [], reveals: [], retired: [], status: status(state) };
  }

  function applyBatch(state, plan, result, lamp = -1) {
    if (!plan.steps.length) return;
    applyPlan(state.board, plan);
    result.batches.push({ ...plan, lamp });
    for (const step of plan.steps) {
      const group = step.kind === '火种' ? 'paid' : step.kind === '引信' ? 'free' : 'aid';
      state.burned[group][step.color] += 1;
    }
  }

  function retire(state, index, result) {
    result.retired.push(state.lamps[index].id);
    state.lamps[index] = null;
  }

  function settle(state, result) {
    let progressed = true;
    while (progressed && state.board.live > 0) {
      progressed = false;
      for (let i = 0; i < state.lamps.length; i += 1) {
        const card = state.lamps[i];
        if (!card) continue;
        const plan = planBurn(state.board, card.color, card.quota);
        applyBatch(state, plan, result, i);
        card.quota -= plan.paid;
        if (card.quota === 0 || !state.board.cells.includes(card.color)) retire(state, i, result);
        if (plan.steps.length) progressed = true;
        if (state.board.live === 0) break;
      }
    }
    if (state.board.live === 0) {
      state.lamps.forEach((card, index) => { if (card) retire(state, index, result); });
    }
    result.status = status(state);
    return result;
  }

  function takeHead(state, lane, lamp, result) {
    const card = state.lanes[lane].shift();
    state.lamps[lamp] = card;
    result.card = card.id;
    result.lamp = lamp;
    revealHeads(state, result);
    return card;
  }

  function seat(state, lane) {
    if (state.board.live === 0) return resultFor(state, false, '已通关');
    if (!state.lanes[lane]?.length) return resultFor(state, false, '队列已空');
    const lamp = openLamp(state);
    if (lamp < 0) return resultFor(state, false, '灯台已满');
    const result = resultFor(state, true);
    takeHead(state, lane, lamp, result);
    state.history.push({ kind: 'seat', lane, card: result.card });
    return settle(state, result);
  }

  function previewLane(state, lane) {
    const card = visibleCard(state.lanes[lane]?.[0]);
    return card && !card.hidden ? planBurn(state.board, card.color, card.quota) : null;
  }

  function unlockExtra(state) {
    if (state.extra || state.board.live === 0) return resultFor(state, false, '灯台已开放或本关已结束');
    state.extra = true;
    state.history.push({ kind: 'extra' });
    return resultFor(state, true);
  }

  function useTool(state, name, target) {
    if (state.board.live === 0 || !state.tools[name]) return resultFor(state, false, '道具不可用');
    const result = resultFor(state, true);
    if (name === 'through') {
      const fromLane = target?.kind === 'lane';
      const index = target?.index;
      const lamp = fromLane ? openLamp(state) : index;
      const card = fromLane ? state.lanes[index]?.[0] : target?.kind === 'lamp' ? state.lamps[index] : null;
      if (!card || lamp < 0) return resultFor(state, false, '请选择有火种的灯台或可入座的队首');
      const plan = planBurn(state.board, card.color, card.quota, { through: true });
      if (!plan.paid) return resultFor(state, false, '画上已经没有这类纸片');
      if (fromLane) takeHead(state, index, lamp, result);
      applyBatch(state, plan, result, lamp);
      card.quota -= plan.paid;
      if (card.quota === 0 || !state.board.cells.includes(card.color)) retire(state, lamp, result);
    } else if (name === 'suction') {
      const plan = planSuction(state.board, target);
      if (!plan.steps.length) return resultFor(state, false, '请选择一枚仍在画上的纸片');
      applyBatch(state, plan, result);
    } else if (name === 'shuffle') {
      if (!state.lanes.some(lane => lane.length > 1)) return resultFor(state, false, '队列里没有可重排的背牌');
      const first = entrances(state.board);
      state.lanes = state.lanes.map(lane => {
        if (lane.length < 2) return lane;
        const next = lane.slice(1);
        next.push(lane[0]);
        const usable = next.findIndex(card => first[card.color] >= 0);
        if (usable > 0) next.unshift(next.splice(usable, 1)[0]);
        return next;
      });
      revealHeads(state, result);
    } else {
      return resultFor(state, false, '道具不可用');
    }
    state.tools[name] -= 1;
    state.history.push({ kind: name });
    return settle(state, result);
  }

  return {
    BATCH, FREE_LAMPS, PALETTE, random, makeBoard, colorCounts, exterior, entrances,
    planBurn, planSuction, applyPlan, createGame, visibleCard, openLamp, status,
    seat, previewLane, unlockExtra, useTool
  };
}));
