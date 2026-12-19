(function () {
  'use strict';

  const { levels, free } = window.PaperCutLevels;
  const { Workshop, area, transformSector } = window.PaperCutEngine;
  const audio = window.PaperCutAudio;
  const SAVE_KEY = 'paper-cut-save-v1';
  const numerals = { 4: '四', 6: '六', 8: '八', 12: '十二' };
  const reducedPreference = matchMedia('(prefers-reduced-motion: reduce)');
  const byId = id => document.getElementById(id);
  const canvas = byId('bench');
  const ctx = canvas.getContext('2d');
  const specimen = byId('specimen').getContext('2d');
  const status = byId('status');
  const hint = byId('hint');
  const advance = byId('advance');
  const undo = byId('undo');
  const guided = byId('guided-cut');
  const restart = byId('restart');
  const labels = [byId('step-fold'), byId('step-cut'), byId('step-unfold')];
  const dust = [];
  const sessions = new Map();
  const surfaces = {};
  for (const name of ['desk', 'window', 'paper', 'texture', 'sample']) {
    const surface = document.createElement('canvas');
    surfaces[name] = surface.getContext('2d');
  }

  function load() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; }
    catch { return {}; }
  }

  const saved = load();
  const completed = new Set(levels.filter(level => Array.isArray(saved.completed) && saved.completed.includes(level.id)).map(level => level.id));
  let muted = saved.muted === true;
  let reduced = typeof saved.reduced === 'boolean' ? saved.reduced : null;
  let game;
  let animation;
  let frame;
  let width;
  let height;
  let density;
  let pointer;
  let hover;
  let snipAt = -1000;
  let focusPoint;

  function save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify({ completed: [...completed], muted, reduced })); }
    catch { /* 无法写入时，本页仍保留游戏进度。 */ }
  }

  function quietMotion() { return reduced ?? reducedPreference.matches; }

  function refreshSettings() {
    byId('sound').setAttribute('aria-pressed', muted);
    byId('sound').textContent = muted ? '已静音' : '静音';
    byId('motion').setAttribute('aria-pressed', quietMotion());
    audio.setMuted(muted);
  }

  function randomSource(seed) {
    return () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function polygon(path, points, consistent = false) {
    const ring = consistent && area(points) < 0 ? points.slice().reverse() : points;
    ring.forEach((point, index) => {
      if (index === 0) path.moveTo(point.x, point.y);
      else path.lineTo(point.x, point.y);
    });
    path.closePath();
  }

  function pathFor(polygons) {
    const path = new Path2D();
    polygons.forEach(points => polygon(path, points, true));
    return path;
  }

  function line(target, x, y, endX, endY, color, thickness = 1) {
    target.beginPath();
    target.moveTo(x, y);
    target.lineTo(endX, endY);
    target.strokeStyle = color;
    target.lineWidth = thickness;
    target.stroke();
  }

  function diamond(target, x, y, size, color) {
    const path = pathFor([[{ x, y: y - size }, { x: x + size, y }, { x, y: y + size }, { x: x - size, y }]]);
    target.fillStyle = color;
    target.fill(path);
  }

  function project(point, pose) {
    return { x: pose.x + point.y * pose.scale, y: pose.y - point.x * pose.scale };
  }

  function unproject(point, pose) {
    return { x: (pose.y - point.y) / pose.scale, y: (point.x - pose.x) / pose.scale };
  }

  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(value) { return Math.max(0, Math.min(1, value)); }
  function ease(value) { return value * value * (3 - 2 * value); }

  function outlineOf(wedge, folds, pose) {
    const corners = Array.from({ length: folds }, (_, index) => project(transformSector(wedge[index % 2 ? 2 : 1], index, folds), pose));
    return corners.sort((a, b) => Math.atan2(a.y - pose.y, a.x - pose.x) - Math.atan2(b.y - pose.y, b.x - pose.x));
  }

  function workPose(visible) {
    const tips = [game.wedge[0]];
    for (let index = 0; index < visible; index += 1) {
      tips.push(...game.wedge.slice(1).map(point => transformSector(point, index, game.folds, visible)));
    }
    const across = tips.map(point => point.y);
    const down = tips.map(point => -point.x);
    const box = { left: Math.min(...across), right: Math.max(...across), top: Math.min(...down), bottom: Math.max(...down) };
    const scale = Math.min(width * .81 / (box.right - box.left), height * .73 / (box.bottom - box.top));
    return { x: width / 2 - (box.left + box.right) * scale / 2, y: height * .49 - (box.top + box.bottom) * scale / 2, scale };
  }

  function windowLayout() {
    const side = Math.min(width - 32, height - 35);
    return { x: (width - side) / 2, y: (height - side) / 2, side };
  }

  function mountPose() {
    const { x, y, side } = windowLayout();
    const span = game.folds === 4 ? .43 : .314;
    return { x: x + side / 2, y: y + side / 2, scale: side * span };
  }

  function makeTexture() {
    const target = surfaces.texture;
    target.canvas.width = 160;
    target.canvas.height = 160;
    const rand = randomSource(48);
    for (let index = 0; index < 1500; index += 1) {
      const x = rand() * 160;
      const y = rand() * 160;
      target.fillStyle = index % 3 ? `rgba(96, 13, 12, ${rand() * .15})` : `rgba(255, 175, 115, ${rand() * .16})`;
      target.fillRect(x, y, 1 + rand() * 3, .4 + rand() * .9);
    }
    // 细长弯丝混在短纤维里，纹理只生成一次。
    for (let index = 0; index < 300; index += 1) {
      const x = rand() * 160;
      const y = rand() * 160;
      const angle = rand() * Math.PI * 2;
      const length = 3 + rand() * 12;
      const dx = Math.cos(angle) * length;
      const dy = Math.sin(angle) * length;
      target.beginPath();
      target.moveTo(x, y);
      target.quadraticCurveTo(x + dx * .5 - dy * .14, y + dy * .5 + dx * .14, x + dx, y + dy);
      target.strokeStyle = index % 3 ? '#ffcf952e' : '#690e1033';
      target.lineWidth = .4 + rand() * .55;
      target.stroke();
    }
    for (let index = 0; index < 49; index += 1) {
      const x = rand() * 160;
      const y = rand() * 160;
      const flake = rand();
      target.fillStyle = flake > .75 ? '#ffd17b85' : '#f5ab546a';
      target.beginPath();
      target.ellipse(x, y, .48 + flake * 1.2, .32 + rand() * .68, rand() * Math.PI, 0, Math.PI * 2);
      target.fill();
    }
  }

  function paintDesk() {
    const target = surfaces.desk;
    const rand = randomSource(171);
    const wood = target.createLinearGradient(0, 0, width, height);
    wood.addColorStop(0, '#80502f');
    wood.addColorStop(.48, '#5f3422');
    wood.addColorStop(1, '#75432b');
    target.fillStyle = wood;
    target.fillRect(0, 0, width, height);
    for (let y = 1; y < height; y += 3) {
      line(target, 0, y, width, y + rand() * 5, rand() > .7 ? '#dea27320' : '#321c171d', .6 + rand());
    }

    const inset = width < 440 ? 8 : 15;
    const cloth = target.createRadialGradient(width * .41, height * .32, 12, width * .51, height * .53, Math.max(width, height) * .7);
    cloth.addColorStop(0, '#f0dbb4');
    cloth.addColorStop(.53, '#d9bb8e');
    cloth.addColorStop(1, '#9b724c');
    target.save();
    target.shadowColor = '#27141188';
    target.shadowBlur = 17;
    target.fillStyle = cloth;
    target.fillRect(inset, inset, width - inset * 2, height - inset * 2);
    target.restore();
    target.save();
    target.beginPath();
    target.rect(inset, inset, width - inset * 2, height - inset * 2);
    target.clip();
    for (let x = inset; x < width - inset; x += 2.4) {
      line(target, x, inset, x + rand() * 1.8 - .9, height - inset, rand() > .48 ? '#6d47251e' : '#fff1ca53', .56 + rand() * .5);
    }
    for (let y = inset; y < height - inset; y += 2.1) {
      line(target, inset, y, width - inset, y + rand() * 1.6 - .8, rand() > .4 ? '#714d2a17' : '#fff5d046', .7);
    }
    for (let index = 0; index < width * height / 65; index += 1) {
      const x = rand() * width;
      const y = rand() * height;
      target.fillStyle = rand() > .43 ? '#fff4d840' : '#70452324';
      target.fillRect(x, y, 1 + rand() * 3, .38 + rand() * .75);
    }
    target.restore();

    const stitch = inset + (width < 440 ? 7 : 11);
    target.strokeStyle = '#815b3460';
    target.lineWidth = 1;
    target.strokeRect(stitch + 3, stitch + 3, width - (stitch + 3) * 2, height - (stitch + 3) * 2);
    target.setLineDash([2, 3]);
    target.strokeRect(stitch, stitch, width - stitch * 2, height - stitch * 2);
    target.setLineDash([]);
    for (const x of [stitch + 12, width - stitch - 12]) {
      for (const y of [stitch + 12, height - stitch - 12]) diamond(target, x, y, 3.4, '#815b347c');
    }
  }

  function paintWindow() {
    const target = surfaces.window;
    const { x, y, side } = windowLayout();
    const centerX = x + side / 2;
    const centerY = y + side / 2;
    const dusk = target.createRadialGradient(centerX, centerY, side * .18, centerX, centerY, Math.max(width * .57, height * .6));
    dusk.addColorStop(0, '#653922');
    dusk.addColorStop(.6, '#39231e');
    dusk.addColorStop(1, '#21191a');
    target.fillStyle = dusk;
    target.fillRect(0, 0, width, height);

    const rand = randomSource(88);
    for (let index = 0; index < 55; index += 1) {
      const sparkX = rand() * width;
      const sparkY = rand() * height;
      const radius = rand() * 1.8;
      target.beginPath();
      target.arc(sparkX, sparkY, radius, 0, Math.PI * 2);
      target.fillStyle = index % 4 ? '#e2b06d45' : '#ffc474ad';
      target.fill();
    }

    const timber = target.createLinearGradient(x, y, x + side, y + side);
    timber.addColorStop(0, '#8d4b2b');
    timber.addColorStop(.24, '#a7673b');
    timber.addColorStop(.5, '#4a251a');
    timber.addColorStop(.78, '#753f29');
    timber.addColorStop(1, '#311916');
    target.save();
    target.shadowColor = '#080507be';
    target.shadowBlur = 28;
    target.shadowOffsetY = 9;
    target.fillStyle = timber;
    target.fillRect(x, y, side, side);
    target.restore();
    target.strokeStyle = '#d29055a8';
    target.lineWidth = 1.5;
    target.strokeRect(x + 4, y + 4, side - 8, side - 8);
    target.strokeStyle = '#2e1a15';
    target.lineWidth = 3;
    target.strokeRect(x + 8, y + 8, side - 16, side - 16);

    const border = Math.max(15, side * .056);
    const pane = side - border * 2;
    const glass = target.createRadialGradient(centerX - side * .05, centerY + side * .04, side * .03, centerX, centerY, side * .62);
    glass.addColorStop(0, '#fffbe0');
    glass.addColorStop(.38, '#ffdf99');
    glass.addColorStop(.74, '#d99650');
    glass.addColorStop(1, '#975230');
    target.fillStyle = glass;
    target.fillRect(x + border, y + border, pane, pane);
    target.save();
    target.globalAlpha = .36;
    target.fillStyle = target.createPattern(surfaces.texture.canvas, 'repeat');
    target.fillRect(x + border, y + border, pane, pane);
    target.restore();
    target.strokeStyle = '#321811';
    target.lineWidth = 3;
    target.strokeRect(x + border, y + border, pane, pane);

    const left = x + border;
    const top = y + border;
    const band = pane * .125;
    const bar = pane * .024;
    const rail = (x1, y1, x2, y2, thick = bar) => {
      line(target, x1, y1, x2, y2, '#66351f', thick);
      line(target, x1 - 1, y1 - 1, x2 - 1, y2 - 1, '#a26237', thick * .42);
    };
    for (const distance of [band, pane - band]) {
      rail(left + distance, top, left + distance, top + pane);
      rail(left, top + distance, left + pane, top + distance);
    }
    for (const offset of [.32, .5, .68]) {
      const a = left + pane * offset;
      const b = top + pane * offset;
      rail(a, top, a, top + band, bar * .75);
      rail(a, top + pane - band, a, top + pane, bar * .75);
      rail(left, b, left + band, b, bar * .75);
      rail(left + pane - band, b, left + pane, b, bar * .75);
    }
    for (const a of [left + band / 2, left + pane - band / 2]) {
      for (const b of [top + band / 2, top + pane - band / 2]) {
        diamond(target, a, b, band * .49, '#673924');
        diamond(target, a, b, band * .28, '#e4ad65');
      }
    }
    target.strokeStyle = '#9f5c3236';
    target.lineWidth = 1;
    target.strokeRect(left + band + 4, top + band + 4, pane - band * 2 - 8, pane - band * 2 - 8);
  }

  function paintMaterial(target, rings, holes, light = 0) {
    const outline = pathFor(rings);
    const gradient = target.createLinearGradient(0, 0, target.canvas.width / (target === surfaces.paper ? density : 1), target.canvas.height / (target === surfaces.paper ? density : 1));
    gradient.addColorStop(0, '#e84c32');
    gradient.addColorStop(.46, '#bf3023');
    gradient.addColorStop(1, '#88181a');
    target.fillStyle = gradient;
    target.fill(outline);
    target.save();
    target.clip(outline);
    if (light) {
      const glow = target.createRadialGradient(width * .46, height * .51, 0, width / 2, height / 2, Math.min(width, height) * .34);
      glow.addColorStop(0, '#ff8153b0');
      glow.addColorStop(.58, '#fe442e7d');
      glow.addColorStop(1, '#7c11183b');
      target.fillStyle = glow;
      target.globalAlpha = light;
      target.fillRect(0, 0, width, height);
      target.globalAlpha = 1;
    }
    target.fillStyle = target.createPattern(surfaces.texture.canvas, 'repeat');
    target.fill(outline);
    target.strokeStyle = light > .5 ? '#ffe2a096' : '#f99d744f';
    target.lineWidth = 1.6;
    target.stroke(outline);
    if (holes.length) {
      const openings = pathFor(holes);
      target.strokeStyle = light > .5 ? '#7719149d' : '#8a201972';
      target.lineWidth = 2;
      target.stroke(openings);
      target.globalCompositeOperation = 'destination-out';
      target.fillStyle = '#000';
      target.fill(openings);
    }
    target.restore();
  }

  function shadowPaper(opacity = 1, offset = 6, light = 0) {
    ctx.save();
    ctx.globalAlpha = opacity * (1 - light * .065);
    ctx.shadowColor = light ? '#5c130eb0' : '#471c187c';
    ctx.shadowOffsetX = light * 1.4 * density;
    ctx.shadowOffsetY = offset * density;
    ctx.shadowBlur = (12 - 8 * light) * density;
    ctx.drawImage(surfaces.paper.canvas, 0, 0, width, height);
    ctx.restore();
  }

  function drawSquare(opacity = 1) {
    const side = Math.min(width * .68, height * .68);
    const angle = -.075;
    const cx = width / 2;
    const cy = height * .49;
    const position = (x, y) => ({ x: cx + (x * Math.cos(angle) - y * Math.sin(angle)) * side, y: cy + (x * Math.sin(angle) + y * Math.cos(angle)) * side });
    const target = surfaces.paper;
    target.clearRect(0, 0, width, height);
    const dots = [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([x, y]) => position(x, y));
    paintMaterial(target, [dots], []);
    target.setLineDash([4, 5]);
    const left = position(-.5, -.5);
    const right = position(.5, .5);
    line(target, left.x, left.y, right.x, right.y, '#ffdb9cb5', 1.2);
    target.setLineDash([]);
    shadowPaper(opacity, 8);
  }

  function drawStack(visible, from = visible, blend = 1, pose = workPose(visible), oldPose = workPose(from), light = 0, opacity = 1) {
    const moving = from !== visible && blend < 1;
    const full = !moving && visible === game.folds;
    const count = moving ? Math.max(from, visible) : visible;
    const rings = [];
    const holes = [];
    const edges = [];
    const cutouts = game.history.flatMap(change => change.pieces);
    for (let index = 0; index < count; index += 1) {
      const toScreen = point => {
        const end = project(transformSector(point, index, game.folds, visible), pose);
        if (!moving) return end;
        const start = project(transformSector(point, index, game.folds, from), oldPose);
        return { x: lerp(start.x, end.x, blend), y: lerp(start.y, end.y, blend) };
      };
      const ring = game.wedge.map(toScreen);
      if (!full) rings.push(ring);
      if (cutouts.length) cutouts.forEach(piece => holes.push(piece.map(toScreen)));
      edges.push([ring[0], ring[index % 2 ? 2 : 1]]);
      if (!full && index === count - 1) edges.push([ring[0], ring[index % 2 ? 1 : 2]]);
    }
    if (full) rings.push(outlineOf(game.wedge, game.folds, pose));
    const target = surfaces.paper;
    target.clearRect(0, 0, width, height);
    paintMaterial(target, rings, holes, light);
    // 压痕两侧一明一暗，镂空处不留折线。
    target.save();
    target.globalCompositeOperation = 'source-atop';
    target.globalAlpha = full ? .48 : .88;
    for (const [a, b] of edges) {
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const dx = (a.y - b.y) / length;
      const dy = (b.x - a.x) / length;
      line(target, a.x, a.y, b.x, b.y, '#650e1642', 4);
      line(target, a.x + dx, a.y + dy, b.x + dx, b.y + dy, '#ffcd917c', 1.1);
    }
    target.restore();
    if (!moving && visible === 1 && game.phase === 'cut' && pointer?.points) {
      const points = pointer.points.map(point => project(point, pose));
      target.save();
      target.globalCompositeOperation = 'destination-out';
      target.lineCap = 'round';
      target.lineJoin = 'round';
      target.lineWidth = pointer.radius * pose.scale * 2;
      target.strokeStyle = '#000';
      target.beginPath();
      target.moveTo(points[0].x, points[0].y);
      points.forEach(point => target.lineTo(point.x, point.y));
      if (points.length > 1) target.stroke();
      else {
        target.arc(points[0].x, points[0].y, pointer.radius * pose.scale, 0, Math.PI * 2);
        target.fillStyle = '#000';
        target.fill();
      }
      target.restore();
    }
    shadowPaper(opacity, 6 - light * 3.5, light);
    return rings;
  }

  function drawGuides(pose) {
    ctx.save();
    ctx.clip(pathFor([game.wedge.map(point => project(point, pose))]));
    ctx.lineWidth = 1.3;
    ctx.setLineDash([3, 2]);
    for (const guide of game.guides) {
      if (game.finishedGuides.has(guide.id)) continue;
      const path = pathFor([guide.outline.map(point => project(point, pose))]);
      ctx.fillStyle = '#f5b88b25';
      ctx.strokeStyle = '#ffe2afd9';
      ctx.fill(path);
      ctx.stroke(path);
    }
    ctx.restore();
  }

  function scissors(x, y, scale, open, angle = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    const steel = ctx.createLinearGradient(-3, 0, 13, 0);
    steel.addColorStop(0, '#6f6e66');
    steel.addColorStop(.47, '#fff1d1');
    steel.addColorStop(1, '#a29b8e');
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.rotate(side * open);
      ctx.beginPath();
      ctx.moveTo(0, -36);
      ctx.quadraticCurveTo(side * 6, -19, side * 3.4, 0);
      ctx.quadraticCurveTo(-side * 3, 11, -side * 9, 15);
      ctx.lineTo(-side * 13, 13);
      ctx.quadraticCurveTo(-side * 5, 5, -side * 2, -3);
      ctx.lineTo(0, -36);
      ctx.fillStyle = steel;
      ctx.strokeStyle = '#544940';
      ctx.lineWidth = .65;
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-side * 11, 21, 8.5, 10, side * .18, 0, Math.PI * 2);
      ctx.strokeStyle = '#542822';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = '#983426';
      ctx.lineWidth = 3.4;
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = '#b8874c';
    ctx.fill();
    ctx.restore();
  }

  function drawLoupe(point) {
    // 只偏移观察窗，不偏移剪口。靠近上沿时让观察窗滑向侧面。
    if (point.x < 0 || point.y < 0 || point.x > width || point.y > height) return;
    const radius = 34;
    const side = clamp((122 - point.y) / 78);
    if (point.x < 115) pointer.side = 1;
    else if (point.x > width - 115) pointer.side = -1;
    const x = Math.max(40, Math.min(width - 40, point.x + pointer.side * 84 * side));
    const y = Math.max(40, Math.min(height - 40, point.y - 82 * (1 - side)));
    const span = radius / 1.8;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(canvas, (point.x - span) * density, (point.y - span) * density,
      span * 2 * density, span * 2 * density, x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = '#512619';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = '#ffe5af';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, pointer.points ? pointer.radius * pointer.pose.scale * 1.8 : 5, 0, Math.PI * 2);
    ctx.strokeStyle = '#461f1a';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = '#fff4ce';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  function paintDust(time) {
    for (let index = dust.length - 1; index >= 0; index -= 1) {
      const chip = dust[index];
      const age = clamp((time - chip.start) / chip.life);
      if (age >= 1) { dust.splice(index, 1); continue; }
      const x = chip.x + chip.dx * age * (2 - age);
      const y = chip.y + chip.dy * age * age - chip.lift * 4 * age * (1 - age);
      ctx.save();
      ctx.globalAlpha = 1 - ease(clamp((age - .55) / .45));
      ctx.translate(x, y);
      ctx.rotate(chip.angle * age);
      ctx.scale(chip.size * (.3 + .7 * Math.abs(Math.cos(age * 9))), chip.size);
      ctx.shadowColor = '#4b241754';
      ctx.shadowBlur = 3;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = chip.color;
      ctx.fill(chip.path);
      ctx.restore();
    }
  }

  function drawFrame(time) {
    frame = null;
    if (!game || !width || !height) return;
    const active = animation;
    const ratio = active ? clamp((time - active.start) / active.duration) : 1;
    const windowFade = game.phase === 'mounted' ? 1 : active?.kind === 'mount' ? ease(ratio) : 0;
    ctx.drawImage(surfaces.desk.canvas, 0, 0, width, height);
    if (windowFade) {
      ctx.globalAlpha = windowFade;
      ctx.drawImage(surfaces.window.canvas, 0, 0, width, height);
      ctx.globalAlpha = 1;
    }
    if (active?.kind === 'fold') {
      const blend = ease(ratio);
      if (active.from === game.folds && ratio < .28) drawSquare(1 - ratio / .28);
      drawStack(active.to, active.from, blend, workPose(active.to), workPose(active.from), 0, active.from === game.folds ? clamp(ratio / .24) : 1);
    } else if (active?.kind === 'unfold') {
      const order = game.steps.slice().reverse();
      const progress = ratio * (order.length - 1);
      const index = Math.min(order.length - 2, Math.floor(progress));
      if (index !== active.layer && ratio < 1) {
        active.layer = index;
        audio.play('unfold');
      }
      drawStack(order[index + 1], order[index], .5 - .5 * Math.cos(Math.PI * (progress - index)));
    } else if (active?.kind === 'mount') {
      const start = workPose(game.folds);
      const end = mountPose();
      drawStack(game.folds, game.folds, 1, { x: lerp(start.x, end.x, windowFade), y: lerp(start.y, end.y, windowFade), scale: lerp(start.scale, end.scale, windowFade) }, start, windowFade);
    } else if (game.phase === 'mounted') {
      drawStack(game.folds, game.folds, 1, mountPose(), mountPose(), 1);
    } else if (game.phase === 'fold' && game.foldIndex === 0) {
      drawSquare();
    } else {
      const pose = workPose(game.visible);
      const rings = drawStack(game.visible, game.visible, 1, pose);
      if (game.phase === 'cut') drawGuides(pose);
      else {
        const ring = rings[Math.floor(rings.length / 2)];
        ctx.setLineDash([4, 5]);
        line(ctx, ring[0].x, ring[0].y, ring[1].x, ring[1].y, '#ffe0adbf', 1.25);
        ctx.setLineDash([]);
      }
    }

    if (game.phase === 'cut' && !animation) {
      const cursor = hover || (focusPoint && project(focusPoint, workPose(1)));
      if (pointer?.touch && cursor) drawLoupe(cursor);
      paintDust(time);
      if (cursor) {
        const bite = quietMotion() ? .1 : lerp(.025, .24, clamp((time - snipAt) / 160));
        scissors(cursor.x + 15, cursor.y + 15, .64, bite, -.70);
        if (focusPoint && !hover) {
          ctx.strokeStyle = '#fff4d6';
          ctx.beginPath();
          ctx.arc(cursor.x, cursor.y, 5, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else scissors(width * (width < 460 ? .84 : .88), height * .78, 1.12, .21, -.72);
    }

    if (active && ratio >= 1) {
      animation = null;
      if (active.kind === 'unfold') animate('mount', 740);
      else if (active.kind === 'mount') finish(true);
      else refresh();
      invalidate();
    } else if (active || dust.length || (!quietMotion() && hover && time - snipAt < 165)) invalidate();
  }

  function invalidate() {
    if (frame == null) frame = requestAnimationFrame(drawFrame);
  }

  function animate(kind, duration, details = {}) {
    animation = { kind, duration, start: performance.now(), layer: -1, ...details };
    invalidate();
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (width === rect.width && height === rect.height && density === ratio) return;
    clearPointer();
    width = rect.width;
    height = rect.height;
    density = ratio;
    for (const target of [ctx, surfaces.desk, surfaces.window, surfaces.paper]) {
      target.canvas.width = Math.round(width * density);
      target.canvas.height = Math.round(height * density);
      target.setTransform(density, 0, 0, density, 0, 0);
    }
    paintDesk();
    paintWindow();
    invalidate();
  }

  function showSpecimen() {
    const target = surfaces.sample;
    target.canvas.width = specimen.canvas.width;
    target.canvas.height = specimen.canvas.height;
    const w = target.canvas.width;
    const h = target.canvas.height;
    const pose = { x: w / 2, y: h / 2, scale: 77 };
    const cuts = game.level.id === 'free' ? game.history : game.guides;
    const holes = [];
    for (const cut of cuts) {
      for (let index = 0; index < game.folds; index += 1) {
        cut.pieces.forEach(piece => holes.push(piece.map(point => project(transformSector(point, index, game.folds), pose))));
      }
    }
    paintMaterial(target, [outlineOf(game.wedge, game.folds, pose)], holes);
    const light = specimen.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, w * .62);
    light.addColorStop(0, '#fff4d4');
    light.addColorStop(1, '#dbc095');
    specimen.fillStyle = light;
    specimen.fillRect(0, 0, w, h);
    specimen.strokeStyle = '#a982535e';
    specimen.strokeRect(9.5, 9.5, w - 19, h - 19);
    specimen.strokeRect(13.5, 13.5, w - 27, h - 27);
    for (const x of [25, w - 25]) {
      diamond(specimen, x, h / 2, 4, '#aa7146a4');
      diamond(specimen, x, h / 2 - 14, 2, '#aa71467a');
      diamond(specimen, x, h / 2 + 14, 2, '#aa71467a');
    }
    specimen.save();
    specimen.shadowColor = '#82352175';
    specimen.shadowBlur = 6;
    specimen.shadowOffsetY = 2;
    specimen.drawImage(target.canvas, 0, 0);
    specimen.restore();
  }

  const catalogue = levels.map((level, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = String(index + 1).padStart(2, '0');
    button.title = level.title;
    button.addEventListener('click', () => choose(level, false, true));
    byId('level-list').append(button);
    return { level, button };
  });

  const foldPicker = free.choices.map(folds => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${numerals[folds]}折`;
    button.addEventListener('click', () => choose(free, true, false, folds));
    byId('fold-picker').append(button);
    return { folds, button };
  });

  function refresh() {
    const { phase, level } = game;
    const isFree = level.id === 'free';
    const number = levels.indexOf(level);
    const step = phase === 'fold' ? 0 : phase === 'cut' ? 1 : 2;
    const busy = Boolean(animation);
    byId('stage').dataset.phase = phase;
    byId('pattern-title').textContent = level.title;
    byId('pattern-index').textContent = isFree ? '自选折法' : `委托 ${String(number + 1).padStart(2, '0')} / ${levels.length}`;
    byId('pattern-note').textContent = level.note;
    byId('specimen-folds').textContent = `${numerals[game.folds]}折 · ${isFree ? '实时纹样' : `${game.guides.length} 处剪纹`}`;
    byId('collection').textContent = `${completed.size} / ${levels.length} 入册`;
    byId('free').setAttribute('aria-pressed', isFree);
    catalogue.forEach(({ level: item, button }) => {
      const done = completed.has(item.id);
      button.setAttribute('aria-pressed', item === level);
      button.setAttribute('aria-label', `${button.textContent} ${item.title}${done ? '，已入册' : ''}`);
      button.dataset.done = done;
    });
    labels.forEach((label, index) => {
      if (index === step && phase !== 'mounted') label.setAttribute('aria-current', 'step');
      else label.removeAttribute('aria-current');
      label.classList.toggle('done', index < step || phase === 'mounted');
    });
    byId('fold-picker').hidden = !(isFree && phase === 'fold' && game.foldIndex === 0);
    foldPicker.forEach(({ folds, button }) => button.setAttribute('aria-pressed', folds === game.folds));
    undo.hidden = phase !== 'cut';
    undo.disabled = !game.history.length || busy;
    guided.hidden = phase !== 'cut' || isFree;
    guided.disabled = busy || game.canUnfold;
    restart.hidden = phase === 'unfold' || (phase === 'fold' && game.foldIndex === 0);
    restart.disabled = busy;
    advance.disabled = busy;

    let material = '朱红撒金宣';
    let count = `${game.foldIndex} / ${game.steps.length - 1} 折`;
    if (phase === 'fold') {
      const triple = game.visible === 3;
      advance.textContent = triple ? '合拢三叠' : '沿线对折';
      status.textContent = game.foldIndex === 0 ? '取一张方宣' : triple ? '把三叠纸沿折线收拢' : '沿折线再对折';
      hint.textContent = '点红纸或按按钮，将纸收成一个小扇角。';
    } else if (phase === 'cut') {
      material = '银剪裁纹';
      count = isFree ? `${game.history.length} 剪` : `已剪 ${game.finishedGuides.size} / ${game.guides.length}`;
      advance.textContent = '展开贴窗';
      advance.disabled = busy || !game.canUnfold;
      if (isFree) {
        status.textContent = game.paper.length ? '照自己的心意剪' : '纸片已剪空';
        hint.textContent = game.paper.length ? '轻点打孔，拖动剪线。松手算一剪，可整笔撤销。' : '按「撤销」恢复上一剪，再接着剪。';
      } else {
        status.textContent = game.canUnfold ? '纹样已剪齐' : '循着铅笔纹样下剪';
        hint.textContent = game.canUnfold ? '点「展开贴窗」赏花，贴好后自动入册。' : '轻点或划过浅色纹样，也可以点「剪下一处」。';
      }
    } else if (phase === 'unfold') {
      material = '开纸贴窗';
      count = `${numerals[game.folds]}折展平`;
      advance.textContent = '正在贴窗';
      advance.disabled = true;
      status.textContent = '层层展平，贴上木窗';
      hint.textContent = '窗灯会从剪开的地方透出来。';
    } else {
      material = '木窗灯影';
      const collected = completed.size === levels.length;
      const last = number === levels.length - 1;
      count = isFree ? '已贴窗' : `已入册 · ${completed.size} / ${levels.length}`;
      advance.textContent = isFree ? '剪一幅新的' : last && collected ? '自由剪纸' : '下一幅';
      restart.hidden = isFree;
      status.textContent = isFree ? '你的窗花贴好了' : `《${level.title}》已入册`;
      hint.textContent = isFree ? '可以再取一张纸，换一种折法。' : collected
        ? '二十幅窗花已集齐！可在图录重赏，或自由剪纸。'
        : `还差 ${levels.length - completed.size} 幅集齐图录，可在图录中重赏作品。`;
    }
    byId('stage-label').textContent = material;
    byId('stage-counter').textContent = count;
  }

  function choose(level, reset = false, scroll = false, folds = level.folds) {
    if (game?.phase === 'unfold') finish(false);
    animation = null;
    clearPointer();
    dust.length = 0;
    if (reset || !sessions.has(level.id)) sessions.set(level.id, new Workshop(level, folds));
    game = sessions.get(level.id);
    refresh();
    showSpecimen();
    invalidate();
    if (scroll && matchMedia('(max-width: 650px)').matches) {
      byId('pattern-title').scrollIntoView({ behavior: quietMotion() ? 'auto' : 'smooth', block: 'start' });
    }
  }

  function finish(withSound) {
    animation = null;
    if (!game.mount()) return;
    if (game.level.id !== 'free') {
      completed.add(game.level.id);
      save();
    }
    if (withSound) audio.play('mount');
    refresh();
    invalidate();
  }

  function go() {
    if (animation) return;
    clearPointer();
    audio.wake();
    if (game.phase === 'fold') {
      const from = game.visible;
      game.fold();
      audio.play('fold');
      if (!quietMotion()) animate('fold', 430, { from, to: game.visible });
    } else if (game.phase === 'cut' && game.unfold()) {
      dust.length = 0;
      if (quietMotion()) {
        audio.play('unfold');
        finish(true);
      } else animate('unfold', 520 * (game.steps.length - 1));
    } else if (game.phase === 'mounted') {
      const index = levels.indexOf(game.level);
      if (index === -1) choose(free, true, false, game.folds);
      else if (index < levels.length - 1) choose(levels[index + 1]);
      else choose(levels.find(level => !completed.has(level.id)) || free);
      return;
    }
    refresh();
    invalidate();
  }

  function feedback(changes) {
    if (!changes.length) return;
    const pose = workPose(1);
    const now = performance.now();
    changes.forEach((change, index) => {
      audio.play('cut', index * .045);
      if (quietMotion()) return;
      const piece = change.pieces.reduce((largest, part) => area(part) > area(largest) ? part : largest);
      const middle = piece.reduce((center, point) => ({ x: center.x + point.x / piece.length, y: center.y + point.y / piece.length }), { x: 0, y: 0 });
      const origin = project(middle, pose);
      const shape = piece.map(point => ({ x: (point.y - middle.y) * pose.scale, y: (middle.x - point.x) * pose.scale }));
      dust.push({
        entry: change, x: origin.x, y: origin.y, start: now, path: pathFor([shape]), size: .5 + Math.random() * .27,
        dx: (origin.x < width / 2 ? -1 : 1) * (13 + Math.random() * 37), dy: Math.max(13, Math.min(height - origin.y - 10, 21 + Math.random() * 42)),
        color: index % 2 ? '#b33025' : '#ca402c', lift: 12, life: 420 + Math.random() * 180, angle: (Math.random() - .5) * 6
      });
      for (const side of [-1, 1]) {
        dust.push({
          entry: change, x: origin.x, y: origin.y, start: now,
          path: pathFor([[{ x: -2, y: 1 }, { x: 1, y: -3 }, { x: 2, y: 2 }]]),
          size: .6 + Math.random(), dx: side * (10 + Math.random() * 23), dy: 15 + Math.random() * 25,
          color: side > 0 ? '#a7201b' : '#f27840', lift: 12 + Math.random() * 12,
          life: 300 + Math.random() * 150, angle: side * 9
        });
      }
    });
    if (dust.length > 36) dust.splice(0, dust.length - 36);
    snipAt = now;
    if (game.level.id === 'free') showSpecimen();
    refresh();
    invalidate();
  }

  function undoCut() {
    if (animation) return;
    clearPointer();
    const change = game.undo();
    if (!change) return;
    audio.wake();
    audio.play('undo');
    for (let i = dust.length - 1; i >= 0; i -= 1) {
      if (dust[i].entry === change) dust.splice(i, 1);
    }
    if (game.level.id === 'free') showSpecimen();
    refresh();
    invalidate();
  }

  function nextCut() {
    if (animation || game.phase !== 'cut') return;
    clearPointer();
    audio.wake();
    const guide = game.guides.find(item => !game.finishedGuides.has(item.id));
    const change = guide && game.cutGuide(guide.id);
    if (change) feedback([change]);
  }

  function canvasPoint(event, rect = canvas.getBoundingClientRect()) {
    return { x: (event.clientX - rect.left) * width / rect.width, y: (event.clientY - rect.top) * height / rect.height };
  }

  function clearPointer() {
    const id = pointer?.id;
    pointer = null;
    hover = null;
    focusPoint = null;
    try {
      if (id != null && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    } catch { /* 系统手势可能已经收回指针。 */ }
    invalidate();
  }

  function movePointer(event) {
    if (pointer && pointer.id !== event.pointerId) return;
    if (pointer?.fold) {
      if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 10) clearPointer();
      return;
    }
    if (game.phase !== 'cut' || animation) return;
    if (!pointer) {
      if (event.pointerType === 'mouse') { hover = canvasPoint(event); invalidate(); }
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const changes = [];
    const samples = event.getCoalescedEvents?.() || [];
    for (const sample of [...samples, event]) {
      hover = canvasPoint(sample, rect);
      const current = unproject(hover, pointer.pose);
      const last = pointer.last;
      const travel = Math.hypot(current.x - last.x, current.y - last.y) * pointer.pose.scale;
      // 轻点时滤掉指腹抖动，抬手补齐末段，但不在原地重复落剪。
      const threshold = pointer.touch && !pointer.moved ? 4 : event.type === 'pointerup' ? .5 : 2;
      if (travel < threshold) continue;
      if (pointer.points) pointer.points.push(current);
      else changes.push(...game.cutAlong(last, current, pointer.tolerance));
      pointer.moved = true;
      pointer.last = current;
    }
    feedback(changes);
    invalidate();
  }

  // 在原生手势内解锁音频。部分设备要等手指抬起才允许播放。
  document.addEventListener('pointerdown', audio.wake, { capture: true, passive: true });
  document.addEventListener('touchend', audio.wake, { capture: true, passive: true });
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.isPrimary === false || pointer || animation) return;
    if (game.phase !== 'fold' && game.phase !== 'cut') return;
    try { canvas.setPointerCapture(event.pointerId); }
    catch { return; }
    if (game.phase === 'fold') {
      pointer = { id: event.pointerId, fold: true, x: event.clientX, y: event.clientY };
      return;
    }
    event.preventDefault();
    const pose = workPose(1);
    const position = canvasPoint(event);
    const point = unproject(position, pose);
    const touch = event.pointerType === 'touch';
    focusPoint = null;
    hover = position;
    pointer = { id: event.pointerId, last: point, pose, touch, side: position.x < width / 2 ? 1 : -1, tolerance: (touch ? 8 : 2) / pose.scale,
      radius: Math.max(.025, 6.2 / pose.scale) };
    if (game.level.id === 'free') pointer.points = [point];
    else feedback(game.cutAlong(point, point, (touch ? 14 : 4) / pose.scale));
    invalidate();
  });
  canvas.addEventListener('pointermove', movePointer);
  canvas.addEventListener('pointerup', event => {
    if (pointer?.id !== event.pointerId) return;
    movePointer(event);
    if (!pointer) return;
    if (pointer.fold) { go(); return; }
    const change = pointer.points && game.cutStroke(pointer.points, pointer.radius, (pointer.touch ? .7 : .35) / pointer.pose.scale);
    clearPointer();
    if (event.pointerType === 'mouse') hover = canvasPoint(event);
    if (change) feedback([change]);
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, event => {
      if (pointer?.id === event.pointerId) clearPointer();
    });
  }
  canvas.addEventListener('pointerleave', () => {
    if (!pointer) { hover = null; invalidate(); }
  });
  window.addEventListener('blur', clearPointer);
  window.addEventListener('pagehide', clearPointer);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearPointer();
  });

  canvas.addEventListener('keydown', event => {
    if (animation || pointer) return;
    const action = event.key === 'Enter' || event.key === ' ';
    const directions = { ArrowUp: [0, -.04], ArrowDown: [0, .04], ArrowLeft: [-.04, 0], ArrowRight: [.04, 0] };
    if (action && game.phase === 'fold') go();
    else if (action && game.phase === 'cut' && game.level.id !== 'free') nextCut();
    else if (game.phase === 'cut' && game.level.id === 'free' && (action || directions[event.key])) {
      focusPoint ||= { x: .55, y: 0 };
      hover = null;
      if (action) {
        audio.wake();
        const change = game.cutStroke([focusPoint]);
        if (change) feedback([change]);
      } else {
        const [x, y] = directions[event.key];
        focusPoint = { x: Math.min(game.wedge[1].x, Math.max(.035, focusPoint.x - y)), y: focusPoint.y + x };
        const limit = focusPoint.x * Math.tan(Math.PI / game.folds);
        focusPoint.y = Math.max(-limit, Math.min(limit, focusPoint.y));
      }
      invalidate();
    } else return;
    event.preventDefault();
  });
  canvas.addEventListener('blur', clearPointer);

  advance.addEventListener('click', go);
  guided.addEventListener('click', nextCut);
  undo.addEventListener('click', undoCut);
  restart.addEventListener('click', () => choose(game.level, true, false, game.folds));
  byId('free').addEventListener('click', () => choose(free, false, true));
  byId('sound').addEventListener('click', () => {
    muted = !muted;
    refreshSettings();
    audio.wake();
    save();
  });

  function motionChanged() {
    if (quietMotion() && animation) {
      if (game.phase === 'unfold') finish(true);
      else { animation = null; refresh(); }
    }
    if (quietMotion()) dust.length = 0;
    refreshSettings();
    invalidate();
  }

  byId('motion').addEventListener('click', () => {
    reduced = !quietMotion();
    motionChanged();
    save();
  });
  reducedPreference.addEventListener('change', motionChanged);
  window.addEventListener('resize', resize);
  new ResizeObserver(resize).observe(canvas);
  makeTexture();
  refreshSettings();
  choose(levels.find(level => !completed.has(level.id)) || levels[0]);
  resize();
}());
