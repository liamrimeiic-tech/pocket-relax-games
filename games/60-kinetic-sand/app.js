(function () {
  'use strict';

  const catalog = window.KineticSandLevels;
  const engine = window.KineticSandEngine;
  const audio = window.KineticSandAudio;
  const { width, height, floor, pileMargin, scoopRadius, tools, random } = engine;
  const { levels, molds, outline } = catalog;
  const saveKey = 'kinetic-sand-save-v1';
  const $ = (id) => document.getElementById(id);
  const stages = Array.from(document.querySelectorAll('.steps li'));
  const canvas = $('sand');
  const context = canvas.getContext('2d');
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const nextButton = $('press');
  const scale = 6;
  const shiftX = 11;
  const shiftY = 7;
  const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const texture = makeCanvas(width * scale, height * scale);
  const mask = makeCanvas(texture.width, texture.height);
  const front = makeCanvas(texture.width, texture.height);
  const depth = makeCanvas((width + shiftX) * scale, (height + shiftY) * scale);
  const grit = makeCanvas(depth.width, depth.height);
  const pileImage = makeCanvas((width + 2 * pileMargin) * scale, floor * scale);
  const piled = new Uint16Array(width + 2 * pileMargin);
  let currentPile;
  const view = { width: 0, height: 0, unit: 1, x: 0, y: 0, ratio: 1 };
  const save = readSave();
  const complete = new Set(save.completed);

  let active = -1;
  let model;
  let tool = 'straight';
  let colors = [];
  let layers = [];
  let slots = [];
  let levelButtons = [];
  let gesture = null;
  let cursor = null;
  let keyboard = null;
  let angle = Math.PI / 2;
  let effect = null;
  let notice = '';
  let frame = 0;
  let lastTime = 0;
  let faceDirty = true;
  let reducedMotion = false;

  function readSave() {
    try {
      const value = JSON.parse(localStorage.getItem(saveKey) || '{}') || {};
      const ids = new Set(levels.map((level) => level.id));
      return {
        completed: Array.isArray(value.completed) ? value.completed.filter((id) => ids.has(id)) : [],
        sound: value.sound !== false,
        motion: typeof value.motion === 'boolean' ? value.motion : null
      };
    } catch {
      return { completed: [], sound: true, motion: null };
    }
  }

  function writeSave() {
    try {
      for (const id of readSave().completed) complete.add(id);
      localStorage.setItem(saveKey, JSON.stringify({ ...save, completed: [...complete] }));
    } catch {
      // 浏览器禁用本地存储时，仍可在当前页面继续玩。
    }
  }

  function button(className, label) {
    const element = document.createElement('button');
    element.className = className;
    element.type = 'button';
    element.textContent = label;
    return element;
  }

  function createControls() {
    levelButtons = levels.map((level, index) => {
      const number = String(index + 1).padStart(2, '0');
      const element = button('level-card', number);
      const chips = document.createElement('span');
      const bands = level.layers.map(({ color, start, end }) => color + ' ' + start / height * 100 + '% ' + end / height * 100 + '%');
      chips.className = 'level-colors';
      chips.setAttribute('aria-hidden', 'true');
      chips.style.setProperty('--bands', 'linear-gradient(' + bands.join(',') + ')');
      element.prepend(chips);
      element.addEventListener('click', () => {
        selectLevel(index);
        if (canvas.getBoundingClientRect().top < 0) window.scrollTo(0, 0);
      });
      $('level-list').append(element);
      return element;
    });

    for (const [key, spec] of Object.entries(tools)) {
      const element = button('tool', spec.name);
      const icon = makeCanvas(76, 64);
      const label = document.createElement('small');
      icon.setAttribute('aria-hidden', 'true');
      label.textContent = { straight: '直切', wave: '波切', scoop: '点挖' }[key];
      const drawing = icon.getContext('2d');
      drawing.scale(2, 2);
      drawing.translate(19, 16);
      drawing.rotate(-0.6);
      drawTool(drawing, key);
      element.prepend(icon);
      element.append(label);
      element.dataset.tool = key;
      element.addEventListener('click', () => {
        releaseInput();
        tool = key;
        notice = '';
        update();
      });
      $('tool-list').append(element);
    }
  }

  function selectLevel(index) {
    if (active === index) return;
    releaseInput();
    active = index;
    model = engine.create(levels[index]);
    tool = 'straight';
    effect = null;
    notice = '';
    const { level } = model;
    const number = String(index + 1).padStart(2, '0');
    $('level-number').textContent = '第 ' + number + ' 关';
    $('level-title').textContent = level.name;
    $('level-brief').textContent = '用' + molds[level.mold].name + '压合 ' + level.layers.length + ' 层彩沙，找齐里面的 ' + level.crystals.length + ' 颗晶核。';
    $('mold-name').textContent = molds[level.mold].name;
    $('palette').replaceChildren();
    layers = level.layers.map((layer, layerIndex) => {
      const element = button('layer', '');
      const swatch = document.createElement('span');
      const name = document.createElement('span');
      const status = document.createElement('small');
      swatch.className = 'swatch';
      swatch.style.setProperty('--sand', layer.color);
      swatch.setAttribute('aria-hidden', 'true');
      name.textContent = layer.sand;
      element.append(swatch, name, status);
      element.addEventListener('click', (event) => {
        if (!model.fill(layerIndex)) return;
        audio.play('fill', 0.5, (layerIndex % 3 - 1) * 0.25);
        effect = { kind: 'fill', start: performance.now(), duration: 430, layer: layerIndex };
        changed();
        if (event.detail === 0) {
          const next = model.state.filled < layers.length ? layers[layerIndex - 1].element : nextButton;
          next.focus();
        }
      });
      $('palette').prepend(element);
      return { element, status };
    });
    $('gem-slots').replaceChildren();
    slots = level.crystals.map((gem, gemIndex) => {
      const element = button('gem-slot', '');
      const icon = document.createElement('span');
      icon.textContent = '◇';
      icon.setAttribute('aria-hidden', 'true');
      element.append(icon);
      element.style.setProperty('--gem', gem.color);
      // 快划后的第一次轻点可能没有合成点击事件。只在槽内抬指时拾取。
      element.addEventListener('pointerup', (event) => {
        if (event.pointerType !== 'touch' || !event.isPrimary || element.disabled) return;
        const box = element.getBoundingClientRect();
        if (event.clientX >= box.left && event.clientX <= box.right &&
            event.clientY >= box.top && event.clientY <= box.bottom) collect(gemIndex);
      });
      element.addEventListener('click', () => collect(gemIndex));
      $('gem-slots').append(element);
      return element;
    });
    makeTexture();
    changed();
  }

  function update() {
    const { state, level } = model;
    const molding = ['fill', 'press', 'unmold'].includes(state.stage);
    const collected = state.crystals.filter((gem) => gem.status === 'collected').length;
    const exposed = state.crystals.some((gem) => gem.status === 'exposed');
    const step = molding ? 0 : exposed || state.stage === 'complete' ? 2 : 1;
    const last = active === levels.length - 1;
    const instruction = tool === 'scoop' ? '点挖或拖出一条沟，寻找晶核。' : '划过沙块，松手切下较小的一侧。';
    const prompts = {
      fill: ['依次装入彩沙', '从模具底部开始，按亮起的颜色装沙。', '点击亮起的彩沙，从最底层开始。'],
      press: ['压实彩沙', '各层已装好，按下木柄把彩沙夯实。', '按下实木压柄，压紧每一道彩纹。'],
      unmold: ['推出沙块', '彩沙已压实，可以提起模具了。', '提起模具，露出完整的彩沙块。'],
      slice: ['挑选切沙工具', tools[tool].hint, exposed ? '点亮起的晶核或下方托盘，把它收好。' : instruction],
      complete: ['晶核已找齐', last ? '可以回到第一关，或在下方挑一关重玩。' : '下一关 · ' + levels[active + 1].name,
        '✓ 第 ' + (active + 1) + ' 关完成 · ' + collected + ' 颗晶核已入盘']
    };
    const [title, help, hint] = prompts[state.stage];
    $('control-title').textContent = title;
    $('control-help').textContent = help;
    canvas.parentElement.dataset.stage = state.stage;
    $('scene-hint').textContent = notice || hint;
    $('sand-status').textContent = state.stage === 'complete' ? '已完成 ' + complete.size + ' / ' + levels.length + ' 关' : molding ? '已装 ' + state.filled + ' / ' + level.layers.length + ' 层'
      : '沙块剩余 ' + Math.round(state.area / state.fullArea * 100) + '%';
    $('gem-count').textContent = '已收集 ' + collected + ' / ' + slots.length + ' 颗';
    $('palette').hidden = !molding;
    $('tool-list').hidden = state.stage !== 'slice';
    nextButton.hidden = state.stage === 'slice';
    nextButton.disabled = state.stage === 'fill';
    nextButton.textContent = ({
      fill: '装满后压实', press: '按下木柄', unmold: '脱模推出',
      complete: active === levels.length - 1 ? '回到第一关' : '下一关'
    })[state.stage] || '';

    stages.forEach((item, index) => {
      item.classList.toggle('done', index < step);
      if (index === step) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    layers.forEach(({ element, status }, index) => {
      const waiting = level.layers.length - 1 - state.filled;
      const phase = index > waiting ? 'filled' : index === waiting && molding ? 'next' : 'waiting';
      element.dataset.state = phase;
      element.disabled = phase !== 'next';
      status.textContent = { next: '装入 ＋', filled: '已装', waiting: '待装' }[phase];
    });
    for (const choice of $('tool-list').children) {
      choice.setAttribute('aria-pressed', String(choice.dataset.tool === tool));
    }
    slots.forEach((element, index) => {
      const { name, status } = state.crystals[index];
      const label = status === 'hidden' ? '第 ' + (index + 1) + ' 颗晶核待发现'
        : (status === 'exposed' ? '拾取' : '已收集') + name;
      element.dataset.status = status;
      element.disabled = status !== 'exposed';
      element.setAttribute('aria-label', label);
      element.title = label;
    });
    $('undo').disabled = !model.canUndo();
    $('refill').disabled = state.stage === 'fill' && !state.filled;
    $('progress').textContent = '已完成 ' + complete.size + ' / ' + levels.length + ' 关';
    levelButtons.forEach((element, index) => {
      const done = complete.has(levels[index].id);
      const label = '第 ' + (index + 1) + ' 关 · ' + levels[index].name + (done ? ' · 已完成' : '');
      element.classList.toggle('cleared', done);
      element.setAttribute('aria-current', String(index === active));
      element.setAttribute('aria-label', label);
      element.title = label;
    });
    requestFrame();
  }

  function changed(rebuild = true) {
    notice = '';
    if (rebuild) faceDirty = true;
    update();
  }

  function advance() {
    if (model.press()) {
      audio.play('press');
      effect = { kind: 'press', start: performance.now(), duration: 430 };
      changed(false);
    } else if (model.unmold()) {
      audio.play('unmold');
      effect = { kind: 'unmold', start: performance.now(), duration: 520 };
      keyboard = null;
      changed(false);
    } else if (model.state.stage === 'complete') {
      selectLevel((active + 1) % levels.length);
    }
  }

  function collect(index) {
    if (!model.collect(index)) return;
    audio.play('gem', index / 4, (index - slots.length / 2) * 0.18);
    effect = { kind: 'collect', start: performance.now(), duration: 490, index };
    if (model.state.stage === 'complete') {
      complete.add(model.level.id);
      writeSave();
      audio.play('complete');
    }
    changed(false);
  }

  function useTool(points) {
    const result = model.cut(tool, points);
    if (!result) {
      notice = tool === 'scoop' ? '把挖勺移到还有彩沙的地方。' : '让刀线经过彩沙，再松手切下。';
      update();
      return;
    }
    audio.play(tool, result.removed / model.state.fullArea, (points[0].x / width - 0.5) * 0.8);
    effect = { kind: 'cut', start: performance.now(), duration: 510, tool, points,
      revealed: result.revealed, edge: result.edge };
    changed();
  }

  function preferences() {
    reducedMotion = save.motion ?? motionQuery.matches;
    document.body.dataset.motion = reducedMotion ? 'reduced' : 'full';
    $('sound').setAttribute('aria-pressed', String(save.sound));
    $('sound').title = save.sound ? '点击静音' : '点击开启声音';
    $('motion').setAttribute('aria-pressed', String(reducedMotion));
    requestFrame();
  }

  function requestFrame() {
    if (!frame && model) frame = requestAnimationFrame(draw);
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width !== view.width || bounds.height !== view.height) releaseInput();
    view.width = bounds.width;
    view.height = bounds.height;
    view.ratio = Math.min(2.5, window.devicePixelRatio || 1);
    // 上下留出提示条和刀柄的位置，窄屏优先放大可切区域。
    view.unit = Math.max(0.1, Math.min(bounds.width / 130, (bounds.height - 82) / 75));
    view.x = bounds.width / 2 - (width + shiftX) / 2 * view.unit;
    view.y = (bounds.height - (floor - shiftY) * view.unit) / 2;
    canvas.width = Math.round(bounds.width * view.ratio);
    canvas.height = Math.round(bounds.height * view.ratio);
    requestFrame();
  }

  function pointer(event, bounds) {
    return {
      x: Math.max(-120, Math.min(210, (event.clientX - bounds.left - view.x) / view.unit)),
      y: Math.max(-120, Math.min(180, (event.clientY - bounds.top - view.y) / view.unit))
    };
  }

  function gemAt(point) {
    const radius = Math.max(5, 22 / view.unit);
    let target = -1;
    let nearest = radius;
    model.state.crystals.forEach((gem, index) => {
      const distance = Math.hypot(gem.x + 0.5 - point.x, gem.y + 0.5 - point.y);
      if (gem.status === 'exposed' && distance < nearest) {
        nearest = distance;
        target = index;
      }
    });
    return target;
  }

  function releaseInput() {
    const id = gesture?.id;
    gesture = cursor = keyboard = null;
    canvas.classList.remove('on-gem');
    if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    requestFrame();
  }

  function sample(event, release = false) {
    const bounds = canvas.getBoundingClientRect();
    const line = gesture.line;
    // 部分浏览器会一次派发多个触点，整批共用一次布局测量。
    if (!release && event.getCoalescedEvents) {
      for (const sample of event.getCoalescedEvents()) line.add(pointer(sample, bounds));
    }
    line.add(pointer(event, bounds), release);
    cursor = line.points[line.points.length - 1];
  }

  document.addEventListener('pointerdown', audio.unlock, { capture: true, passive: true });
  document.addEventListener('touchend', audio.unlock, { capture: true, passive: true });
  document.addEventListener('keydown', audio.unlock, true);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('pointerdown', (event) => {
    if (gesture || event.isPrimary === false || event.button !== 0 ||
        !['press', 'unmold', 'slice'].includes(model.state.stage)) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    keyboard = null;
    cursor = pointer(event, canvas.getBoundingClientRect());
    gesture = { id: event.pointerId, stage: model.state.stage, tool, line: engine.stroke(tool, cursor, view.unit) };
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // 捕获不可用时仍由窗口接收画布外的移动和抬指。
    }
    requestFrame();
  });

  window.addEventListener('pointermove', (event) => {
    if (gesture) {
      if (gesture.id !== event.pointerId) return;
      sample(event);
    } else {
      if (event.pointerType === 'touch' || event.target !== canvas) return;
      cursor = pointer(event, canvas.getBoundingClientRect());
      canvas.classList.toggle('on-gem', gemAt(cursor) >= 0);
    }
    requestFrame();
  });

  window.addEventListener('pointerup', (event) => {
    if (gesture?.id !== event.pointerId) return;
    sample(event, true);
    const { stage, line, tool: dragTool } = gesture;
    const { points, moved } = line;
    const start = points[0];
    releaseInput();
    if (stage !== model.state.stage || dragTool !== tool) return;
    if (stage === 'slice') {
      const gem = gemAt(start);
      if (!moved && gem >= 0) collect(gem);
      else if (tool === 'scoop' || moved) useTool(points);
    } else if (!moved && start.x >= -8 && start.x <= width + shiftX && start.y >= -35 && start.y <= height) {
      advance();
    }
  });

  function cancelPointer(event) {
    if (gesture?.id === event.pointerId) releaseInput();
  }
  window.addEventListener('pointercancel', cancelPointer);
  canvas.addEventListener('lostpointercapture', cancelPointer);
  canvas.addEventListener('pointerleave', () => {
    if (!gesture && cursor) releaseInput();
  });
  canvas.addEventListener('blur', releaseInput);
  window.addEventListener('blur', releaseInput);
  window.addEventListener('pagehide', releaseInput);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      lastTime = 0;
      releaseInput();
    }
  });
  canvas.addEventListener('keydown', (event) => {
    if (gesture) return;
    if (event.code === 'Space' && ['press', 'unmold'].includes(model.state.stage)) {
      event.preventDefault();
      if (!event.repeat) advance();
      return;
    }
    if (model.state.stage !== 'slice') return;
    const movement = { ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, -3], ArrowDown: [0, 3] }[event.key];
    if (!movement && !['[', ']'].includes(event.key) && event.code !== 'Space') return;
    event.preventDefault();
    cursor = null;
    keyboard ??= { x: width / 2, y: height / 2 };
    if (movement) {
      keyboard.x = Math.max(0, Math.min(width, keyboard.x + movement[0]));
      keyboard.y = Math.max(0, Math.min(height, keyboard.y + movement[1]));
    } else if (event.key === '[' || event.key === ']') {
      angle += event.key === '[' ? -Math.PI / 12 : Math.PI / 12;
    } else if (!event.repeat) {
      const gem = gemAt(keyboard);
      if (gem >= 0) collect(gem);
      else useTool(tool === 'scoop' ? [keyboard] : keyboardLine());
    }
    requestFrame();
  });

  function keyboardLine() {
    const dx = Math.cos(angle) * 69;
    const dy = Math.sin(angle) * 69;
    return [{ x: keyboard.x - dx, y: keyboard.y - dy }, { x: keyboard.x + dx, y: keyboard.y + dy }];
  }

  function historyAction(action) {
    if (!model[action]()) return;
    releaseInput();
    effect = null;
    changed();
  }
  $('undo').addEventListener('click', () => historyAction('undo'));
  $('refill').addEventListener('click', () => historyAction('refill'));
  $('sound').addEventListener('click', () => {
    save.sound = !save.sound;
    audio.setEnabled(save.sound);
    preferences();
    writeSave();
  });
  $('motion').addEventListener('click', () => {
    save.motion = !reducedMotion;
    preferences();
    writeSave();
  });
  nextButton.addEventListener('click', advance);
  if (motionQuery.addEventListener) motionQuery.addEventListener('change', preferences);
  else motionQuery.addListener(preferences);

  function tint(hex, light) {
    const value = Number.parseInt(hex.slice(1), 16);
    const target = light >= 0 ? 255 : 26;
    const mix = (channel) => Math.round(channel + (target - channel) * Math.abs(light));
    return 'rgb(' + [mix(value >> 16), mix((value >> 8) & 255), mix(value & 255)].join(',') + ')';
  }

  function lineShape(c, points) {
    c.beginPath();
    points.forEach(([x, y], index) => index ? c.lineTo(x, y) : c.moveTo(x, y));
    c.closePath();
  }

  function polygon(c, points, fill, stroke) {
    lineShape(c, points);
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      c.strokeStyle = stroke;
      c.stroke();
    }
  }

  function rounded(c, x, y, w, h, radius, fill, stroke) {
    c.beginPath();
    c.roundRect(x, y, w, h, radius);
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      c.strokeStyle = stroke;
      c.stroke();
    }
  }

  function oval(c, x, y, rx, ry, fill) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
  }

  function makeTexture() {
    colors = model.level.layers.map(({ color }) => ({
      base: color, light: tint(color, 0.38), dark: tint(color, -0.23),
      speck: [tint(color, -0.31), tint(color, -0.13), tint(color, 0.28), tint(color, 0.66)]
    }));
    const c = texture.getContext('2d');
    c.clearRect(0, 0, texture.width, texture.height);
    model.level.layers.forEach(({ start, end }, index) => {
      const color = colors[index];
      const gradient = c.createLinearGradient(0, start * scale, texture.width * 0.82, end * scale + 45);
      gradient.addColorStop(0, color.light);
      gradient.addColorStop(0.29, color.base);
      gradient.addColorStop(1, tint(color.base, -0.13));
      c.fillStyle = gradient;
      c.fillRect(0, start * scale, texture.width, (end - start) * scale);
      c.fillStyle = '#fff6';
      c.fillRect(0, start * scale, texture.width, 1.8);
      c.fillStyle = '#40274727';
      c.fillRect(0, end * scale - 2, texture.width, 2);
      // 每层的压纹与粗细砂粒一次绘好，拖刀时复用同一块纹理。
      for (let row = 1; row < (end - start) * 2; row++) {
        const seed = index * 211 + row;
        const base = (start + row / 2) * scale;
        c.beginPath();
        for (let x = 0; x <= texture.width + 3; x += 4) {
          const y = base + Math.sin(x * 0.029 + seed) * 1.2 + random(seed + x) * 1.6;
          if (x) c.lineTo(x, y);
          else c.moveTo(x, y);
        }
        c.lineWidth = 0.8 + random(seed) * 1.8;
        c.strokeStyle = row % 3 ? '#fff2' : '#40254417';
        c.stroke();
      }
      for (let speck = 0; speck < width * (end - start) * 9; speck++) {
        const seed = 1 + speck * 7 + index * 47101;
        const x = random(seed) * texture.width;
        const y = (start + random(seed + 1) * (end - start)) * scale;
        const size = speck % 17 ? 0.48 + random(seed + 2) * 1.7 : 2.6 + random(seed + 2);
        if (size > 2.5) {
          c.globalAlpha = 0.42;
          c.fillStyle = color.dark;
          c.fillRect(x + 0.6, y + 1, size, size * 0.8);
        }
        c.fillStyle = color.speck[Math.floor(random(seed + 3) * 4)];
        c.globalAlpha = 0.28 + random(seed + 4) * 0.52;
        c.fillRect(x, y, size, size * (0.55 + random(seed + 5) * 0.8));
      }
      c.globalAlpha = 1;
    });
  }

  function makeGrit() {
    const g = grit.getContext('2d');
    g.scale(scale, scale);
    for (let seed = 3; seed < 17500; seed += 3) {
      const x = random(seed) * (width + shiftX);
      const y = random(seed + 1) * (height + shiftY);
      g.fillStyle = random(seed + 2) > 0.48 ? '#fff5' : '#39254731';
      g.fillRect(x, y, 0.19 + random(seed + 4) * 0.36, 0.18 + random(seed + 5) * 0.21);
    }
  }

  function makeFace() {
    faceDirty = false;
    const field = model.state.field;
    const m = mask.getContext('2d');
    const f = front.getContext('2d');
    const d = depth.getContext('2d');
    m.clearRect(0, 0, mask.width, mask.height);
    m.fillStyle = '#fff';
    for (let y = 0; y < height; y++) {
      let start = -1;
      for (let x = 0; x <= width; x++) {
        const filled = x < width && field[y * width + x];
        if (filled && start < 0) start = x;
        if (!filled && start >= 0) {
          m.fillRect(start * scale, y * scale, (x - start) * scale, scale);
          start = -1;
        }
      }
    }
    f.clearRect(0, 0, front.width, front.height);
    f.drawImage(texture, 0, 0);
    f.globalCompositeOperation = 'destination-in';
    f.drawImage(mask, 0, 0);
    // 仅给新露出的边缘压一道暗边和细亮边，撤回时随沙面一起重建。
    if (model.state.cuts) {
      f.globalCompositeOperation = 'source-atop';
      f.save();
      f.scale(scale, scale);
      const bare = (i) => model.state.original[i] && !field[i];
      for (let i = 0; i < field.length; i++) {
        if (!field[i]) continue;
        const x = i % width;
        const y = Math.floor(i / width);
        const left = x && bare(i - 1);
        const right = x < width - 1 && bare(i + 1);
        const top = bare(i - width);
        const bottom = bare(i + width);
        if (!left && !right && !top && !bottom) continue;
        f.fillStyle = '#39203d39';
        if (left || right) f.fillRect(x + (left ? 0 : -0.16), y, 1.16, 1);
        if (top || bottom) f.fillRect(x, y + (top ? 0 : -0.16), 1, 1.16);
        f.fillStyle = '#fffC';
        if (left || right) f.fillRect(x + (left ? 0 : 0.5), y, 0.5, 1);
        if (top || bottom) f.fillRect(x, y + (top ? 0 : 0.5), 1, 0.5);
      }
      f.restore();
    }
    f.globalCompositeOperation = 'source-over';

    d.clearRect(0, 0, depth.width, depth.height);
    d.save();
    d.scale(scale, scale);
    d.translate(0, shiftY);
    // 用附近沙粒的分布估计坡度，弧形切面不会随每格台阶交替明暗。
    function facet(x, y, color) {
      let right = 0;
      let up = 0;
      for (let offset = -2; offset <= 2; offset++) {
        const row = y + offset;
        const col = x + offset;
        if (row >= 0 && row < height) {
          if (x >= 2 && field[row * width + x - 2]) right++;
          if (x + 2 < width && field[row * width + x + 2]) right--;
        }
        if (col >= 0 && col < width) {
          if (field[(y + 2) * width + col]) up++;
          if (field[(y - 2) * width + col]) up--;
        }
      }
      const light = Math.max(0, up) / (Math.max(0, right) + Math.max(0, up) || 1);
      return tint(color.base, light * 0.61 - 0.23);
    }
    for (let y = 0; y < height; y++) {
      for (let x = width - 1; x >= 0; x--) {
        const index = y * width + x;
        const color = colors[field[index] - 1];
        if (!color) continue;
        const side = x === width - 1 || !field[index + 1];
        const top = !y || !field[index - width];
        if (!side && !top) continue;
        const shade = facet(x, y, color);
        if (side) {
          polygon(d, [[x + 1, y], [x + 1 + shiftX, y - shiftY], [x + 1 + shiftX, y + 1.08 - shiftY], [x + 1, y + 1.08]], shade);
        }
        if (top) {
          polygon(d, [[x, y], [x + shiftX, y - shiftY], [x + 1.12 + shiftX, y - shiftY], [x + 1.12, y]], shade);
        }
      }
    }
    d.globalCompositeOperation = 'source-atop';
    d.drawImage(grit, 0, -shiftY, width + shiftX, height + shiftY);
    d.restore();
  }

  function drawTray(c) {
    const shadow = c.createRadialGradient(44, 69, 6, 44, 69, 75);
    shadow.addColorStop(0, '#89759855');
    shadow.addColorStop(1, '#89759800');
    c.save();
    c.translate(0, 47);
    c.scale(1, 0.42);
    oval(c, 44, 64, 76, 46, shadow);
    c.restore();
    const lip = c.createLinearGradient(0, 76, 0, 83);
    lip.addColorStop(0, '#ffffff');
    lip.addColorStop(1, '#d9d9e7');
    const surface = c.createLinearGradient(0, 34, 25, 79);
    surface.addColorStop(0, '#eceaf6');
    surface.addColorStop(0.45, '#fbfafd');
    surface.addColorStop(1, '#fff');
    c.save();
    c.transform(0.79, 0, -0.19, 0.51, 18, 31);
    c.lineWidth = 0.45;
    rounded(c, -17, 14, 137, 69, 8, lip, '#fff9');
    rounded(c, -17, 10, 137, 68, 8, surface, '#fff');
    rounded(c, -11, 15, 125, 57, 6, '#f9f6fd77', '#ded8e7c0');
    c.restore();
    const contact = c.createRadialGradient(48, 57, 3, 48, 57, 57);
    contact.addColorStop(0, '#705b8559');
    contact.addColorStop(0.65, '#705b8530');
    contact.addColorStop(1, '#705b8500');
    c.save();
    c.translate(0, 46.5);
    c.scale(1, 0.21);
    oval(c, 48, 57, 58, 54, contact);
    c.restore();
  }

  function drawSamples(c) {
    colors.forEach((color, index) => {
      const x = width / 2 + (index - (colors.length - 1) / 2) * 16;
      const y = 64.6 + (index % 2) * 1.1;
      const used = index >= colors.length - model.state.filled;
      c.save();
      c.globalAlpha = used ? 0.24 : 1;
      oval(c, x, y + 1.65, 6.8, 1.45, '#73628725');
      oval(c, x, y + 0.35, 5.55, 2.1, '#ddd3e9');
      oval(c, x, y, 5.55, 2.1, '#fff');
      oval(c, x - 0.1, y - 0.56, 4.68, 1.68, color.dark);
      oval(c, x - 0.35, y - 1.01, 4.26, 1.55, color.base);
      for (let seed = 1; seed < 94; seed += 2) {
        const angle = random(seed + index * 100) * Math.PI * 2;
        const radius = Math.sqrt(random(seed + 1));
        c.fillStyle = color.speck[seed % 3];
        c.fillRect(x + Math.cos(angle) * radius * 4.1 - 0.3, y - 1.06 + Math.sin(angle) * radius * 1.35, 0.26, 0.24);
      }
      c.restore();
    });
  }

  function drawMold(c, lift = 0, opacity = 1, guides = false) {
    const left = [];
    const right = [];
    for (let y = 0; y <= height; y++) {
      const edge = outline(model.level.mold, Math.min(height - 1, y));
      left.push([edge[0] - 1.1, y]);
      right.push([edge[1] + 2.1, y]);
    }
    const back = (path) => path.map(([x, y]) => [x + shiftX, y - shiftY]);
    const [a, b, e, f] = [left[0], right[0], left[height], right[height]];
    c.save();
    c.translate(0, -lift);
    c.globalAlpha = opacity;
    c.lineWidth = 0.62;
    const acrylic = c.createLinearGradient(0, 0, width, height);
    acrylic.addColorStop(0, '#ffffff80');
    acrylic.addColorStop(0.32, '#f4f2fb16');
    acrylic.addColorStop(1, '#b9b2da2c');
    const wall = [...left, ...right.slice().reverse()];
    const side = [...right, ...back(right).reverse()];
    polygon(c, wall, acrylic, '#fff');
    polygon(c, side, '#a79ac323', '#fff9');
    polygon(c, [a, b, ...back([b, a])], '#ffffff24', '#fefcff');
    if (guides) {
      lineShape(c, wall);
      c.save();
      c.clip();
      model.level.layers.forEach((band, index) => {
        if (index >= colors.length - model.state.filled) return;
        c.globalAlpha = 0.24;
        c.fillStyle = colors[index].base;
        c.fillRect(0, band.start, width, band.end - band.start);
        c.globalAlpha = 0.47;
        c.strokeStyle = '#fff';
        c.beginPath();
        c.setLineDash([1, 1.65]);
        c.moveTo(2, band.end);
        c.lineTo(width - 2, band.end);
        c.stroke();
      });
      c.restore();
    }
    polygon(c, [e, f, [f[0], f[1] - 1.5], [e[0], e[1] - 1.5]], '#ffffff94');
    c.lineWidth = 0.38;
    c.beginPath();
    c.moveTo(a[0] + 2, a[1] + 1.5);
    c.lineTo(b[0] - 2, b[1] + 1.5);
    c.strokeStyle = '#fff';
    c.stroke();
    c.restore();
  }

  function drawPress(c, time) {
    const pressed = model.state.stage === 'unmold';
    const move = effect?.kind === 'press' && !reducedMotion ? Math.sin(Math.PI * time) * 3 : 0;
    c.save();
    c.translate(width / 2 + 4, (pressed ? -0.5 : -4.5) + move);
    c.scale(1, Math.min(1, (view.y / view.unit - 7) / 22));
    const wood = c.createLinearGradient(0, -6, 0, 2);
    wood.addColorStop(0, '#f5d4a9');
    wood.addColorStop(0.5, '#cb9668');
    wood.addColorStop(1, '#946245');
    const handle = c.createLinearGradient(-6, 0, 6, 0);
    handle.addColorStop(0, '#9b6548');
    handle.addColorStop(0.48, '#edba88');
    handle.addColorStop(1, '#ad7552');
    c.lineWidth = 0.45;
    rounded(c, -26, -4.5, 52, 6.1, 2, wood, '#a46c4d70');
    rounded(c, -4.1, -19, 8.2, 15, 3, handle);
    rounded(c, -11.3, -22, 22.6, 6.8, 3.1, wood, '#a46c4d60');
    c.lineWidth = 0.35;
    for (let row = 0; row < 4; row++) {
      c.beginPath();
      c.moveTo(-23, -2 + row * 0.7);
      c.bezierCurveTo(-7, -4 + row, 8, -1.25 + row * 0.4, 23, -2 + row * 0.68);
      c.strokeStyle = row % 2 ? '#7e4b3359' : '#fff0c67d';
      c.stroke();
    }
    c.restore();
  }

  function drawPile(c) {
    // 只补画刚落稳的沙粒。撤回和重装会换掉沙堆数组，此时整堆重画。
    const g = pileImage.getContext('2d');
    if (currentPile !== model.state.pile) {
      currentPile = model.state.pile;
      piled.fill(0);
      g.setTransform(scale, 0, 0, scale, 0, 0);
      g.clearRect(0, 0, piled.length, floor);
    }
    currentPile.forEach((column, slot) => {
      for (let grain = piled[slot]; grain < column.length; grain++) {
        const color = colors[column[grain] - 1];
        const speck = random(slot * 383 + grain * 37);
        g.fillStyle = color.speck[Math.floor(speck * 4)];
        g.fillRect(slot - speck * 0.22, floor - (grain + 1) * 0.34, 1.04, 0.46 + speck * 0.22);
      }
      piled[slot] = column.length;
    });
    c.drawImage(pileImage, -pileMargin, 0, piled.length, floor);
  }

  function drawFalling(c) {
    for (const grain of model.state.falling) {
      const color = colors[grain.layer - 1];
      const loose = Math.min(1, Math.max(0, grain.vy) / 16);
      const size = 1.06 - loose * (0.55 - 0.46 * grain.tint);
      const trail = reducedMotion ? 0 : Math.max(0, grain.vy) * 0.013 * grain.tint;
      c.fillStyle = loose < 0.28 && grain.tint > 0.24 ? color.base : color.speck[Math.floor(grain.tint * 4)];
      c.fillRect(grain.x - size / 2, grain.y - size / 2 - trail, size, size + trail);
    }
  }

  function drawGem(c, gem, x, y, size, glow = true) {
    c.save();
    c.translate(x, y);
    c.scale(size, size);
    if (glow) {
      const halo = c.createRadialGradient(0, 0, 0.12, 0, 0, 1.83);
      halo.addColorStop(0, '#ffffffde');
      halo.addColorStop(0.5, '#ffffff91');
      halo.addColorStop(1, '#ffffff00');
      oval(c, 0, 0, 1.83, 1.83, halo);
    }
    c.lineWidth = 0.08;
    polygon(c, [[-0.94, -0.18], [-0.56, -0.64], [0.56, -0.64], [0.94, -0.18], [0, 0.87]], gem.color, '#fff');
    polygon(c, [[-0.56, -0.64], [0, -0.12], [-0.94, -0.18]], gem.light);
    polygon(c, [[-0.56, -0.64], [0.56, -0.64], [0, -0.12]], tint(gem.color, 0.56));
    polygon(c, [[0, -0.12], [0.56, -0.64], [0.94, -0.18]], gem.light);
    polygon(c, [[-0.94, -0.18], [0, 0.87], [-0.37, -0.13]], tint(gem.color, -0.34));
    polygon(c, [[0.94, -0.18], [0, 0.87], [0.37, -0.13]], tint(gem.color, -0.23));
    polygon(c, [[-0.37, -0.13], [0.37, -0.13], [0, 0.87]], tint(gem.color, 0.2));
    polygon(c, [[-0.48, -0.73], [-0.4, -1.02], [-0.31, -0.73], [-0.02, -0.66], [-0.31, -0.59], [-0.4, -0.31], [-0.48, -0.59], [-0.78, -0.66]], '#fff');
    c.restore();
  }

  function drawTool(c, key) {
    const metal = c.createLinearGradient(0, -6, 0, 6.5);
    metal.addColorStop(0, '#8a8aa3');
    metal.addColorStop(0.23, '#fafdff');
    metal.addColorStop(0.62, '#bbc0d0');
    metal.addColorStop(0.79, '#fdfdff');
    metal.addColorStop(1, '#85889e');
    c.lineWidth = 0.55;
    if (key === 'scoop') {
      rounded(c, -4, -2, 20, 4, 1.7, metal, '#797889');
      oval(c, -7, 0, 8, 6.7, '#818097');
      oval(c, -7.35, -0.4, 7.2, 5.65, metal);
      oval(c, -9.05, -0.68, 4.4, 3.3, '#cbd1df65');
      oval(c, -8.9, -2.3, 3.2, 0.65, '#fffeff');
      return;
    }
    const grip = c.createLinearGradient(0, -3, 0, 3);
    grip.addColorStop(0, '#aaa1c0');
    grip.addColorStop(0.5, '#77718a');
    grip.addColorStop(1, '#4c4861');
    rounded(c, 4, -2.9, 13, 5.8, 2.1, grip, '#625c75');
    const edge = [[-16.5, -4.25], [6.9, -4.25], [6.9, 5]];
    if (key === 'wave') {
      for (let x = 5; x >= -14; x -= 2.8) edge.push([x, 6], [x - 1.4, 4.1]);
    } else edge.push([-13, 5], [-16.5, 2.65]);
    polygon(c, edge, metal, '#75798d');
    oval(c, 13.2, 0, 0.85, 0.85, '#dfdce7');
  }

  function drawGuide(c, key, points, opacity, actual = false) {
    if (!points?.length) return;
    c.save();
    c.globalAlpha = opacity;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (key === 'scoop') {
      if (points.length > 1) {
        c.beginPath();
        points.forEach(({ x, y }, index) => index ? c.lineTo(x, y) : c.moveTo(x, y));
        c.strokeStyle = actual ? '#fdfbff38' : '#fffb';
        c.lineWidth = 1;
        c.stroke();
      }
      const point = points[points.length - 1];
      oval(c, point.x, point.y, scoopRadius, scoopRadius, '#fff3');
      if (!actual) {
        c.strokeStyle = '#55416fa0';
        c.lineWidth = 0.38;
        c.setLineDash([1.5, 1.25]);
        c.stroke();
      }
    } else {
      const cut = engine.blade(points[0], points[points.length - 1], key);
      if (cut) {
        c.beginPath();
        c.rect(-6, -6, width + 12, height + 12);
        c.clip();
        const from = -150;
        const to = cut.length + 150;
        c.beginPath();
        for (let t = from; t <= to; t += 0.65) {
          const { x, y } = cut.point(t);
          if (t === from) c.moveTo(x, y);
          else c.lineTo(x, y);
        }
        if (!actual) {
          c.strokeStyle = '#35204140';
          c.lineWidth = 2.45;
          c.stroke();
        }
        c.strokeStyle = '#fff';
        c.lineWidth = actual ? 0.56 : 1.12;
        c.stroke();
        if (!actual) {
          c.setLineDash([1.5, 1.2]);
          c.strokeStyle = '#604587';
          c.lineWidth = 0.48;
          c.stroke();
        }
      }
    }
    c.restore();
  }

  function drawBladeCursor(c, point, direction = -0.66) {
    c.save();
    c.translate(point.x + 3.6, point.y - 3.2);
    c.rotate(direction);
    c.scale(0.53, 0.53);
    drawTool(c, tool);
    c.restore();
  }

  function drawBlock(c, time) {
    c.save();
    const pressing = gesture?.stage === 'slice' && gesture.line.moved;
    const rebound = effect?.kind === 'cut' && time < 0.36;
    if (!reducedMotion && (pressing || rebound)) {
      const points = pressing ? gesture.line.points : effect.points;
      const key = pressing ? tool : effect.tool;
      const end = points[points.length - 1];
      const blade = key !== 'scoop' && engine.blade(points[0], end, key);
      // 沿刀锋法线微压，松手后恢复。只改变画面，不改变命中坐标。
      const pressure = pressing ? 0.014 : 0.026 * (1 - time / 0.36) ** 2;
      const angle = blade ? Math.atan2(blade.uy, blade.ux) : 0;
      c.translate(width / 2, height / 2 + pressure * 20);
      c.rotate(angle);
      c.scale(1 + pressure * 0.28, 1 - pressure);
      c.rotate(-angle);
      c.translate(-width / 2, -height / 2);
    }
    c.drawImage(depth, 0, -shiftY, width + shiftX, height + shiftY);
    c.drawImage(front, 0, 0, width, height);
    c.restore();
  }

  function drawChips(c, time) {
    const { edge } = effect;
    const stride = Math.max(1, Math.ceil(edge.length / 64));
    for (let i = 0; i < edge.length; i += stride) {
      const { x, y, nx, ny, layer } = edge[i];
      const seed = i * 13 + model.state.cuts * 107;
      const t = (time - random(seed) * 0.14) * 1.2;
      if (t < 0 || t >= 1) continue;
      const speed = 5 + random(seed + 1) * 11;
      const px = x + (random(seed + 2) * 9 - 4.5 - nx * speed) * t;
      const py = y - (ny * speed * 0.65 + 3 + random(seed + 3) * 12) * t + 24 * t * t;
      if (py > floor) continue;
      const size = 0.32 + random(seed + 4) * 0.63;
      c.globalAlpha = Math.min(1, (1 - t) * 2.5);
      c.fillStyle = colors[layer - 1].dark;
      c.fillRect(px, py, size, size);
      c.fillStyle = colors[layer - 1].light;
      c.fillRect(px, py - 0.15, size * 0.82, size * 0.65);
    }
    c.globalAlpha = 1;
  }

  function drawEffect(c, time) {
    if (!effect) return;
    if (effect.kind === 'fill' && !reducedMotion) {
      const band = model.level.layers[effect.layer];
      const color = colors[effect.layer];
      for (let index = 0; index < 86; index++) {
        const t = time * 1.4 - random(index + 43) * 0.4;
        if (t <= 0 || t >= 1) continue;
        const spread = (random(index + 7) - 0.5) * (8 + 18 * t);
        c.globalAlpha = Math.min(1, (1 - t) * 4);
        c.fillStyle = color.speck[index % 4];
        c.fillRect(45 + spread, -11 + (band.start + 12) * t ** 1.55, 0.72, 0.95);
      }
      c.globalAlpha = 1;
    } else if (effect.kind === 'cut') {
      if (!reducedMotion) {
        drawGuide(c, effect.tool, effect.points, (1 - time) * 0.82, true);
        drawChips(c, time);
        for (const index of effect.revealed) {
          const gem = model.state.crystals[index];
          c.globalAlpha = (1 - time) * 0.8;
          c.lineWidth = 0.38;
          oval(c, gem.x + 0.5, gem.y + 0.5, 4 + time * 6, 4 + time * 6, '#fff0');
          c.strokeStyle = '#fff';
          c.stroke();
        }
        c.globalAlpha = 1;
      }
    } else if (effect.kind === 'collect' && !reducedMotion) {
      const gem = model.state.crystals[effect.index];
      const target = slots[effect.index].getBoundingClientRect();
      const bounds = canvas.getBoundingClientRect();
      const toX = (target.left + target.width / 2 - bounds.left - view.x) / view.unit;
      const toY = (target.top + target.height / 2 - bounds.top - view.y) / view.unit;
      const t = time ** 1.6;
      c.globalAlpha = 1 - t * 0.2;
      drawGem(c, gem, gem.x + (toX - gem.x) * t, gem.y + (toY - gem.y) * t - 15 * Math.sin(Math.PI * time), 3.1);
      c.globalAlpha = 1;
    }
  }

  function draw(now) {
    frame = 0;
    if (!view.width || !view.height) return;
    if (lastTime) model.tick((now - lastTime) / 1000, reducedMotion);
    lastTime = now;
    if (faceDirty) makeFace();
    if (effect && (reducedMotion || now >= effect.start + effect.duration)) effect = null;
    const time = effect ? Math.max(0, (now - effect.start) / effect.duration) : 0;
    const c = context;
    c.setTransform(view.ratio, 0, 0, view.ratio, 0, 0);
    c.clearRect(0, 0, view.width, view.height);
    c.translate(view.x, view.y);
    c.scale(view.unit, view.unit);
    drawTray(c);

    const stage = model.state.stage;
    const molding = ['fill', 'press', 'unmold'].includes(stage);
    drawBlock(c, time);
    if (molding) {
      drawMold(c, 0, 1, true);
      drawSamples(c);
      if (stage !== 'fill') drawPress(c, time);
    } else {
      drawPile(c);
      drawFalling(c);
      if (effect?.kind === 'unmold' && !reducedMotion) drawMold(c, 28 * time, (1 - time) ** 2);
      for (const gem of model.state.crystals) {
        if (gem.status === 'exposed') {
          const size = Math.max(3.3, 10 / view.unit);
          drawGem(c, gem, gem.x + 0.5, gem.y + 0.5, size);
        }
      }
    }
    drawEffect(c, time);

    if (stage === 'slice') {
      if (gesture?.stage === 'slice') {
        drawGuide(c, tool, gesture.line.points, 1);
        if (tool !== 'scoop' && cursor) {
          const start = gesture.line.points[0];
          const moving = Math.hypot(cursor.x - start.x, cursor.y - start.y) > 3;
          drawBladeCursor(c, cursor, moving ? Math.atan2(cursor.y - start.y, cursor.x - start.x) + 2.55 : undefined);
        }
      } else if (keyboard) {
        drawGuide(c, tool, tool === 'scoop' ? [keyboard] : keyboardLine(), 0.88);
        oval(c, keyboard.x, keyboard.y, 1.1, 1.1, '#574277');
      } else if (cursor && gemAt(cursor) === -1 &&
                 cursor.x >= -3 && cursor.x <= width + 3 && cursor.y >= -3 && cursor.y <= height + 3) {
        if (tool === 'scoop') drawGuide(c, tool, [cursor], 0.55);
        else drawBladeCursor(c, cursor);
      }
    }
    if (effect || model.state.falling.length) requestFrame();
    else lastTime = 0;
  }

  makeGrit();
  createControls();
  if (!save.sound) audio.setEnabled(false);
  preferences();
  const first = levels.findIndex((level) => !complete.has(level.id));
  selectLevel(first === -1 ? 0 : first);
  new ResizeObserver(resize).observe(canvas);
  resize();
})();
