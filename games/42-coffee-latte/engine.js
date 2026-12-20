(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CoffeeLatteEngine = factory();
}(typeof window === 'object' ? window : globalThis, function () {
  'use strict';

  const GRID = 64;
  const CUP_RADIUS = 46;
  const CELL = 100 / GRID;
  const STRIDE = 1.15;
  const SIZES = { fine: 2.65, medium: 4.5, wide: 7.2 };
  const BASES = { latte: '意式浓缩', matcha: '宇治抹茶', cocoa: '深焙可可' };
  const CUPS = { classic: '暖瓷马克杯', bowl: '宽口拿铁杯', dark: '墨釉小陶杯' };
  const TOOLS = ['pour', 'etch', 'cocoa'];
  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  const inside = (x, y) => (x - 50) ** 2 + (y - 50) ** 2 < CUP_RADIUS ** 2;
  const coordinate = index => (index + 0.5) * CELL;

  function pointInSpace(x, y) {
    return { x: clamp(x, 0, 100), y: clamp(y, 0, 100) };
  }

  function segmentDistance(x, y, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1));
    return Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
  }

  // 按笔画的几何距离建立图案，轮廓和评分共用这份遮罩。
  function makeTarget(strokes) {
    const mask = new Float32Array(GRID * GRID);
    const margin = new Float32Array(mask.length);
    for (const { points, tool, size } of strokes) {
      const radius = tool === 'pour' ? SIZES[size] * 0.94 : 1.75;
      const weight = tool === 'pour' ? 1 : 0.33;
      for (let k = 1; k < points.length; k++) {
        const a = points[k - 1];
        const b = points[k];
        const reach = radius + 3.5;
        const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - reach) / CELL));
        const x1 = Math.min(GRID - 1, Math.floor((Math.max(a.x, b.x) + reach) / CELL));
        const y0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - reach) / CELL));
        const y1 = Math.min(GRID - 1, Math.floor((Math.max(a.y, b.y) + reach) / CELL));
        for (let row = y0; row <= y1; row++) {
          for (let col = x0; col <= x1; col++) {
            const x = coordinate(col);
            const y = coordinate(row);
            if (!inside(x, y)) continue;
            const i = row * GRID + col;
            const distance = segmentDistance(x, y, a, b);
            mask[i] = Math.max(mask[i], weight * clamp((radius + 1 - distance) / 2));
            margin[i] = Math.max(margin[i], clamp((reach - distance) / 2.8));
          }
        }
      }
    }
    return { mask, margin, area: mask.reduce((total, value) => total + value, 0) };
  }

  function initialCrema() {
    const field = new Float32Array(GRID * GRID);
    for (let i = 0; i < field.length; i++) {
      const x = coordinate(i % GRID) - 50;
      const y = coordinate(Math.floor(i / GRID)) - 50;
      const r = Math.hypot(x, y);
      const angle = Math.atan2(y, x);
      const swirl = Math.sin(angle * 3.0 + r * 0.22 + Math.sin(y * 0.19));
      const grain = Math.sin(x * 1.37 + y * 1.76) * Math.cos(y * 1.21 - x * 0.78);
      const ring = Math.exp(-((r - 40 + swirl * 1.3) ** 2) / 10);
      field[i] = clamp(0.35 + 0.1 * swirl + 0.08 * Math.sin((x + y) * 0.25) + .29 * ring + 0.06 * grain);
    }
    return field;
  }

  function sample(field, x, y) {
    const sx = clamp(x / CELL - 0.5, 0, GRID - 1);
    const sy = clamp(y / CELL - 0.5, 0, GRID - 1);
    const col = Math.floor(sx);
    const row = Math.floor(sy);
    const i = row * GRID + col;
    const next = Math.min(row + 1, GRID - 1) * GRID + col;
    const right = col === GRID - 1 ? 0 : 1;
    const top = field[i] + (field[i + right] - field[i]) * (sx - col);
    const bottom = field[next] + (field[next + right] - field[next]) * (sx - col);
    return top + (bottom - top) * (sy - row);
  }

  class CoffeeLatte {
    constructor(level) {
      this.level = level;
      this.base = level.base;
      this.cup = level.cup;
      this.target = level.strokes.length ? makeTarget(level.strokes) : null;
      this.milk = new Float32Array(GRID * GRID);
      this.crema = initialCrema();
      this.cocoa = new Float32Array(this.milk.length);
      this.velocityX = new Float32Array(this.milk.length);
      this.velocityY = new Float32Array(this.milk.length);
      this.scratch = [this.milk.slice(), this.crema.slice(), this.cocoa.slice()];
      this.history = [];
      this.active = null;
      this.revision = 0;
    }

    get canUndo() { return this.history.length > 0; }

    remember() {
      this.history.push([this.milk.slice(), this.crema.slice(), this.cocoa.slice()]);
    }

    changeBase(base) {
      if (this.level.id !== 'free' || !Object.hasOwn(BASES, base)) return false;
      this.base = base;
      this.revision++;
      return true;
    }

    changeCup(cup) {
      if (this.level.id !== 'free' || !Object.hasOwn(CUPS, cup)) return false;
      this.cup = cup;
      this.revision++;
      return true;
    }

    reset() {
      this.endStroke();
      this.remember();
      this.milk.fill(0);
      this.crema.set(initialCrema());
      this.cocoa.fill(0);
      this.revision++;
    }

    undo() {
      this.endStroke();
      const previous = this.history.pop();
      if (!previous) return false;
      this.milk.set(previous[0]);
      this.crema.set(previous[1]);
      this.cocoa.set(previous[2]);
      this.revision++;
      return true;
    }

    beginStroke(tool, size, x, y) {
      if (this.active || !TOOLS.includes(tool) || !Object.hasOwn(SIZES, size) ||
          !Number.isFinite(x) || !Number.isFinite(y) || !inside(x, y)) return false;
      this.velocityX.fill(0);
      this.velocityY.fill(0);
      const point = pointInSpace(x, y);
      this.active = { tool, size, point, direction: { x: 0, y: 0 }, remaining: STRIDE, changed: false };
      if (tool !== 'etch') this.dab(point, this.active.direction, 0.85);
      return true;
    }

    moveStroke(x, y) {
      const stroke = this.active;
      if (!stroke || !Number.isFinite(x) || !Number.isFinite(y)) return;
      const point = pointInSpace(x, y);
      let start = stroke.point;
      // 手指绕过杯沿时，不能把两个杯外采样点连成穿过杯面的直线。
      if (!inside(start.x, start.y) && !inside(point.x, point.y)) {
        stroke.point = point;
        stroke.remaining = STRIDE;
        return;
      }
      const distance = Math.hypot(point.x - start.x, point.y - start.y);
      if (distance < 0.001) return;
      const direction = { x: (point.x - start.x) / distance, y: (point.y - start.y) / distance };
      let remaining = distance;
      while (remaining >= stroke.remaining) {
        start = { x: start.x + direction.x * stroke.remaining, y: start.y + direction.y * stroke.remaining };
        this.dab(start, direction, 1);
        remaining -= stroke.remaining;
        stroke.remaining = STRIDE;
      }
      stroke.remaining -= remaining;
      stroke.point = point;
      stroke.direction = direction;
    }

    hold() {
      if (this.active && this.active.tool === 'pour') this.dab(this.active.point, { x: 0, y: 0 }, 0.34);
    }

    endStroke() {
      if (!this.active) return false;
      const { point, direction, remaining, tool } = this.active;
      const fraction = (STRIDE - remaining) / STRIDE;
      if (fraction > (tool === 'etch' ? 0.08 : 0.35)) this.dab(point, direction, fraction);
      const changed = this.active.changed;
      this.active = null;
      return changed;
    }

    dab(point, direction, force) {
      if (!inside(point.x, point.y)) return;
      const { tool, size } = this.active;
      const pour = tool === 'pour';
      const etch = tool === 'etch';
      const radius = pour ? SIZES[size] : etch ? 3.8 : 2.15;
      const reach = radius * (pour ? 1.75 : 1.45);
      const x0 = Math.max(0, Math.floor((point.x - reach) / CELL));
      const x1 = Math.min(GRID - 1, Math.floor((point.x + reach) / CELL));
      const y0 = Math.max(0, Math.floor((point.y - reach) / CELL));
      const y1 = Math.min(GRID - 1, Math.floor((point.y + reach) / CELL));
      if (!this.active.changed) {
        this.remember();
        this.active.changed = true;
      }
      const [milk, crema, cocoa] = this.scratch;

      // 每次注入向外推开咖啡油脂。拉花针则沿手势方向带动交界处的液体。
      for (let row = y0; row <= y1; row++) {
        for (let col = x0; col <= x1; col++) {
          const i = row * GRID + col;
          const x = coordinate(col);
          const y = coordinate(row);
          const dx = x - point.x;
          const dy = y - point.y;
          const distance = Math.hypot(dx, dy);
          if (distance >= reach || !inside(x, y)) {
            milk[i] = this.milk[i];
            crema[i] = this.crema[i];
            cocoa[i] = this.cocoa[i];
            continue;
          }
          const slip = (1 - distance / reach) ** 2 * force;
          const carry = (etch ? 2.65 : pour ? 0.53 : 0.4) * slip;
          const outward = pour ? 1.65 * slip * Math.min(1, distance / radius) / (distance || 1) : 0;
          const vx = this.velocityX[i] * 0.24 * slip + dx * outward + direction.x * carry;
          const vy = this.velocityY[i] * 0.24 * slip + dy * outward + direction.y * carry;
          this.velocityX[i] = vx;
          this.velocityY[i] = vy;
          const fromX = x - vx;
          const fromY = y - vy;
          const deposited = clamp((1.08 - distance / radius) / 0.42);
          const foam = pour ? 0.64 * force * deposited : 0;
          const pigment = tool === 'cocoa' ? 0.73 * force * deposited : 0;
          const movedMilk = sample(this.milk, fromX, fromY);
          const movedCocoa = sample(this.cocoa, fromX, fromY);
          milk[i] = movedMilk + (1 - movedMilk) * foam;
          cocoa[i] = (movedCocoa + (1 - movedCocoa) * pigment) * (1 - foam);
          crema[i] = sample(this.crema, fromX, fromY);
        }
      }
      for (let row = y0; row <= y1; row++) {
        const start = row * GRID + x0;
        const end = row * GRID + x1 + 1;
        this.milk.set(milk.subarray(start, end), start);
        this.crema.set(crema.subarray(start, end), start);
        this.cocoa.set(cocoa.subarray(start, end), start);
      }
      this.revision++;
    }

    score() {
      if (!this.target) return null;
      let matched = 0;
      let milk = 0;
      let overflow = 0;
      const { mask, margin, area } = this.target;
      for (let i = 0; i < mask.length; i++) {
        const value = clamp(this.milk[i] * (1 - 0.85 * this.cocoa[i]) / 0.7);
        matched += Math.min(mask[i], value);
        milk += value;
        overflow += value * (1 - margin[i]);
      }
      if (milk < 1) return 0;
      const coverage = matched / area;
      const accuracy = 1 - overflow / milk;
      return coverage && accuracy ? Math.round(200 * coverage * accuracy / (coverage + accuracy)) : 0;
    }

    canServe() {
      const score = this.score();
      return score === null || score >= this.level.threshold;
    }
  }

  return { CoffeeLatte, GRID, CUP_RADIUS, SIZES, BASES, CUPS, inside };
}));
