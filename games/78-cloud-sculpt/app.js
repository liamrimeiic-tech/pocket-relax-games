(function () {
  'use strict';

  const { levels, free } = window.CloudSculptLevels;
  const { WIDTH, HEIGHT, create, outline, flight } = window.CloudSculptEngine;
  const SAVE_KEY = 'cloud-sculpt-save-v1';
  const $ = (id) => document.getElementById(id);
  const canvas = $('sky');
  const ctx = canvas.getContext('2d');
  const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const levelIds = new Set(levels.map((picture) => picture.id));
  const models = new Map();
  const paths = new Map(levels.map((picture) => [picture.id, makePath(outline(picture.target, 5))]));
  const skyCache = new Map();
  const toolNotes = {
    sculpt: '按住云团，拖向点线里的空缺。',
    wind: '在云边轻扫或按住，让云团往外散开。',
    add: '轻点天空，放下一朵小云。',
    remove: '轻点想收起的云团。'
  };
  let save = readSave();
  let reduced = save.reduced ?? systemMotion.matches;
  const audio = window.CloudSculptAudio.create(save.muted);
  let level;
  let game;
  let lastPicture = save.last;
  let sky;
  let freeSky = free.sky;
  let tool = 'sculpt';
  let hint = false;
  let pointer = null;
  let cursor = null;
  let inset = 0;
  let viewWidth = WIDTH;
  let canvasWidth = 0;
  let grip = null;
  let rings = [];
  let cloudCache = null;
  let shownScore = -1;
  let redraw = true;
  let frameTime = 0;
  let renderedAt = -100;

  function readSave() {
    let data;
    try { data = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { data = null; }
    return {
      completed: new Set(Array.isArray(data?.completed) ? data.completed.filter((id) => levelIds.has(id)) : []),
      muted: data?.muted === true,
      reduced: typeof data?.reduced === 'boolean' ? data.reduced : null,
      last: levelIds.has(data?.last) ? data.last : levels[0].id
    };
  }

  function writeSave() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify({ ...save, completed: levels.filter((item) => save.completed.has(item.id)).map((item) => item.id) })); } catch { /* 本地存储不可用时，仍保留本次游玩的进度。 */ }
  }

  function pressed(button, enabled) {
    button.setAttribute('aria-pressed', String(enabled));
  }

  function makePath(contours) {
    const path = new Path2D();
    for (const ring of contours) {
      path.moveTo(...ring[0]);
      for (let i = 1; i < ring.length; i += 1) path.lineTo(...ring[i]);
      path.closePath();
    }
    return path;
  }

  function swatch(context, palette, width, height) {
    const gradient = context.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, palette.top);
    gradient.addColorStop(0.58, palette.middle);
    gradient.addColorStop(1, palette.bottom);
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
  }

  function thumbnail(context, picture) {
    const width = context.canvas.width;
    const height = context.canvas.height;
    swatch(context, picture.sky, width, height);
    context.save();
    context.globalAlpha = 0.6;
    context.fillStyle = picture.sky.sun;
    context.beginPath();
    context.arc(width * 0.18, height * 0.28, height * 0.095, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 0.69;
    context.fillStyle = picture.sky.far;
    context.beginPath();
    context.moveTo(0, height * 0.88);
    context.bezierCurveTo(width * 0.16, height * 0.73, width * 0.26, height * 0.96, width * 0.49, height * 0.91);
    context.quadraticCurveTo(width * 0.77, height * 0.77, width, height * 0.86);
    context.lineTo(width, height);
    context.lineTo(0, height);
    context.fill();
    context.globalAlpha = 1;
    const scale = height / 345;
    context.translate(width * 0.52 - 320 * scale, height * 0.50 - 220 * scale);
    context.scale(scale, scale);
    context.fillStyle = '#fff9e9';
    context.shadowColor = '#25385540';
    context.shadowOffsetY = 2;
    context.shadowBlur = 6;
    context.fill(paths.get(picture.id), 'evenodd');
    context.restore();
  }

  function pictureButton(picture) {
    const button = document.createElement('button');
    button.className = 'picture';
    button.type = 'button';
    button.dataset.picture = picture.id;
    const mini = document.createElement('canvas');
    mini.width = 240;
    mini.height = 124;
    mini.setAttribute('aria-hidden', 'true');
    thumbnail(mini.getContext('2d'), picture);
    const name = document.createElement('span');
    name.textContent = picture.name;
    const collected = document.createElement('span');
    collected.className = 'collected';
    collected.textContent = '✓';
    collected.setAttribute('aria-hidden', 'true');
    button.append(mini, name, collected);
    return button;
  }

  function updateAlbum() {
    $('collection-count').textContent = '已收集 ' + save.completed.size + ' / ' + levels.length;
    const index = levels.findIndex((item) => item.id === lastPicture);
    const start = Math.max(0, Math.min(levels.length - 6, index - 2));
    const shelf = $('shelf');
    const shelfId = levels[start].id;
    if (shelf.dataset.start !== shelfId) {
      shelf.replaceChildren(...levels.slice(start, start + 6).map(pictureButton));
      shelf.dataset.start = shelfId;
    }
    for (const button of document.querySelectorAll('[data-picture]')) {
      const completed = save.completed.has(button.dataset.picture);
      pressed(button, button.dataset.picture === level.id);
      button.querySelector('.collected').hidden = !completed;
      const name = button.querySelector('span').textContent;
      button.setAttribute('aria-label', completed ? name + '，已收集' : name);
    }
  }

  function updateControls() {
    const isFree = level === free;
    const isSculpt = game.stage === 'sculpt';
    $('match-panel').hidden = isFree;
    $('free-skies').hidden = !isFree;
    $('size-control').hidden = tool !== 'add' || !isSculpt;
    $('hint').hidden = isFree;
    $('hint').disabled = !isSculpt;
    pressed($('hint'), hint);
    pressed($('free'), isFree);
    $('undo').disabled = game.undoCount === 0;
    canvas.dataset.tool = tool;
    for (const button of document.querySelectorAll('[data-tool]')) {
      pressed(button, button.dataset.tool === tool);
      button.disabled = !isSculpt;
    }
    for (const button of $('sky-options').children) pressed(button, free.skies[Number(button.dataset.sky)] === freeSky);
    if (game.stage === 'bloom') $('gesture-note').textContent = reduced ? '云画成形了。' : '云朵正跟着晚风飘向远山。';
    else if (game.stage === 'complete') $('gesture-note').textContent = '这幅云画已经收进画册。';
    else if (game.metrics?.passes) $('gesture-note').textContent = pointer === null ? '轮廓已吻合，等云朵定形。' : '轮廓已吻合，松手试试。';
    else if (tool === 'sculpt' && hint) $('gesture-note').textContent = '把描边的云团拖到发光圆点。';
    else if (tool === 'sculpt' && isFree) $('gesture-note').textContent = '按住云团，捏出自己喜欢的形状。';
    else $('gesture-note').textContent = toolNotes[tool];
    $('result').hidden = game.stage !== 'complete';
    if (game.stage === 'complete') {
      $('result-name').textContent = level.name;
      $('next').firstChild.nodeValue = level === levels[levels.length - 1] ? '打开云画册 ' : '下一幅 ';
    }
  }

  function updateScore() {
    const metrics = game.metrics;
    if (!metrics) return;
    if ($('match-panel').classList.contains('ready') !== metrics.passes) {
      $('match-panel').classList.toggle('ready', metrics.passes);
      updateControls();
    }
    if (metrics.percent === shownScore) return;
    shownScore = metrics.percent;
    const percent = shownScore + '%';
    $('score').textContent = percent;
    $('progress-fill').style.width = percent;
    $('progress').setAttribute('aria-valuenow', String(shownScore));
  }

  function select(picture, scroll = false) {
    finishPointer();
    level = picture;
    if (!models.has(level.id)) models.set(level.id, create(level));
    game = models.get(level.id);
    sky = level === free ? freeSky : level.sky;
    if (level !== free) {
      lastPicture = level.id;
      save.last = level.id;
      writeSave();
      thumbnail($('preview').getContext('2d'), level);
    }
    tool = 'sculpt';
    hint = false;
    rings = [];
    cloudCache = null;
    shownScore = -1;
    $('picture-index').textContent = level === free ? '自由模式' : '第 ' + level.id.slice(-2) + ' 幅';
    $('picture-name').textContent = level.name;
    $('picture-note').textContent = level.note;
    $('sky-name').textContent = sky.name;
    updateAlbum();
    updateControls();
    updateScore();
    resize();
    redraw = true;
    if (scroll) $('scene').scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }

  function preferences() {
    pressed($('sound'), save.muted);
    pressed($('motion'), reduced);
    document.documentElement.dataset.reduced = String(reduced);
    drawIcon($('sound').querySelector('canvas'), save.muted ? 'mute' : 'sound');
    redraw = true;
  }

  function resize() {
    const widthCSS = canvas.clientWidth;
    if (pointer !== null && widthCSS !== canvasWidth) finishPointer();
    canvasWidth = widthCSS;
    // 竖屏裁掉两侧空天。横屏曾放在边缘的云、撤回的云都要完整可见。
    inset = widthCSS < 580 ? 65 : 0;
    for (const ball of game.balls) {
      const rim = ball.r * ball.stretch + 4;
      inset = Math.max(0, Math.min(inset, Math.floor(Math.min(ball.x, WIDTH - ball.x) - rim)));
    }
    viewWidth = WIDTH - 2 * inset;
    $('scene').style.setProperty('--view-width', String(viewWidth));
    const bounds = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(bounds.width * ratio));
    const height = Math.max(1, Math.round(bounds.height * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      redraw = true;
    }
  }

  function makeLayer() {
    const layer = document.createElement('canvas');
    layer.width = WIDTH * 2;
    layer.height = HEIGHT * 2;
    const context = layer.getContext('2d');
    context.scale(2, 2);
    return context;
  }

  function random(seed) {
    const fraction = Math.sin(seed * 37.37 + 17.13) * 47453.421;
    return fraction - Math.floor(fraction);
  }

  function ridge(context, color, start, curves) {
    context.beginPath();
    context.moveTo(0, start);
    for (const curve of curves) context.bezierCurveTo(...curve);
    context.lineTo(WIDTH, HEIGHT);
    context.lineTo(0, HEIGHT);
    context.closePath();
    context.fillStyle = color;
    context.fill();
  }

  function ribbon(context, color, x, y, scale) {
    context.save();
    context.translate(x, y);
    context.scale(scale, scale);
    const gradient = context.createLinearGradient(0, -11, 0, 9);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, color + '00');
    context.fillStyle = gradient;
    context.beginPath();
    context.moveTo(0, 8);
    context.bezierCurveTo(20, 0, 30, 6, 42, -2);
    context.bezierCurveTo(54, -11, 64, -5, 77, -4);
    context.bezierCurveTo(88, -16, 107, 0, 129, -1);
    context.quadraticCurveTo(152, 1, 172, 8);
    context.closePath();
    context.fill();
    context.restore();
  }

  function scenery(palette) {
    if (skyCache.has(palette)) return skyCache.get(palette);
    const back = makeLayer();
    const front = makeLayer();
    swatch(back, palette, WIDTH, HEIGHT);
    const glow = back.createRadialGradient(511, 103, 8, 511, 103, 150);
    glow.addColorStop(0, palette.sun + 'a0');
    glow.addColorStop(0.29, palette.sun + '36');
    glow.addColorStop(1, palette.sun + '00');
    back.fillStyle = glow;
    back.fillRect(340, 0, 300, 265);
    back.fillStyle = palette.sun;
    back.globalAlpha = 0.91;
    back.beginPath();
    back.arc(511, 103, palette.stars ? 18 : 25, 0, Math.PI * 2);
    back.fill();
    if (palette.stars) {
      for (let i = 0; i < 62; i += 1) {
        const x = 12 + random(i) * 619;
        const y = 15 + random(i + 81) * 253;
        if (Math.hypot(x - 511, y - 103) < 30) continue;
        back.globalAlpha = 0.25 + random(i + 409) * 0.58;
        back.beginPath();
        back.arc(x, y, 0.46 + random(i + 40) * 0.9, 0, Math.PI * 2);
        back.fill();
      }
    }
    // 一缕透光的薄云和山谷间的逆光。
    back.globalAlpha = 0.48;
    ribbon(back, palette.mist, 476, 122, 0.58);
    back.globalAlpha = 0.34;
    ribbon(back, palette.mist, 27, 137, 0.75);
    ribbon(back, palette.mist, 463, 155, 0.91);
    ribbon(back, palette.mist, 1, 285, 1.12);
    ribbon(back, palette.mist, 477, 305, 0.96);
    back.globalAlpha = 0.32;
    ridge(back, palette.far, 356, [[33,352,48,339,70,330],[92,315,106,329,130,336],[162,329,175,348,203,355],[260,367,297,342,342,359],[392,360,423,325,459,326],[492,314,507,336,538,323],[581,309,609,322,640,307]]);
    back.globalAlpha = 0.67;
    ridge(back, palette.far, 381, [[36,376,57,359,88,346],[103,336,116,347,142,352],[165,343,177,357,222,373],[265,390,302,373,352,380],[378,387,412,365,437,351],[471,342,483,359,508,351],[546,327,567,341,592,331],[613,328,626,323,640,323]]);
    back.globalAlpha = 1;
    const haze = back.createLinearGradient(0, 353, 0, 420);
    haze.addColorStop(0, palette.bottom + '00');
    haze.addColorStop(0.63, palette.bottom + 'a0');
    haze.addColorStop(1, palette.bottom + '00');
    back.fillStyle = haze;
    back.fillRect(0, 353, WIDTH, 67);

    const valley = back.createRadialGradient(419, 365, 0, 419, 365, 161);
    valley.addColorStop(0, palette.sun + '96');
    valley.addColorStop(1, palette.sun + '00');
    back.fillStyle = valley;
    back.fillRect(250, 200, 330, 260);
    back.globalAlpha = 0.46;
    ribbon(back, palette.mist, 136, 365, 1.12);
    ribbon(back, palette.mist, 373, 352, 0.83);
    front.globalAlpha = 0.84;
    ridge(front, palette.near, 409, [[51,397,69,388,102,388],[144,375,165,399,200,404],[227,409,275,422,333,405],[397,386,418,410,461,391],[500,368,534,381,562,361],[590,346,617,355,640,347]]);
    front.globalAlpha = 1;
    const hill = front.createLinearGradient(0, 394, 0, HEIGHT);
    hill.addColorStop(0, palette.near);
    hill.addColorStop(1, palette.hill);
    ridge(front, hill, 428, [[27,420,60,428,99,416],[118,413,122,409,145,411],[191,418,217,421,241,430],[272,439,306,438,341,440],[389,441,430,421,457,426],[522,434,542,397,595,405],[622,408,629,395,640,391]]);
    // 前景只用细短的草茎与花点，让视线仍然停在云团上。
    for (let i = 0; i < 125; i += 1) {
      const x = random(i + 920) * WIDTH;
      const y = 443 + random(i + 510) * 20;
      const length = 3 + random(i + 860) * 17;
      const bend = (random(i + 720) - 0.35) * 12;
      front.globalAlpha = 0.14 + random(i + 640) * 0.2;
      front.strokeStyle = palette.ink;
      front.lineWidth = 0.62;
      front.beginPath();
      front.moveTo(x, y);
      front.quadraticCurveTo(x, y - length * 0.62, x + bend, y - length);
      front.stroke();
      if (i % 5 === 0) {
        front.globalAlpha = 0.47;
        front.fillStyle = palette.sun;
        front.beginPath();
        front.ellipse(x + bend, y - length, 1.1, 2, -0.44, 0, Math.PI * 2);
        front.fill();
      }
    }
    const layers = { back: back.canvas, front: front.canvas };
    skyCache.set(palette, layers);
    return layers;
  }

  function drawTarget(under) {
    if (level === free || game.stage !== 'sculpt') return;
    const path = paths.get(level.id);
    const { passes, edge } = game.metrics;
    ctx.save();
    ctx.lineCap = 'round';
    if (under) {
      ctx.fillStyle = sky.ink + '19';
      ctx.fill(path, 'evenodd');
      ctx.shadowBlur = 4;
      ctx.shadowColor = sky.ink;
      ctx.strokeStyle = '#fffdf4';
      ctx.lineWidth = 2.6;
    } else {
      // 只点亮被云朵覆盖的部分，全部吻合时连成一圈金边。
      if (!passes) ctx.clip(cloudGeometry().path, 'evenodd');
      ctx.shadowBlur = passes ? 13 : 6;
      ctx.shadowColor = '#ffbd59';
      ctx.strokeStyle = passes ? '#ffde8f' : 'rgba(255,225,151,' + (0.15 + 0.65 * edge) + ')';
      ctx.lineWidth = passes ? 4 : 3;
      ctx.stroke(path);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = passes ? '#fffde8' : '#446281bb';
      ctx.lineWidth = passes ? 2.3 : 1.8;
    }
    ctx.setLineDash([2, 6]);
    ctx.stroke(path);
    ctx.restore();
  }

  function cloudGeometry() {
    const balls = game.balls.map((ball) => {
      if (reduced) return ball;
      const squash = ball.squash;
      return { ...ball, x: ball.vx, y: ball.vy, r: ball.r * (1 - squash * 0.47), stretch: ball.stretch * (1 + squash), angle: ball.stretch < 1.1 && squash ? ball.direction : ball.angle };
    });
    const key = balls.map((ball) => [ball.x, ball.y, ball.r, ball.stretch, ball.angle].map((value) => Math.round(value * 20)).join(',')).join('|');
    if (cloudCache?.key === key) return cloudCache;
    cloudCache = { key, balls, path: makePath(outline(balls, 4)) };
    return cloudCache;
  }

  function drawCloud(animation) {
    if (!game.balls.length || game.stage === 'complete') return;
    const { path, balls } = cloudGeometry();
    const top = Math.min(...balls.map((ball) => ball.y - ball.r * ball.stretch));
    const bottom = Math.max(...balls.map((ball) => ball.y + ball.r * ball.stretch));
    ctx.save();
    if (animation) {
      ctx.globalAlpha = animation.alpha;
      ctx.translate(320 + animation.x, 226 + animation.y);
      ctx.scale(animation.scale, animation.scale);
      ctx.translate(-320, -226);
    }
    const shade = ctx.createLinearGradient(0, top, 0, bottom);
    shade.addColorStop(0, '#fff9e9');
    shade.addColorStop(0.5, sky.stars ? '#ebe4f4' : '#e8edf8');
    shade.addColorStop(1, sky.stars ? '#a8a2d4' : '#a6bcdf');
    ctx.fillStyle = shade;
    ctx.shadowColor = animation ? '#fff3cdbb' : '#314e775c';
    ctx.shadowBlur = animation ? 22 : 12;
    ctx.shadowOffsetY = animation ? 0 : 5;
    ctx.fill(path, 'evenodd');
    ctx.shadowColor = 'transparent';
    ctx.save();
    ctx.clip(path, 'evenodd');
    // 每团云都从朝阳的一侧透光，沿长轴展开光斑，合并处共用一层底色。
    for (const { x, y, r, angle, stretch } of balls) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(stretch, 1);
      ctx.rotate(-angle);
      const light = ctx.createRadialGradient(r * 0.3, -r * 0.5, 0, r * 0.12, -r * 0.33, r * 1.4);
      light.addColorStop(0, '#ffffff');
      light.addColorStop(0.39, '#fffefaf7');
      light.addColorStop(0.62, '#fff8edbd');
      light.addColorStop(0.82, sky.stars ? '#cbc4ed91' : '#c2d3f499');
      light.addColorStop(1, '#acbfe000');
      ctx.fillStyle = light;
      ctx.fillRect(-2 * r, -2 * r, 4 * r, 4 * r);
      ctx.restore();
    }
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#6f8ec01a';
    ctx.stroke(path);
    ctx.restore();
    const rim = ctx.createLinearGradient(285, top, 220, bottom);
    rim.addColorStop(0, '#fffdf2');
    rim.addColorStop(1, '#fff4e697');
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = rim;
    ctx.stroke(path);
    if (animation) drawFace(balls, reduced ? 1 : game.bloom);
    ctx.restore();
  }

  function drawFace(balls, phase) {
    const head = balls.reduce((largest, ball) => ball.r > largest.r ? ball : largest);
    ctx.save();
    ctx.translate(head.x, head.y + head.r * 0.11);
    ctx.strokeStyle = '#76627f';
    ctx.fillStyle = '#76627f';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    for (const x of [-10, 10]) {
      ctx.beginPath();
      if (x < 0 && phase < 0.30) {
        ctx.arc(x, 2, 3, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      } else {
        ctx.ellipse(x, 0, 1.6, 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.beginPath();
    ctx.moveTo(-4, 5);
    ctx.quadraticCurveTo(0, 11, 4, 5);
    ctx.stroke();
    ctx.fillStyle = '#f5a3a673';
    for (const x of [-15, 15]) {
      ctx.beginPath();
      ctx.ellipse(x, 5, 4, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function bird(x, y, size, flap) {
    ctx.beginPath();
    ctx.moveTo(x - size, y - size * flap);
    ctx.quadraticCurveTo(x - size * 0.43, y - size * (flap + 0.16), x, y);
    ctx.quadraticCurveTo(x + size * 0.43, y - size * (flap + 0.16), x + size, y - size * flap);
    ctx.stroke();
  }

  function drawBirds(time, animation) {
    if (reduced) return;
    ctx.save();
    ctx.strokeStyle = sky.ink;
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    const position = (time * 11 + 87) % 790 - 65;
    ctx.globalAlpha = 0.29;
    for (let i = 0; i < 3; i += 1) bird(position - i * 15, 330 + i * 4 + Math.sin(position / 76) * 4, 4.2 - i * 0.56, 0.35 + Math.sin(time * 6 + i) * 0.28);
    if (animation) {
      ctx.globalAlpha = animation.alpha * 0.78;
      bird(355 + animation.x * 0.75 + 70 * game.bloom, 160 + animation.y * 0.23, 9, 0.32 + Math.sin(time * 15) * 0.48);
      bird(376 + animation.x * 0.75 + 70 * game.bloom, 151 + animation.y * 0.23, 6, 0.29 + Math.sin(time * 15 + 1.3) * 0.45);
    }
    ctx.restore();
  }

  function drawDrift(animation) {
    const p = game.bloom;
    ctx.save();
    ctx.globalAlpha = Math.sin(Math.PI * p) * 0.54;
    ribbon(ctx, sky.mist, 155 + p * 75, 389, 1.32);
    ribbon(ctx, sky.sun, 345 - p * 44, 371, 0.94);
    ctx.fillStyle = sky.sun;
    for (let i = 0; i < 13; i += 1) {
      const t = (p * 1.9 + random(i)) % 1;
      const x = 320 + animation.x - (40 + 100 * t) * animation.scale;
      const y = 226 + animation.y + (random(i + 50) - 0.5) * 155 * animation.scale - 50 * t;
      const r = Math.sin(t * Math.PI) * (1.5 + 3 * random(i + 15));
      ctx.globalAlpha = animation.alpha * Math.min(p * 6, 1) * 0.88;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 0.36, r, 0, 0, Math.PI * 2);
      ctx.ellipse(x, y, r * 0.87, r * 0.31, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawHint() {
    if (!hint || tool !== 'sculpt' || game.stage !== 'sculpt') return;
    const candidates = game.balls.filter((ball) => level.target[ball.id]);
    const ball = candidates.find((item) => item.id === game.selected) || candidates.find((item) => Math.hypot(item.x - level.target[item.id].x, item.y - level.target[item.id].y) > 8);
    ctx.save();
    for (const target of level.target) {
      ctx.beginPath();
      ctx.fillStyle = '#52697f7a';
      ctx.arc(target.x, target.y, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    if (ball) {
      const target = level.target[ball.id];
      ctx.strokeStyle = '#365d78b9';
      ctx.lineWidth = 1.7;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.moveTo(ball.x, ball.y);
      ctx.lineTo(target.x, target.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, Math.max(11, Math.min(18, ball.r * 0.66)), 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.fillStyle = '#fff6c2';
      ctx.arc(target.x, target.y, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTouch(time) {
    const held = grip?.ball;
    if (held || (reduced && cursor && tool === 'wind')) {
      const center = held || cursor;
      const goal = level.target?.[held?.id];
      const near = goal && Math.hypot(goal.x - center.x, goal.y - center.y) <= Math.max(8, grip.snap);
      ctx.save();
      ctx.beginPath();
      ctx.arc(center.x, center.y, held ? Math.max(held.r * held.stretch + 6, grip.hitRadius) : 76, 0, Math.PI * 2);
      ctx.lineWidth = near ? 3 : 1.8;
      ctx.strokeStyle = near ? '#ffda86' : '#ffffffc9';
      ctx.shadowBlur = near ? 12 : 4;
      ctx.shadowColor = near ? '#ffb03e' : sky.ink;
      ctx.stroke();
      ctx.restore();
    }
    if (reduced) return;
    ctx.save();
    for (const ring of rings) {
      const phase = (time - ring.time) / 0.46;
      if (phase < 0 || phase > 1) continue;
      ctx.globalAlpha = (1 - phase) * 0.65;
      ctx.strokeStyle = '#fffce9';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, 9 + phase * 42, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (pointer !== null && tool === 'wind' && cursor) {
      ctx.strokeStyle = '#fffcf1';
      ctx.lineWidth = 1.7;
      ctx.lineCap = 'round';
      for (let i = 0; i < 6; i += 1) {
        const phase = (time * 2.2 + i / 6) % 1;
        const angle = i * 1.09 + time * 0.40;
        ctx.globalAlpha = Math.sin(Math.PI * phase) * 0.73;
        ctx.beginPath();
        ctx.arc(cursor.x, cursor.y, 22 + phase * 56, angle, angle + 0.25);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function draw(time) {
    const scale = canvas.width / viewWidth;
    ctx.setTransform(scale, 0, 0, canvas.height / HEIGHT, -inset * scale, 0);
    const layers = scenery(sky);
    ctx.drawImage(layers.back, 0, 0, WIDTH, HEIGHT);
    const animation = game.stage === 'bloom' ? (reduced ? { x: 0, y: 0, scale: 1, alpha: 1 - game.bloom * 0.70 } : flight(game.bloom)) : null;
    if (animation) animation.x *= viewWidth / WIDTH;
    drawBirds(time, animation);
    if (!animation) ctx.drawImage(layers.front, 0, 0, WIDTH, HEIGHT);
    if (animation && !reduced) drawDrift(animation);
    drawTarget(true);
    drawCloud(animation);
    if (animation) ctx.drawImage(layers.front, 0, 0, WIDTH, HEIGHT);
    drawTarget(false);
    drawHint();
    drawTouch(time);
  }

  function drawIcon(canvasIcon, icon) {
    const context = canvasIcon.getContext('2d');
    context.setTransform(canvasIcon.width / 24, 0, 0, canvasIcon.height / 24, 0, 0);
    context.clearRect(0, 0, 24, 24);
    context.strokeStyle = '#375a79';
    context.lineWidth = icon === 'cloud' ? 1.7 : 1.65;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    const line = (...points) => {
      context.moveTo(...points[0]);
      for (const point of points.slice(1)) context.lineTo(...point);
    };
    context.beginPath();
    if (['cloud', 'add', 'remove'].includes(icon)) {
      context.moveTo(6, 17.5);
      context.bezierCurveTo(0.5, 17.5, 1.4, 10.2, 6.5, 10.3);
      context.bezierCurveTo(6.7, 4, 15.4, 2, 17.2, 9.0);
      context.bezierCurveTo(22.9, 8.3, 24.0, 16.9, 18.1, 17.5);
      if (icon === 'cloud') context.lineTo(6, 17.5);
      else {
        context.lineTo(16.5, 17.5);
        line([6,17.5],[7.5,17.5]);
        line([9.5,17.5],[14.5,17.5]);
        if (icon === 'add') line([12,15],[12,20]);
      }
    } else if (icon === 'wind') {
      context.moveTo(3, 8);
      context.lineTo(15, 8);
      context.bezierCurveTo(20, 8, 19.5, 2.4, 16.4, 3.5);
      context.moveTo(2, 12);
      context.lineTo(19, 12);
      context.bezierCurveTo(23, 12, 23, 16.7, 19.7, 16.8);
      context.moveTo(6, 16);
      context.lineTo(12, 16);
      context.bezierCurveTo(16, 16, 16, 21, 12.6, 20.5);
    } else if (icon === 'gather') {
      line([2,12],[8,12],[5,9]); line([8,12],[5,15]);
      line([22,12],[16,12],[19,9]); line([16,12],[19,15]);
      context.moveTo(12, 8); context.lineTo(12, 6);
      context.moveTo(12, 18); context.lineTo(12, 16);
    } else if (icon === 'undo' || icon === 'reset') {
      if (icon === 'undo') {
        line([8,5],[3.5,9],[8,13]);
        context.moveTo(4, 9); context.lineTo(13, 9); context.bezierCurveTo(21, 9, 21, 18, 13, 18);
      } else {
        line([3,7],[3,11],[7,11]);
        context.moveTo(3, 11); context.bezierCurveTo(4, 3, 16, 2, 19, 9); context.bezierCurveTo(23, 17, 12, 23, 7, 17);
      }
    } else if (icon === 'motion') {
      context.moveTo(2.5, 13.5); context.bezierCurveTo(7, 6, 12, 18, 21.5, 10);
      context.moveTo(7, 18); context.bezierCurveTo(12, 16, 16, 21, 20, 16);
    } else if (icon === 'sound' || icon === 'mute') {
      line([3,9],[7,9],[11.5,5.5],[11.5,18.5],[7,15],[3,15],[3,9]);
      if (icon === 'sound') {
        context.moveTo(15, 8.5); context.quadraticCurveTo(18.5, 12, 15, 15.5);
        context.moveTo(18, 5); context.quadraticCurveTo(24, 12, 18, 19);
      } else {
        line([16,10],[21,15]); line([21,10],[16,15]);
      }
    } else if (icon === 'hand') {
      context.moveTo(6, 15); context.lineTo(4, 12); context.quadraticCurveTo(4, 10.5, 6, 11.5);
      context.lineTo(9, 14); context.lineTo(9, 5); context.quadraticCurveTo(10.3, 3, 12, 5);
      context.lineTo(12, 10); context.quadraticCurveTo(19, 8, 19, 13.5); context.lineTo(17, 20);
      context.lineTo(9, 20); context.closePath();
    }
    context.stroke();
  }

  function point(event) {
    const { rect } = grip;
    return { x: inset + (event.clientX - rect.left) * viewWidth / rect.width, y: (event.clientY - rect.top) * HEIGHT / rect.height };
  }

  function touchRing(at) {
    if (!reduced) rings.push({ ...at, time: performance.now() * 0.001 });
  }

  function movePointer(event) {
    const at = point(event);
    if (!grip.moved && Math.hypot(at.x - cursor.x, at.y - cursor.y) < grip.slop) return;
    grip.moved = true;
    cursor = at;
    const ball = grip.ball;
    const touching = () => ball && game.balls.some((item) => item !== ball && Math.hypot(item.x - ball.x, item.y - ball.y) < 0.95 * (item.r + ball.r));
    const wasTouching = touching();
    if (game.move(at.x, at.y) && !wasTouching && touching()) {
      audio.puff();
      touchRing(at);
    }
    if ($('undo').disabled && game.undoCount) $('undo').disabled = false;
    redraw = true;
  }

  function finishPointer(event) {
    if (pointer === null || (event && event.pointerId !== pointer)) return;
    const id = pointer;
    const released = event?.type === 'pointerup';
    // 系统取消事件可能携带 (0, 0)，只在正常抬手时补上最后一段。
    if (released && !grip.tap) movePointer(event);
    if (released && grip.tap) {
      const at = point(event);
      if (!grip.moved && Math.hypot(at.x - cursor.x, at.y - cursor.y) <= grip.slop &&
          game.begin(tool, cursor.x, cursor.y, Number($('cloud-size').value), grip)) {
        audio.puff();
        touchRing(cursor);
      }
    }
    const edited = game.end(released ? grip.snap : 0);
    pointer = null;
    grip = cursor = null;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    audio.wind(false);
    if (released && edited && tool === 'sculpt') audio.puff(true);
    if (!released) rings = [];
    updateControls();
    redraw = true;
  }

  function interrupt() {
    finishPointer();
    audio.wind(false);
    rings = [];
    frameTime = 0;
    redraw = true;
  }

  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('#sound')) audio.unlock();
  }, true);
  document.addEventListener('pointerup', (event) => {
    if (event.pointerType === 'touch' && !event.target.closest('#sound')) audio.unlock();
  }, true);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary || pointer !== null || game.stage !== 'sculpt') return;
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const unit = viewWidth / rect.width;
    const touch = event.pointerType === 'touch';
    const tap = tool === 'add' || tool === 'remove';
    grip = {
      rect, inset, tap, moved: false,
      hitRadius: touch ? Math.max(22, 22 * unit) : 22,
      slop: (tap ? 10 : touch ? 2.5 : 0) * unit,
      snap: touch ? 7 * unit : 0
    };
    const at = point(event);
    if (!tap && !game.begin(tool, at.x, at.y, undefined, grip)) {
      grip = null;
      return;
    }
    pointer = event.pointerId;
    cursor = at;
    grip.ball = game.balls.find((item) => item.id === game.selected);
    try { canvas.setPointerCapture(pointer); } catch { interrupt(); return; }
    if (tap) return;
    if (tool === 'wind') audio.wind(true);
    else audio.puff(true);
    touchRing(at);
    redraw = true;
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerId !== pointer) return;
    if (grip.tap) {
      const at = point(event);
      if (Math.hypot(at.x - cursor.x, at.y - cursor.y) > grip.slop) grip.moved = true;
      return;
    }
    if (tool === 'wind' && event.getCoalescedEvents) {
      for (const sample of event.getCoalescedEvents()) movePointer(sample);
    }
    movePointer(event);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, finishPointer);
  window.addEventListener('blur', interrupt);
  window.addEventListener('pagehide', interrupt);
  document.addEventListener('visibilitychange', interrupt);

  $('sound').addEventListener('click', () => {
    save.muted = !save.muted;
    audio.setMuted(save.muted);
    preferences();
    writeSave();
  });
  $('motion').addEventListener('click', () => {
    save.reduced = !reduced;
    reduced = save.reduced;
    rings = [];
    preferences();
    writeSave();
  });
  systemMotion.addEventListener('change', (event) => {
    if (save.reduced !== null) return;
    reduced = event.matches;
    rings = [];
    preferences();
  });
  for (const button of document.querySelectorAll('[data-tool]')) {
    button.addEventListener('click', () => {
      finishPointer();
      audio.unlock();
      tool = button.dataset.tool;
      updateControls();
      redraw = true;
    });
  }
  $('hint').addEventListener('click', () => {
    finishPointer();
    hint = !hint;
    if (hint) tool = 'sculpt';
    updateControls();
    redraw = true;
  });
  function undo() {
    finishPointer();
    if (!game.undo()) return;
    resize();
    updateControls();
    redraw = true;
  }
  $('undo').addEventListener('click', undo);
  $('reset').addEventListener('click', () => {
    finishPointer();
    game.reset();
    resize();
    updateControls();
    redraw = true;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || event.shiftKey || $('album').open) return;
    if (event.target instanceof HTMLInputElement) return;
    event.preventDefault();
    undo();
  });
  $('free').addEventListener('click', () => select(level === free ? levels.find((item) => item.id === lastPicture) : free, true));
  $('open-album').addEventListener('click', () => {
    interrupt();
    $('album').showModal();
  });
  $('close-album').addEventListener('click', () => $('album').close());
  $('next').addEventListener('click', () => {
    const after = levels[levels.indexOf(level) + 1];
    if (after) select(after);
    else $('album').showModal();
  });
  function choosePicture(event) {
    const id = event.target.closest('[data-picture]')?.dataset.picture;
    if (!id) return;
    if ($('album').open) $('album').close();
    select(levels.find((picture) => picture.id === id), true);
  }
  $('shelf').addEventListener('click', choosePicture);
  $('album-grid').addEventListener('click', choosePicture);
  $('album-grid').append(...levels.map(pictureButton));
  free.skies.forEach((palette, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.sky = String(index);
    button.textContent = palette.name;
    button.style.setProperty('--swatch', 'linear-gradient(' + palette.top + ',' + palette.bottom + ')');
    button.addEventListener('click', () => {
      freeSky = palette;
      sky = palette;
      $('sky-name').textContent = palette.name;
      updateControls();
      redraw = true;
    });
    $('sky-options').append(button);
  });
  for (const icon of document.querySelectorAll('[data-icon]')) drawIcon(icon, icon.dataset.icon);

  function frame(now) {
    if (document.hidden) {
      requestAnimationFrame(frame);
      return;
    }
    const dt = frameTime ? Math.min(0.05, (now - frameTime) * 0.001) : 0;
    frameTime = now;
    const stage = game.advance(dt, reduced);
    if (stage === 'bloom') {
      audio.bloom();
      $('announcement').textContent = level.name + (reduced ? '成形了。' : '成形了，正飘向远山。');
      updateControls();
      redraw = true;
    } else if (stage === 'complete') {
      if (levelIds.has(level.id)) {
        save.completed.add(level.id);
        writeSave();
        updateAlbum();
      }
      $('announcement').textContent = level.name + '已收进云画册。';
      updateControls();
      redraw = true;
    }
    updateScore();
    const time = now * 0.001;
    if (rings.length) rings = rings.filter((ring) => time - ring.time <= 0.46);
    if (redraw || game.stage === 'bloom' || (now - renderedAt > 28 && (!reduced || (pointer !== null && tool === 'wind')))) {
      draw(time);
      renderedAt = now;
      redraw = false;
    }
    requestAnimationFrame(frame);
  }

  preferences();
  select(levels.find((picture) => picture.id === lastPicture));
  new ResizeObserver(resize).observe(canvas);
  window.addEventListener('resize', resize);
  requestAnimationFrame(frame);
}());
