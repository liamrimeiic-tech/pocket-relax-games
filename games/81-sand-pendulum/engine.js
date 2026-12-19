(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SandPendulumEngine = factory();
  }
}(typeof window === 'object' ? window : globalThis, function () {
  'use strict';

  const STEP = 1 / 120;
  const OMEGA = 3.6;
  const LIMIT = 0.90;
  const TOLERANCE = 0.033;
  const COVERAGE_GOAL = 0.86;
  const FIT_GOAL = 0.78;
  const CAPACITY = 100;
  const COLORS = {
    quartz: { name: '原白石英砂', shadow: '#937b62', body: '#d9c3a1', light: '#fff0cf' },
    gold: { name: '金黄硅砂', shadow: '#925c27', body: '#dfa850', light: '#ffda83' },
    indigo: { name: '青黛砂', shadow: '#395058', body: '#80a9ae', light: '#c7e0d8' },
    rouge: { name: '胭脂砂', shadow: '#843e41', body: '#d3867e', light: '#f6b7a5' }
  };

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function frequencies(fork) {
    return { x: OMEGA * clamp(fork, 25, 100) / 100, y: OMEGA };
  }

  function decay(damping) {
    return damping ? 0.031 : 0.003;
  }

  function flowRate(aperture) {
    return 0.7 + aperture * 0.65;
  }

  function recommended(level) {
    return { fork: level.fork, aperture: level.aperture, damping: level.damping };
  }

  function launchPoint(level) {
    return {
      x: level.amplitudeX * Math.cos(level.phaseX),
      y: level.amplitudeY * Math.cos(level.phaseY)
    };
  }

  function duration(level) {
    return Math.PI * 2 * level.ratio[1] * level.turns / OMEGA;
  }

  function reference(level, settings) {
    const target = level.id !== 'free' && !settings;
    settings = settings || recommended(level);
    const omega = target ? { x: OMEGA * level.ratio[0] / level.ratio[1], y: OMEGA }
      : frequencies(settings.fork);
    const damping = decay(target ? level.damping : settings.damping);
    const end = level.id === 'free' ? 12 : duration(level);
    const count = Math.ceil(end / STEP);
    const points = [];
    for (let index = 0; index <= count; index++) {
      const time = end * index / count;
      const scale = Math.exp(-damping * time);
      points.push({
        x: scale * level.amplitudeX * Math.cos(omega.x * time + level.phaseX),
        y: scale * level.amplitudeY * Math.cos(omega.y * time + level.phaseY)
      });
    }
    return points;
  }

  function buildTarget(level) {
    const points = reference(level);
    const cells = new Map();
    points.forEach((point, index) => {
      const key = Math.floor(point.x / TOLERANCE) + ',' + Math.floor(point.y / TOLERANCE);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(index);
    });
    return { points, cells };
  }

  function create(level) {
    const target = level.id === 'free' ? null : buildTarget(level);
    return {
      level, target, settings: recommended(level), phase: 'tune',
      x: 0, y: 0, vx: 0, vy: 0, time: 0, accumulator: 0, rake: 0,
      layers: [], sand: 0, flow: 0, trail: [],
      hits: target ? new Uint8Array(target.points.length) : null,
      covered: 0, traced: 0, aligned: 0
    };
  }

  function tune(state, changes) {
    if (state.phase !== 'tune') return false;
    if (Number.isFinite(changes.fork)) state.settings.fork = clamp(changes.fork, 25, 100);
    if (Number.isFinite(changes.aperture)) state.settings.aperture = clamp(changes.aperture, 1, 5);
    if (typeof changes.damping === 'boolean') state.settings.damping = changes.damping;
    return true;
  }

  function fill(state, color, amount = 62) {
    if (state.phase === 'frame' || state.phase === 'raking' ||
      !Object.prototype.hasOwnProperty.call(COLORS, color) || !Number.isFinite(amount) || amount <= 0) return 0;
    const added = Math.min(amount, CAPACITY - state.sand);
    if (added <= 1e-8) return 0;
    const top = state.layers[state.layers.length - 1];
    if (top && top.color === color) top.amount += added;
    else state.layers.push({ color, amount: added });
    state.sand += added;
    return added;
  }

  function pull(state, x, y) {
    if ((state.phase !== 'tune' && state.phase !== 'drag') ||
      !Number.isFinite(x) || !Number.isFinite(y)) return false;
    const scale = Math.min(1, LIMIT / (Math.hypot(x, y) || 1));
    state.x = x * scale;
    state.y = y * scale;
    state.phase = 'drag';
    return true;
  }

  function cancelPull(state) {
    if (state.phase !== 'drag') return false;
    state.x = state.y = 0;
    state.phase = 'tune';
    return true;
  }

  function release(state, flickX = 0, flickY = 0) {
    if (state.phase !== 'drag' || state.sand <= 0 || Math.hypot(state.x, state.y) < 0.15) {
      return false;
    }
    const { x, y } = frequencies(state.settings.fork);
    const damping = decay(state.settings.damping);
    const flick = (value) => Number.isFinite(value) ? clamp(value, -0.55, 0.55) : 0;
    // 偏置的悬索在松手时回弹，指尖轻推叠加在这一初速度上。
    state.vx = -state.x * (x * Math.tan(state.level.phaseX) + damping) + flick(flickX);
    state.vy = -state.y * (y * Math.tan(state.level.phaseY) + damping) + flick(flickY);
    const reach = Math.hypot(Math.hypot(state.x, (state.vx + damping * state.x) / x),
      Math.hypot(state.y, (state.vy + damping * state.y) / y));
    if (reach > LIMIT) {
      // 盘缘限位吸收过量回弹能量，保留松手位置。
      const spread = Math.hypot((state.vx + damping * state.x) / x,
        (state.vy + damping * state.y) / y);
      const scale = spread > 0
        ? Math.sqrt(Math.max(0, LIMIT * LIMIT - state.x * state.x - state.y * state.y)) / spread : 0;
      state.vx = (state.vx + damping * state.x) * scale - damping * state.x;
      state.vy = (state.vy + damping * state.y) * scale - damping * state.y;
    }
    state.phase = 'swing';
    return true;
  }

  function oscillator(omega, damping) {
    const cosine = Math.cos(omega * STEP);
    const sine = Math.sin(omega * STEP);
    const envelope = Math.exp(-damping * STEP);
    return (position, velocity) => {
      const offset = (velocity + damping * position) / omega;
      const next = envelope * (position * cosine + offset * sine);
      return [next, envelope * omega * (offset * cosine - position * sine) - damping * next];
    };
  }

  function markCoverage(state, x, y, distance) {
    const { cells, points } = state.target;
    const cellX = Math.floor(x / TOLERANCE);
    const cellY = Math.floor(y / TOLERANCE);
    let aligned = false;
    for (let i = cellX - 1; i <= cellX + 1; i++) {
      for (let j = cellY - 1; j <= cellY + 1; j++) {
        const nearby = cells.get(i + ',' + j);
        if (!nearby) continue;
        for (const index of nearby) {
          const dx = points[index].x - x;
          const dy = points[index].y - y;
          if (dx * dx + dy * dy > TOLERANCE * TOLERANCE) continue;
          aligned = true;
          if (state.hits[index]) continue;
          state.hits[index] = 1;
          state.covered++;
        }
      }
    }
    state.traced += distance;
    if (aligned) state.aligned += distance;
  }

  function deposit(state, startX, startY) {
    const expected = flowRate(state.settings.aperture) * STEP;
    const available = Math.min(expected, state.sand);
    state.flow = available / STEP;
    if (!available) return;
    let remainder = available;
    let from = 0;
    // 先装的砂在漏斗底部，换色添砂会留下连续的第二道色层。
    while (remainder > 1e-8 && state.layers.length) {
      const bottom = state.layers[0];
      const used = Math.min(remainder, bottom.amount);
      const to = from + used / available;
      const dx = state.x - startX;
      const dy = state.y - startY;
      state.trail.push({
        x0: startX + dx * from, y0: startY + dy * from,
        x: startX + dx * to, y: startY + dy * to,
        color: bottom.color, width: state.settings.aperture, amount: used
      });
      if (state.target) {
        markCoverage(state, startX + dx * (from + to) / 2,
          startY + dy * (from + to) / 2, Math.hypot(dx, dy) * (to - from));
      }
      bottom.amount -= used;
      remainder -= used;
      from = to;
      if (bottom.amount < 1e-8) state.layers.shift();
    }
    state.sand = Math.max(0, state.sand - available);
  }

  function completeRake(state) {
    state.phase = 'tune';
    state.x = state.y = state.vx = state.vy = state.time = state.flow = 0;
    state.accumulator = state.rake = 0;
    state.trail.length = 0;
    state.covered = state.traced = state.aligned = 0;
    if (state.hits) state.hits.fill(0);
  }

  function step(state, seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    if (state.phase === 'raking') {
      state.rake = Math.min(1, state.rake + seconds / 0.82);
      if (state.rake === 1) completeRake(state);
      return;
    }
    if (state.phase !== 'swing') return;
    const omega = frequencies(state.settings.fork);
    const damping = decay(state.settings.damping);
    const moveX = oscillator(omega.x, damping);
    const moveY = oscillator(omega.y, damping);
    const end = state.target ? duration(state.level) * 1.12 + 0.2 : 40;
    state.accumulator += seconds;
    while (state.accumulator + 1e-10 >= STEP) {
      const { x, y } = state;
      [state.x, state.vx] = moveX(x, state.vx);
      [state.y, state.vy] = moveY(y, state.vy);
      state.time += STEP;
      state.accumulator -= STEP;
      deposit(state, x, y);
      if (state.time >= end) {
        state.phase = 'rest';
        state.flow = state.vx = state.vy = 0;
        state.accumulator = 0;
        break;
      }
    }
  }

  function metrics(state) {
    if (!state.target) {
      const coverage = Math.min(1, state.trail.length / 150);
      return { coverage, fidelity: 1, score: coverage };
    }
    const coverage = state.covered / state.target.points.length;
    const fidelity = state.traced ? state.aligned / state.traced : 0;
    return { coverage, fidelity, score: Math.min(coverage, fidelity) };
  }

  function frameProgress(state) {
    if (state.phase === 'frame') return 1;
    if (state.phase !== 'swing' && state.phase !== 'rest') return 0;
    const { coverage, fidelity } = metrics(state);
    if (!state.target) return coverage;
    return Math.min(1, coverage / COVERAGE_GOAL, fidelity / FIT_GOAL,
      state.time / (duration(state.level) * 0.82));
  }

  function canFrame(state) {
    return state.phase !== 'frame' && frameProgress(state) >= 1;
  }

  function frame(state) {
    if (!canFrame(state)) return false;
    state.phase = 'frame';
    state.flow = state.vx = state.vy = 0;
    return true;
  }

  function rake(state) {
    if (state.phase === 'raking') return false;
    state.phase = 'raking';
    state.flow = state.vx = state.vy = 0;
    state.rake = 0;
    return true;
  }

  return { STEP, CAPACITY, COLORS, frequencies, flowRate, recommended, launchPoint, duration,
    reference, create, tune, fill, pull, cancelPull, release, step, metrics, frameProgress, canFrame, frame, rake };
}));
