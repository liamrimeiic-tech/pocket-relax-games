(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root, require('./engine'));
  else root.MagnetRenderer = factory(root, root.MagnetEngine);
})(typeof globalThis === 'object' ? globalThis : this, function (root, engine) {
  'use strict';

  const { COLORS } = engine;
  const clamp = value => Math.max(0, Math.min(1, value));
  const sprites = new Map();

  function box(ctx, x, y, size, radius) {
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, radius);
  }

  function star(ctx, x, y, radius) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const angle = Math.PI * i / 4 - Math.PI / 2;
      const length = i % 2 ? radius * 0.31 : radius;
      ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    }
    ctx.closePath();
  }

  function sprite(color, mark) {
    const key = color * 3 + mark;
    if (sprites.has(key)) return sprites.get(key);
    const canvas = root.document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const { ink, light, dark } = COLORS[color];

    box(ctx, 2, 5, 60, 11);
    ctx.fillStyle = dark;
    ctx.fill();
    box(ctx, 2, 1, 60, 11);
    const enamel = ctx.createLinearGradient(0, 2, 24, 61);
    enamel.addColorStop(0, light);
    enamel.addColorStop(0.28, ink);
    enamel.addColorStop(0.64, ink);
    enamel.addColorStop(1, dark);
    ctx.fillStyle = enamel;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = `${light}a8`;
    ctx.stroke();
    ctx.fillStyle = '#ffffffba';
    ctx.beginPath();
    ctx.roundRect(12, 6, 36, 3, 1.5);
    ctx.fill();

    if (mark) {
      star(ctx, 32, 31, mark === 1 ? 18 : 13);
      const metal = ctx.createLinearGradient(0, 14, 0, 48);
      metal.addColorStop(0, '#ffffff');
      metal.addColorStop(0.43, '#ffe8ae');
      metal.addColorStop(1, '#7b538a');
      ctx.fillStyle = metal;
      ctx.strokeStyle = '#32233c';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fill();
    } else {
      ctx.fillStyle = `${dark}77`;
      ctx.font = '700 23px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(COLORS[color].glyph, 32, 34);
    }
    sprites.set(key, canvas);
    return canvas;
  }

  function markAt(level, index) {
    return level.partner[index] >= 0 ? 1 : level.source[index] >= 0 ? 2 : 0;
  }

  function tile(ctx, level, index, color, x, y, size) {
    ctx.drawImage(sprite(color, markAt(level, index)), x - size / 2, y - size / 2, size, size);
  }

  function artwork(canvas, level, size, locked = false) {
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#151022';
    ctx.fillRect(0, 0, size, size);
    const cell = size / (level.size + 1);
    level.pixels.forEach((color, i) => {
      if (!color) return;
      const x = (i % level.size + 1) * cell;
      const y = (Math.floor(i / level.size) + 1) * cell;
      if (locked) {
        ctx.fillStyle = '#42344f';
        box(ctx, x - cell * 0.43, y - cell * 0.43, cell * 0.86, cell * 0.15);
        ctx.fill();
      } else tile(ctx, level, i, color, x, y, cell * 0.91);
    });
  }

  function measure(canvas, ctx) {
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.min(2, root.devicePixelRatio || 1);
    const width = Math.round(rect.width * ratio);
    const height = Math.round(rect.height * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    return rect;
  }

  function bezier(a, b, span, t) {
    const u = 1 - t;
    const c = { x: a.x + span, y: a.y - 25 };
    const d = { x: b.x + span, y: b.y - 38 };
    return {
      x: u ** 3 * a.x + 3 * u * u * t * c.x + 3 * u * t * t * d.x + t ** 3 * b.x,
      y: u ** 3 * a.y + 3 * u * u * t * c.y + 3 * u * t * t * d.y + t ** 3 * b.y,
    };
  }

  function create({ board, effects, anchor, audio }) {
    const boardCtx = board.getContext('2d');
    const fx = effects.getContext('2d');
    const weakMotion = root.matchMedia('(prefers-reduced-motion: reduce)');
    let level, cells, preview, active, palette;
    let speed = 1;
    let dirty = true;
    let effectRect;

    function drawBoard() {
      if (!level) return;
      const boardRect = measure(board, boardCtx);
      const cell = boardRect.width / level.size;
      boardCtx.clearRect(0, 0, boardRect.width, boardRect.height);
      cells.forEach((color, i) => {
        const x = (i % level.size + 0.5) * cell;
        const y = (Math.floor(i / level.size) + 0.5) * cell;
        if (color) tile(boardCtx, level, i, color, x, y, cell * 0.88);
        else {
          box(boardCtx, x - cell * 0.43, y - cell * 0.43, cell * 0.86, cell * 0.18);
          boardCtx.fillStyle = palette.well;
          boardCtx.fill();
          boardCtx.fillStyle = palette.pin;
          boardCtx.fillRect(x - 0.65, y - 0.65, 1.3, 1.3);
        }
      });
      if (!preview) return;
      function frame(i, inset, color, width) {
        const x = i % level.size * cell + inset;
        const y = Math.floor(i / level.size) * cell + inset;
        box(boardCtx, x, y, cell - 2 * inset, cell * 0.16);
        boardCtx.strokeStyle = color;
        boardCtx.lineWidth = width;
        boardCtx.stroke();
      }
      for (const i of preview.held) frame(i, 1.1, '#f4b96c', 1.05);
      for (const i of [...preview.picked, ...preview.bonus.map(({ index }) => index)]) {
        frame(i, 1, '#fff0f8', 1.55);
        frame(i, 4, '#fff0f8', 1.15);
      }
    }

    function invalidate() {
      dirty = true;
    }

    function refreshPalette() {
      const style = root.getComputedStyle(board);
      const read = name => style.getPropertyValue(name).trim();
      palette = {
        well: read('--well'), pin: read('--well-pin'), glow: read('--field-glow'),
        light: read('--field-light'), trail: read('--trail'),
      };
      drawBoard();
    }
    refreshPalette();

    const observer = new root.ResizeObserver(() => {
      invalidate();
      drawBoard();
    });
    observer.observe(board);
    observer.observe(effects);
    root.addEventListener('scroll', invalidate, { passive: true });
    root.addEventListener('resize', invalidate, { passive: true });

    function setBoard(nextLevel, pixels) {
      level = nextLevel;
      cells = pixels.slice();
      preview = null;
      invalidate();
      drawBoard();
    }

    function setPreview(selection) {
      if (selection === preview) return;
      preview = selection;
      drawBoard();
    }

    function clearEffects() {
      if (effectRect) fx.clearRect(0, 0, effectRect.width, effectRect.height);
    }

    function cancel() {
      if (!active) return;
      root.cancelAnimationFrame(active.frame);
      active.resolve(false);
      active = null;
      clearEffects();
    }

    function animate(wave, onImpact) {
      const { color, picked, bonus, remaining } = wave;
      const tileCount = picked.length + bonus.length;
      const highlight = bonus.length > 0 || tileCount >= 8;
      const quiet = weakMotion.matches;
      const charge = quiet ? 36 : 114;
      const travel = quiet ? 48 : 220;
      const linger = highlight ? (quiet ? 108 : 265) : (quiet ? 80 : 142);
      const bySource = new Map(bonus.map(item => [item.from, item.index]));
      const group = picked.flatMap((index, order) => {
        const delay = quiet ? 0 : Math.min(96, order * 32);
        const tiles = [{ index, order, delay, bonus: false }];
        if (bySource.has(index)) tiles.push({ index: bySource.get(index), order, delay: quiet ? 0 : delay + 20, bonus: true });
        return tiles;
      });
      const impact = charge + travel + Math.max(...group.map(item => item.delay));
      const arcs = bonus.slice(0, 3).map(({ from, index }) => [
        group.find(item => item.index === from), group.find(item => item.index === index),
      ]);
      let pivot, pitch;
      let hit = false;
      for (const { index } of group) cells[index] = 0;
      setPreview(null);
      drawBoard();
      invalidate();
      audio.play('charge', charge / speed / 1000);

      function position() {
        effectRect = measure(effects, fx);
        const bounds = board.getBoundingClientRect();
        const target = anchor(wave).getBoundingClientRect();
        pivot = {
          x: target.left + target.width / 2 - effectRect.left,
          y: target.top + target.height / 2 - effectRect.top,
        };
        pitch = bounds.width / level.size;
        for (const item of group) {
          item.point = {
            x: bounds.left - effectRect.left + (item.index % level.size + 0.5) * pitch,
            y: bounds.top - effectRect.top + (Math.floor(item.index / level.size) + 0.5) * pitch,
          };
          const distance = Math.hypot(pivot.x - item.point.x, pivot.y - item.point.y);
          item.span = Math.min(96, Math.max(32, distance * .31)) * (item.order % 2 ? -1 : 1);
        }
        dirty = false;
      }

      function rings(time) {
        const progress = time / (charge + travel * 0.7);
        fx.save();
        fx.lineWidth = 1.7;
        fx.shadowBlur = 7;
        fx.shadowColor = palette.glow;
        fx.strokeStyle = palette.light;
        for (let i = 0; i < 3; i++) {
          const t = (progress - i * 0.11) / 0.71;
          if (t < 0 || t >= 1) continue;
          fx.globalAlpha = (1 - t) * 0.85;
          fx.beginPath();
          fx.ellipse(pivot.x, pivot.y, 10 + 76 * t, 7 + 60 * t, 0, 0, Math.PI * 2);
          fx.stroke();
        }
        fx.restore();
      }

      function field(item, progress) {
        const { point, span, bonus } = item;
        fx.save();
        fx.globalAlpha = (.25 + progress * .54) * (bonus ? .65 : 1);
        fx.strokeStyle = palette.glow;
        fx.lineWidth = 1.3;
        fx.beginPath();
        fx.moveTo(point.x, point.y);
        fx.bezierCurveTo(point.x + span, point.y - 25, pivot.x + span, pivot.y - 38, pivot.x, pivot.y);
        fx.stroke();
        if (item.order < 3) {
          const spark = bezier(point, pivot, span, 1 - progress);
          fx.fillStyle = palette.light;
          star(fx, spark.x, spark.y, 4);
          fx.fill();
        }
        fx.restore();
      }

      function pulse(fade) {
        fx.save();
        fx.globalAlpha = (1 - fade) * (quiet ? 0.42 : 0.9);
        fx.strokeStyle = palette.light;
        fx.lineWidth = quiet ? 1 : 1.9;
        const radius = quiet ? 20 : 12 + (highlight ? 68 : 28) * (1 - (1 - fade) ** 2);
        if (!quiet) {
          const flash = fx.createRadialGradient(pivot.x, pivot.y, 0, pivot.x, pivot.y, radius);
          flash.addColorStop(0, palette.light + 'bf');
          flash.addColorStop(.55, palette.glow + '55');
          flash.addColorStop(1, palette.glow + '00');
          fx.fillStyle = flash;
          fx.fillRect(pivot.x - radius, pivot.y - radius, 2 * radius, 2 * radius);
        }
        fx.beginPath();
        fx.ellipse(pivot.x, pivot.y, radius, radius * 0.63, 0, 0, Math.PI * 2);
        if (!quiet && highlight) {
          fx.moveTo(pivot.x + radius * 0.74, pivot.y);
          fx.ellipse(pivot.x, pivot.y, radius * 0.74, radius * 0.46, 0, 0, Math.PI * 2);
          fx.shadowBlur = 13;
          fx.shadowColor = palette.glow;
        }
        fx.stroke();
        if (!quiet && highlight) {
          fx.beginPath();
          for (let i = 0; i < 6; i++) {
            const angle = i * Math.PI / 3 + 0.24;
            const x = Math.cos(angle) * radius;
            const y = Math.sin(angle) * radius * 0.63;
            fx.moveTo(pivot.x + x * 0.84, pivot.y + y * 0.84);
            fx.lineTo(pivot.x + x * 0.94 - y * 0.18, pivot.y + y * 0.94 + x * 0.12);
            fx.lineTo(pivot.x + x * 1.19, pivot.y + y * 1.19);
          }
          for (const [start, end] of arcs) {
            const a = start.point;
            const b = end.point;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            fx.moveTo(a.x, a.y);
            fx.lineTo(a.x + dx * 0.33 - dy * 0.24, a.y + dy * 0.33 + dx * 0.24);
            fx.lineTo(a.x + dx * 0.66 + dy * 0.21, a.y + dy * 0.66 - dx * 0.21);
            fx.lineTo(b.x, b.y);
          }
          fx.stroke();
        }
        fx.restore();
      }

      function drawTile(item, time) {
        const { index, point, delay, order, span } = item;
        const elapsed = time - charge - delay;
        const size = pitch * 0.88;
        if (elapsed >= travel) {
          if (!item.landed) {
            item.landed = true;
            if (!item.bonus && order < 5 && (!highlight || (!quiet && order < 2))) audio.play('hit', order);
          }
          return;
        }
        if (quiet || elapsed < 0) {
          if (quiet && elapsed >= 0) return;
          const pull = clamp(time / (charge + delay));
          const shake = quiet ? 0 : Math.sin(time * .13 + index) * Math.sin(Math.PI * pull) * 1.65;
          const y = point.y + shake * 0.55;
          if (!quiet && order < 6) field(item, pull);
          tile(fx, level, index, color, point.x + shake, y, size * (quiet ? 1 : 1 + .09 * pull));
          return;
        }
        const percent = clamp(elapsed / travel);
        const t = percent ** 1.34;
        const end = bezier(point, pivot, span, t);
        if (order < 6) {
          const start = bezier(point, pivot, span, clamp(t - 0.43));
          const gradient = fx.createLinearGradient(start.x, start.y, end.x, end.y);
          gradient.addColorStop(0, `${palette.trail}00`);
          gradient.addColorStop(0.62, `${palette.trail}a0`);
          gradient.addColorStop(1, palette.light);
          fx.save();
          fx.strokeStyle = gradient;
          fx.lineWidth = Math.max(2, size * (0.34 - t * 0.18));
          fx.lineCap = 'round';
          fx.shadowBlur = 6;
          fx.shadowColor = palette.trail;
          fx.beginPath();
          fx.moveTo(start.x, start.y);
          for (let n = 1; n <= 8; n++) {
            const p = bezier(point, pivot, span, t - Math.min(t, 0.43) * (1 - n / 8));
            fx.lineTo(p.x, p.y);
          }
          fx.stroke();
          fx.restore();
        }
        tile(fx, level, index, color, end.x, end.y, size * (1.09 - 0.67 * t));
      }

      function draw(time) {
        if (dirty) position();
        clearEffects();
        if (!quiet) rings(time);
        for (const item of group) drawTile(item, time);
        if (time < impact) return;
        if (!hit) {
          hit = true;
          onImpact();
          if (highlight) audio.play('resonance', quiet);
          else if (remaining === 0) audio.play('release');
        }
        const fade = clamp((time - impact) / linger);
        if (!quiet || highlight) pulse(fade);
        const label = highlight ? `${bonus.length ? '双极共振' : '磁力连吸'} · −${tileCount}`
          : remaining === 0 ? `−${tileCount}  收满！` : `−${tileCount}`;
        const sidePadding = highlight ? 68 : 48;
        const x = Math.max(sidePadding, Math.min(effectRect.width - sidePadding, pivot.x));
        const y = Math.max(14, pivot.y - 24 - (quiet ? 0 : 21 * fade));
        fx.save();
        fx.globalAlpha = 1 - fade ** 2;
        fx.font = '800 15px sans-serif';
        fx.textAlign = 'center';
        fx.lineWidth = 4;
        fx.strokeStyle = '#20132c';
        fx.fillStyle = highlight ? palette.light : COLORS[color].light;
        fx.strokeText(label, x, y);
        fx.fillText(label, x, y);
        fx.restore();
      }

      return new Promise(resolve => {
        let elapsed = 0;
        let last = root.performance.now();
        function frame(now) {
          elapsed += Math.max(0, Math.min(40, now - last)) * speed;
          last = now;
          draw(elapsed);
          if (elapsed >= impact + linger) {
            clearEffects();
            active = null;
            resolve(true);
          } else active.frame = root.requestAnimationFrame(frame);
        }
        active = { resolve, frame: root.requestAnimationFrame(frame) };
      });
    }

    function setSpeed(value) {
      speed = value;
    }

    return { setBoard, setPreview, setSpeed, refreshPalette, animate, cancel };
  }

  return { create, artwork };
});
