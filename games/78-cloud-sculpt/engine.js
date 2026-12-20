(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CloudSculptEngine = factory();
}(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const WIDTH = 640;
  const HEIGHT = 460;
  const SAMPLE = 7;
  const ISO = 1;
  const BLOOM_SECONDS = 3.2;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  // 云球的密度会在有限距离内衰减，相邻云球的密度叠加后会长出一层共同的云皮。
  function field(balls, step) {
    const columns = Math.ceil(WIDTH / step) + 1;
    const rows = Math.ceil(HEIGHT / step) + 1;
    const values = new Float32Array(columns * rows);
    for (const { x, y, r, angle = 0, stretch = 1 } of balls) {
      const reach = r * Math.max(stretch, 1) * 1.54;
      const limit = 2.35 * r * r;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const left = Math.max(0, Math.ceil((x - reach) / step));
      const right = Math.min(columns - 1, Math.floor((x + reach) / step));
      const top = Math.max(0, Math.ceil((y - reach) / step));
      const bottom = Math.min(rows - 1, Math.floor((y + reach) / step));
      for (let row = top; row <= bottom; row += 1) {
        const dy = row * step - y;
        for (let col = left; col <= right; col += 1) {
          const dx = col * step - x;
          const u = (dx * cos + dy * sin) / stretch;
          const v = -dx * sin + dy * cos;
          const density = 1 - (u * u + v * v) / limit;
          if (density > 0) values[row * columns + col] += 3.03 * density * density;
        }
      }
    }
    return { columns, rows, values, step };
  }

  // 沿每个网格的等值线插值，共享网格边的线段首尾相接。
  function outline(balls, step = 6) {
    if (!balls.length) return [];
    const { columns, rows, values } = field(balls, step);
    const pairs = [[], [3,0], [0,1], [3,1], [1,2], [3,0,1,2], [0,2], [3,2], [2,3], [2,0], [0,1,2,3], [2,1], [1,3], [1,0], [0,3], []];
    const points = new Map();
    const adjacent = new Map();
    for (let row = 0; row < rows - 1; row += 1) {
      for (let col = 0; col < columns - 1; col += 1) {
        const i = row * columns + col;
        const a = values[i];
        const b = values[i + 1];
        const c = values[i + columns + 1];
        const d = values[i + columns];
        const cell = (a >= ISO ? 1 : 0) + (b >= ISO ? 2 : 0) + (c >= ISO ? 4 : 0) + (d >= ISO ? 8 : 0);
        let links = pairs[cell];
        if (!links.length) continue;
        if ((cell === 5 || cell === 10) && (a + b + c + d) / 4 >= ISO) links = pairs[cell === 5 ? 10 : 5];
        const keys = [i * 2, (i + 1) * 2 + 1, (i + columns) * 2, i * 2 + 1];
        const edgePoints = [
          () => [(col + (ISO - a) / (b - a)) * step, row * step],
          () => [(col + 1) * step, (row + (ISO - b) / (c - b)) * step],
          () => [(col + (ISO - d) / (c - d)) * step, (row + 1) * step],
          () => [col * step, (row + (ISO - a) / (d - a)) * step]
        ];
        for (let j = 0; j < links.length; j += 2) {
          const first = keys[links[j]];
          const second = keys[links[j + 1]];
          if (!points.has(first)) points.set(first, edgePoints[links[j]]());
          if (!points.has(second)) points.set(second, edgePoints[links[j + 1]]());
          if (!adjacent.has(first)) adjacent.set(first, []);
          if (!adjacent.has(second)) adjacent.set(second, []);
          adjacent.get(first).push(second);
          adjacent.get(second).push(first);
        }
      }
    }
    const paths = [];
    function trace(start) {
      let key = start;
      let previous = -1;
      const path = [];
      while (adjacent.has(key)) {
        path.push(points.get(key));
        const next = adjacent.get(key).find((value) => value !== previous);
        adjacent.delete(key);
        previous = key;
        key = next;
      }
      if (path.length > 2) paths.push(path);
    }
    for (const [key, neighbors] of adjacent) if (neighbors.length === 1) trace(key);
    for (const key of adjacent.keys()) trace(key);
    return paths;
  }

  function mask(balls) {
    const { columns, values } = field(balls, SAMPLE);
    const filled = Uint8Array.from(values, (value) => value >= ISO ? 1 : 0);
    const edges = [];
    let area = 0;
    for (let i = 0; i < filled.length; i += 1) {
      if (!filled[i]) continue;
      area += 1;
      const col = i % columns;
      if (col === 0 || col === columns - 1 || !filled[i - 1] || !filled[i + 1] || !filled[i - columns] || !filled[i + columns]) edges.push(i);
    }
    return { columns, filled, area, edges, edgeMap: new Set(edges) };
  }

  function nearEdges(from, to) {
    let hits = 0;
    const offsets = [0, 1, -1, to.columns, -to.columns, to.columns + 1, to.columns - 1, -to.columns + 1, -to.columns - 1, 2, -2, 2 * to.columns, -2 * to.columns];
    for (const i of from.edges) {
      const col = i % to.columns;
      if (offsets.some((offset) => to.edgeMap.has(i + offset) && Math.abs((i + offset) % to.columns - col) <= 2)) hits += 1;
    }
    return hits;
  }

  function compare(target, balls) {
    const current = mask(balls);
    let shared = 0;
    for (let i = 0; i < current.filled.length; i += 1) shared += current.filled[i] & target.filled[i];
    const coverage = shared / target.area;
    const precision = shared / Math.max(1, current.area);
    const overlap = shared / (current.area + target.area - shared);
    const edge = (nearEdges(current, target) + nearEdges(target, current)) / (current.edges.length + target.edges.length);
    const match = 0.58 * overlap + 0.42 * edge;
    const passes = (coverage >= 0.83 && precision >= 0.82 && edge >= 0.80) || (match >= 0.88 && coverage >= 0.80 && precision >= 0.80);
    return { coverage, precision, overlap, edge, match, percent: overlap === 1 && edge === 1 ? 100 : Math.min(99, Math.round(match * 100)), passes };
  }

  function create(level) {
    const target = level.target ? mask(level.target) : null;
    const history = [];
    const fresh = () => level.start.map((ball, id) => ({ stretch: 1, angle: 0, ...ball, id, vx: ball.x, vy: ball.y, speedX: 0, speedY: 0, squash: 0, direction: 0 }));
    let balls = fresh();
    let nextId = balls.length;
    let gesture = null;
    let stage = 'sculpt';
    let bloom = 0;
    let settle = 0;
    let dirty = true;
    let metrics = null;

    function grade() {
      if (dirty) {
        metrics = target ? compare(target, balls) : null;
        dirty = false;
      }
      return metrics;
    }

    function remember() {
      history.push({ balls: balls.map((ball) => ({ ...ball, vx: ball.x, vy: ball.y, speedX: 0, speedY: 0, squash: 0 })), nextId });
    }

    function change() {
      dirty = true;
      settle = 0;
    }

    function reopen() {
      gesture = null;
      stage = 'sculpt';
      bloom = 0;
      change();
    }

    function pick(x, y, hitRadius) {
      let nearest = null;
      let distance = Infinity;
      for (const ball of balls) {
        const d = Math.hypot(x - ball.x, y - ball.y);
        const angle = Math.atan2(y - ball.y, x - ball.x) - ball.angle;
        const edge = ball.r / Math.hypot(Math.cos(angle) / ball.stretch, Math.sin(angle));
        if (d < distance && d <= Math.max(hitRadius, edge + 9)) {
          distance = d;
          nearest = ball;
        }
      }
      return nearest;
    }

    function place(ball, x, y) {
      const rim = Math.max(18, ball.r * Math.max(1, ball.stretch) + 4);
      const nextX = clamp(x, gesture.inset + rim, WIDTH - gesture.inset - rim);
      const nextY = clamp(y, rim, HEIGHT - rim);
      if (nextX === ball.x && nextY === ball.y) return false;
      alter();
      ball.direction = Math.atan2(nextY - ball.y, nextX - ball.x);
      ball.squash = Math.min(0.14, ball.squash * 0.65 + Math.hypot(nextX - ball.x, nextY - ball.y) * 0.008);
      ball.x = nextX;
      ball.y = nextY;
      // 拖动时只留一点回弹余量，快划时云皮也跟得上手指。
      const lag = Math.hypot(ball.vx - nextX, ball.vy - nextY);
      const limit = gesture.tool === 'sculpt' ? 4 : 9;
      if (lag > limit) {
        ball.vx = nextX + (ball.vx - nextX) * limit / lag;
        ball.vy = nextY + (ball.vy - nextY) * limit / lag;
        ball.speedX = ball.speedY = 0;
      }
      return true;
    }

    function alter() {
      if (!gesture.saved) remember();
      gesture.saved = true;
      change();
    }

    function fan(x, y, amount) {
      let moved = false;
      for (const ball of balls) {
        const dx = ball.x - x;
        const dy = ball.y - y;
        const distance = Math.hypot(dx, dy);
        const reach = 76 + ball.r * 0.35;
        if (distance >= reach) continue;
        const angle = distance > 1 ? Math.atan2(dy, dx) : gesture.direction;
        const force = (1 - distance / reach) ** 1.25 * amount;
        if (place(ball, ball.x + Math.cos(angle) * force, ball.y + Math.sin(angle) * force)) moved = true;
      }
      return moved;
    }

    function begin(tool, x, y, radius = 23, { inset = 0, hitRadius = 22 } = {}) {
      if (stage !== 'sculpt' || gesture || !Number.isFinite(x) || !Number.isFinite(y)) return false;
      if (!['sculpt', 'wind', 'add', 'remove'].includes(tool)) return false;
      const ball = tool === 'sculpt' || tool === 'remove' ? pick(x, y, hitRadius) : null;
      if ((tool === 'sculpt' || tool === 'remove') && !ball) return false;
      settle = 0;
      gesture = { tool, ball, x, y, inset, direction: -0.64, saved: false, age: 0 };
      if (tool === 'sculpt') {
        gesture.dx = ball.x - x;
        gesture.dy = ball.y - y;
      } else if (tool === 'wind') {
        fan(x, y, 12);
      } else if (tool === 'add') {
        alter();
        const r = clamp(Number(radius) || 23, 10, 46);
        const cloud = { id: nextId, x: clamp(x, inset + r + 4, WIDTH - inset - r - 4), y: clamp(y, r + 4, HEIGHT - r - 4), r, angle: 0, stretch: 1, speedX: 0, speedY: 0, squash: 0.18, direction: -1.57 };
        cloud.vx = cloud.x;
        cloud.vy = cloud.y + 10;
        balls.push(cloud);
        nextId += 1;
      } else {
        alter();
        balls = balls.filter((current) => current !== ball);
      }
      return true;
    }

    function move(x, y) {
      if (!gesture || !Number.isFinite(x) || !Number.isFinite(y)) return false;
      const dx = x - gesture.x;
      const dy = y - gesture.y;
      const distance = Math.hypot(dx, dy);
      if (distance === 0) return false;
      gesture.direction = Math.atan2(dy, dx);
      gesture.x = x;
      gesture.y = y;
      if (gesture.tool === 'wind') {
        // 沿轨迹中点分段采样，风力由划过的长度决定，低采样率也不会穿过云团。
        const steps = Math.min(180, Math.ceil(distance / 6));
        const force = Math.min(3, 0.46 * distance / steps);
        let changed = false;
        for (let i = 0; i < steps; i += 1) {
          const t = (i + 0.5) / steps;
          if (fan(x - dx * (1 - t), y - dy * (1 - t), force)) changed = true;
        }
        return changed;
      }
      if (gesture.tool !== 'sculpt') return false;
      return place(gesture.ball, x + gesture.dx, y + gesture.dy);
    }

    function end(snapRadius = 0) {
      const edited = Boolean(gesture && gesture.saved);
      if (edited && gesture.tool === 'sculpt' && snapRadius > 0) {
        const ball = gesture.ball;
        const goal = level.target?.[ball.id];
        if (goal && Math.hypot(goal.x - ball.x, goal.y - ball.y) <= snapRadius) place(ball, goal.x, goal.y);
      }
      gesture = null;
      return edited;
    }

    function undo() {
      const previous = history.pop();
      if (!previous) return false;
      balls = previous.balls;
      nextId = previous.nextId;
      reopen();
      return true;
    }

    function reset() {
      remember();
      balls = fresh();
      nextId = balls.length;
      reopen();
    }

    function advance(seconds, reducedMotion = false) {
      const dt = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
      // 只让画出来的云皮弹动，实际落点仍停在玩家放手的位置。
      const decay = Math.exp(-13 * dt);
      const cosine = Math.cos(16 * dt);
      const sine = Math.sin(16 * dt);
      for (const ball of balls) {
        const dx = ball.vx - ball.x;
        const dy = ball.vy - ball.y;
        const bendX = (ball.speedX + 13 * dx) / 16;
        const bendY = (ball.speedY + 13 * dy) / 16;
        ball.vx = ball.x + decay * (dx * cosine + bendX * sine);
        ball.vy = ball.y + decay * (dy * cosine + bendY * sine);
        ball.speedX = decay * (ball.speedX * cosine - (16 * dx + 13 * bendX) * sine);
        ball.speedY = decay * (ball.speedY * cosine - (16 * dy + 13 * bendY) * sine);
        if (Math.abs(ball.x - ball.vx) < 0.035 && Math.abs(ball.speedX) < 0.3) {
          ball.vx = ball.x;
          ball.speedX = 0;
        }
        if (Math.abs(ball.y - ball.vy) < 0.035 && Math.abs(ball.speedY) < 0.3) {
          ball.vy = ball.y;
          ball.speedY = 0;
        }
        ball.squash *= Math.exp(-9 * dt);
        if (ball.squash < 0.002) ball.squash = 0;
      }
      if (stage === 'bloom') {
        bloom = Math.min(1, bloom + dt / (reducedMotion ? 0.72 : BLOOM_SECONDS));
        if (bloom === 1) {
          stage = 'complete';
          return stage;
        }
      } else if (stage === 'sculpt') {
        if (gesture) {
          gesture.age += dt;
          const held = Math.min(dt, gesture.age - 0.12);
          if (gesture.tool === 'wind' && held > 0) fan(gesture.x, gesture.y, 34 * Math.min(held, 0.1));
        } else if (grade()?.passes) {
          settle += dt;
          if (settle >= 0.48) {
            stage = 'bloom';
            return stage;
          }
        }
      }
      return null;
    }

    return {
      begin, move, end, undo, reset, advance,
      get balls() { return balls; },
      get metrics() { return grade(); },
      get stage() { return stage; },
      get bloom() { return bloom; },
      get undoCount() { return history.length; },
      get selected() { return gesture?.ball?.id ?? null; }
    };
  }

  function flight(progress) {
    const travel = clamp((progress - 0.17) / 0.83, 0, 1);
    return { x: 276 * travel ** 1.35, y: 172 * travel ** 1.6 - 24 * Math.sin(Math.PI * travel), scale: 1 - 0.83 * travel, alpha: 1 - clamp((travel - 0.70) / 0.30, 0, 1) };
  }

  return { WIDTH, HEIGHT, create, outline, flight };
}));
