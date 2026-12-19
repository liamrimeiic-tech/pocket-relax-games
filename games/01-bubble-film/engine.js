(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./levels.js'));
  else root.FilmEngine = factory(root.FilmLevels);
})(typeof globalThis === 'object' ? globalThis : this, function (data) {
  'use strict';

  const columns = 26;
  const rows = 15;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function create(level, saved) {
    const state = {
      width: level.width, height: level.height, columns, rows, elapsed: 0, hold: 0,
      bubbles: level.bubbles.map((bubble, index) => ({ ...bubble, id: index + 1, vx: 0, vy: 0, squeeze: 0, angle: 0, warmth: 0 })),
      film: new Uint8Array(columns * rows), flatCells: 0, events: [], complete: false,
      initialArea: level.bubbles.reduce((sum, bubble) => sum + bubble.r ** 2, 0)
    };
    if (saved && Array.isArray(saved.bubbles) && Array.isArray(saved.film) && saved.film.length === state.film.length) {
      state.bubbles = saved.bubbles.map(bubble => ({ ...bubble, vx: 0, vy: 0, squeeze: 0, angle: 0, warmth: 0 }));
      state.film.set(saved.film);
      state.flatCells = state.film.reduce((sum, cell) => sum + Number(cell > 0), 0);
      state.complete = state.bubbles.length === 0;
    }
    return state;
  }

  function snapshot(state) {
    return { bubbles: state.bubbles.map(({ x, y, r, id }) => ({ x, y, r, id })), film: Array.from(state.film) };
  }

  function stats(state) {
    const flat = state.flatCells / state.film.length;
    const remainingArea = state.bubbles.reduce((sum, bubble) => sum + bubble.r ** 2, 0);
    const pushed = clamp(1 - remainingArea / state.initialArea, 0, 1);
    return {
      remaining: state.bubbles.length,
      flat: Math.round(flat * 100),
      percent: state.complete ? 100 : Math.min(99, Math.floor((pushed * 0.76 + flat * 0.24) * 100)),
      complete: state.complete
    };
  }

  function nearestEdge(state, point) {
    const distances = [point.x, state.width - point.x, point.y, state.height - point.y];
    const index = distances.indexOf(Math.min(...distances));
    return [{ x: -1, y: 0 }, { x: 1, y: 0 }, { x: 0, y: -1 }, { x: 0, y: 1 }][index];
  }

  function layFilm(state, x, y, dx, dy, tool, circular) {
    const cellWidth = state.width / columns;
    const cellHeight = state.height / rows;
    const extent = Math.max(tool.span, tool.reach) + 10;
    const minCol = Math.max(0, Math.floor((x - extent) / cellWidth));
    const maxCol = Math.min(columns - 1, Math.floor((x + extent) / cellWidth));
    const minRow = Math.max(0, Math.floor((y - extent) / cellHeight));
    const maxRow = Math.min(rows - 1, Math.floor((y + extent) / cellHeight));

    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const offsetX = (col + 0.5) * cellWidth - x;
        const offsetY = (row + 0.5) * cellHeight - y;
        const along = offsetX * dx + offsetY * dy;
        const across = -offsetX * dy + offsetY * dx;
        const covered = circular ? Math.hypot(offsetX, offsetY) < tool.span
          : Math.abs(across) < tool.span && along > -tool.reach && along < 8;
        const index = row * columns + col;
        if (!covered || state.film[index]) continue;
        state.film[index] = 1;
        state.flatCells++;
      }
    }
  }

  function applyPressure(state, point, dx, dy, speed, dt, travel, mode) {
    const tool = data.tools[mode];
    if (mode === 'heat' && state.hold < tool.warmup) return;
    layFilm(state, point.x, point.y, dx, dy, tool, mode === 'heat');
    for (const bubble of state.bubbles) {
      const ox = bubble.x - point.x;
      const oy = bubble.y - point.y;
      if (mode === 'heat') {
        const distance = Math.hypot(ox, oy);
        if (distance < tool.span && bubble.r <= tool.maxRadius) {
          bubble.warmth += dt * (1.3 - 0.65 * distance / tool.span);
          bubble.squeeze = Math.min(0.6, bubble.warmth * 0.8);
        }
        continue;
      }
      const along = ox * dx + oy * dy;
      const across = -ox * dy + oy * dx;
      if (along < -Math.min(18, bubble.r) || along > tool.reach + bubble.r || Math.abs(across) > tool.span + bubble.r * 0.45) continue;

      const flank = clamp(across / tool.span, -1, 1);
      const sideways = flank * Math.abs(flank) * 0.15;
      const face = 9 + bubble.r * 0.65;
      const pressure = clamp((tool.reach + bubble.r - along) / (tool.reach + bubble.r), 0, 1);
      const push = (95 + speed * 0.54) * (0.3 + pressure * 0.7);
      // 快划时每个采样分到的时间很短。按刃口实际走过的距离补足接触压力。
      const contact = Math.max(dt * 105, travel / 6);
      const correction = Math.max(0, face - along) * Math.min(0.82, contact);
      bubble.x += (dx - dy * sideways) * correction;
      bubble.y += (dy + dx * sideways) * correction;
      const response = 1 - Math.exp(-Math.max(dt * 60, travel / 7));
      bubble.vx += ((dx - dy * sideways) * push - bubble.vx) * response;
      bubble.vy += ((dy + dx * sideways) * push - bubble.vy) * response;
      bubble.angle = Math.atan2(dy, dx);
      bubble.squeeze = Math.max(bubble.squeeze, 0.15 + pressure * 0.50);
    }
  }

  function mergeBubbles(state) {
    const bubbles = state.bubbles;
    for (let i = 0; i < bubbles.length; i++) {
      const first = bubbles[i];
      for (let j = i + 1; j < bubbles.length; j++) {
        const second = bubbles[j];
        const dx = second.x - first.x;
        const dy = second.y - first.y;
        const approaching = (first.vx - second.vx) * dx + (first.vy - second.vy) * dy;
        if (Math.hypot(dx, dy) >= (first.r + second.r) * 0.80 || (approaching <= 0 && Math.max(first.squeeze, second.squeeze) < 0.12)) continue;
        const area = first.r ** 2 + second.r ** 2;
        const weight = second.r ** 2 / area;
        first.x += dx * weight;
        first.y += dy * weight;
        first.vx += (second.vx - first.vx) * weight;
        first.vy += (second.vy - first.vy) * weight;
        first.r = Math.sqrt(area);
        first.mergeAngle = Math.atan2(dy, dx);
        first.rebound = 1;
        first.squeeze = Math.max(first.squeeze, second.squeeze, 0.3);
        first.warmth = 0;
        state.events.push({ type: 'merge', x: first.x, y: first.y, r: first.r });
        bubbles.splice(j, 1);
        j--;
      }
    }
  }

  function integrate(state, dt) {
    for (const bubble of state.bubbles) {
      bubble.x += bubble.vx * dt;
      bubble.y += bubble.vy * dt;
      const drag = Math.exp(-11 * dt);
      bubble.vx *= drag;
      bubble.vy *= drag;
      bubble.squeeze *= Math.exp(-9 * dt);
      if (bubble.rebound) bubble.rebound = Math.max(0, bubble.rebound - dt / 0.38);
    }
    mergeBubbles(state);
    state.bubbles = state.bubbles.filter(bubble => {
      // 用圆角膜边的实际距离判断脱离，避免气泡卡在透明角落里。
      const x = Math.abs(bubble.x - state.width / 2) - (state.width / 2 - data.corner);
      const y = Math.abs(bubble.y - state.height / 2) - (state.height / 2 - data.corner);
      const edge = Math.hypot(Math.max(0, x), Math.max(0, y)) + Math.min(Math.max(x, y), 0) - data.corner;
      const gone = edge > bubble.r * 0.22;
      if (!gone && bubble.warmth < data.tools.heat.threshold) {
        bubble.warmth = Math.max(0, bubble.warmth - dt * 0.20);
        return true;
      }
      if (gone) {
        // 将排气位置投回真实膜边，圆角上的碎环沿当地法线散开。
        const nx = bubble.x - clamp(bubble.x, data.corner, state.width - data.corner);
        const ny = bubble.y - clamp(bubble.y, data.corner, state.height - data.corner);
        const angle = Math.atan2(ny, nx);
        state.events.push({ type: 'pop', angle, x: bubble.x - Math.cos(angle) * edge,
          y: bubble.y - Math.sin(angle) * edge, r: bubble.r });
      } else {
        state.events.push({ type: 'heat', x: bubble.x, y: bubble.y, r: bubble.r });
      }
      return false;
    });
    if (!state.bubbles.length) {
      state.complete = true;
      state.film.fill(1);
      state.flatCells = state.film.length;
      state.events.push({ type: 'complete', x: state.width / 2, y: state.height / 2 });
    }
  }

  function step(state, stroke, seconds = 1 / 60) {
    state.events.length = 0;
    if (state.complete || !Number.isFinite(seconds) || seconds <= 0) return state.events;
    const dt = Math.min(seconds, 0.05);
    state.elapsed += dt;
    const active = stroke && stroke.from && stroke.to &&
      [stroke.from.x, stroke.from.y, stroke.to.x, stroke.to.y].every(Number.isFinite);
    const mode = active && Object.hasOwn(data.tools, stroke.mode) ? stroke.mode : 'blade';
    const mx = active ? stroke.to.x - stroke.from.x : 0;
    const my = active ? stroke.to.y - stroke.from.y : 0;
    const distance = Math.hypot(mx, my);
    const moving = active && distance >= Math.max(0.2, 45 * dt);
    const steady = mode === 'heat' ? distance < Math.max(2.8, 125 * dt) : !moving;
    state.hold = active && steady ? state.hold + dt : 0;
    const direction = moving ? { x: mx / distance, y: my / distance } : active ? nearestEdge(state, stroke.to) : null;
    // 单步小于最小气泡的半径，覆盖手指从画布一角直接划到对角的情况。
    const steps = clamp(Math.ceil(Math.max(distance / 3, dt * 100)), 1, 300);
    const speed = Math.min(distance / dt, 1250);
    const holding = state.hold > (mode === 'fine' ? 0.25 : 0.42);
    for (let i = 1; i <= steps && !state.complete; i++) {
      if (active && (mode === 'heat' || moving || holding)) {
        const ratio = i / steps;
        const point = { x: stroke.from.x + mx * ratio, y: stroke.from.y + my * ratio };
        applyPressure(state, point, direction.x, direction.y, speed, dt / steps, distance / steps, mode);
      }
      integrate(state, dt / steps);
    }
    return state.events;
  }

  return { create, snapshot, stats, step, nearestEdge };
});
