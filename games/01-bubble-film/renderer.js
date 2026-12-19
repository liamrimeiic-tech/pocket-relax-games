(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./levels.js'));
  else root.FilmRenderer = factory(root.FilmLevels);
})(typeof globalThis === 'object' ? globalThis : this, function (data) {
  'use strict';

  const w = data.width;
  const h = data.height;
  const tau = Math.PI * 2;

  function rounded(ctx, x, y, width, height, radius) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
  }

  function gradient(ctx, x, y, endX, endY, stops) {
    const paint = ctx.createLinearGradient(x, y, endX, endY);
    stops.forEach(([offset, color]) => paint.addColorStop(offset, color));
    return paint;
  }

  function ellipse(ctx, x, y, rx, ry, color, rotation = 0) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rotation, 0, tau);
    ctx.fill();
  }

  function silk(ctx, p) {
    ctx.fillStyle = gradient(ctx, 70, 295, 510, 0, [[0, p[0]], [0.43, p[1]], [0.72, p[2]], [1, p[3]]]);
    ctx.fillRect(0, 0, w, h);

    // 绸带的折面、逆光和纤维共用一组曲线。
    const bands = [
      [274, 15, 290, 46, 156, -48, p[0], p[2], p[4]],
      [307, 67, 332, 48, 213, -14, p[1], p[2], p[3]],
      [339, 92, 372, 81, 238, 20, p[0], p[2], p[4]],
      [370, 158, 404, 67, 266, 61, p[1], p[2], p[3]],
      [408, 205, 423, 109, 317, 85, p[0], p[2], p[4]],
      [445, 262, 448, 148, 345, 138, p[0], p[1], p[3]],
      [481, 294, 480, 209, 398, 169, p[0], p[2], p[3]]
    ];
    for (const [start, a, b, c, d, end, dark, mid, light] of bands) {
      ctx.beginPath();
      ctx.moveTo(-38, start);
      ctx.bezierCurveTo(132, a, 222, b, 354, c);
      ctx.bezierCurveTo(429, c - 74, 464, d, 550, end);
      ctx.lineTo(560, 380);
      ctx.lineTo(-45, 490);
      ctx.closePath();
      ctx.fillStyle = gradient(ctx, 70, start, 510, end, [[0, dark], [0.47, dark], [0.78, mid], [1, light]]);
      ctx.fill();
      ctx.lineWidth = 1.15;
      ctx.strokeStyle = gradient(ctx, 40, start, 520, end, [[0, '#a18bea08'], [0.45, `${mid}5c`], [0.81, `${light}b0`], [1, '#ffffff40']]);
      ctx.stroke();

      ctx.lineWidth = 0.55;
      for (let line = 1; line < 16; line++) {
        const shift = line * 2.1;
        ctx.beginPath();
        ctx.moveTo(-38, start + shift * 1.7);
        ctx.bezierCurveTo(132, a + shift, 222, b + shift * 1.8, 354, c + shift);
        ctx.bezierCurveTo(429, c - 74 + shift, 464, d + shift, 550, end + shift);
        ctx.strokeStyle = line % 4 === 0 ? `${light}29` : `${mid}2e`;
        ctx.stroke();
      }
    }

    const flare = ctx.createRadialGradient(437, 49, 1, 426, 54, 170);
    flare.addColorStop(0, `${p[4]}69`);
    flare.addColorStop(1, `${p[4]}00`);
    ctx.fillStyle = flare;
    ctx.fillRect(0, 0, w, h);
  }

  function lattice(ctx, p) {
    ctx.fillStyle = gradient(ctx, 15, 0, 478, 295, [[0, p[2]], [0.48, p[1]], [1, p[0]]]);
    ctx.fillRect(0, 0, w, h);
    for (let j = -1; j < 5; j++) {
      for (let i = -1; i < 9; i++) {
        const x = i * 70 + (j % 2 ? 35 : 0);
        const y = j * 74 + 16;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 4);
        rounded(ctx, -24, -24, 48, 48, 9);
        ctx.fillStyle = `${p[3]}32`;
        ctx.fill();
        ctx.strokeStyle = `${p[4]}a0`;
        ctx.lineWidth = 1.65;
        ctx.stroke();
        rounded(ctx, -19, -19, 38, 38, 7);
        ctx.strokeStyle = `${p[4]}55`;
        ctx.lineWidth = 0.75;
        ctx.stroke();
        for (let k = 0; k < 4; k++) {
          ctx.rotate(Math.PI / 2);
          ellipse(ctx, 7, 7, 12, 3.7, `${p[3]}83`, Math.PI / 4);
          ellipse(ctx, 9, 9, 7, 0.8, `${p[4]}bd`, Math.PI / 4);
        }
        ellipse(ctx, 0, 0, 3.5, 3.5, p[4]);
        ctx.restore();
      }
    }
  }

  function fold(ctx, p) {
    for (let i = 0; i < 8; i++) {
      const x = i * 65;
      const light = i % 2 === 0;
      ctx.fillStyle = gradient(ctx, x, 0, x + 65, 70, [[0, p[1]], [0.27, light ? p[3] : p[2]], [0.54, light ? p[4] : p[3]], [1, p[1]]]);
      ctx.fillRect(x, 0, 65, h);
      ctx.fillStyle = `${p[4]}68`;
      ctx.fillRect(x, 0, 1, h);
    }
    for (let i = 0; i < 11; i++) {
      ctx.beginPath();
      ctx.moveTo(-30, 237 + i * 4);
      ctx.bezierCurveTo(108, 247 + i * 3, 194, 40 + i * 3, 321, 81 + i * 3);
      ctx.bezierCurveTo(465, 152 + i * 3, 438, 12 + i * 3, 548, 28 + i * 3);
      ctx.strokeStyle = i % 3 === 0 ? `${p[4]}af` : `${p[0]}62`;
      ctx.lineWidth = i % 3 === 0 ? 1.1 : 0.6;
      ctx.stroke();
    }
  }

  function vinyl(ctx, p) {
    ctx.fillStyle = gradient(ctx, 20, 295, 490, 10, [[0, p[1]], [0.65, p[0]], [1, p[2]]]);
    ctx.fillRect(0, 0, w, h);
    ellipse(ctx, 303, 142, 137, 137, p[0]);
    for (let r = 42; r <= 135; r += 2) {
      ctx.beginPath();
      ctx.arc(303, 142, r, 0, tau);
      ctx.strokeStyle = gradient(ctx, 172, 25, 430, 270, [[0, p[2]], [0.28, p[0]], [0.55, `${p[4]}40`], [0.73, p[0]], [1, p[2]]]);
      ctx.lineWidth = r % 4 ? 0.45 : 0.9;
      ctx.stroke();
    }
    ellipse(ctx, 303, 142, 37, 37, p[3]);
    ellipse(ctx, 303, 142, 28, 28, `${p[4]}55`);
    ellipse(ctx, 303, 142, 4, 4, p[0]);
    ctx.fillStyle = `${p[4]}95`;
    for (let i = 0; i < 14; i++) ctx.fillRect(39 + i * 5, 225, i % 3 ? 1 : 2, 11);
    ctx.fillRect(39, 216, 81, 1);
  }

  function land(ctx, p) {
    ctx.fillStyle = gradient(ctx, 0, 0, 0, h, [[0, p[2]], [0.54, p[3]], [0.75, p[4]], [1, p[3]]]);
    ctx.fillRect(0, 0, w, h);
    ellipse(ctx, 377, 90, 30, 30, p[4]);
    for (let row = 0; row < 6; row++) {
      ctx.beginPath();
      ctx.moveTo(0, 119 + row * 22);
      for (let x = 0; x <= w; x += 5) {
        const y = 141 + row * 27 + Math.sin(x / (63 + row * 10) + row) * (27 - row * 2) + Math.cos(x / 41 + row * 1.4) * (11 - row);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
      ctx.fillStyle = [p[2], p[3], p[2], p[1], p[2], p[0]][row];
      ctx.fill();
      ctx.strokeStyle = `${p[4]}53`;
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
  }

  function view(ctx, p, random) {
    ctx.fillStyle = gradient(ctx, 0, 0, 485, 275, [[0, p[0]], [0.65, p[1]], [1, p[2]]]);
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 20; i++) {
      const x = 16 + random() * 500;
      const y = 35 + random() * 245;
      const r = 10 + random() * 39;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
      glow.addColorStop(0, `${p[4]}60`);
      glow.addColorStop(0.63, `${p[3]}25`);
      glow.addColorStop(1, `${p[3]}00`);
      ellipse(ctx, x, y, r, r, glow);
    }
    ctx.strokeStyle = `${p[4]}7c`;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 60, 0, tau);
    ctx.stroke();
    ctx.strokeRect(w / 2 - 26, h / 2 - 26, 52, 52);
    for (const x of [38, w - 38]) {
      for (const y of [32, h - 32]) {
        ctx.beginPath();
        ctx.moveTo(x, y + (y < 100 ? 15 : -15)); ctx.lineTo(x, y);
        ctx.lineTo(x + (x < 100 ? 23 : -23), y); ctx.stroke();
      }
    }
  }

  function bloom(ctx, p, random) {
    ctx.fillStyle = gradient(ctx, 0, 260, 490, 0, [[0, p[0]], [0.55, p[1]], [1, p[2]]]);
    ctx.fillRect(0, 0, w, h);
    for (let plant = 0; plant < 8; plant++) {
      const x = 37 + plant * 64;
      const y = 39 + random() * 172;
      ctx.beginPath();
      ctx.moveTo(x - 32, h);
      ctx.quadraticCurveTo(x + 24, 207, x, y);
      ctx.strokeStyle = p[3];
      ctx.lineWidth = 1.5;
      ctx.stroke();
      for (let i = 0; i < 5; i++) {
        const angle = i * tau / 5;
        const r = 14 + random() * 7;
        ellipse(ctx, x + Math.cos(angle) * 12, y + Math.sin(angle) * 12, r, 7.5, `${p[4]}a2`, angle);
        ellipse(ctx, x + Math.cos(angle) * 11, y + Math.sin(angle) * 11, r * 0.65, 1.1, `${p[0]}48`, angle);
      }
      ellipse(ctx, x, y, 5, 5, p[4]);
      ellipse(ctx, x + 12, (h + y) / 2, 15, 4, `${p[3]}a0`, -0.7);
    }
  }

  const patterns = { silk, lattice, fold, vinyl, land, view, bloom };

  function artwork(ctx, level) {
    const random = data.random(level.seed * 287);
    patterns[level.pattern](ctx, level.palette, random);
    // 微粒只烘焙一次，刮动时重用底图。
    for (let i = 0; i < 6900; i++) {
      const x = random() * w;
      const y = random() * h;
      ctx.fillStyle = i % 3 ? '#ffffff12' : '#06031331';
      ctx.fillRect(x, y, 0.25 + random() * 1.4, 0.25 + random() * 1.1);
    }
  }

  function makeArt(level) {
    const canvas = document.createElement('canvas');
    canvas.width = w * 2;
    canvas.height = h * 2;
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);
    artwork(ctx, level);
    return canvas;
  }

  function thumbnail(canvas, level) {
    canvas.width = 310;
    canvas.height = 120;
    const ctx = canvas.getContext('2d');
    ctx.scale(310 / w, 310 / w);
    ctx.translate(0, -49);
    artwork(ctx, level);
  }

  function drawCase(ctx, level) {
    const palette = level.palette;
    const metal = level.id === 1 || level.pattern === 'view';
    const guides = {
      lattice: [13, 23, [palette[0], palette[3], palette[0], palette[1], palette[3]]],
      fold: [12, 20, [palette[0], palette[3], palette[1], palette[4], palette[0]]],
      vinyl: [12, 22, ['#14121b', palette[2], '#16141b', palette[1], '#0b0910']],
      land: [11, 17, [palette[4], '#c4ab96', '#77665b', '#efdbc7', '#9d7f67']],
      bloom: [15, 29, [palette[4], palette[2], palette[0], palette[3], palette[1]]],
      silk: [15, 35, [palette[4], palette[2], palette[0], palette[3], palette[1]]]
    };
    const [rim, radius, tones] = metal ? [16, 41, ['#9c8b7f', '#39353b', '#19181f', '#635565', '#322b30']] : guides[level.pattern];
    ctx.save();
    ctx.shadowColor = '#08070bed';
    ctx.shadowBlur = 39;
    ctx.shadowOffsetY = 23;
    rounded(ctx, -rim - 2, -rim - 2, w + rim * 2 + 4, h + rim * 2 + 4, radius + 2);
    ctx.fillStyle = '#0a090c';
    ctx.fill();
    ctx.restore();

    const frame = gradient(ctx, 57, -23, 429, h + 20, [[0, tones[0]], [0.18, tones[1]], [0.49, tones[2]], [0.78, tones[3]], [1, tones[4]]]);
    rounded(ctx, -rim, -rim, w + rim * 2, h + rim * 2, radius);
    ctx.fillStyle = frame;
    ctx.fill();
    ctx.strokeStyle = metal ? '#b7a49455' : `${palette[4]}80`;
    ctx.lineWidth = 0.9;
    ctx.stroke();
    const inset = metal ? 12 : rim - 6;
    rounded(ctx, -inset, -inset, w + inset * 2, h + inset * 2, Math.max(25, radius - 4));
    ctx.fillStyle = metal
      ? gradient(ctx, -10, -10, w, h, [[0, '#29252c'], [0.3, '#111016'], [0.8, '#1e1921'], [1, '#0b090d']])
      : gradient(ctx, -10, -10, w, h, [[0, tones[2]], [0.38, tones[4]], [0.7, tones[1]], [1, tones[2]]]);
    ctx.fill();
    ctx.strokeStyle = metal ? '#0a080d' : '#140c1080';
    ctx.lineWidth = 1.15;
    ctx.stroke();
    if (metal) {
      for (const [x, width] of [[96, 36], [146, 58], [374, 65]]) {
        rounded(ctx, x, -19.5, width, 4.4, 2);
        ctx.fillStyle = '#655b62';
        ctx.fill();
        ctx.strokeStyle = '#140f18';
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
    } else if (level.pattern === 'lattice' || level.pattern === 'fold') {
      for (const y of [-8, h + 8]) {
        ctx.beginPath();
        ctx.moveTo(24, y); ctx.lineTo(w - 24, y);
        ctx.strokeStyle = `${palette[4]}65`;
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
      for (const x of [11, w - 11]) {
        for (const y of [10, h - 10]) ellipse(ctx, x, y, 2, 2, `${palette[4]}a0`);
      }
    }
  }

  function drawGlass(ctx, source, level) {
    rounded(ctx, 0, 0, w, h, data.corner);
    ctx.save();
    ctx.clip();
    ctx.drawImage(source, 0, 0, w, h);
    ctx.fillStyle = gradient(ctx, 80, 0, 308, 291, [[0, '#eff0ff26'], [0.27, '#fff6e209'], [0.48, '#100b1e00'], [1, '#0a081a3b']]);
    ctx.fillRect(0, 0, w, h);
    if (level.id === 1) {
      rounded(ctx, 11, 117, 15, 66, 8);
      ctx.fillStyle = '#130e22';
      ctx.fill();
      ctx.strokeStyle = '#ddc8f146';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ellipse(ctx, 18.5, 167, 3.3, 3.3, '#343350');
      ellipse(ctx, 17.5, 166, 1, 1, '#929ac18a');
    }
    ctx.restore();
  }

  function drawLip(ctx) {
    rounded(ctx, 0.65, 0.65, w - 1.3, h - 1.3, 26);
    ctx.strokeStyle = gradient(ctx, 80, -6, 456, 306, [[0, '#f6d5ffcf'], [0.23, '#d0c3f950'], [0.55, '#fff3e1ba'], [0.82, '#eae2ff2b'], [1, '#f7d0ae86']]);
    ctx.lineWidth = 1.28;
    ctx.stroke();
    rounded(ctx, 3, 3, w - 6, h - 6, 24);
    ctx.strokeStyle = '#e9dff22e';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(28, 1.1); ctx.lineTo(161, 1.1);
    ctx.strokeStyle = gradient(ctx, 28, 0, 161, 0, [[0, '#fff7dd00'], [0.32, '#fff7dddb'], [1, '#fff7dd00']]);
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }

  function bubble(ctx, item) {
    const { x, y, r, squeeze, angle, warmth } = item;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(1 - squeeze * 0.48 - warmth * 0.22, 1 + squeeze * 0.46 - warmth * 0.22);
    const shadow = ctx.createRadialGradient(1, r * 0.28, r * 0.36, 1, r * 0.28, r * 1.48);
    shadow.addColorStop(0, '#09051b80');
    shadow.addColorStop(1, '#09051b00');
    ellipse(ctx, 1, r * 0.26, r * 1.48, r * 1.48, shadow);

    const body = ctx.createRadialGradient(-r * 0.31, -r * 0.37, r * 0.1, 0, 0, r * 1.03);
    body.addColorStop(0, '#fff4e267');
    body.addColorStop(0.46, '#b9c2f330');
    body.addColorStop(0.77, '#4237684d');
    body.addColorStop(1, '#110e2791');
    ellipse(ctx, 0, 0, r, r, body);

    ctx.beginPath();
    ctx.arc(0, 0, r - 0.4, 0, tau);
    ctx.strokeStyle = gradient(ctx, -r, -r, r, r, [[0, '#fff7e4ed'], [0.35, '#d9d6ff9a'], [0.58, '#9583ed47'], [0.82, '#e1adfd88'], [1, '#ffd5afc9']]);
    ctx.lineWidth = r > 13 ? 1.15 : 0.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.79, 3.63, 4.98);
    ctx.lineCap = 'round';
    ctx.strokeStyle = gradient(ctx, -r, -r / 2, r / 2, -r, [[0, '#fffce33a'], [0.38, '#fff9e8ef'], [1, '#fff9e800']]);
    ctx.lineWidth = Math.max(0.8, r * 0.11);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.80, 0.35, 1.24);
    ctx.strokeStyle = '#ffcbb0ab';
    ctx.lineWidth = Math.max(0.6, r * 0.052);
    ctx.stroke();
    ellipse(ctx, -r * 0.48, -r * 0.49, r * 0.13, r * 0.078, '#fff9e9c0', -0.7);
    ctx.restore();
  }

  function drawTool(ctx, tool, reduced) {
    ctx.save();
    ctx.translate(tool.x, tool.y);
    if (tool.mode === 'heat') {
      const heat = ctx.createRadialGradient(0, 0, 2, 0, 0, 40);
      heat.addColorStop(0, '#ffcc8142');
      heat.addColorStop(1, '#ffcc8100');
      ellipse(ctx, 0, 0, 40, 40, heat);
      ctx.strokeStyle = '#ffd197ca';
      ctx.setLineDash([3, 5]);
      ctx.beginPath(); ctx.arc(0, 0, 37, 0, tau); ctx.stroke();
      ctx.restore();
      return;
    }
    ctx.rotate(tool.angle);
    const span = data.tools[tool.mode].span;
    ctx.shadowColor = '#0b090fc9';
    ctx.shadowBlur = reduced ? 0 : 12;
    ctx.shadowOffsetY = 5;
    rounded(ctx, -27, -span, 36, span * 2, 8);
    ctx.fillStyle = gradient(ctx, -27, 0, 9, 0, [[0, '#575b41'], [0.36, '#a9ad7a'], [0.82, '#d3da9c'], [1, '#edf0bd']]);
    ctx.fill();
    ctx.shadowBlur = 0;
    rounded(ctx, -23, -span + 5, 23, span * 2 - 10, 5);
    ctx.fillStyle = '#36392c'; ctx.fill();
    ctx.strokeStyle = '#d3db9ccb';
    ctx.beginPath(); ctx.moveTo(8, -span + 5); ctx.lineTo(8, span - 5); ctx.stroke();
    ctx.strokeStyle = '#c8cda35e';
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath(); ctx.moveTo(-17, i * 4 - 10); ctx.lineTo(-6, i * 4 + 10); ctx.stroke();
    }
    ctx.restore();
  }

  function create(canvas) {
    const ctx = canvas.getContext('2d');
    const mask = document.createElement('canvas');
    const maskContext = mask.getContext('2d');
    let maskPixels;
    let source;
    let level;
    let camera;
    let previousCells = -1;
    let previousState;

    function setLevel(next) {
      level = next;
      source = makeArt(level);
      previousCells = -1;
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.max(1, Math.round(rect.width * ratio));
      canvas.height = Math.max(1, Math.round(rect.height * ratio));
      const scale = Math.min((rect.width - (rect.width < 490 ? 56 : 136)) / w, (rect.height - 132) / h, 1.24);
      camera = { ratio, scale, x: (rect.width - w * scale) / 2, y: (rect.height - h * scale) / 2, width: rect.width, height: rect.height };
    }

    function point(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      return { x: (clientX - rect.left - camera.x) / camera.scale, y: (clientY - rect.top - camera.y) / camera.scale };
    }

    function fog(state) {
      if (previousState !== state || previousCells !== state.flatCells) {
        if (!maskPixels) {
          mask.width = state.columns;
          mask.height = state.rows;
          maskPixels = maskContext.createImageData(mask.width, mask.height);
        }
        for (let i = 0; i < state.film.length; i++) {
          const offset = i * 4;
          maskPixels.data[offset] = 215;
          maskPixels.data[offset + 1] = 212;
          maskPixels.data[offset + 2] = 225;
          maskPixels.data[offset + 3] = state.film[i] ? 0 : 42 + (i * 13 % 11);
        }
        maskContext.putImageData(maskPixels, 0, 0);
        previousCells = state.flatCells;
        previousState = state;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(mask, 0, 0, w, h);
    }

    function draw(state, effect) {
      const { ratio, scale, x, y, width, height } = camera;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      drawCase(ctx, level);
      drawGlass(ctx, source, level);
      rounded(ctx, 0, 0, w, h, data.corner);
      ctx.save();
      ctx.clip();
      if (!state.complete) fog(state);
      const trail = effect.trail;
      if (trail && !effect.reduced) {
        const opacity = Math.max(0, 1 - trail.age / 0.34);
        ctx.save();
        ctx.translate(trail.x, trail.y);
        ctx.rotate(trail.angle + 0.32);
        ctx.globalAlpha = opacity * 0.51;
        ctx.fillStyle = gradient(ctx, -52, 0, 9, 0, [[0, '#fff4d600'], [0.58, '#f5e7ff1c'], [0.86, '#fff4e79c'], [1, '#ffffff00']]);
        ctx.fillRect(-52, -trail.span, 61, trail.span * 2);
        ctx.restore();
      }
      if (effect.shine > 0 && !effect.reduced) {
        ctx.save();
        ctx.translate((1 - effect.shine) * 780 - 110, 0);
        ctx.rotate(0.34);
        ctx.fillStyle = gradient(ctx, -90, 0, 85, 0, [[0, '#ffffff00'], [0.46, '#fff9db31'], [0.60, '#fff9e7a0'], [1, '#ffffff00']]);
        ctx.fillRect(-90, -170, 175, 580);
        ctx.restore();
      }
      state.bubbles.forEach(item => bubble(ctx, item));
      ctx.restore();
      drawLip(ctx);
      for (const spark of effect.sparks) {
        const progress = effect.reduced ? 0 : 1 - spark.life / 0.46;
        const r = spark.r * (0.75 + progress * 1.25);
        ctx.globalAlpha = spark.life / 0.46;
        ctx.beginPath(); ctx.arc(spark.x, spark.y, r, 0, tau);
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = spark.type === 'heat' ? '#ffca8a' : '#fff0cf';
        ctx.stroke();
        if (!effect.reduced) {
          for (let i = 0; i < 6; i++) {
            const angle = i * tau / 6 + spark.x;
            ellipse(ctx, spark.x + Math.cos(angle) * (r + 10 * progress), spark.y + Math.sin(angle) * (r + 10 * progress), 1.4, 1.4, '#ffe5b7');
          }
        }
      }
      ctx.globalAlpha = 1;
      if (effect.tool) drawTool(ctx, effect.tool, effect.reduced);
      ctx.restore();
    }

    function exportWork() {
      const picture = document.createElement('canvas');
      picture.width = 1120;
      picture.height = 680;
      const paint = picture.getContext('2d');
      paint.scale(2, 2);
      paint.fillStyle = '#1c191e';
      paint.fillRect(0, 0, 560, 340);
      paint.translate(20, 20);
      drawCase(paint, level);
      drawGlass(paint, source, level);
      drawLip(paint);
      return picture.toDataURL('image/png');
    }

    return { setLevel, resize, point, draw, exportWork };
  }

  return { create, thumbnail };
});
