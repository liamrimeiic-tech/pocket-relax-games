(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root, require('./engine.js'));
  else if (typeof define === 'function' && define.amd) define(['./engine'], function (Engine) { return factory(root, Engine); });
  else root.SparkRenderer = factory(root, root.SparkEngine);
}(typeof globalThis === 'object' ? globalThis : this, function (root, Engine) {
  'use strict';

  const SIDE = 400;
  const FIELD = 339;
  const START = (SIDE - FIELD) / 2;
  const GOLD = '#ffcd75';
  const papers = {
    indigo: {
      light: ['#4a4b77', '#272747', '#1a192c00'], grid: '#c4b7ff16',
      ring: '#c9baff2b', edge: '#e4d6ff72', grain: '#ded5ff',
      cavity: '#09071ce0', ash: '#0b081a7a', cut: '#b39dec23'
    },
    lacquer: {
      light: ['#804030', '#462322', '#2a141800'], grid: '#e5a66319',
      ring: '#e5a66342', edge: '#f4c48a80', grain: '#eab676',
      cavity: '#1a070ae0', ash: '#210e0c88', cut: '#d8965c38'
    },
    celadon: {
      light: ['#496c5a', '#254336', '#14282100'], grid: '#c5e1b927',
      ring: '#b0d6be3b', edge: '#d7efc397', grain: '#c7e4b3',
      cavity: '#061713e5', ash: '#0b1c1888', cut: '#93c7ac38'
    }
  };

  function star(ctx, x, y, radius) {
    ctx.beginPath();
    for (let point = 0; point < 8; point += 1) {
      const angle = Math.PI * point / 4 - Math.PI / 2;
      const distance = point % 2 ? radius * 0.32 : radius;
      const px = x + Math.cos(angle) * distance;
      const py = y + Math.sin(angle) * distance;
      if (point === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  function tile(ctx, x, y, step, color) {
    const ink = Engine.PALETTE[color];
    const gap = step > 10 ? 1.2 : 0.48;
    const w = step - 2 * gap;
    const facet = w * 0.17;
    x += gap;
    y += gap;
    ctx.fillStyle = ink.shade;
    ctx.fillRect(x, y, w, w);
    ctx.fillStyle = ink.ink;
    ctx.fillRect(x + facet, y + facet, w - facet * 2, w - facet * 2);
    ctx.fillStyle = ink.light;
    ctx.globalAlpha *= 0.58;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w - facet, y + facet);
    ctx.lineTo(x + facet, y + facet);
    ctx.lineTo(x + facet, y + w - facet);
    ctx.lineTo(x, y + w);
    ctx.fill();
    ctx.globalAlpha /= 0.58;
    ctx.fillStyle = '#1c1331';
    ctx.globalAlpha *= 0.32;
    ctx.beginPath();
    ctx.moveTo(x + w, y);
    ctx.lineTo(x + w, y + w);
    ctx.lineTo(x, y + w);
    ctx.lineTo(x + facet, y + w - facet);
    ctx.lineTo(x + w - facet, y + w - facet);
    ctx.lineTo(x + w - facet, y + facet);
    ctx.fill();
    ctx.globalAlpha /= 0.32;
  }

  function thumb(canvas, level, locked = false) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const step = (w - 12) / level.size;
    ctx.clearRect(0, 0, w, w);
    const glow = ctx.createRadialGradient(w / 2, w / 2, 4, w / 2, w / 2, w * 0.56);
    glow.addColorStop(0, locked ? '#251e39' : '#403054');
    glow.addColorStop(1, '#171223');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, w);
    const fuses = new Set(level.fuses);
    level.cells.forEach((color, id) => {
      if (color < 0) return;
      const x = 6 + id % level.size * step;
      const y = 6 + Math.floor(id / level.size) * step;
      if (locked) {
        ctx.fillStyle = '#3c304e';
        ctx.fillRect(x, y, step - 0.6, step - 0.6);
      } else {
        tile(ctx, x, y, step, color);
        if (fuses.has(id)) {
          ctx.fillStyle = GOLD;
          star(ctx, x + step / 2, y + step / 2, step * 0.32);
        }
      }
    });
  }

  function create(canvas) {
    const ctx = canvas.getContext('2d');
    const ratio = Math.min(2.5, Math.max(1.5, root.devicePixelRatio || 1));
    const motion = root.matchMedia?.('(prefers-reduced-motion: reduce)');
    canvas.width = Math.round(SIDE * ratio);
    canvas.height = Math.round(SIDE * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    // 余烬飘落期间复用纸雕底图，不必每帧重画所有格子的切面。
    const layer = canvas.ownerDocument.createElement('canvas');
    layer.width = layer.height = canvas.width;
    const base = layer.getContext('2d');
    base.setTransform(ratio, 0, 0, ratio, 0, 0);
    let dirty = true;
    let level;
    let cells;
    let fuses;
    let cavities;
    let preview = null;
    let cursor = -1;
    let frame = 0;
    let serial = 0;
    let pending = [];
    let particles = [];
    let flashes = [];
    let candle;
    let skin = 'indigo';
    let resolveAnimation;

    const dust = Engine.random(0x45871);
    const specks = Array.from({ length: 110 }, () => [dust() * SIDE, dust() * SIDE, dust()]);

    function paper(id) {
      const step = FIELD / level.size;
      const x = START + id % level.size * step;
      const y = START + Math.floor(id / level.size) * step;
      return { x, y, step, cx: x + step / 2, cy: y + step / 2 };
    }

    function backdrop(ctx) {
      const material = papers[skin];
      const glow = ctx.createRadialGradient(159, 120, 15, 200, 187, 236);
      glow.addColorStop(0, material.light[0]);
      glow.addColorStop(0.59, material.light[1]);
      glow.addColorStop(1, material.light[2]);
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, SIDE, SIDE);

      const step = FIELD / level.size;
      ctx.strokeStyle = material.grid;
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      for (let i = 0; i <= level.size; i += 1) {
        const p = START + i * step;
        ctx.moveTo(START, p);
        ctx.lineTo(START + FIELD, p);
        ctx.moveTo(p, START);
        ctx.lineTo(p, START + FIELD);
      }
      ctx.stroke();

      ctx.strokeStyle = material.ring;
      ctx.setLineDash(skin === 'indigo' ? [2, 5] : []);
      ctx.beginPath();
      ctx.arc(200, 200, 177, 0, Math.PI * 2);
      if (skin !== 'indigo') {
        ctx.moveTo(382, 200);
        ctx.arc(200, 200, 182, 0, Math.PI * 2);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = material.edge;
      ctx.lineWidth = 1;
      for (const x of [START, START + FIELD]) {
        for (const y of [START, START + FIELD]) {
          ctx.beginPath();
          ctx.moveTo(x, y + (y < 200 ? 11 : -11));
          ctx.lineTo(x, y);
          ctx.lineTo(x + (x < 200 ? 11 : -11), y);
          ctx.stroke();
        }
      }
      ctx.fillStyle = material.grain;
      for (const [x, y, tint] of specks) {
        ctx.globalAlpha = 0.05 + tint * 0.16;
        if (skin === 'indigo' && tint > 0.97) star(ctx, x, y, 3.3);
        else if (skin === 'lacquer') ctx.fillRect(x, y, 2 + tint * 6, 0.65);
        else ctx.fillRect(x, y, 0.7 + tint, 0.7 + tint);
      }
      ctx.globalAlpha = 1;
    }

    function drawPaper(ctx) {
      ctx.clearRect(0, 0, SIDE, SIDE);
      backdrop(ctx);
      const showPlan = preview?.steps.length > 0;
      const lit = new Map(showPlan ? preview.steps.map(step => [step.id, step]) : []);
      const dark = new Set(showPlan ? preview.dark : []);
      const material = papers[skin];
      cells.forEach((color, id) => {
        const { x, y, step } = paper(id);
        if (color < 0) {
          if (level.cells[id] >= 0 || cavities[id]) {
            ctx.fillStyle = cavities[id] ? material.cavity : material.ash;
            ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
            ctx.strokeStyle = material.cut;
            ctx.lineWidth = 0.65;
            ctx.strokeRect(x + 1, y + 1, step - 2, step - 2);
          }
          return;
        }
        ctx.globalAlpha = !showPlan || lit.has(id) ? 1 : dark.has(id) ? 0.22 : 0.43;
        ctx.fillStyle = Engine.PALETTE[color].ink + '30';
        ctx.fillRect(x, y, step, step);
        tile(ctx, x, y, step, color);
        if (fuses.has(id)) {
          ctx.fillStyle = '#392238';
          ctx.beginPath();
          ctx.arc(x + step / 2, y + step / 2, step * 0.32, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = GOLD;
          star(ctx, x + step / 2, y + step / 2, step * 0.38);
        }
        ctx.globalAlpha = 1;
      });

    }

    function draw(now = 0) {
      if (!level) return;
      if (dirty) {
        drawPaper(base);
        dirty = false;
      }
      ctx.clearRect(0, 0, SIDE, SIDE);
      ctx.drawImage(layer, 0, 0, SIDE, SIDE);
      if (preview?.steps.length) drawPreview();
      if (cursor >= 0) {
        const { x, y, step } = paper(cursor);
        ctx.strokeStyle = '#fff4db';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(x - 1, y - 1, step + 2, step + 2);
      }
      if (candle) drawCandle(now);
      drawHeat(now);
    }

    function drawPreview() {
      for (const part of preview.steps) {
        if (part.parent < 0) continue;
        const { cx, cy } = paper(part.id);
        const from = paper(part.parent);
        ctx.strokeStyle = part.kind === '引信' ? '#ffe188' : 'rgba(255,244,219,0.76)';
        ctx.lineWidth = part.kind === '引信' ? 2.8 : 1.5;
        ctx.beginPath();
        ctx.moveTo(from.cx, from.cy);
        ctx.lineTo(cx, cy);
        ctx.stroke();
      }
      for (const part of preview.steps) {
        const { x, y, step, cx, cy } = paper(part.id);
        ctx.fillStyle = part.kind === '引信' ? '#5d3e28' : '#211632';
        ctx.beginPath();
        ctx.arc(cx, cy, step * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = part.kind === '引信' ? GOLD : '#fff2d6';
        ctx.lineWidth = part.id === preview.entry ? 2 : 0.85;
        ctx.stroke();
        if (part.id === preview.entry) {
          ctx.lineWidth = 1.9;
          ctx.strokeRect(x + 0.5, y + 0.5, step - 1, step - 1);
        }
        ctx.fillStyle = '#fff6de';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(part.kind === '引信' ? '+' : part.depth + 1, cx, cy + 0.5);
      }
      ctx.strokeStyle = '#ffad83';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([2, 2]);
      for (const cut of preview.cuts) {
        const from = paper(cut.from);
        const to = paper(cut.to);
        const x = (from.cx + to.cx) / 2;
        const y = (from.cy + to.cy) / 2;
        const dx = from.cx === to.cx ? from.step * 0.32 : 0;
        const dy = from.cy === to.cy ? from.step * 0.32 : 0;
        ctx.beginPath();
        ctx.moveTo(x - dx, y - dy);
        ctx.lineTo(x + dx, y + dy);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    function drawCandle(now) {
      const { cx, cy, start, life, reduced } = candle;
      const elapsed = Math.max(0, (now - start) / life);
      const radius = reduced ? 105 : 175 + elapsed * 58;
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      glow.addColorStop(0, '#fff1bf');
      glow.addColorStop(0.26, '#ffd079b0');
      glow.addColorStop(0.61, '#ffac5645');
      glow.addColorStop(1, '#ffac5600');
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = (reduced ? 0.19 : 0.60) * (1 - elapsed) ** 2;
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, SIDE, SIDE);
      ctx.restore();
    }

    function drawHeat(now) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (const glow of flashes) {
        const elapsed = (now - glow.start) / glow.life;
        const { x, y, step, cx, cy } = paper(glow.id);
        const tint = glow.fuse || glow.kind === '引信' ? GOLD : Engine.PALETTE[glow.color].light;
        if (glow.parent >= 0) {
          const from = paper(glow.parent);
          const t = Math.min(1, elapsed * 3.5);
          const px = from.cx + (cx - from.cx) * t;
          const py = from.cy + (cy - from.cy) * t;
          ctx.beginPath();
          ctx.moveTo(from.cx, from.cy);
          ctx.lineTo(px, py);
          ctx.strokeStyle = tint;
          ctx.lineWidth = step * 0.31;
          ctx.globalAlpha = (1 - elapsed) * 0.26;
          ctx.stroke();
          ctx.lineWidth = 1.8;
          ctx.strokeStyle = '#fff3ce';
          ctx.globalAlpha = (1 - elapsed) * 0.88;
          ctx.stroke();
          ctx.fillStyle = '#fff4d0';
          star(ctx, px, py, (1 - elapsed) * 4.5);
        }
        ctx.globalAlpha = (1 - elapsed) * 0.72;
        ctx.fillStyle = tint;
        ctx.shadowBlur = glow.fuse ? 25 : 14;
        ctx.shadowColor = ctx.fillStyle;
        ctx.fillRect(x + step * elapsed / 2, y + step * elapsed / 2, step * (1 - elapsed), step * (1 - elapsed));
        if (glow.fuse) {
          star(ctx, cx, cy, step * (0.45 + elapsed * 0.68));
          ctx.globalAlpha = (1 - elapsed) * 0.85;
          ctx.strokeStyle = GOLD;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(cx, cy, step * (0.5 + elapsed * 1.2), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.shadowBlur = 0;
      }
      for (const spark of particles) {
        const elapsed = (now - spark.start) / spark.life;
        ctx.globalAlpha = (1 - elapsed) ** 2;
        ctx.fillStyle = spark.color;
        const travel = elapsed * (1.6 - 0.6 * elapsed);
        const x = spark.x + spark.dx * travel;
        const y = spark.y + spark.dy * travel + 30 * elapsed * elapsed - 19 * elapsed;
        if (spark.star) star(ctx, x, y, spark.size * (1 - elapsed * 0.5));
        else if (spark.trail) {
          ctx.strokeStyle = spark.color;
          ctx.lineWidth = spark.size * (1 - elapsed);
          ctx.beginPath();
          ctx.moveTo(x - spark.dx * 0.12, y - spark.dy * 0.12);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
        else ctx.fillRect(x, y, spark.size, spark.size);
      }
      ctx.restore();
    }

    function highlight(event, now, speed, reduced, playChord) {
      const { cx, cy } = paper(event.id);
      candle = { cx, cy, start: now, life: reduced ? 125 : 290 / speed, reduced };
      playChord?.(reduced);
      if (reduced) return;
      for (let i = 0; i < 16; i += 1) {
        const angle = (i + Math.random()) * Math.PI / 8;
        const distance = 28 + Math.random() * 85;
        particles.push({ x: cx, y: cy, dx: Math.cos(angle) * distance, dy: Math.sin(angle) * distance - 20,
          life: (250 + Math.random() * 155) / speed, start: now, size: 2 + Math.random() * 3.6,
          color: i % 3 ? GOLD : '#fff1b4', star: true });
      }
    }

    function light(event, now) {
      cells[event.id] = -1;
      dirty = true;
      const { cx, cy } = paper(event.id);
      flashes.push({ ...event, start: now, life: (event.fuse ? 410 : 230) / event.speed });
      const tint = event.fuse ? GOLD : Engine.PALETTE[event.color].light;
      const count = event.fuse ? 16 : 4;
      for (let i = 0; i < count; i += 1) {
        const angle = (i + Math.random()) * 2 * Math.PI / count;
        const distance = (event.fuse ? 66 : 28) * (0.2 + Math.random());
        particles.push({ x: cx, y: cy, dx: Math.cos(angle) * distance, dy: Math.sin(angle) * distance,
          life: (170 + Math.random() * 180) / event.speed, start: now, size: 0.9 + Math.random() * 2.2,
          color: event.fuse && i % 3 === 0 ? '#fff7cf' : tint, trail: event.fuse });
      }
    }

    function tick(now, version, playChord, waitForEmbers) {
      if (version !== serial) return;
      if (motion?.matches && (pending.length || flashes.length || particles.length)) {
        for (const event of pending) cells[event.id] = -1;
        dirty = true;
        pending = [];
        particles = [];
        flashes = [];
        candle = undefined;
      }
      while (pending.length && pending[0].when <= now) {
        const event = pending.shift();
        light(event, now);
        if (event.highlight) highlight(event, now, event.speed, false, playChord);
      }
      particles = particles.filter(spark => now - spark.start < spark.life);
      if (particles.length > 120) particles = particles.slice(-120);
      flashes = flashes.filter(glow => now - glow.start < glow.life);
      if (candle && now - candle.start >= candle.life) candle = undefined;
      draw(now);
      const glowing = particles.length || flashes.length || candle;
      // 手动点火在最后一格烧穿时就能接下一手，演示与结算等余烬落完。
      if (!pending.length && (!waitForEmbers || !glowing)) {
        resolveAnimation?.();
        resolveAnimation = undefined;
      }
      frame = pending.length || glowing
        ? root.requestAnimationFrame(time => tick(time, version, playChord, waitForEmbers)) : 0;
    }

    function clearAnimation() {
      serial += 1;
      if (frame) root.cancelAnimationFrame(frame);
      resolveAnimation?.();
      resolveAnimation = undefined;
      frame = 0;
      pending = [];
      particles = [];
      flashes = [];
      candle = undefined;
    }

    function setScene(nextLevel, board) {
      clearAnimation();
      level = nextLevel;
      dirty = true;
      cells = board.cells.slice();
      fuses = new Set(level.fuses);
      const original = Engine.makeBoard(level.size, level.cells);
      const { air } = Engine.exterior(original);
      cavities = level.cells.map((color, id) => color < 0 && !air[id]);
      preview = null;
      cursor = -1;
      draw();
    }

    function show(plan, target = -1) {
      if (plan === preview && cursor === target) return;
      if (plan !== preview) dirty = true;
      preview = plan;
      cursor = target;
      if (!frame) draw();
    }

    function setSkin(name) {
      if (skin === name || !Object.hasOwn(papers, name)) return;
      skin = name;
      dirty = true;
      if (!frame) draw();
    }

    function runFrames(playChord, waitForEmbers) {
      const version = serial;
      return new Promise(resolve => {
        resolveAnimation = resolve;
        frame = root.requestAnimationFrame(now => tick(now, version, playChord, waitForEmbers));
      });
    }

    function animate(batches, speed = 1, playChord, waitForEmbers = true) {
      if (frame) clearAnimation();
      dirty = true;
      preview = null;
      cursor = -1;
      if (!batches.length || motion?.matches) {
        for (const batch of batches) for (const step of batch.steps) cells[step.id] = -1;
        const fuse = batches.find(batch => batch.free)?.steps.find(step => step.kind === '引信');
        const accent = fuse || batches.find(batch => batch.steps.length >= 8)?.steps[7];
        if (accent) {
          const now = root.performance.now();
          highlight(accent, now, speed, true, playChord);
          draw(now);
          return runFrames(null, waitForEmbers);
        }
        draw();
        return Promise.resolve();
      }
      let start = root.performance.now() + 12;
      for (const batch of batches) {
        const times = new Map();
        const timeline = batch.steps.map(step => {
          const when = step.kind === '引信' && times.has(step.parent) ? times.get(step.parent) + 23 / speed : start + step.depth * 33 / speed;
          times.set(step.id, when);
          return { ...step, speed, when };
        }).sort((a, b) => a.when - b.when);
        const accent = timeline.find(step => step.kind === '引信') || timeline[7];
        if (accent) accent.highlight = true;
        pending.push(...timeline);
        start = timeline.at(-1).when + 87 / speed;
      }
      return runFrames(playChord, waitForEmbers);
    }

    function pick(event) {
      const rect = canvas.getBoundingClientRect();
      const step = FIELD / level.size;
      const col = Math.floor(((event.clientX - rect.left) / rect.width * SIDE - START) / step);
      const row = Math.floor(((event.clientY - rect.top) / rect.height * SIDE - START) / step);
      return col >= 0 && row >= 0 && col < level.size && row < level.size ? row * level.size + col : -1;
    }

    return { setScene, setSkin, show, animate, pick };
  }

  return { create, thumb };
}));
