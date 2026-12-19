(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./levels.js'));
  else root.KineticSandEngine = factory(root.KineticSandLevels);
})(typeof window !== 'undefined' ? window : globalThis, function (catalog) {
  'use strict';

  const { width, height, outline } = catalog;
  const pileMargin = 24;
  const floor = height + 10;
  const scoopRadius = 8;
  const tools = {
    straight: { name: '亮面直切刀', hint: '拖出一条直线，松手切下整齐的一片。' },
    wave: { name: '波浪锯齿刀', hint: '拖过沙块，在彩纹上留下起伏的切面。' },
    scoop: { name: '金属半球挖勺', hint: '点一下或拖动挖勺，挖去一小团彩沙。' }
  };

  function build(level) {
    const field = new Uint8Array(width * height);
    for (const [layer, band] of level.layers.entries()) {
      for (let y = band.start; y < band.end; y++) {
        const [left, right] = outline(level.mold, y);
        field.fill(layer + 1, y * width + left, y * width + right + 1);
      }
    }
    return field;
  }

  function random(seed) {
    seed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
    seed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
    return ((seed ^ (seed >>> 16)) >>> 0) / 4294967296;
  }

  // 用屏幕像素区分轻点和拖动。刀具只保留两个端点，挖勺保留弯折路径。
  function stroke(tool, start, unit) {
    const points = [start];
    let moved = false;
    const threshold = Math.max(3, 7 / unit);
    function add(point, release = false) {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
      const last = points[points.length - 1];
      const step = Math.hypot(point.x - last.x, point.y - last.y);
      const reach = Math.hypot(point.x - start.x, point.y - start.y);
      if (!moved && reach < threshold) return;
      if (tool === 'scoop') {
        if (step >= 0.55 || (release && step > 0)) points.push(point);
      } else {
        // 抬指时的小幅回弹沿用最后的预览，快划只有首尾两点时直接落刀。
        if (moved && step * unit < (release ? 4 : 0.8)) return;
        points[1] = point;
      }
      moved = true;
    }
    return { points, add, get moved() { return moved; } };
  }

  function blade(start, end, tool) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    if (length < 3 || !Number.isFinite(length)) return null;
    const ux = dx / length;
    const uy = dy / length;
    function point(t) {
      const offset = tool === 'wave' ? Math.sin(t * 0.53) * 2.35 : 0;
      return { x: start.x + t * ux - offset * uy, y: start.y + t * uy + offset * ux };
    }
    function distance(x, y) {
      const offsetX = x - start.x;
      const offsetY = y - start.y;
      const along = offsetX * ux + offsetY * uy;
      const offset = tool === 'wave' ? Math.sin(along * 0.53) * 2.35 : 0;
      return { along, side: offsetY * ux - offsetX * uy - offset };
    }
    return { length, ux, uy, point, distance };
  }

  function bladeCut(field, tool, points) {
    const cut = blade(points[0], points[points.length - 1], tool);
    if (!cut) return null;
    const sides = [[], []];
    const signs = new Uint8Array(field.length);
    let touched = false;
    let crosses = false;
    for (let index = 0; index < field.length; index++) {
      if (!field[index]) continue;
      const x = index % width;
      const y = Math.floor(index / width);
      const { along, side } = cut.distance(x + 0.5, y + 0.5);
      const sign = side < 0 ? 1 : 2;
      signs[index] = sign;
      sides[sign - 1].push(index);
      if (along >= -3 && along <= cut.length + 3 && Math.abs(side) < 1.5) touched = true;
      if ((x && signs[index - 1] && signs[index - 1] !== sign) ||
          (y && signs[index - width] && signs[index - width] !== sign)) crosses = true;
    }
    if (!touched || !crosses) return null;
    const side = sides[0].length <= sides[1].length ? -1 : 1;
    return { indices: sides[side < 0 ? 0 : 1], drift: -cut.uy * side };
  }

  function scoopCut(field, points) {
    const selected = new Set();
    function stamp(point) {
      const left = Math.max(0, Math.floor(point.x - scoopRadius));
      const right = Math.min(width - 1, Math.ceil(point.x + scoopRadius));
      const top = Math.max(0, Math.floor(point.y - scoopRadius));
      const bottom = Math.min(height - 1, Math.ceil(point.y + scoopRadius));
      for (let y = top; y <= bottom; y++) {
        for (let x = left; x <= right; x++) {
          const index = y * width + x;
          if (field[index] && (x + 0.5 - point.x) ** 2 + (y + 0.5 - point.y) ** 2 <= scoopRadius ** 2) {
            selected.add(index);
          }
        }
      }
    }
    stamp(points[0]);
    for (let index = 1; index < points.length; index++) {
      const previous = points[index - 1];
      const next = points[index];
      // 相邻采样之间补齐勺印，跨过整块彩沙的快划也不会留缝。
      const steps = Math.min(2 * (width + height), Math.ceil(Math.hypot(next.x - previous.x, next.y - previous.y) / 1.5));
      for (let step = 1; step <= steps; step++) {
        const t = step / steps;
        stamp({ x: previous.x + (next.x - previous.x) * t, y: previous.y + (next.y - previous.y) * t });
      }
    }
    return { indices: [...selected], drift: 0 };
  }

  function emptyPile() {
    return Array.from({ length: width + pileMargin * 2 }, () => []);
  }

  function create(level) {
    const original = build(level);
    const history = [];
    const fullArea = original.reduce((count, layer) => count + Number(layer > 0), 0);
    const state = { stage: 'fill', filled: 0, cuts: 0, original, fullArea };

    function reset() {
      Object.assign(state, {
        stage: 'fill', filled: 0, cuts: 0, area: 0,
        field: new Uint8Array(original.length),
        crystals: level.crystals.map((gem) => ({ ...gem, status: 'hidden' })),
        falling: [], pile: emptyPile(), settled: 0
      });
    }
    reset();

    function remember() {
      history.push({
        stage: state.stage, filled: state.filled, cuts: state.cuts, area: state.area,
        field: state.field.slice(),
        crystals: state.crystals.map((gem) => ({ ...gem })),
        falling: state.falling.map((grain) => ({ ...grain })),
        pile: state.pile.map((column) => column.slice()), settled: state.settled
      });
    }

    function fill(layer) {
      if (state.stage !== 'fill' || layer < 0 || layer !== level.layers.length - 1 - state.filled) return false;
      remember();
      for (let index = 0; index < original.length; index++) {
        if (original[index] === layer + 1) state.field[index] = layer + 1;
      }
      state.filled++;
      if (state.filled === level.layers.length) state.stage = 'press';
      return true;
    }

    function press() {
      if (state.stage !== 'press') return false;
      remember();
      state.stage = 'unmold';
      return true;
    }

    function unmold() {
      if (state.stage !== 'unmold') return false;
      remember();
      state.stage = 'slice';
      state.area = fullArea;
      return true;
    }

    function expose() {
      const revealed = [];
      for (const [index, gem] of state.crystals.entries()) {
        if (gem.status !== 'hidden') continue;
        for (let y = gem.y - 3; y <= gem.y + 3 && gem.status === 'hidden'; y++) {
          for (let x = gem.x - 3; x <= gem.x + 3; x++) {
            const cell = y * width + x;
            if (Math.hypot(x - gem.x, y - gem.y) <= 3 && original[cell] && !state.field[cell]) {
              gem.status = 'exposed';
              revealed.push(index);
              break;
            }
          }
        }
      }
      return revealed;
    }

    function cut(tool, points) {
      if (state.stage !== 'slice' || !Object.hasOwn(tools, tool) || !points?.length ||
          points.some((point) => !Number.isFinite(point?.x) || !Number.isFinite(point?.y))) return null;
      const result = tool === 'scoop' ? scoopCut(state.field, points) : bladeCut(state.field, tool, points);
      if (!result?.indices.length) return null;
      remember();
      const origin = points[0];
      const edge = [];
      for (const index of result.indices) state.field[index] = 0;
      for (const index of result.indices) {
        const x = index % width + 0.5;
        const y = Math.floor(index / width) + 0.5;
        const cluster = Math.floor(x / 5) + width * Math.floor(y / 7) + state.cuts * 179;
        const texture = random(index + state.cuts * 401);
        // 只让紧贴新断面的沙先松开，外侧仍按小团缓落。
        const nx = Number(x < width - 1 && !!state.field[index + 1]) - Number(x >= 1 && !!state.field[index - 1]);
        const ny = Number(!!state.field[index + width]) - Number(!!state.field[index - width]);
        const layer = original[index];
        if (nx || ny) edge.push({ x, y, nx, ny, layer });
        const delay = nx || ny ? 0.065 + texture * 0.045
          : 0.09 + random(cluster) * 0.24 + Math.min(0.18, Math.hypot(x - origin.x, y - origin.y) * 0.002);
        state.falling.push({
          x, y, layer, delay, vy: -1 + texture * 2.2,
          vx: result.drift * (5 + 11 * random(cluster + 439)) + (texture - 0.5) * 10,
          tint: texture
        });
      }
      state.cuts++;
      state.area -= result.indices.length;
      return { removed: result.indices.length, revealed: expose(), edge };
    }

    function collect(index) {
      if (state.stage !== 'slice' || state.crystals[index]?.status !== 'exposed') return false;
      remember();
      state.crystals[index].status = 'collected';
      if (state.crystals.every((gem) => gem.status === 'collected')) state.stage = 'complete';
      return true;
    }

    function refill() {
      if (state.stage === 'fill' && !state.filled) return false;
      remember();
      reset();
      return true;
    }

    function undo() {
      if (!history.length) return false;
      Object.assign(state, history.pop());
      return true;
    }

    function pileTop(index) {
      return floor - state.pile[index].length * 0.34;
    }

    function tick(dt, reducedMotion) {
      if (!state.falling.length || !Number.isFinite(dt) || dt <= 0) return;
      const elapsed = Math.min(dt, 0.18);
      const steps = Math.ceil(elapsed / (1 / 45));
      const time = elapsed / steps;
      const damping = Math.exp(-time * (reducedMotion ? 6.8 : 2.8));
      for (let step = 0; step < steps; step++) {
        let active = 0;
        for (const grain of state.falling) {
          if (grain.delay > 0) grain.delay -= time;
          else {
            grain.vy = Math.min(reducedMotion ? 34 : 56, grain.vy + time * (reducedMotion ? 37 : 54));
            grain.vx *= damping;
            grain.x = Math.max(-pileMargin, Math.min(width + pileMargin - 0.01, grain.x + grain.vx * time));
            grain.y += grain.vy * time;
            const column = Math.floor(grain.x) + pileMargin;
            if (grain.y >= pileTop(column)) {
              let landing = column;
              for (let offset = 1; offset <= (reducedMotion ? 3 : 6); offset++) {
                for (const neighbor of [column - offset, column + offset]) {
                  if (state.pile[neighbor] && pileTop(neighbor) > pileTop(landing) + 0.42 * offset) landing = neighbor;
                }
              }
              state.pile[landing].push(grain.layer);
              state.settled++;
              continue;
            }
          }
          state.falling[active++] = grain;
        }
        state.falling.length = active;
      }
    }

    return {
      level, state, fill, press, unmold, cut, collect, refill, undo, tick,
      canUndo: () => history.length > 0
    };
  }

  return { width, height, pileMargin, floor, scoopRadius, tools, build, blade, stroke, random, create };
});
