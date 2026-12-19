(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'), require('./levels.js'));
  else root.PotteryRenderer = factory(root.PotteryEngine, root.PotteryLevels);
})(typeof globalThis === 'object' ? globalThis : this, function (engine, catalog) {
  'use strict';

  const clay = ['#63372d', '#a55c43', '#e2a580', '#ba7656', '#6d412f'];
  const wet = ['#75493a', '#9a6950', '#cea182', '#a9795e', '#614636'];
  const glazeById = Object.fromEntries(catalog.glazes.map(glaze => [glaze.id, glaze]));
  const grain = (seed) => {
    const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
    return value - Math.floor(value);
  };

  function ellipse(ctx, x, y, rx, ry, fill, stroke, width = 1) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, 2 * Math.PI);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
  }

  function geometry(w, h, proportion) {
    const height = Math.min(h * 0.53, w * 0.66) * proportion;
    return { x: w * 0.5, base: h * 0.754, height, scale: Math.min(w * 0.295, h * 0.295) };
  }

  function radiusAt(profile, height) {
    const pos = engine.clamp(height, 0, 1) * (profile.length - 1);
    const index = Math.floor(pos);
    const t = pos - index;
    const a = profile[index], b = profile[index + 1] ?? a;
    const tangentA = (b - (profile[index - 1] ?? a)) * 0.5;
    const tangentB = ((profile[index + 2] ?? b) - a) * 0.5;
    return engine.clamp(a + t * (tangentA + t * (3 * (b - a) - 2 * tangentA - tangentB
      + t * (2 * (a - b) + tangentA + tangentB))), Math.min(a, b), Math.max(a, b));
  }

  function trace(ctx, profile, g) {
    const { x, base, height, scale } = g;
    const top = base - height;
    const rim = profile.at(-1) * scale;
    const foot = profile[0] * scale;
    ctx.beginPath();
    const steps = (profile.length - 1) * 3;
    ctx.moveTo(x - rim, top);
    for (let i = steps - 1; i >= 0; i--) ctx.lineTo(x - radiusAt(profile, i / steps) * scale, base - height * i / steps);
    ctx.bezierCurveTo(x - foot, base + 10, x + foot, base + 10, x + foot, base);
    for (let i = 1; i <= steps; i++) ctx.lineTo(x + radiusAt(profile, i / steps) * scale, base - height * i / steps);
    ctx.ellipse(x, top, rim, rim * 0.225, 0, 0, Math.PI, true);
    ctx.closePath();
  }

  function arcStripe(ctx, x, y, rx, depth, color, width) {
    ctx.beginPath();
    ctx.moveTo(x - rx, y);
    ctx.quadraticCurveTo(x, y + depth * 2, x + rx, y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function appendages(ctx, profile, g, level, colors) {
    const { x, base, height, scale } = g;
    if (level?.id === 'eared') {
      for (const side of [-1, 1]) {
        const attach = x + side * radiusAt(profile, 0.79) * scale;
        const reach = x + side * scale * 0.93;
        const top = base - height * 0.85;
        ctx.beginPath();
        ctx.moveTo(attach - side * 4, top + height * 0.06);
        ctx.bezierCurveTo(reach, top - height * 0.13, reach + side * scale * 0.09, top + height * 0.22,
          x + side * radiusAt(profile, 0.56) * scale, top + height * 0.28);
        ctx.strokeStyle = colors[0]; ctx.lineWidth = scale * 0.10; ctx.stroke();
        ctx.strokeStyle = colors[2]; ctx.lineWidth = scale * 0.035; ctx.stroke();
      }
    }
    if (level?.id === 'incense') {
      for (const [dx, dy] of [[-0.34, -0.015], [0.34, -0.015], [0.03, 0.055]]) {
        ellipse(ctx, x + scale * dx, base + scale * dy, scale * 0.11, scale * 0.105, colors[1], colors[0]);
      }
    }
  }

  // 按相邻裂点的中垂线切出不规则小片，再叠一层更细的金褐纹。
  function crackles(ctx, g, step, seed, color, width) {
    const cols = Math.ceil(g.scale * 2 / step) + 5;
    const rows = Math.ceil(g.height / step) + 6;
    const points = Array.from({ length: rows }, (_, row) => Array.from({ length: cols }, (_, col) => {
      const n = seed + row * cols + col;
      return [g.x - g.scale + (col - 2 + grain(n) * 0.85) * step,
        g.base - g.height + (row - 3 + grain(n + 1000) * 0.85) * step];
    }));
    ctx.beginPath();
    for (let row = 1; row < rows - 1; row++) for (let col = 1; col < cols - 1; col++) {
      const [x, y] = points[row][col];
      const r = step * 1.5;
      let polygon = [[x-r, y-r], [x+r, y-r], [x+r, y+r], [x-r, y+r]];
      for (let j = Math.max(0, row - 2); j <= Math.min(rows - 1, row + 2); j++) {
        for (let i = Math.max(0, col - 2); i <= Math.min(cols - 1, col + 2); i++) {
          if (i === col && j === row) continue;
          const [nx, ny] = points[j][i];
          const dx = nx - x, dy = ny - y;
          const mx = (x + nx) / 2, my = (y + ny) / 2;
          const distance = ([px, py]) => (px - mx) * dx + (py - my) * dy;
          const cell = [];
          for (let k = 0; k < polygon.length; k++) {
            const a = polygon[k], b = polygon[(k + 1) % polygon.length];
            const da = distance(a), db = distance(b);
            if (da <= 0) cell.push(a);
            if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
              const t = da / (da - db);
              cell.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
            }
          }
          polygon = cell;
        }
      }
      if (!polygon.length) continue;
      ctx.moveTo(...polygon[0]);
      for (const point of polygon.slice(1)) ctx.lineTo(...point);
      ctx.closePath();
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function vessel(ctx, profile, g, options = {}) {
    const { x, base, height, scale } = g;
    const { clock = 0, fired, poured, glazeId, level } = options;
    const glaze = glazeById[glazeId];
    const colors = fired ? glaze.colors : poured ? [wet[0], glaze.colors[3], wet[2], glaze.colors[3], wet[4]] : clay;
    const rim = profile.at(-1) * scale;
    const top = base - height;
    if (fired) appendages(ctx, profile, g, level, colors);

    ctx.save();
    trace(ctx, profile, g);
    ctx.fillStyle = colors[1];
    ctx.fill();
    ctx.clip();
    const bands = Math.max(23, Math.ceil(height / 2.6));
    const bandHeight = height / bands;
    const drift = Math.sin(clock * 1.85) * 0.025;
    for (let i = -3; i <= bands + 4; i++) {
      const t = i / bands;
      const r = radiusAt(profile, t) * scale;
      const y = base - i * bandHeight;
      const grad = ctx.createLinearGradient(x - r, y, x + r, y);
      grad.addColorStop(0, colors[0]);
      grad.addColorStop(0.13, colors[1]);
      grad.addColorStop(0.36 + drift, colors[2]);
      grad.addColorStop(0.67, colors[3]);
      grad.addColorStop(1, colors[4]);
      ctx.fillStyle = grad;
      ctx.fillRect(x - scale * 1.02, y, scale * 2.04, bandHeight + 0.6);
    }

    const shade = ctx.createLinearGradient(x, top, x, base + 10);
    shade.addColorStop(0, 'rgba(255,218,171,.17)');
    shade.addColorStop(0.37, 'rgba(255,218,171,0)');
    shade.addColorStop(0.82, 'rgba(29,16,17,.06)');
    shade.addColorStop(1, 'rgba(28,14,16,.41)');
    ctx.fillStyle = shade;
    ctx.fillRect(x - scale, top - rim, scale * 2, height + rim + 12);

    const lineCount = Math.max(8, Math.floor(height / 4.5));
    for (let n = 0; n < lineCount; n++) {
      const t = (n + 0.6) / lineCount;
      const y = base - height * t + Math.sin(n * 0.58 + clock * 2) * 0.55;
      const r = scale * radiusAt(profile, t);
      const intensity = (fired ? 0.055 : 0.15) * (0.4 + grain(n) * 0.6);
      arcStripe(ctx, x, y, r + 2, r * 0.105, `rgba(61,35,26,${intensity})`, n % 5 === 0 ? 1.3 : 0.75);
      if (!fired || n % 3 === 0) arcStripe(ctx, x, y + 1, r + 2, r * 0.105, `rgba(255,226,189,${intensity})`, 0.65);
    }

    const specks = Math.ceil(height * scale / 240);
    for (let i = 0; i < specks; i++) {
      const t = grain(i * 2 + 4);
      const r = scale * radiusAt(profile, t);
      const offset = Math.sin(grain(i + 92) * 6.28 + clock * 1.4);
      const px = x + offset * r;
      const py = base - height * t + r * 0.10 * Math.sqrt(1 - offset * offset);
      const star = fired && glazeId === 'tenmoku';
      ctx.fillStyle = i % 3 ? (star ? 'rgba(209,163,125,.36)' : 'rgba(255,229,196,.12)') : 'rgba(52,29,23,.2)';
      ctx.fillRect(px, py, (star ? 1.75 : 1) * Math.max(0.45, scale / 123), Math.max(0.5, scale / 157));
    }
    if (fired && glazeId === 'crackle' && height > 50) {
      crackles(ctx, g, Math.max(11, scale * 0.235), 110, 'rgba(61,47,34,.41)', Math.max(0.48, scale * 0.004));
      crackles(ctx, g, Math.max(10, scale * 0.12), 630, 'rgba(171,121,50,.29)', Math.max(0.35, scale * 0.0027));
    }

    if (fired || poured) {
      const spec = ctx.createLinearGradient(x - scale * 0.78, 0, x + scale * 0.38, 0);
      spec.addColorStop(0, 'rgba(255,246,215,0)');
      spec.addColorStop(0.31, 'rgba(255,246,215,0)');
      spec.addColorStop(0.39, `rgba(255,248,226,${fired ? 0.44 : 0.22})`);
      spec.addColorStop(0.45, 'rgba(255,246,215,.13)');
      spec.addColorStop(0.62, 'rgba(255,246,215,0)');
      spec.addColorStop(1, 'rgba(255,246,215,0)');
      ctx.fillStyle = spec;
      ctx.beginPath();
      ctx.ellipse(x - scale * 0.16, top + height * 0.37, scale * 0.65, height * 0.31, -0.18, 0, Math.PI * 2);
      ctx.fill();
    }

    if (level?.id === 'ring') {
      for (const t of [0.54, 0.58, 0.80, 0.84]) {
        const r = radiusAt(profile, t) * scale;
        arcStripe(ctx, x, base - t * height, r + 1, r * 0.10, 'rgba(59,43,34,.26)', 1.4);
      }
    }
    if (level?.id === 'washer' && fired) {
      for (const t of [0.29, 0.69]) {
        const r = radiusAt(profile, t) * scale;
        for (let i = 1; i < 11; i++) {
          const angle = i * Math.PI / 12;
          ellipse(ctx, x + r * Math.cos(angle), base - t * height + Math.sin(angle) * r * 0.15,
            scale * 0.025 * Math.sin(angle), scale * 0.027, colors[3], colors[1], 0.7);
        }
      }
    }
    ctx.restore();

    const inner = ctx.createLinearGradient(x, top - rim * 0.22, x, top + rim * 0.22);
    inner.addColorStop(0, colors[1]);
    inner.addColorStop(0.47, colors[0]);
    inner.addColorStop(1, fired ? '#171b16' : '#36221b');
    ellipse(ctx, x, top, rim, rim * 0.225, colors[2], 'rgba(255,213,171,.42)', Math.max(0.45, scale * 0.013));
    ellipse(ctx, x, top - scale * 0.008, rim * 0.887, rim * 0.170, inner, colors[1], Math.max(0.45, scale * 0.007));
    arcStripe(ctx, x, top + rim * 0.035, rim * 0.94, rim * 0.19,
      fired ? 'rgba(255,251,226,.67)' : 'rgba(255,218,178,.48)', Math.max(0.5, scale * 0.011));
  }

  function backdrop(ctx, w, h) {
    ctx.fillStyle = '#142924';
    ctx.fillRect(0, 0, w, h);
    const light = ctx.createRadialGradient(w * 0.47, h * 0.33, 10, w * 0.5, h * 0.48, w * 0.69);
    light.addColorStop(0, '#3b5143');
    light.addColorStop(0.5, '#273d34');
    light.addColorStop(1, '#142924');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, w, h);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(198,216,184,.065)';
    ctx.beginPath();
    const unit = w < 450 ? 31 : 37;
    for (let x = w * 0.5 % unit; x < w; x += unit) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let y = 12; y < h; y += unit) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();
    for (let i = 0; i < Math.min(22000, w * h / 12); i++) {
      ctx.fillStyle = i % 2 ? 'rgba(221,233,202,.043)' : 'rgba(0,0,0,.10)';
      ctx.fillRect(grain(i * 2) * w, grain(i * 2 + 1) * h, 1, 1);
    }
  }

  function wheel(ctx, g, clock) {
    const { x, base, scale } = g;
    const r = scale * 1.52;
    const y = base;
    const ry = r * 0.235;
    const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.22);
    shadow.addColorStop(0, 'rgba(0,0,0,.81)');
    shadow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(x, y + ry * 0.75);
    ctx.scale(1, 0.27);
    ellipse(ctx, 0, 0, r * 1.22, r * 1.22, shadow);
    ctx.restore();

    const side = ctx.createLinearGradient(x - r, y, x + r, y);
    side.addColorStop(0, '#493324'); side.addColorStop(0.27, '#966d49');
    side.addColorStop(0.64, '#785438'); side.addColorStop(1, '#38281f');
    const depth = scale * 0.18;
    ctx.fillStyle = side;
    ctx.fillRect(x - r, y, r * 2, depth);
    ellipse(ctx, x, y + depth, r, ry, side, 'rgba(10,13,9,.47)');
    arcStripe(ctx, x, y + depth - 3, r, ry, 'rgba(236,173,108,.25)', 1);
    arcStripe(ctx, x, y + depth - 7, r, ry, 'rgba(35,28,19,.38)', 1);

    const wood = ctx.createRadialGradient(x - r * 0.26, y - ry * 0.56, 0, x, y, r * 1.07);
    wood.addColorStop(0, '#b28b60'); wood.addColorStop(0.63, '#9b754c'); wood.addColorStop(1, '#6c4d34');
    ellipse(ctx, x, y, r, ry, wood, '#b0845b', 1.3);
    for (let i = 1; i <= 25; i++) {
      const t = i / 26;
      ellipse(ctx, x + Math.sin(i * 2.2 + clock * 1.7) * 1.6, y, r * t, ry * t, null,
        i % 4 === 0 ? 'rgba(66,37,21,.32)' : 'rgba(245,188,122,.27)', 0.7);
    }
    for (let i = 0; i < 82; i++) {
      const t = Math.sqrt(grain(i + 40));
      const a = grain(i) * Math.PI * 2 + clock * 1.5;
      ellipse(ctx, x + Math.cos(a) * r * t, y + Math.sin(a) * ry * t,
        0.55 + grain(i + 100) * 2.1, 0.35 + grain(i + 30) * 0.52, 'rgba(63,40,25,.42)');
    }
    ellipse(ctx, x, y + 3, scale * 0.83, ry * 0.57, 'rgba(67,45,33,.41)');
  }

  function guide(ctx, target, g) {
    ctx.save();
    ctx.translate(g.x, g.base);
    ctx.scale(1.025, 1.017);
    ctx.translate(-g.x, -g.base);
    trace(ctx, target, g);
    ctx.strokeStyle = 'rgba(226,223,182,.63)';
    ctx.lineWidth = 1.35;
    ctx.setLineDash([5, 6]);
    ctx.stroke();
    ctx.restore();
  }

  function touchMark(ctx, g, touch) {
    const y = g.base - touch.height * g.height;
    const x = g.x + touch.side * touch.radius * g.scale;
    ctx.save();
    if (touch.guide) {
      ctx.beginPath(); ctx.moveTo(g.x - g.scale * 1.2, y); ctx.lineTo(g.x + g.scale * 1.2, y);
      ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(255,227,175,.72)'; ctx.stroke(); ctx.setLineDash([]);
    }
    const light = ctx.createRadialGradient(x, y, 1, x, y, 21);
    light.addColorStop(0, 'rgba(255,221,159,.46)'); light.addColorStop(1, 'rgba(255,221,159,0)');
    ellipse(ctx, x, y, 21, 21, light);
    ellipse(ctx, x, y, 6, 6, null, '#f2d5a7', 1);
    ctx.restore();
  }

  function clayDrops(ctx, g, clock, touching) {
    const distance = g.scale * 1.46;
    for (let i = 0; i < (touching ? 16 : 7); i++) {
      const t = (grain(i + 300) + clock * (0.53 + grain(i + 400) * 0.2)) % 1;
      const angle = grain(i + 12) * Math.PI * 2 + clock * 1.55;
      const reach = distance * (0.59 + t * 0.45);
      const x = g.x + Math.cos(angle) * reach;
      const y = g.base + Math.sin(angle) * reach * 0.24 - Math.sin(t * Math.PI) * g.scale * 0.10;
      const radius = 0.65 + grain(i) * 1.2;
      ellipse(ctx, x, y, radius, radius * 0.75, `rgba(210,150,108,${Math.sin(t * Math.PI) * 0.6})`);
    }
  }

  function createStage(canvas) {
    const ctx = canvas.getContext('2d', { alpha: false });
    const background = document.createElement('canvas');
    let w = 0;
    let h = 0;
    let dpr = 1;

    function resize() {
      const rect = canvas.getBoundingClientRect();
      if (w === rect.width && h === rect.height && dpr === Math.min(devicePixelRatio || 1, 2)) return;
      w = rect.width; h = rect.height;
      if (!w || !h) return;
      dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = background.width = Math.round(w * dpr);
      canvas.height = background.height = Math.round(h * dpr);
      const bg = background.getContext('2d');
      bg.setTransform(dpr, 0, 0, dpr, 0, 0);
      backdrop(bg, w, h);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function draw(session, level, visual) {
      if (!w || !h) return;
      const g = geometry(w, h, level?.height ?? 0.87);
      ctx.drawImage(background, 0, 0, w, h);
      wheel(ctx, g, visual.clock);
      if (session.phase === engine.PHASE.SHAPE) clayDrops(ctx, g, visual.clock, visual.touch && !visual.touch.guide);
      vessel(ctx, session.profile, g, {
        clock: visual.clock, fired: session.phase === engine.PHASE.FIRED, poured: session.poured, glazeId: session.glazeId, level,
      });
      if (visual.target && level) guide(ctx, level.profile, g);
      if (visual.touch) touchMark(ctx, g, { ...visual.touch, radius: radiusAt(session.profile, visual.touch.height) });
      if (visual.effect?.kind === 'pour') {
        const { progress } = visual.effect;
        const top = g.base - g.height;
        const end = top + g.height * Math.min(1, progress * 1.45);
        const color = glazeById[session.glazeId].colors[2];
        ctx.save();
        ctx.globalAlpha = Math.sin(progress * Math.PI) * 0.93;
        ctx.beginPath(); ctx.moveTo(g.x - g.scale * 0.51, top - 43);
        ctx.bezierCurveTo(g.x - g.scale * 0.16, top - 55, g.x + g.scale * 0.12, top - 10, g.x - g.scale * 0.14, end);
        ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(4, g.scale * 0.063); ctx.stroke();
        ellipse(ctx, g.x - g.scale * 0.14, end, 7, 3, color);
        ctx.restore();
      }
      if (visual.effect?.kind === 'fire') {
        const glow = ctx.createRadialGradient(g.x, g.base - g.height * 0.4, 4, g.x, g.base - g.height * 0.4, g.scale * 1.93);
        glow.addColorStop(0, `rgba(250,142,65,${Math.sin(visual.effect.progress * Math.PI) * 0.57})`);
        glow.addColorStop(1, 'rgba(250,142,65,0)');
        ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
      }
    }

    return { resize, draw, geometry: level => geometry(w, h, level?.height ?? 0.87) };
  }

  function thumbnail(canvas, profile, glazeId, level) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    const g = { x: w / 2, base: h * 0.81, height: h * 0.61 * (level?.height ?? 0.87), scale: Math.min(w * 0.45, h * 0.35) };
    ctx.clearRect(0, 0, w, h);
    ellipse(ctx, g.x, g.base + 3, g.scale * 0.88, h * 0.026, 'rgba(65,52,29,.12)');
    vessel(ctx, profile, g, { fired: true, glazeId, level });
  }

  function portrait(piece, level, dateLabel) {
    const canvas = document.createElement('canvas');
    canvas.width = 1200; canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    backdrop(ctx, 1200, 1350);
    ctx.strokeStyle = '#a78c60'; ctx.lineWidth = 2; ctx.strokeRect(48, 48, 1104, 1254);
    ctx.textAlign = 'center'; ctx.fillStyle = '#e8cfaa'; ctx.font = '28px serif';
    ctx.fillText('素 手 陶 轮', 600, 124);
    const g = { x: 600, base: 973, height: 650 * (level?.height ?? 0.87), scale: 329 };
    wheel(ctx, g, 0);
    vessel(ctx, piece.profile, g, { glazeId: piece.glazeId, fired: true, level });
    ctx.fillStyle = '#f3e4c7'; ctx.font = '54px serif'; ctx.fillText(piece.title, 600, 1174);
    ctx.fillStyle = '#d6bb93'; ctx.font = '24px sans-serif';
    ctx.fillText(`${glazeById[piece.glazeId].title}   ·   ${dateLabel}`, 600, 1234);
    return canvas;
  }

  return { createStage, thumbnail, portrait };
});
