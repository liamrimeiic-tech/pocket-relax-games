(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ColorPourEngine = factory();
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const CAPACITY = 4;

  function createState(level) {
    const hidden = new Set((level.hidden || []).map(({ bottle, layer }) => bottle + ':' + layer));
    const bottles = level.bottles.map((layers, bottle) => layers.map((color, layer) => ({
      color,
      hidden: layer < layers.length - 1 && hidden.has(bottle + ':' + layer)
    })));
    return { bottles, moves: 0, extraBottle: false, previous: null };
  }

  function isSealed(bottle) {
    return bottle.length === CAPACITY && bottle.every(layer => layer.color === bottle[0].color);
  }

  function isWon(state) {
    return state.bottles.every(bottle => bottle.length === 0 || isSealed(bottle));
  }

  function getPour(state, from, to) {
    if (!Number.isInteger(from) || !Number.isInteger(to) || from === to) return null;
    const source = state.bottles[from];
    const target = state.bottles[to];
    if (!source || !target || !source.length || isSealed(source) || target.length >= CAPACITY) return null;
    const color = source[source.length - 1].color;
    if (target.length && target[target.length - 1].color !== color) return null;

    let count = 0;
    for (let index = source.length - 1; index >= 0 && count < CAPACITY - target.length; index--) {
      const layer = source[index];
      if (layer.color !== color) break;
      count++;
    }
    return count ? { from, to, color, count } : null;
  }

  function pour(state, from, to) {
    const plan = getPour(state, from, to);
    if (!plan) return null;
    const bottles = state.bottles.slice();
    const source = bottles[from];
    const remaining = source.slice(0, -plan.count);
    const exposed = remaining[remaining.length - 1];
    if (exposed && exposed.hidden) remaining[remaining.length - 1] = { color: exposed.color, hidden: false };
    bottles[from] = remaining;
    const transferred = source.slice(-plan.count).map(() => ({ color: plan.color, hidden: false }));
    let target = bottles[to].concat(transferred);
    if (isSealed(target) && target.some(layer => layer.hidden)) {
      target = target.map(layer => ({ color: layer.color, hidden: false }));
    }
    bottles[to] = target;
    return { ...state, bottles, moves: state.moves + 1, previous: state };
  }

  function addBottle(state) {
    if (state.extraBottle || isWon(state)) return null;
    return { ...state, bottles: state.bottles.concat([[]]), extraBottle: true, previous: state };
  }

  function undo(state) {
    return state.previous;
  }

  function getHint(state, level) {
    // 跟着原解法走时优先给出下一步。加过空瓶也可以继续沿用原解法。
    if (state.moves < level.solution.length) {
      let reference = createState(level);
      for (let i = 0; i < state.moves; i++) reference = pour(reference, ...level.solution[i]);
      if (reference.bottles.every((stack, i) => stack.length === state.bottles[i].length &&
          stack.every((layer, j) => layer.color === state.bottles[i][j].color))) {
        return getPour(state, ...level.solution[state.moves]);
      }
    }
    // 自由走法只看可见液层。优先封瓶、合并同色，跳过整瓶平移。
    let best = null;
    let score = -1;
    state.bottles.forEach((source, from) => {
      let visible = 0;
      for (let i = source.length - 1; i >= 0 && !source[i].hidden && source[i].color === source[source.length - 1].color; i--) visible++;
      state.bottles.forEach((target, to) => {
        if (!target.length && visible === source.length) return;
        const plan = getPour(state, from, to);
        if (!plan) return;
        const seals = target.length + visible >= CAPACITY && target.every(layer => !layer.hidden && layer.color === plan.color);
        const value = (seals ? 20 : 0) + (target.length ? 10 : 0) + (visible === source.length ? 5 : 0) + visible;
        if (value > score) {
          best = plan;
          score = value;
        }
      });
    });
    return best;
  }

  return { CAPACITY, createState, isSealed, isWon, getPour, pour, addBottle, undo, getHint };
});
