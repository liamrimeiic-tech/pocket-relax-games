(function () {
  'use strict';

  const engine = window.SandPendulumEngine;
  const { levels, free } = window.SandPendulumLevels;
  const audio = window.SandPendulumAudio.create();
  const SAVE_KEY = 'sand-pendulum-save-v1';
  const WIDTH = 720;
  const HEIGHT = 560;
  const CX = 360;
  const CY = 314;
  const RX = 214;
  const RY = 198;
  const CATCH = 0.085;
  const $ = (id) => document.getElementById(id);
  const canvas = $('sand-tray');
  const context = canvas.getContext('2d');
  const workbench = $('workbench');
  const screenMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const { completed, artwork } = readSave();
  const swatches = new Map();
  const cards = new Map();
  const guides = new Map();
  const wood = makeLayer();
  const drawing = makeLayer(2);
  let state = engine.create(levels[0]);
  let color = state.level.color;
  let preview;
  let pointer = null;
  let showGuide = true;
  let muted = false;
  let reduced = screenMotion.matches;
  let motionOverride = false;
  let raf = null;
  let lastFrame = null;
  let drawn = 0;
  let pourUntil = 0;
  let framedAt = 0;
  let message = '';

  function readSave() {
    try {
      const save = JSON.parse(localStorage.getItem(SAVE_KEY));
      const valid = new Set(Array.isArray(save?.completed)
        ? save.completed.filter((id) => levels.some((level) => level.id === id)) : []);
      const pictures = new Map();
      for (const id of valid) {
        const picture = save.artwork?.[id];
        if (typeof picture === 'string' && picture.startsWith('data:image/png;base64,')) {
          pictures.set(id, picture);
        }
      }
      return { completed: valid, artwork: pictures };
    } catch {
      return { completed: new Set(), artwork: new Map() };
    }
  }

  function savePlate() {
    if (state.level.id === 'free') return true;
    const id = state.level.id;
    completed.add(id);
    try {
      if (!artwork.has(id)) {
        paintNewSand();
        const snapshot = document.createElement('canvas');
        snapshot.width = 220;
        snapshot.height = 100;
        const ctx = snapshot.getContext('2d');
        ctx.drawImage(wood.canvas, 30, 78, 660, 470, 0, 0, 220, 100);
        ctx.drawImage(drawing.canvas, 60, 156, 1320, 940, 0, 0, 220, 100);
        artwork.set(id, snapshot.toDataURL('image/png'));
        revealArtwork(cards.get(id), artwork.get(id));
      }
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        completed: levels.map((level) => level.id).filter((key) => completed.has(key)),
        artwork: Object.fromEntries(artwork)
      }));
      return true;
    } catch {
      return false;
    }
  }

  function makeLayer(scale = 1) {
    const layer = document.createElement('canvas');
    layer.width = WIDTH * scale;
    layer.height = HEIGHT * scale;
    const ctx = layer.getContext('2d');
    ctx.scale(scale, scale);
    return { canvas: layer, ctx };
  }

  function random(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function ellipse(ctx, x, y, rx, ry) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  }

  function linear(ctx, x0, y0, x1, y1, stops) {
    const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([position, shade]) => gradient.addColorStop(position, shade));
    return gradient;
  }

  function line(ctx, x0, y0, x1, y1) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  function ring(ctx, x, y, rx, ry, shade, width) {
    ellipse(ctx, x, y, rx, ry);
    ctx.strokeStyle = shade;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function trayPath(ctx) {
    ellipse(ctx, CX, CY, RX + 4, RY + 4);
  }

  function project(x, y) {
    return { x: CX + x * RX, y: CY + y * RY };
  }

  function screw(ctx, x, y, angle) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ellipse(ctx, 0, 0, 4.8, 4.8);
    ctx.fillStyle = linear(ctx, -4, -4, 4, 4, [[0, '#e5bc77'], [0.5, '#8c6037'], [1, '#432b1b']]);
    ctx.fill();
    ctx.strokeStyle = '#2b1b12';
    ctx.lineWidth = 1;
    line(ctx, -2.6, 0, 2.6, 0);
    ctx.strokeStyle = '#d5a76290';
    line(ctx, -2.2, 1, 2.4, 1);
    ctx.restore();
  }

  function paintWood() {
    const ctx = wood.ctx;
    const rand = random(8542);
    const backdrop = ctx.createRadialGradient(296, 220, 16, 350, 281, 420);
    backdrop.addColorStop(0, '#36362a');
    backdrop.addColorStop(0.56, '#252820');
    backdrop.addColorStop(1, '#181c18');
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.strokeStyle = '#8e7d4d32';
    ctx.lineWidth = 1;
    for (const x of [32, WIDTH - 32]) {
      const direction = x < CX ? 1 : -1;
      for (const y of [35, HEIGHT - 35]) {
        line(ctx, x, y, x + direction * 31, y);
        line(ctx, x, y, x, y + (y < CY ? 1 : -1) * 25);
      }
      for (let tick = 0; tick < 11; tick++) {
        const y = CY - 85 + tick * 17;
        line(ctx, x + direction * 12, y, x + direction * (tick === 5 ? 26 : 19), y);
      }
    }

    ctx.save();
    ctx.shadowColor = '#080806';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 11;
    ellipse(ctx, CX, CY + 9, 244, 225);
    ctx.fillStyle = '#27170e';
    ctx.fill();
    ctx.restore();
    ellipse(ctx, CX, CY, 244, 224);
    ctx.fillStyle = linear(ctx, 182, 101, 517, 541,
      [[0, '#8b5634'], [0.18, '#603b26'], [0.45, '#402719'], [0.66, '#694026'], [1, '#2e1b13']]);
    ctx.fill();
    ctx.save();
    ctx.clip();
    // 木纹在外圈连续穿过，内盘的细砂盖住中间部分。
    for (let i = 0; i < 163; i++) {
      const x = 82 + i * 3.5 + rand() * 5;
      ctx.beginPath();
      ctx.moveTo(x - 26, 60);
      ctx.bezierCurveTo(x + 25, 209, x - 34, 350, x + 35, 555);
      ctx.strokeStyle = i % 3 === 0 ? '#eab17b22' : '#1b0d0973';
      ctx.lineWidth = 0.25 + rand() * 1.6;
      ctx.stroke();
    }
    ctx.restore();
    ring(ctx, CX, CY, 243, 223, '#e4a77182', 1.1);
    ring(ctx, CX, CY, 238, 219, '#2a150f', 1.2);
    ring(ctx, CX, CY, 235, 216, '#ad75458c', 1);
    ring(ctx, CX, CY, 222, 206, '#28160f', 5);
    ring(ctx, CX, CY, 221, 205, '#d6a270ba', 1.3);

    trayPath(ctx);
    const bed = ctx.createRadialGradient(284, 210, 11, 383, 345, 265);
    bed.addColorStop(0, '#473b2c');
    bed.addColorStop(0.52, '#352b23');
    bed.addColorStop(1, '#201913');
    ctx.fillStyle = bed;
    ctx.fill();
    ctx.save();
    ctx.clip();
    for (const shade of ['#dfbd8737', '#a68b6445', '#110d0abd', '#f0c99318']) {
      ctx.beginPath();
      for (let i = 0; i < 7550; i++) {
        const x = CX + (rand() * 2 - 1) * 220;
        const y = CY + (rand() * 2 - 1) * 204;
        const size = 0.26 + rand() * 1.05;
        ctx.rect(x, y, size, size * 0.76);
      }
      ctx.fillStyle = shade;
      ctx.fill();
    }
    for (let i = 0; i < 21; i++) {
      const inset = i * 2;
      ring(ctx, CX, CY, RX + 4 - inset, RY + 4 - inset, '#0d0a0812', 1.4);
    }
    ring(ctx, CX, CY, 166, 154, '#e6c2881f', 0.7);
    ring(ctx, CX, CY, 110, 102, '#e6c28816', 0.7);
    ctx.restore();
    for (let index = 0; index < 8; index++) {
      const angle = Math.PI * (index / 4 + 1 / 8);
      screw(ctx, CX + 228 * Math.cos(angle), CY + 211 * Math.sin(angle), angle - 0.4);
    }
  }

  function strokePattern(ctx, points, cx, cy, rx, ry) {
    ctx.beginPath();
    ctx.moveTo(cx + points[0].x * rx, cy + points[0].y * ry);
    for (let index = 1; index < points.length; index++) {
      const point = points[index];
      ctx.lineTo(cx + point.x * rx, cy + point.y * ry);
    }
    ctx.stroke();
  }

  function paintGuide(ctx) {
    if (!showGuide || state.phase === 'frame' || state.phase === 'raking') return;
    ctx.save();
    const planned = guides.get(state.level.id);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#e4c88b85';
    ctx.setLineDash([3, 5]);
    if (planned) strokePattern(ctx, planned, CX, CY, RX, RY);
    if ((state.phase === 'tune' || state.phase === 'drag') && preview) {
      ctx.strokeStyle = planned ? '#91bbb1b5' : '#e4c88bab';
      ctx.setLineDash(planned ? [6, 4] : [3, 5]);
      strokePattern(ctx, preview, CX, CY, RX, RY);
    }
    ctx.restore();
  }

  function paintTarget(ctx) {
    if (state.phase !== 'tune' && state.phase !== 'drag') return;
    if (!showGuide && state.phase !== 'drag') return;
    const target = engine.launchPoint(state.level);
    const point = project(target.x, target.y);
    const locked = pointer?.locked;
    if (locked) {
      ellipse(ctx, point.x, point.y, 19, 19);
      ctx.fillStyle = '#e6b56838';
      ctx.fill();
    }
    ring(ctx, point.x, point.y, 15, 15, locked ? '#ffda8e' : '#e8b970b5', locked ? 2 : 1);
    ring(ctx, point.x, point.y, 3.5, 3.5, '#e8b970c9', 1);
    ctx.strokeStyle = '#e8b970c9';
    ctx.lineWidth = 1;
    line(ctx, point.x + 12, point.y, point.x + 19, point.y);
    line(ctx, point.x - 12, point.y, point.x - 19, point.y);
  }

  function paintNewSand() {
    const ctx = drawing.ctx;
    if (drawn > state.trail.length) {
      ctx.clearRect(0, 0, WIDTH, HEIGHT);
      drawn = 0;
    }
    const rand = random(7193 + drawn * 431);
    while (drawn < state.trail.length) {
      const grain = state.trail[drawn++];
      const mineral = engine.COLORS[grain.color];
      const start = project(grain.x0, grain.y0);
      const end = project(grain.x, grain.y);
      const width = 0.80 + grain.width * 0.43;
      ctx.lineCap = 'round';
      ctx.lineWidth = width + 1;
      ctx.strokeStyle = mineral.shadow + '70';
      line(ctx, start.x + 0.8, start.y + 1, end.x + 0.8, end.y + 1);
      ctx.lineWidth = width * 0.71;
      ctx.strokeStyle = mineral.body + 'a8';
      line(ctx, start.x, start.y, end.x, end.y);
      const count = Math.max(1, Math.round(grain.amount * 120));
      for (let i = 0; i < count; i++) {
        const fraction = rand();
        const x = start.x + (end.x - start.x) * fraction + (rand() * 2 - 1) * width;
        const y = start.y + (end.y - start.y) * fraction + (rand() * 2 - 1) * width * 0.74;
        const size = 0.38 + rand() * 1.20;
        ctx.fillStyle = i % 2 === 0 ? mineral.light + 'bd' : mineral.body + '9f';
        ctx.fillRect(x, y, size, size * 0.84);
      }
    }
  }

  function paintMount(ctx, x, y) {
    ctx.fillStyle = linear(ctx, x - 5, y - 8, x + 7, y + 9,
      [[0, '#eac88a'], [0.24, '#8f603b'], [0.55, '#513220'], [0.76, '#b8864f'], [1, '#68452c']]);
    ctx.beginPath();
    ctx.roundRect(x - 12, y - 8, 24, 16, 4);
    ctx.fill();
    ctx.strokeStyle = '#cf9a57a0';
    ctx.lineWidth = 1;
    ctx.stroke();
    screw(ctx, x, y, -0.5);
  }

  function paintFunnel(ctx, point, now) {
    const x = point.x;
    const y = point.y;
    const fork = 86 + (100 - state.settings.fork) * 0.85;
    const forkX = CX + (x - CX) * 0.21;
    const shoulderY = y - 36;
    const ringY = shoulderY - 13;
    ctx.save();
    const shade = ctx.createRadialGradient(x + 16, y + 12, 3, x + 18, y + 13, 41);
    shade.addColorStop(0, '#080703aa');
    shade.addColorStop(1, '#100b0500');
    ellipse(ctx, x + 18, y + 13, 41, 19);
    ctx.fillStyle = shade;
    ctx.fill();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#110b0790';
    ctx.lineWidth = 3;
    line(ctx, CX - 74 + 9, 49, forkX + 12, fork + 5);
    line(ctx, CX + 74 + 9, 49, forkX + 12, fork + 5);
    line(ctx, forkX + 12, fork + 5, x - 5, ringY + 9);
    line(ctx, forkX + 14, fork + 5, x + 21, ringY + 9);
    ctx.strokeStyle = '#aa9168';
    ctx.lineWidth = 1.3;
    line(ctx, CX - 74, 45, forkX, fork);
    line(ctx, CX + 74, 45, forkX, fork);
    ctx.strokeStyle = '#cfbb90';
    ctx.lineWidth = 0.85;
    line(ctx, forkX - 1.8, fork + 2, x - 11, shoulderY - 2);
    line(ctx, forkX + 1.8, fork + 2, x + 11, shoulderY - 2);
    paintMount(ctx, CX - 74, 45);
    paintMount(ctx, CX + 74, 45);
    screw(ctx, forkX, fork + 1, 0.68);
    ctx.translate(x, shoulderY);

    const brass = linear(ctx, -30, 0, 29, 14,
      [[0, '#56331c'], [0.20, '#a4713a'], [0.37, '#f4ce88'], [0.47, '#d9a556'],
        [0.66, '#8d5426'], [0.84, '#684224'], [1, '#d4a369']]);
    ctx.beginPath();
    ctx.moveTo(-28, 0);
    ctx.bezierCurveTo(-24, 13, -12, 24, -5, 29);
    ctx.quadraticCurveTo(0, 34, 6, 29);
    ctx.bezierCurveTo(11, 26, 25, 11, 28, 0);
    ctx.closePath();
    ctx.fillStyle = brass;
    ctx.fill();
    ctx.strokeStyle = '#d4a667b8';
    ctx.lineWidth = 0.85;
    ctx.stroke();
    ctx.strokeStyle = '#f7d09d91';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(0, 3, 23, 7, 0, 0.21, Math.PI - 0.21);
    ctx.stroke();

    ellipse(ctx, 0, 0, 28, 10);
    ctx.fillStyle = linear(ctx, -25, -8, 21, 10,
      [[0, '#f5d498'], [0.42, '#b37c3f'], [0.69, '#ffd495'], [1, '#8c5a2e']]);
    ctx.fill();
    ellipse(ctx, 0, 0, 24, 7.1);
    ctx.fillStyle = '#382417';
    ctx.fill();
    ctx.save();
    ctx.clip();
    if (state.sand > 0.1) {
      const top = state.layers[state.layers.length - 1];
      const mineral = engine.COLORS[top.color];
      const surface = 10 - state.sand * 0.146;
      ellipse(ctx, 0, surface, 24, 6);
      ctx.fillStyle = mineral.body;
      ctx.fill();
      const rand = random(815);
      for (let i = 0; i < 80; i++) {
        const shift = rand() * 2 - 1;
        const x = shift * 23;
        const y = surface + (rand() * 2 - 1) * Math.sqrt(1 - shift * shift) * 5;
        ctx.fillStyle = i % 2 ? mineral.light : mineral.shadow;
        ctx.fillRect(x, y, 0.8, 0.7);
      }
    }
    ctx.restore();
    ring(ctx, 0, -0.4, 25, 8, '#f3cf8f', 0.75);
    const tip = 3 + state.settings.aperture * 0.53;
    ctx.fillStyle = brass;
    ctx.fillRect(-tip, 28, tip * 2, 5);
    if (state.flow > 0) {
      const mineral = engine.COLORS[state.layers[0]?.color || color];
      ctx.fillStyle = mineral.body;
      ctx.fillRect(-0.7, 33, 1.4, 5);
      if (!reduced) {
        ctx.fillStyle = mineral.light;
        for (let i = 0; i < 7; i++) {
          const part = (now / 125 + i / 7) % 1;
          ctx.fillRect(Math.sin(i * 3.1) * part * 5, 33 + part * 11, 0.95, 0.85);
        }
      }
    } else {
      ctx.fillStyle = '#8f5b39';
      ctx.fillRect(-2.7, 33, 5.4, 3);
    }
    if (!reduced && now < pourUntil) {
      const mineral = engine.COLORS[color];
      ctx.fillStyle = mineral.light;
      for (let i = 0; i < 15; i++) {
        const part = (now / 185 + i / 15) % 1;
        ctx.fillRect(8 - part * 8 + Math.sin(i * 11) * 3, -53 + part * 51, 1.8, 1.3);
      }
    }
    ctx.restore();
  }

  function paintRake(ctx, sweep) {
    ctx.save();
    trayPath(ctx);
    ctx.clip();
    ctx.strokeStyle = '#b39a682b';
    ctx.lineWidth = 0.65;
    for (let i = -14; i <= 14; i++) {
      const y = CY + i * 8.5;
      line(ctx, CX - RX - 4, y, sweep, y);
    }
    ctx.translate(sweep, CY);
    ctx.rotate(0.18);
    ctx.strokeStyle = '#0b090679';
    ctx.lineWidth = 15;
    ctx.lineCap = 'round';
    line(ctx, 7, -125, 7, 125);
    ctx.strokeStyle = linear(ctx, -6, 0, 6, 0, [[0, '#603a23'], [0.48, '#cc945b'], [1, '#7d4c2e']]);
    ctx.lineWidth = 10;
    line(ctx, 0, -124, 0, 124);
    for (let i = -14; i <= 14; i++) {
      const y = i * 8.5;
      line(ctx, -1, y, 8, y + 2);
    }
    ctx.strokeStyle = '#a06f42';
    ctx.lineWidth = 13;
    line(ctx, 3, -7, 135, -64);
    ctx.strokeStyle = '#ddb079';
    ctx.lineWidth = 2;
    line(ctx, 6, -10, 133, -67);
    ctx.restore();
  }

  function paint(now) {
    raf = null;
    const seconds = lastFrame === null ? 0 : Math.min(0.075, Math.max(0, (now - lastFrame) / 1000));
    const running = state.phase === 'swing' || state.phase === 'raking';
    lastFrame = now;
    engine.step(state, seconds);
    paintNewSand();
    context.drawImage(wood.canvas, 0, 0, WIDTH, HEIGHT);
    paintGuide(context);
    const sweeping = state.phase === 'raking';
    const sweep = CX - RX - 42 + (RX * 2 + 84) * state.rake;
    context.save();
    trayPath(context);
    context.clip();
    if (sweeping) {
      context.beginPath();
      context.rect(sweep, 0, WIDTH - sweep, HEIGHT);
      context.clip();
    }
    context.drawImage(drawing.canvas, 0, 0, WIDTH, HEIGHT);
    context.restore();
    paintTarget(context);
    if (sweeping) paintRake(context, sweep);
    const settleTime = Math.max(0, Math.min(1, (now - framedAt) / 360));
    const settle = state.phase === 'frame' ? (reduced ? 1 : 1 - (1 - settleTime) ** 3) : 0;
    const bob = project(state.x * (1 - settle), state.y * (1 - settle));
    if (state.phase === 'frame') bob.y -= 143 * settle;
    paintFunnel(context, bob, now);
    if (running) updatePlay();
    audio.sand(state.flow, Math.hypot(state.vx, state.vy));
    if (state.phase === 'swing' || sweeping || now < pourUntil ||
      (state.phase === 'frame' && settle < 1)) animate();
    else lastFrame = null;
  }

  function animate() {
    if (raf === null) raf = window.requestAnimationFrame(paint);
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width) return;
    const density = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(bounds.width * density);
    canvas.height = Math.round(bounds.width * HEIGHT / WIDTH * density);
    context.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
    animate();
  }

  function setText(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }

  function meter(id, output, percentage) {
    const node = $(id);
    const value = String(Math.round(percentage));
    if (node.getAttribute('aria-valuenow') === value) return;
    node.setAttribute('aria-valuenow', value);
    node.firstElementChild.style.transform = 'scaleX(' + Number(value) / 100 + ')';
    setText($(output), value + '%');
  }

  function ratioLabel(fork) {
    for (let y = 1; y <= 8; y++) {
      const x = Math.round(fork * y / 100);
      if (x && Math.abs(fork - 100 * x / y) < 0.052) return x + '∶' + y;
    }
    return Number((fork / 100).toFixed(3)) + '∶1';
  }

  function syncSettings() {
    const { fork, aperture, damping } = state.settings;
    $('fork').value = fork;
    $('aperture').value = aperture;
    $('damping').checked = damping;
    $('fork').style.setProperty('--range-fill', ((fork - 25) / 75 * 100) + '%');
    $('aperture').style.setProperty('--range-fill', ((aperture - 1) / 4 * 100) + '%');
    setText($('fork-value'), fork + '%');
    setText($('aperture-value'), aperture.toFixed(1) + ' 毫米');
    setText($('ratio'), '横纵频率 ' + ratioLabel(fork));
    preview = state.level.id === 'free' || Math.abs(fork - state.level.fork) >= 0.05 ||
      damping !== state.level.damping ? engine.reference(state.level, state.settings) : null;
  }

  function colorSelection(next) {
    color = next;
    for (const [id, button] of swatches) button.setAttribute('aria-pressed', String(color === id));
    setText($('color-name'), engine.COLORS[color].name);
  }

  function updateAlbum() {
    setText($('completion-count'), String(completed.size));
    $('free').setAttribute('aria-pressed', String(state.level.id === 'free'));
    for (const [id, card] of cards) {
      card.button.setAttribute('aria-pressed', String(state.level.id === id));
      setText(card.status, completed.has(id) ? '已收录' : '');
    }
  }

  function revealArtwork(card, picture) {
    if (!picture) return;
    const image = new Image();
    image.onload = () => {
      const thumb = card.thumb;
      thumb.getContext('2d').drawImage(image, 0, 0, thumb.width, thumb.height);
    };
    image.src = picture;
  }

  function updatePlay() {
    const { phase, sand, level } = state;
    const ready = engine.canFrame(state);
    const freeMode = level.id === 'free';
    const isFrame = phase === 'frame';
    const working = phase === 'swing' || phase === 'rest';
    const raking = phase === 'raking';
    const step = isFrame || ready ? 'frame' : (working || phase === 'drag' ? 'swing' : 'tune');
    for (const name of ['tune', 'swing', 'frame']) {
      const node = $('phase-' + name);
      if (name === step) {
        if (!node.hasAttribute('aria-current')) node.setAttribute('aria-current', 'step');
      } else if (node.hasAttribute('aria-current')) node.removeAttribute('aria-current');
    }
    for (const id of ['fork', 'aperture', 'damping', 'recommended', 'launch']) {
      $(id).disabled = phase !== 'tune';
    }
    $('fill').disabled = raking || isFrame || sand >= engine.CAPACITY - 0.001;
    $('rake').disabled = raking;
    $('frame').disabled = !ready;
    canvas.dataset.ready = String(ready);
    canvas.dataset.holding = String(phase === 'drag');
    meter('sand-meter', 'sand-value', sand / engine.CAPACITY * 100);
    setText($('score-label'), freeMode ? '定格准备' : '轨迹贴合度');
    meter('score', 'score-value', engine.metrics(state).score * 100);
    let hint;
    if (isFrame) hint = freeMode ? '沙画已定格。耙平即可创作下一幅。' : '已收录《' + level.name + '》。可以在沙画册里选下一盘。';
    else if (raking) hint = '木耙正在扫平盘面。';
    else if (ready) hint = '可以定格了。轻叩木沿，或按「止沙定格」。';
    else if (phase === 'rest') hint = '本轮起摆已结束。耙平后可以重新调谐。';
    else if (phase === 'swing') hint = sand < 0.05 ? '漏斗已空。可以添砂接着画。' : '细砂正在落下。随时可以添入另一种矿砂。';
    else if (phase === 'drag') hint = pointer?.locked ? '漏斗已对准金圈，松手即可起摆。' : '拉到金圈松手，也可以试着从别处轻推。';
    else if (freeMode) hint = '填砂后把漏斗拉向任意方向。也可以跟着金圈起摆。';
    else hint = sand > 0 ? '把铜漏斗拉到金圈再松手，或按「按推荐起摆」。' : '选色填砂，把铜漏斗拉到金圈再松手。';
    setText($('stage-hint'), message || hint);
  }

  function cancelPointer() {
    if (!pointer) return;
    const id = pointer.id;
    pointer = null;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }

  function showWorkbench() {
    workbench.scrollIntoView({ block: 'start', behavior: reduced ? 'instant' : 'smooth' });
  }

  function choose(level) {
    if (state.level.id === level.id) {
      showWorkbench();
      return;
    }
    cancelPointer();
    state = engine.create(level);
    drawing.ctx.clearRect(0, 0, WIDTH, HEIGHT);
    drawn = 0;
    message = '';
    pourUntil = 0;
    audio.sand(0, 0);
    const index = levels.indexOf(level);
    setText($('plate-index'), index < 0 ? '自由调谐' :
      '第 ' + String(index + 1).padStart(2, '0') + ' 盘 · ' + level.family);
    setText($('plate-title'), level.name);
    colorSelection(level.color);
    syncSettings();
    updateAlbum();
    updatePlay();
    animate();
    showWorkbench();
  }

  function fillSand() {
    if (!engine.fill(state, color)) return;
    audio.unlock();
    audio.play('fill');
    message = '';
    pourUntil = performance.now() + 380;
    updatePlay();
    animate();
  }

  function beginSwing(flickX = 0, flickY = 0) {
    audio.unlock();
    if (engine.release(state, flickX, flickY)) audio.play('release');
    else {
      if (state.sand <= 0) message = '请先选色并填入矿砂。';
      else message = '再把漏斗拉开一些再松手。';
      engine.cancelPull(state);
    }
    updatePlay();
    animate();
  }

  function framePlate() {
    if (!engine.frame(state)) return;
    audio.unlock();
    audio.sand(0, 0);
    audio.play('frame');
    framedAt = performance.now();
    const saved = savePlate();
    message = saved ? '' : '沙画已定格。本浏览器无法保存收录进度。';
    updateAlbum();
    updatePlay();
    animate();
  }

  function rakePlate() {
    cancelPointer();
    if (!engine.rake(state)) return;
    audio.unlock();
    audio.sand(0, 0);
    audio.play('rake');
    message = '';
    pourUntil = 0;
    if (reduced) engine.step(state, 1);
    updatePlay();
    animate();
  }

  function position(event) {
    const box = canvas.getBoundingClientRect();
    return { x: ((event.clientX - box.left) / box.width * WIDTH - CX) / RX,
      y: ((event.clientY - box.top) / box.height * HEIGHT - CY) / RY };
  }

  function movePointer(event) {
    if (pointer?.id !== event.pointerId) return;
    const point = position(event);
    const target = engine.launchPoint(state.level);
    const x = point.x - pointer.offsetX;
    const y = point.y - pointer.offsetY;
    const elapsed = event.timeStamp - pointer.time;
    if (elapsed > 0) {
      const weight = elapsed > 100 ? 1 : 0.54;
      pointer.vx = pointer.vx * (1 - weight) + (x - pointer.x) / elapsed * 1000 * weight;
      pointer.vy = pointer.vy * (1 - weight) + (y - pointer.y) / elapsed * 1000 * weight;
      pointer.x = x;
      pointer.y = y;
      pointer.time = event.timeStamp;
    }
    pointer.locked = (state.level.id !== 'free' || showGuide) &&
      Math.hypot(x - target.x, y - target.y) <= CATCH;
    if (pointer.locked) engine.pull(state, target.x, target.y);
    else engine.pull(state, x, y);
    updatePlay();
    animate();
  }

  function bindPointer() {
    canvas.addEventListener('pointerdown', (event) => {
      if (pointer || event.button !== 0 || !event.isPrimary) return;
      const point = position(event);
      const radius = Math.hypot(point.x, point.y);
      if (engine.canFrame(state) && radius >= 0.93 && radius <= 1.21) {
        event.preventDefault();
        framePlate();
        return;
      }
      if (state.phase !== 'tune' ||
        Math.hypot(point.x - state.x, point.y - state.y + 0.12) > 0.25) return;
      event.preventDefault();
      audio.unlock();
      message = '';
      engine.pull(state, state.x, state.y);
      pointer = { id: event.pointerId, offsetX: point.x - state.x, offsetY: point.y - state.y,
        x: state.x, y: state.y, time: event.timeStamp, vx: 0, vy: 0, locked: false };
      canvas.setPointerCapture(event.pointerId);
      updatePlay();
      animate();
    });
    canvas.addEventListener('pointermove', movePointer);
    canvas.addEventListener('pointerup', (event) => {
      if (pointer?.id !== event.pointerId) return;
      const point = position(event);
      if (Math.hypot(point.x - pointer.offsetX - pointer.x,
        point.y - pointer.offsetY - pointer.y) > 0.002) movePointer(event);
      const recent = event.timeStamp - pointer.time < 95;
      const push = recent && !pointer.locked ? 0.18 : 0;
      const flickX = pointer.vx * push;
      const flickY = pointer.vy * push;
      cancelPointer();
      beginSwing(flickX, flickY);
    });
    const cancel = (event) => {
      if (pointer?.id !== event.pointerId) return;
      cancelPointer();
      engine.cancelPull(state);
      updatePlay();
      animate();
    };
    canvas.addEventListener('pointercancel', cancel);
    canvas.addEventListener('lostpointercapture', cancel);
  }

  function buildAlbum() {
    for (const [name, mineral] of Object.entries(engine.COLORS)) {
      const button = document.createElement('button');
      const sample = document.createElement('span');
      button.type = 'button';
      button.className = 'swatch';
      button.setAttribute('aria-label', mineral.name);
      button.title = mineral.name;
      button.style.setProperty('--grain', mineral.body);
      button.style.setProperty('--grain-shadow', mineral.shadow);
      button.style.setProperty('--grain-light', mineral.light);
      button.append(sample);
      button.addEventListener('click', () => colorSelection(name));
      $('colors').append(button);
      swatches.set(name, button);
    }
    for (const level of levels) {
      const button = document.createElement('button');
      const thumb = document.createElement('canvas');
      const caption = document.createElement('span');
      const title = document.createElement('span');
      const status = document.createElement('span');
      button.type = 'button';
      button.className = 'plate';
      caption.className = 'plate-caption';
      title.textContent = level.name;
      thumb.setAttribute('aria-hidden', 'true');
      thumb.width = 440;
      thumb.height = 200;
      const ctx = thumb.getContext('2d');
      const light = ctx.createRadialGradient(220, 85, 9, 220, 98, 220);
      light.addColorStop(0, '#44382a');
      light.addColorStop(1, '#1b1d18');
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, 440, 200);
      ring(ctx, 220, 100, 112, 80, '#ad8c5649', 1);
      ring(ctx, 220, 100, 140, 90, '#ad8c5628', 1);
      const points = engine.reference(level);
      guides.set(level.id, points);
      ctx.strokeStyle = engine.COLORS[level.color].body;
      ctx.lineWidth = 1.6;
      strokePattern(ctx, points, 220, 100, 138, 104);
      caption.append(title, status);
      button.append(thumb, caption);
      button.addEventListener('click', () => choose(level));
      $('plates').append(button);
      const card = { button, status, thumb };
      cards.set(level.id, card);
      revealArtwork(card, artwork.get(level.id));
    }
  }

  function applyMotion() {
    $('motion').setAttribute('aria-pressed', String(reduced));
    document.documentElement.dataset.reducedMotion = String(reduced);
    if (reduced && state.phase === 'raking') engine.step(state, 1);
    updatePlay();
    animate();
  }

  function bindControls() {
    function changeSettings(changes) {
      if (!engine.tune(state, changes)) return;
      message = '';
      syncSettings();
      updatePlay();
      animate();
    }
    $('fork').addEventListener('input', (event) => changeSettings({ fork: event.target.valueAsNumber }));
    $('aperture').addEventListener('input', (event) => changeSettings({ aperture: event.target.valueAsNumber }));
    $('damping').addEventListener('change', (event) => changeSettings({ damping: event.target.checked }));
    $('recommended').addEventListener('click', () => changeSettings(engine.recommended(state.level)));
    $('fill').addEventListener('click', fillSand);
    $('rake').addEventListener('click', rakePlate);
    $('frame').addEventListener('click', framePlate);
    $('free').addEventListener('click', () => choose(free));
    $('launch').addEventListener('click', () => {
      message = '';
      if (state.sand < 0.01) {
        message = '请先选色并填入矿砂。';
        updatePlay();
        $('fill').focus();
        return;
      }
      const point = engine.launchPoint(state.level);
      engine.pull(state, point.x, point.y);
      beginSwing();
      if (canvas.getBoundingClientRect().top < 0) showWorkbench();
    });
    $('guide').addEventListener('click', (event) => {
      showGuide = !showGuide;
      event.currentTarget.setAttribute('aria-pressed', String(showGuide));
      animate();
    });
    $('sound').addEventListener('click', (event) => {
      muted = !muted;
      audio.mute(muted);
      if (!muted) {
        audio.unlock();
        audio.sand(state.flow, Math.hypot(state.vx, state.vy));
      }
      event.currentTarget.setAttribute('aria-pressed', String(muted));
      setText($('sound-label'), muted ? '已静音' : '静音');
    });
    $('motion').addEventListener('click', () => {
      motionOverride = true;
      reduced = !reduced;
      applyMotion();
    });
    screenMotion.addEventListener('change', (event) => {
      if (motionOverride) return;
      reduced = event.matches;
      applyMotion();
    });
    document.addEventListener('visibilitychange', () => {
      lastFrame = null;
      if (document.hidden) audio.sand(0, 0);
      else animate();
    });
  }

  paintWood();
  buildAlbum();
  bindControls();
  bindPointer();
  colorSelection(color);
  syncSettings();
  updateAlbum();
  applyMotion();
  window.addEventListener('resize', resize);
  resize();
}());
