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

  return { CAPACITY, createState, isSealed, isWon, getPour, pour, addBottle, undo };
});
