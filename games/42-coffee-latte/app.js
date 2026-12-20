(function () {
  'use strict';

  const SAVE_KEY = 'coffee-latte-save-v1';
  const { levels, free } = window.CoffeeLatteLevels;
  const { CoffeeLatte, GRID, CUP_RADIUS, SIZES, BASES, CUPS, inside } = window.CoffeeLatteEngine;
  const byId = id => document.getElementById(id);
  const canvas = byId('cup');
  const stage = byId('stage');
  const ctx = canvas.getContext('2d');
  const backdrop = document.createElement('canvas');
  const surface = document.createElement('canvas');
  const resolution = GRID * 2;
  surface.width = surface.height = resolution;
  const surfaceCtx = surface.getContext('2d');
  const pixels = surfaceCtx.createImageData(resolution, resolution);
  const mediaMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const sizeNames = { fine: '细', medium: '中', wide: '宽' };
  const themes = {
    latte: [[84, 32, 13], [206, 119, 54]],
    matcha: [[48, 58, 23], [150, 163, 82]],
    cocoa: [[65, 30, 21], [160, 88, 56]]
  };
  const foamColor = [255, 244, 222];
  const cocoaColor = [104, 52, 35];
  const ceramics = {
    classic: { shape: 0.94, brim: '#fff8e9', shade: '#ac795a', mid: '#edd9ba', shine: '#fffdf2' },
    bowl: { shape: 0.99, brim: '#edf0da', shade: '#778269', mid: '#cfd7b6', shine: '#ffffec' },
    dark: { shape: 0.89, brim: '#7c8981', shade: '#293c3c', mid: '#536a64', shine: '#bdc5aa' }
  };

  function loadSave() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; }
    catch { return {}; }
  }

  const saved = loadSave();
  const completed = new Set(levels.filter(level => Array.isArray(saved.completed) && saved.completed.includes(level.id)).map(level => level.id));
  let muted = saved.muted === true;
  let motionSetting = typeof saved.reduced === 'boolean' ? saved.reduced : undefined;
  const audio = new window.CoffeeLatteAudio(muted);
  const drafts = new Map();
  let state;
  let orderIndex = levels.findIndex(level => !completed.has(level.id));
  if (orderIndex < 0) orderIndex = 0;
  let showGuide = true;
  let tool = 'pour';
  let size = 'wide';
  let aim = null;
  let keyboardAim = null;
  let gesture = null;
  let geometry;
  let framePending = false;
  let lastFrame = -Infinity;
  let surfaceModel;
  let surfaceRevision = -1;
  let scoreModel;
  let scoreRevision = -1;
  let scoreValue = 0;
  const toolButtons = [...document.querySelectorAll('[data-tool]')];
  const sizeButtons = [...document.querySelectorAll('[data-size]')];
  const orderButtons = [];

  function storeSave() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ completed: levels.filter(level => completed.has(level.id)).map(level => level.id), muted, reduced: motionSetting }));
      return true;
    } catch { return false; }
  }

  function randomSequence(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function gradient(context, x0, y0, x1, y1, stops) {
    const g = context.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([offset, color]) => g.addColorStop(offset, color));
    return g;
  }

  function radial(context, x, y, radius, stops) {
    const g = context.createRadialGradient(x, y, 0, x, y, radius);
    stops.forEach(([offset, color]) => g.addColorStop(offset, color));
    return g;
  }

  function ellipse(context, x, y, rx, ry, fill) {
    context.beginPath();
    context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    context.fillStyle = fill;
    context.fill();
  }

  function paintWood(width, height, ratio) {
    backdrop.width = canvas.width;
    backdrop.height = canvas.height;
    const art = backdrop.getContext('2d');
    art.setTransform(ratio, 0, 0, ratio, 0, 0);
    art.fillStyle = gradient(art, 0, 0, width * 0.8, height, [[0, '#a9683c'], [.35, '#865133'], [.75, '#683b25'], [1, '#553020']]);
    art.fillRect(0, 0, width, height);
    const random = randomSequence(2219);
    for (let i = 0; i < 1800; i++) {
      const x = random() * (width + 200) - 150;
      const y = random() * height;
      const length = 10 + random() ** 2 * Math.min(410, width * 0.7);
      const wave = (random() - 0.5) * 9;
      art.beginPath();
      art.moveTo(x, y);
      art.bezierCurveTo(x + length * .36, y + wave, x + length * .7, y - wave, x + length, y + wave * .28);
      art.lineWidth = 0.25 + random() * .9;
      art.strokeStyle = i % 3 ? `rgba(51,22,9,${random() * .22})` : `rgba(244,172,101,${random() * .2})`;
      art.stroke();
    }
    for (const part of [.21, .52, .81]) {
      const y = Math.round(part * height);
      art.fillStyle = '#44211038';
      art.fillRect(0, y, width, 1);
      art.fillStyle = '#f1ab6b22';
      art.fillRect(0, y + 1, width, 1);
    }
    art.fillStyle = radial(art, width * .17, 0, width * .87, [[0, '#ffd2a065'], [.55, '#f5ac5f21'], [1, '#f5ac5f00']]);
    art.fillRect(0, 0, width, height);
    art.save();
    art.transform(1, 0, 0.64, 1, -height * .32, 0);
    for (const part of [-.16, .04, .24]) {
      const x = width * part;
      const band = width * .15;
      art.fillStyle = gradient(art, x, 0, x + band, 0, [[0, '#ffd9a600'], [.12, '#ffd9a619'], [.82, '#ffd9a612'], [1, '#ffd9a600']]);
      art.fillRect(x, 0, band, height);
    }
    art.restore();

    // 桌角露出的亚麻杯垫和烘焙豆只由画布绘制。
    art.save();
    art.translate(-width * .065, height * .83);
    art.rotate(-.19);
    const clothWidth = Math.min(width * .35, 250);
    const clothHeight = height * .27;
    art.beginPath();
    art.roundRect(0, 0, clothWidth, clothHeight, 5);
    art.fillStyle = gradient(art, 0, 0, clothWidth, clothHeight, [[0, '#a88e6a'], [1, '#806144']]);
    art.fill();
    art.clip();
    for (let x = 0; x < clothWidth; x += 3.3) {
      art.fillStyle = x % 2 < 1 ? '#eed2a32f' : '#50352345';
      art.fillRect(x, 0, .8, clothHeight);
    }
    for (let y = 1; y < clothHeight; y += 3) {
      art.fillStyle = '#eed1a633';
      art.fillRect(0, y, clothWidth, .65);
    }
    art.strokeStyle = '#e4c49a86';
    art.setLineDash([2, 2]);
    art.strokeRect(7, 6, clothWidth - 14, clothHeight - 12);
    art.restore();

    {
      const beans = width > 550 ? [[.864, .797, .54], [.886, .838, -.65], [.839, .857, 1.04]] :
        [[.904, .778, .38], [.938, .822, -.75], [.88, .836, 1.05]];
      for (const [x, y, angle] of beans) {
        art.save();
        art.translate(width * x, height * y);
        art.rotate(angle);
        ellipse(art, 2, 4, 10, 6, '#3b21177d');
        ellipse(art, 0, 0, 9, 5.7, gradient(art, 0, -6, 0, 6, [[0, '#955537'], [.37, '#6d3825'], [1, '#402018']]));
        art.beginPath();
        art.moveTo(-8, 0);
        art.bezierCurveTo(-3, -3, 2, 2.5, 8, -0.5);
        art.strokeStyle = '#321c13';
        art.lineWidth = 1.2;
        art.stroke();
        art.restore();
      }
    }
  }

  function resizeStage() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (geometry && geometry.width === width && geometry.height === height && geometry.ratio === ratio) return;
    if (gesture) interruptDrawing();
    geometry = { width, height, ratio };
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    queuePaint();
  }

  function cupLayout() {
    const { width, height } = geometry;
    const small = width < 500;
    const bowl = state.model.cup === 'bowl';
    const scale = Math.min(width * (small ? bowl ? .336 : .32 : .305), height * .333) / CUP_RADIUS;
    return { x: width * (bowl ? .5 : small ? .47 : .48), y: height * .533, sx: scale, sy: scale * ceramics[state.model.cup].shape };
  }

  function paintCeramic(ctx, ceramic, cup) {
    const saucer = cup === 'bowl' ? 66 : 62;
    ellipse(ctx, 56, 59, saucer + 10, 58, radial(ctx, 56, 58, saucer + 10, [[0, '#201008bf'], [.69, '#24120a8c'], [1, '#2c160900']]));
    ellipse(ctx, 52, 58, saucer + 1, 55, '#4326194d');
    ellipse(ctx, 50, 55, saucer, 55, ceramic.shade);
    ellipse(ctx, 50, 51.8, saucer, 55, gradient(ctx, 7, 1, 92, 102, [[0, ceramic.shine], [.24, ceramic.brim], [.59, ceramic.mid], [1, ceramic.shade]]));
    ellipse(ctx, 50, 51, saucer - 2.2, 52.6, gradient(ctx, 12, 6, 97, 105, [[0, ceramic.mid], [.42, ceramic.brim], [1, ceramic.mid]]));
    ellipse(ctx, 51, 53, saucer - 10, 45.3, gradient(ctx, 22, 2, 82, 98, [[0, ceramic.shade], [.55, ceramic.mid], [1, ceramic.shine]]));

    if (cup !== 'bowl') {
      ctx.save();
      ctx.translate(92, cup === 'dark' ? 52 : 56);
      ctx.rotate(cup === 'dark' ? .22 : -.16);
      const handle = new Path2D();
      handle.moveTo(1, -10);
      handle.bezierCurveTo(15, -16, 33, -12, 33, .5);
      handle.bezierCurveTo(33, 14, 14, 17, 2, 11);
      handle.closePath();
      handle.ellipse(16, 1, 10, 6, 0, 0, Math.PI * 2);
      ctx.fillStyle = gradient(ctx, 0, -11, 7, 15, [[0, ceramic.shine], [.3, ceramic.mid], [.72, ceramic.brim], [1, ceramic.shade]]);
      ctx.fill(handle, 'evenodd');
      ctx.restore();
    }

    ellipse(ctx, 51, 54, 52.8, 50.6, '#39221856');
    ellipse(ctx, 50, 52, 51.5, 50.7, gradient(ctx, 10, 96, 72, 2, [[0, ceramic.shade], [.56, ceramic.mid], [1, ceramic.shine]]));
    ellipse(ctx, 50, 49.8, 51.5, 50.6, gradient(ctx, 13, 15, 88, 89, [[0, ceramic.shine], [.38, ceramic.brim], [.85, ceramic.mid], [1, ceramic.shine]]));
    ellipse(ctx, 50, 50, 47.8, 47.8, gradient(ctx, 12, 12, 82, 91, [[0, ceramic.shade], [.4, ceramic.mid], [1, ceramic.shine]]));
  }

  const grain = randomSequence(8854);
  const foamLight = new Float32Array(resolution ** 2);
  const cremaLight = new Float32Array(resolution ** 2);
  const bubbles = [];
  // 固定细纹和光源，避免每次落笔都重新随机生成噪点。
  for (let i = 0; i < foamLight.length; i++) {
    const x = (i % resolution + .5) * 100 / resolution - 50;
    const y = (Math.floor(i / resolution) + .5) * 100 / resolution - 50;
    const r = Math.hypot(x, y);
    const a = Math.atan2(y, x);
    const wave = Math.sin(a * 4 + r * .35) + .5 * Math.sin(a * 9 - r * .11);
    const fleck = grain() - .5;
    const ring = Math.sin(2.4 * r + 1.9 * wave) * Math.exp(-((r - 40) ** 2) / 35);
    cremaLight[i] = -(x + y) * .0024 + fleck * .091 + ring * .095 - Math.max(0, r - 43.4) * .12;
    foamLight[i] = fleck * 9 + 2.2 * Math.sin(x * .35 + y * .26 + wave) - (x + y) * .08;
  }
  for (let i = 0; i < 46; i++) {
    const angle = grain() * Math.PI * 2;
    const radius = 37 + grain() * 7;
    for (let j = 0; j < 4; j++) {
      const a = angle + grain() * .12;
      const r = radius + grain() * 1.6;
      bubbles.push([50 + Math.cos(a) * r, 50 + Math.sin(a) * r, .1 + grain() ** 3 * .55]);
    }
  }

  // 液面网格的每格显示为四个像素，按像素中心做双线性插值。
  function blend(field, i, dx, dy) {
    return (field[i] * 9 + (field[i + dx] + field[i + dy]) * 3 + field[i + dx + dy]) / 16;
  }

  function updateSurface(model) {
    if (surfaceModel === model && surfaceRevision === model.revision) return;
    const [dark, light] = themes[model.base];
    const color = pixels.data;
    for (let i = 0; i < foamLight.length; i++) {
      const x = i % resolution;
      const y = Math.floor(i / resolution);
      if (x < 2 || y < 2 || x >= resolution - 2 || y >= resolution - 2) continue;
      const cell = (y >> 1) * GRID + (x >> 1);
      const dx = x % 2 ? 1 : -1;
      const dy = y % 2 ? GRID : -GRID;
      const density = blend(model.milk, cell, dx, dy);
      const foam = Math.pow(density, .8);
      const tint = blend(model.crema, cell, dx, dy) + cremaLight[i];
      const pigment = blend(model.cocoa, cell, dx, dy);
      // 左上方的窗光在奶泡迎光面形成细亮边，背光处留一点焦糖色。
      const slope = (model.milk[cell + dx] - model.milk[cell]) * dx +
        (model.milk[cell + dy] - model.milk[cell]) * dy / GRID;
      const sheen = slope * 33 * Math.min(1, density * 5);
      for (let channel = 0; channel < 3; channel++) {
        const coffee = dark[channel] + (light[channel] - dark[channel]) * tint;
        const milk = coffee + (foamColor[channel] + foamLight[i] - coffee) * foam + sheen;
        color[i * 4 + channel] = milk + (cocoaColor[channel] - milk) * pigment;
      }
      color[i * 4 + 3] = 255;
    }
    surfaceCtx.putImageData(pixels, 0, 0);
    surfaceModel = model;
    surfaceRevision = model.revision;
  }

  function paintSurface(time, reduced) {
    const model = state.model;
    updateSurface(model);
    ctx.save();
    ctx.beginPath();
    ctx.arc(50, 50, CUP_RADIUS, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(surface, 0, 0, 100, 100);
    const shimmer = reduced ? 0 : Math.sin(time * 1.35) * 1.1;
    ctx.fillStyle = radial(ctx, 27 + shimmer, 22 - shimmer * .45, 52, [[0, '#ffcb8a32'], [.4, '#ffd8a013'], [1, '#ffe4bd00']]);
    ctx.fillRect(3, 3, 94, 94);
    ctx.beginPath();
    ctx.ellipse(49.5, 50, 44.6, 44.2, shimmer * .014, 3.47, 4.96);
    ctx.strokeStyle = '#ffd7a87a';
    ctx.lineWidth = .62;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(50.5, 50.1, 44.8, 44.7, 0, -.26, 1.24);
    ctx.strokeStyle = '#fff4cf42';
    ctx.lineWidth = .46;
    ctx.stroke();
    ctx.fillStyle = radial(ctx, 50, 50, CUP_RADIUS, [[0, '#40170400'], [.91, '#40170400'], [.985, '#30100147'], [1, '#180800aa']]);
    ctx.fillRect(3, 3, 94, 94);
    for (const [x, y, r] of bubbles) {
      ellipse(ctx, x, y, r, r, '#3d180e50');
      if (r > .3) ellipse(ctx, x - r * .32, y - r * .34, r * .49, r * .38, '#fff0c7a1');
    }

    if (gesture && gesture.tool === 'pour' && aim && !reduced) {
      const phase = (time % .77) / .77;
      ctx.beginPath();
      ctx.arc(aim.x, aim.y, SIZES[size] * (.55 + phase * 1.2), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,240,198,${(1 - phase) * .27})`;
      ctx.lineWidth = .24;
      ctx.stroke();
    }
    ctx.restore();
  }

  function outline(mask) {
    const links = new Map();
    const vertices = new Map();
    const threshold = .48;
    const path = new Path2D();
    for (let y = 0; y < GRID - 1; y++) {
      for (let x = 0; x < GRID - 1; x++) {
        const i = y * GRID + x;
        const corners = [mask[i], mask[i + 1], mask[i + GRID + 1], mask[i + GRID]];
        const edges = [];
        const edge = (a, b, key, dx, dy, horizontal) => {
          if ((corners[a] >= threshold) === (corners[b] >= threshold)) return;
          const t = (threshold - corners[a]) / (corners[b] - corners[a]);
          vertices.set(key, [(x + .5 + dx + (horizontal ? t : 0)) * 100 / GRID, (y + .5 + dy + (horizontal ? 0 : t)) * 100 / GRID]);
          edges.push(key);
        };
        edge(0, 1, `${x},${y},横`, 0, 0, true);
        edge(1, 2, `${x + 1},${y},竖`, 1, 0, false);
        edge(3, 2, `${x},${y + 1},横`, 0, 1, true);
        edge(0, 3, `${x},${y},竖`, 0, 0, false);
        if (edges.length === 4 && (corners.reduce((a, b) => a + b, 0) / 4 >= threshold) !== (corners[0] >= threshold)) edges.unshift(edges.pop());
        for (let j = 0; j < edges.length; j += 2) {
          const [a, b] = [edges[j], edges[j + 1]];
          links.set(a, [...(links.get(a) || []), b]);
          links.set(b, [...(links.get(b) || []), a]);
        }
      }
    }
    while (links.size) {
      const start = links.keys().next().value;
      let at = start;
      path.moveTo(...vertices.get(at));
      while (links.has(at)) {
        const next = links.get(at).find(key => links.has(key));
        links.delete(at);
        if (!next) break;
        at = next;
        path.lineTo(...vertices.get(at));
      }
      path.closePath();
    }
    return path;
  }

  function drawLine(context, points) {
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    for (const { x, y } of points.slice(1)) context.lineTo(x, y);
  }

  function paintGuide() {
    if (!showGuide || !state.contour || state.served) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.setLineDash([1.3, 1.9]);
    ctx.strokeStyle = '#452319a0';
    ctx.lineWidth = 1.01;
    ctx.stroke(state.contour);
    ctx.strokeStyle = '#fff0c8b9';
    ctx.lineWidth = .43;
    ctx.stroke(state.contour);

    const step = state.model.level.strokes[state.step];
    if (step) {
      const { points } = step;
      drawLine(ctx, points);
      ctx.setLineDash([]);
      ctx.strokeStyle = '#4d2c22ae';
      ctx.lineWidth = 1.12;
      ctx.stroke();
      ctx.setLineDash([.45, 1.03]);
      ctx.strokeStyle = '#ffe5a3';
      ctx.lineWidth = .49;
      ctx.stroke();
      ctx.setLineDash([]);
      const start = points[0];
      const gold = '#ffe0a0';
      ellipse(ctx, start.x, start.y, 2.2, 2.2, '#ffc3534d');
      ellipse(ctx, start.x, start.y, 1.62, 1.62, '#583421');
      ellipse(ctx, start.x, start.y, 1.06, 1.06, gold);
      const count = Math.min(3, Math.ceil(points.length / 20));
      for (let j = 1; j <= count; j++) {
        const index = Math.max(1, Math.floor(j * (points.length - 1) / (count + .34)));
        const a = points[index - 1];
        const b = points[index];
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(-1.35, -1.15);
        ctx.lineTo(.43, 0);
        ctx.lineTo(-1.35, 1.15);
        ctx.strokeStyle = '#4f2c20';
        ctx.lineWidth = 1.04;
        ctx.stroke();
        ctx.strokeStyle = gold;
        ctx.lineWidth = .55;
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function paintSteam(time, reduced) {
    if (reduced) return;
    ctx.save();
    ctx.lineCap = 'round';
    const steam = gradient(ctx, 50, -21, 50, 28, [[0, '#fff3db00'], [.25, '#fff0dcb0'], [.7, '#fff8e7ab'], [1, '#fff2e400']]);
    ctx.strokeStyle = steam;
    for (let i = 0; i < 3; i++) {
      const x = 37 + i * 12;
      const t = time * (.68 + i * .09) + i * 2.1;
      const bend = Math.sin(t) * 5;
      const drift = Math.cos(t * .8) * 6;
      const opacity = (.16 + .075 * Math.sin(t + 1)) * (gesture ? .35 : 1);
      ctx.beginPath();
      ctx.moveTo(x + 2, 29);
      ctx.bezierCurveTo(x - 12 + bend, 15, x + 10 + bend, 11, x + bend, 1);
      ctx.bezierCurveTo(x - 9 + bend, -8, x + 4 + drift, -14, x + 6 + drift, -22);
      for (const width of [8, 4, 1.6]) {
        ctx.globalAlpha = opacity * (width === 8 ? .28 : .58);
        ctx.lineWidth = width;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function paintTool() {
    if (!aim || !inside(aim.x, aim.y) || (state.served && state.model.level.id !== 'free')) return;
    ctx.save();
    ctx.translate(aim.x, aim.y);
    const pouring = tool === 'pour';
    ctx.beginPath();
    ctx.arc(0, 0, pouring ? SIZES[size] : 1.27, 0, Math.PI * 2);
    ctx.lineWidth = .88;
    ctx.strokeStyle = '#4c3227a0';
    ctx.stroke();
    ctx.lineWidth = .39;
    ctx.strokeStyle = '#ffeece';
    ctx.stroke();
    ellipse(ctx, 0, 0, .39, .39, '#fff3d6');
    if (gesture && pouring) {
      ctx.beginPath();
      ctx.moveTo(.3, -.15);
      ctx.quadraticCurveTo(1, -5, 2.8, -8.1);
      ctx.strokeStyle = '#fff6dd';
      ctx.lineWidth = .66;
      ctx.stroke();
      ctx.translate(5.5, -9.5);
      ctx.rotate(.6);
      ctx.beginPath();
      ctx.moveTo(-4.4, -.6);
      ctx.lineTo(-3, -4.2);
      ctx.quadraticCurveTo(-1, -6, 3.5, -5);
      ctx.lineTo(4.05, .2);
      ctx.quadraticCurveTo(1, 2.9, -2.8, 1.05);
      ctx.closePath();
      ctx.fillStyle = gradient(ctx, -4.5, -5, 3, 1, [[0, '#fffdf0'], [.51, '#e8dbbd'], [1, '#9d7961']]);
      ctx.fill();
      ctx.strokeStyle = '#d7be97';
      ctx.lineWidth = .61;
      ctx.beginPath();
      ctx.arc(4.1, -2.4, 1.88, -1.4, 1.45);
      ctx.stroke();
    } else if (gesture) {
      ctx.rotate(.62);
      ctx.fillStyle = gradient(ctx, -.65, 0, .65, 0, [[0, '#8b8c82'], [.54, '#fff5e6'], [1, '#8f8b80']]);
      ctx.fillRect(-.4, -8, .8, 7.8);
      ctx.fillStyle = tool === 'etch' ? '#c3b5a1' : '#8a543a';
      ctx.beginPath();
      ctx.roundRect(-.87, -13, 1.74, 6, .55);
      ctx.fill();
    }
    ctx.restore();
  }

  // 从已画好的液面和引导线上取景，指腹下的落点始终在镜心。
  function paintLens(layout) {
    if (!gesture?.touch || !aim || !inside(aim.x, aim.y)) return;
    const { ratio } = geometry;
    const x = layout.x + (aim.x - 50) * layout.sx;
    const y = layout.y + (aim.y - 50) * layout.sy;
    const radius = 41;
    const half = radius / 1.85 * ratio;
    ctx.save();
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.translate(54, 54);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.save();
    ctx.clip();
    ctx.drawImage(canvas, x * ratio - half, y * ratio - half, half * 2, half * 2,
      -radius, -radius, 2 * radius, 2 * radius);
    ctx.restore();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#32180a70';
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#ffefd2';
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      ctx.moveTo(4, 0);
      ctx.lineTo(11, 0);
      ctx.rotate(Math.PI / 2);
    }
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#482517';
    ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#ffe4a6';
    ctx.stroke();
    ctx.restore();
  }

  function reducedMotion() { return motionSetting ?? mediaMotion.matches; }

  function syncMotion() {
    document.body.classList.toggle('reduced', reducedMotion());
    pressed(byId('motion'), reducedMotion());
    queuePaint();
  }

  function queuePaint() {
    if (framePending || document.hidden) return;
    framePending = true;
    requestAnimationFrame(paint);
  }

  function paint(now) {
    framePending = false;
    if (!geometry || !state || document.hidden) return;
    const reduced = reducedMotion();
    if (!reduced && now - lastFrame < 25 && !gesture) {
      queuePaint();
      return;
    }
    lastFrame = now;
    if (gesture?.tool === 'pour' && aim && inside(aim.x, aim.y) && now >= gesture.nextHold) {
      // 定点注奶按时间而非刷新率计量，掉帧时最多补两次。
      gesture.nextHold = Math.max(gesture.nextHold, now - 50);
      while (now >= gesture.nextHold) {
        state.model.hold();
        gesture.nextHold += 50;
      }
      audio.motion(0);
    }
    updateScore();
    const { width, height, ratio } = geometry;
    const layout = cupLayout();
    const cup = state.model.cup;
    if (geometry.cup !== cup) {
      paintWood(width, height, ratio);
      const art = backdrop.getContext('2d');
      art.translate(layout.x, layout.y);
      art.scale(layout.sx, layout.sy);
      art.translate(-50, -50);
      paintCeramic(art, ceramics[cup], cup);
      geometry.cup = cup;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.drawImage(backdrop, 0, 0, width, height);
    ctx.translate(layout.x, layout.y);
    ctx.scale(layout.sx, layout.sy);
    ctx.translate(-50, -50);
    paintSurface(now / 1000, reduced);
    paintSteam(now / 1000, reduced);
    paintGuide();
    paintLens(layout);
    paintTool();
    if (!reduced || gesture) queuePaint();
  }

  function pressed(button, value) { button.setAttribute('aria-pressed', String(value)); }
  function announce(message) { byId('announcement').textContent = message; }

  function paintThumbnail(thumbnail, level) {
    const preview = thumbnail.getContext('2d');
    preview.scale(.64, .55);
    preview.lineCap = 'round';
    preview.lineJoin = 'round';
    ellipse(preview, 50, 46, 40, 40, level.base === 'matcha' ? '#778254' : '#945b41');
    for (const stroke of level.strokes) {
      drawLine(preview, stroke.points.map(({ x, y }) => ({ x: (x - 50) * .9 + 50, y: (y - 50) * .9 + 46 })));
      preview.strokeStyle = '#fbefcf';
      preview.lineWidth = stroke.tool === 'pour' ? SIZES[stroke.size] * 1.6 : 1.9;
      preview.stroke();
    }
  }

  function buildControls() {
    const orders = byId('orders');
    levels.forEach((level, index) => {
      const button = document.createElement('button');
      const thumbnail = document.createElement('canvas');
      const label = document.createElement('span');
      button.type = 'button';
      button.className = 'order-button';
      button.title = level.name;
      thumbnail.width = 64;
      thumbnail.height = 50;
      thumbnail.setAttribute('aria-hidden', 'true');
      label.textContent = String(index + 1).padStart(2, '0');
      paintThumbnail(thumbnail, level);
      button.append(thumbnail, label);
      button.addEventListener('click', () => {
        orderIndex = index;
        select(level);
        if (window.matchMedia('(max-width: 730px)').matches) byId('stage').scrollIntoView({ block: 'start' });
      });
      orders.append(button);
      orderButtons.push(button);
    });

    for (const [id, options, apply] of [['bases', { ...BASES, latte: '拿铁' }, 'changeBase'], ['cups', CUPS, 'changeCup']]) {
      Object.entries(options).forEach(([key, name]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.option = key;
        button.textContent = name;
        button.addEventListener('click', () => {
          finishGesture();
          if (!state.model[apply](key)) return;
          state.served = false;
          updateInterface();
        });
        byId(id).append(button);
      });
    }
  }

  function select(level) {
    finishGesture();
    if (!drafts.has(level.id)) {
      const model = new CoffeeLatte(level);
      drafts.set(level.id, { model, step: 0, history: [], served: false, contour: model.target && outline(model.target.mask) });
    }
    state = drafts.get(level.id);
    aim = keyboardAim = null;
    tool = 'pour';
    size = 'medium';
    if (showGuide) useStepTool();
    updateInterface();
  }

  function useStepTool() {
    const step = state.model.level.strokes[state.step];
    if (!step) return;
    tool = step.tool;
    size = step.size;
  }

  function updateStep() {
    const { step, model, served } = state;
    const total = model.level.strokes.length;
    const stroke = model.level.strokes[step];
    byId('step').hidden = !showGuide || served;
    byId('guide-label').textContent = showGuide && stroke ? `引导 ${step + 1} / ${total}` : '拉花引导';
    byId('step-number').textContent = stroke ? `第 ${step + 1} 笔 / 共 ${total} 笔` : '推荐笔画已完成';
    byId('step-hint').textContent = !stroke ? '还可以继续补奶或用细针调整' :
      stroke.tool === 'pour' ? `从圆点沿箭头倒入${sizeNames[stroke.size]}奶流` : '沿箭头轻拖拉花针';
    byId('step-prev').disabled = step === 0;
    byId('step-next').disabled = step >= total;
  }

  function updateTools() {
    for (const button of toolButtons) pressed(button, button.dataset.tool === tool);
    for (const button of sizeButtons) {
      button.disabled = tool !== 'pour';
      pressed(button, !button.disabled && button.dataset.size === size);
    }
    byId('undo').disabled = !state.model.canUndo;
    const hints = { pour: '按住拖动注奶，停留铺开奶泡', etch: '从奶泡边缘向外轻拖出细纹', cocoa: '在奶泡上画出深色细纹' };
    byId('tool-hint').textContent = state.served && state.model.level.id !== 'free' ? '本杯已完成，重铺可再画一次' : hints[tool];
  }

  function updateOrders() {
    const current = state.model.level.id;
    orderButtons.forEach((button, index) => {
      const level = levels[index];
      const done = completed.has(level.id);
      button.classList.toggle('done', done);
      if (current === level.id) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
      button.setAttribute('aria-label', `第 ${index + 1} 杯，${level.name}${done ? '，已出杯' : ''}`);
    });
    byId('progress').textContent = `已出杯 ${completed.size} / ${levels.length}`;
  }

  function updateScore(force = false) {
    const { model, served } = state;
    if (model.level.id === 'free') return;
    if (!force && scoreModel === model && scoreRevision === model.revision) return;
    scoreModel = model;
    scoreRevision = model.revision;
    const value = model.score();
    if (!force && value === scoreValue) return;
    scoreValue = value;
    const ready = scoreValue >= model.level.threshold;
    const bar = byId('score-bar');
    bar.style.setProperty('--score', `${scoreValue}%`);
    bar.style.setProperty('--threshold', `${model.level.threshold}%`);
    bar.setAttribute('aria-valuenow', scoreValue);
    bar.parentElement.classList.toggle('ready', ready);
    byId('score').textContent = `${scoreValue}%`;
    const stageScore = byId('stage-score');
    stageScore.textContent = ready ? `可出杯 · ${scoreValue}%` : `匹配度 ${scoreValue}%`;
    stageScore.classList.toggle('ready', ready);
    byId('score-note').textContent = served ? completed.size === levels.length ? '全部 20 杯已完成！' : `已盖戳 · 完成 ${completed.size} / ${levels.length} 杯` :
      ready ? '已达标，可以盖戳出杯' : `达到 ${model.level.threshold}% 即可出杯`;
    const button = byId('serve');
    button.disabled = !served && !ready;
    button.querySelector('span').textContent = served ? completed.size === levels.length ? '再做一杯' : '制作下一杯' : '盖戳出杯';
  }

  function updateInterface() {
    const { model, served } = state;
    const level = model.level;
    const isFree = level.id === 'free';
    const order = String(orderIndex + 1).padStart(2, '0');
    pressed(byId('order-mode'), !isFree);
    pressed(byId('free-mode'), isFree);
    pressed(byId('show-guide'), showGuide);
    pressed(byId('sound'), !muted);
    pressed(byId('motion'), reducedMotion());
    byId('stage-kicker').textContent = isFree ? '自由创作' : `${served ? '已出杯' : '制作中'} · 第 ${order} 杯`;
    byId('stage-name').textContent = level.name;
    byId('stage-base').textContent = BASES[model.base];
    byId('base-dot').dataset.base = model.base;
    byId('stage-score').hidden = isFree || served;
    byId('stage-result').hidden = !served;
    byId('stage-result').textContent = isFree ? '已上桌' : completed.size === levels.length ? '全单完成' : '已出杯';
    byId('show-guide').hidden = isFree || served;
    byId('free-card').hidden = !isFree;
    byId('order-card').hidden = isFree;
    if (isFree) {
      for (const button of byId('bases').children) pressed(button, button.dataset.option === model.base);
      for (const button of byId('cups').children) pressed(button, button.dataset.option === model.cup);
    } else {
      byId('order-number').textContent = `订单 ${order}`;
      byId('order-base').textContent = BASES[model.base];
      byId('order-title').textContent = level.name;
      byId('order-note').textContent = level.note;
    }
    updateOrders();
    updateTools();
    updateStep();
    updateScore(true);
    queuePaint();
  }

  function goToStep(index) {
    finishGesture();
    state.step = Math.max(0, Math.min(state.model.level.strokes.length, index));
    useStepTool();
    updateStep();
    updateTools();
    queuePaint();
  }

  function followStep(trace, step) {
    if (!showGuide || !step || trace.tool !== step.tool || (trace.tool === 'pour' && trace.size !== step.size)) return false;
    const { points } = step;
    const tolerance = trace.tool === 'etch' ? 4.7 : Math.max(4.6, SIZES[trace.size] * .85);
    const toleranceSquared = tolerance ** 2;
    const close = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < toleranceSquared;
    if (trace.tool === 'etch' && !close(trace.points[0], points[0])) return false;
    const matches = points.filter(point => trace.points.some(p => close(point, p))).length;
    return matches >= points.length * .72;
  }

  function beginGesture(owner, point, touch = false) {
    if (gesture || (state.served && state.model.level.id !== 'free')) return false;
    if (!state.model.beginStroke(tool, size, point.x, point.y)) return false;
    state.served = false;
    const now = performance.now();
    gesture = { owner, tool, size, touch, points: [point], point, lastMove: now, nextHold: now + 110, wasReady: !byId('serve').disabled };
    stage.classList.toggle('inspecting', touch);
    byId('stage-result').hidden = true;
    aim = point;
    audio.startStroke(tool);
    queuePaint();
    return true;
  }

  function moveGesture(point, final = false) {
    const previous = gesture.point;
    const distance = Math.hypot(point.x - previous.x, point.y - previous.y);
    // 过滤触屏静止时的亚像素漂移，抬起时保留末点。
    if (distance < (gesture.touch && !final ? .25 : .001)) return;
    aim = point;
    state.model.moveStroke(point.x, point.y);
    if (showGuide && state.contour && (inside(previous.x, previous.y) || inside(point.x, point.y))) {
      const count = Math.ceil(distance / 2.3);
      for (let i = 1; i <= count; i++) gesture.points.push({ x: previous.x + (point.x - previous.x) * i / count, y: previous.y + (point.y - previous.y) * i / count });
    }
    const now = performance.now();
    const inCup = inside(point.x, point.y);
    if (inCup !== inside(previous.x, previous.y)) {
      if (inCup) audio.startStroke(tool);
      else audio.stopStroke();
    }
    if (inCup) audio.motion(distance / Math.max(8, now - gesture.lastMove));
    gesture.point = point;
    gesture.lastMove = now;
    gesture.nextHold = now + 110;
    queuePaint();
  }

  function finishGesture(cancelled = false) {
    if (!gesture) return;
    const finished = gesture;
    gesture = null;
    stage.classList.remove('inspecting');
    if (finished.touch || cancelled) aim = null;
    audio.stopStroke(cancelled);
    if (typeof finished.owner === 'number' && canvas.hasPointerCapture(finished.owner)) canvas.releasePointerCapture(finished.owner);
    if (state.model.endStroke()) {
      state.history.push(state.step);
      if (!cancelled && followStep(finished, state.model.level.strokes[state.step])) {
        state.step++;
        useStepTool();
        if (finished.owner === 'keyboard') {
          keyboardAim = state.model.level.strokes[state.step]?.points[0] || keyboardAim;
          aim = keyboardAim;
        }
      }
    }
    updateTools();
    updateStep();
    updateScore();
    if (!cancelled && state.contour && !byId('serve').disabled && !finished.wasReady) announce('匹配度已达标，可以盖戳出杯。');
    queuePaint();
  }

  function fromPointer(event, rect, layout) {
    return {
      x: Math.max(0, Math.min(100, 50 + (event.clientX - rect.left - layout.x) / layout.sx)),
      y: Math.max(0, Math.min(100, 50 + (event.clientY - rect.top - layout.y) / layout.sy))
    };
  }

  function unlockAudio() {
    if (!muted && audio.context?.state !== 'running') audio.unlock();
  }
  document.addEventListener('pointerdown', unlockAudio, true);
  document.addEventListener('pointerup', unlockAudio, true);
  document.addEventListener('keydown', unlockAudio, true);
  document.addEventListener('contextmenu', event => event.preventDefault());
  document.addEventListener('click', event => {
    if (gesture?.touch && event.target.closest('button')) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary || !geometry || gesture) return;
    const point = fromPointer(event, canvas.getBoundingClientRect(), cupLayout());
    const touch = event.pointerType === 'touch';
    if (!beginGesture(event.pointerId, point, touch)) return;
    event.preventDefault();
    if (!touch) canvas.focus({ preventScroll: true });
    try { canvas.setPointerCapture(event.pointerId); } catch { /* 仍由窗口接收移动和抬起。 */ }
  });

  function tracePointer(event, final) {
    const rect = canvas.getBoundingClientRect();
    const layout = cupLayout();
    for (const sample of event.getCoalescedEvents?.() || []) moveGesture(fromPointer(sample, rect, layout));
    moveGesture(fromPointer(event, rect, layout), final);
  }

  window.addEventListener('pointermove', event => {
    if (!geometry) return;
    if (gesture?.owner === event.pointerId) tracePointer(event, false);
    else if (!gesture && event.target === canvas && event.pointerType !== 'touch') {
      aim = fromPointer(event, canvas.getBoundingClientRect(), cupLayout());
      queuePaint();
    }
  });

  canvas.addEventListener('pointerleave', () => {
    if (!gesture) { aim = null; queuePaint(); }
  });

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    window.addEventListener(type, event => {
      if (gesture?.owner !== event.pointerId) return;
      if (type === 'pointerup') tracePointer(event, true);
      finishGesture(type !== 'pointerup');
    });
  }

  const arrowKeys = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  canvas.addEventListener('keydown', event => {
    const arrow = arrowKeys[event.key];
    if (!arrow && event.code !== 'Space') return;
    event.preventDefault();
    if (gesture && gesture.owner !== 'keyboard') return;
    if (!keyboardAim) {
      keyboardAim = (showGuide && state.model.level.strokes[state.step]?.points[0]) || { x: 50, y: 50 };
    }
    if (arrow) {
      const stride = event.shiftKey ? 4 : 1.7;
      const point = { x: keyboardAim.x + arrow[0] * stride, y: keyboardAim.y + arrow[1] * stride };
      if (inside(point.x, point.y)) keyboardAim = point;
    }
    if (event.code === 'Space' && !event.repeat) beginGesture('keyboard', keyboardAim);
    if (gesture) moveGesture(keyboardAim);
    aim = keyboardAim;
    queuePaint();
  });

  canvas.addEventListener('keyup', event => {
    if (event.code === 'Space' && gesture?.owner === 'keyboard') finishGesture();
  });
  canvas.addEventListener('blur', () => {
    if (gesture?.owner === 'keyboard') finishGesture(true);
    if (!gesture) { aim = null; queuePaint(); }
  });

  function resetCup() {
    finishGesture();
    state.history.push(state.step);
    state.model.reset();
    state.served = false;
    state.step = 0;
    if (showGuide) useStepTool();
    updateInterface();
    announce('已重铺杯面，可以撤销。');
  }

  byId('undo').addEventListener('click', () => {
    finishGesture();
    if (!state.model.undo()) return;
    state.step = state.history.pop() ?? 0;
    state.served = false;
    if (showGuide) useStepTool();
    updateInterface();
    announce('已回退上一步。');
  });
  byId('reset').addEventListener('click', resetCup);
  byId('free-mode').addEventListener('click', () => select(free));
  byId('order-mode').addEventListener('click', () => select(levels[orderIndex]));
  byId('step-prev').addEventListener('click', () => goToStep(state.step - 1));
  byId('step-next').addEventListener('click', () => goToStep(state.step + 1));
  byId('show-guide').addEventListener('click', () => {
    finishGesture();
    showGuide = !showGuide;
    if (showGuide) useStepTool();
    updateInterface();
  });
  for (const button of toolButtons) button.addEventListener('click', () => {
    finishGesture();
    tool = button.dataset.tool;
    updateTools();
    queuePaint();
  });
  for (const button of sizeButtons) button.addEventListener('click', () => {
    finishGesture();
    size = button.dataset.size;
    updateTools();
    queuePaint();
  });
  byId('serve').addEventListener('click', () => {
    finishGesture();
    if (state.served) {
      if (completed.size === levels.length) { resetCup(); return; }
      const pending = [...levels.slice(orderIndex + 1), ...levels.slice(0, orderIndex + 1)].find(level => !completed.has(level.id));
      orderIndex = levels.indexOf(pending);
      select(pending);
      if (window.matchMedia('(max-width: 730px)').matches) byId('stage').scrollIntoView({ block: 'start' });
      return;
    }
    if (!state.model.canServe()) return;
    state.served = true;
    const { name, id } = state.model.level;
    completed.add(id);
    const persisted = storeSave();
    audio.serve();
    updateInterface();
    if (!persisted) byId('score-note').textContent = '已出杯。在当前浏览器中无法写入本地存档。';
    announce(`${name}已出杯，匹配度 ${scoreValue}%。${persisted ? '' : '浏览器未保存本次进度。'}`);
  });
  byId('free-serve').addEventListener('click', () => {
    finishGesture();
    state.served = true;
    audio.serve(false);
    updateInterface();
    announce('自由吧台的咖啡已上桌。');
  });
  byId('sound').addEventListener('click', () => {
    muted = !muted;
    audio.setMuted(muted);
    if (!muted) audio.unlock();
    pressed(byId('sound'), !muted);
    storeSave();
  });
  byId('motion').addEventListener('click', () => {
    motionSetting = !reducedMotion();
    syncMotion();
    storeSave();
  });
  mediaMotion.addEventListener('change', syncMotion);
  function interruptDrawing() {
    aim = keyboardAim = null;
    finishGesture(true);
    queuePaint();
  }
  window.addEventListener('blur', interruptDrawing);
  window.addEventListener('pagehide', interruptDrawing);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) interruptDrawing();
    else queuePaint();
  });

  buildControls();
  syncMotion();
  select(levels[orderIndex]);
  new ResizeObserver(resizeStage).observe(canvas);
  resizeStage();
}());
