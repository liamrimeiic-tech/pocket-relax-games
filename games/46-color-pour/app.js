(function () {
  'use strict';

  const { colors, levels } = window.ColorPourLevels;
  const engine = window.ColorPourEngine;
  const audio = window.ColorPourAudio;
  const SAVE_KEY = 'color-pour-save-v1';
  const $ = id => document.getElementById(id);
  const stage = $('stage');
  const canvas = $('board');
  const context = canvas.getContext('2d');
  const controls = $('bottle-controls');
  const levelsDialog = $('levels-dialog');
  const settingsDialog = $('settings-dialog');
  const winDialog = $('win-dialog');
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const initialStatus = '先选一个瓶子，再选要倒入的瓶子。';
  const knownIds = new Set(levels.map(level => level.id));
  const fog = { light: '#d4dfe2', base: '#a3b3bd', dark: '#6f8795', pattern: 'dots' };

  const save = readSave();
  let level = levels.find(item => !save.completed.includes(item.id)) || levels[levels.length - 1];
  let state = engine.createState(level);
  let selected = null;
  let hovered = null;
  let gesture = null;
  let flight = null;
  let invalid = null;
  let buttons = [];
  let positions = [];
  let rows = [];
  let lift = [];
  let width = 0;
  let height = 0;
  let pixelRatio = 0;
  let frameId = 0;
  let previousFrame = 0;
  let winPending = false;

  function readSave() {
    let stored;
    try {
      stored = JSON.parse(window.localStorage.getItem(SAVE_KEY));
    } catch {
      stored = null;
    }
    const completed = Array.isArray(stored?.completed) ? stored.completed.filter(id => knownIds.has(id)) : [];
    return {
      completed: [...new Set(completed)],
      patterns: stored?.patterns === true,
      muted: stored?.muted === true,
      reduced: stored?.reduced === true
    };
  }

  function writeSave() {
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(save));
      return true;
    } catch {
      return false;
    }
  }

  const reducedMotion = () => save.reduced || motionQuery.matches;
  const labelNumber = number => String(number).padStart(2, '0');
  const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
  const mix = (from, to, amount) => from + (to - from) * amount;
  const ease = value => value * value * (3 - 2 * value);

  function setStatus(message, tone = '') {
    $('status').textContent = message;
    $('status').dataset.tone = tone;
  }

  function bottleLabel(bottle, index) {
    const prefix = index >= level.bottles.length ? '临时空瓶，' : '';
    const name = prefix + '第 ' + (index + 1) + ' 瓶';
    if (!bottle.length) return name + '，空瓶';
    const stack = bottle.map(layer => layer.hidden ? '蒙雾' : colors[layer.color].name).join('、');
    return name + (engine.isSealed(bottle) ? '，已封瓶' : '') + '，从底到顶：' + stack;
  }

  function updateControls() {
    while (buttons.length > state.bottles.length) buttons.pop().remove();
    while (buttons.length < state.bottles.length) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'bottle-button';
      button.dataset.index = buttons.length;
      controls.append(button);
      buttons.push(button);
    }
    buttons.forEach((button, index) => {
      const bottle = state.bottles[index];
      button.setAttribute('aria-label', bottleLabel(bottle, index));
      button.setAttribute('aria-pressed', String(index === selected));
      button.setAttribute('aria-disabled', String(engine.isSealed(bottle) || !!flight));
    });
    const total = level.bottles.filter(bottle => bottle.length).length;
    const completed = save.completed.length;
    $('level-number').textContent = labelNumber(level.number);
    $('phase').textContent = level.phase;
    $('move-count').textContent = state.moves;
    $('seal-count').textContent = state.bottles.filter(engine.isSealed).length + ' / ' + total;
    $('campaign-count').textContent = completed + ' / ' + levels.length;
    $('campaign-progress').value = completed;
    $('fog-label').hidden = level.hidden.length === 0;
    $('undo').disabled = !!flight || !state.previous;
    $('restart').disabled = !!flight;
    $('rescue').disabled = !!flight || state.extraBottle || engine.isWon(state);
    $('rescue-label').textContent = state.extraBottle ? '空瓶已加' : '临时空瓶';
    $('open-levels').disabled = !!flight;
    $('open-settings').disabled = !!flight;
    controls.setAttribute('aria-busy', String(!!flight));
  }

  function layout() {
    width = stage.clientWidth;
    if (!width) return;
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2.5);
    const count = state.bottles.length;
    const narrow = width < 540;
    const sizes = count <= (narrow ? 5 : 7) ? [count] : [Math.ceil(count / 2), Math.floor(count / 2)];
    const padding = narrow ? 8 : 24;
    const cell = Math.min(105, (width - padding * 2) / sizes[0]);
    const bottleWidth = Math.min(narrow ? 51 : 62, cell * 0.68);
    const bottleHeight = narrow ? clamp(61 + bottleWidth * 1.4, 78, 118) : 132;
    const top = sizes.length === 1 ? (narrow ? 78 : 99) : (narrow ? 61 : 66);
    const separation = bottleHeight + (narrow ? 46 : 53);
    height = Math.ceil(top + (sizes.length - 1) * separation + bottleHeight + 34);
    stage.style.height = height + 'px';
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);

    positions = [];
    rows = sizes.map((size, row) => {
      const y = top + row * separation;
      for (let column = 0; column < size; column++) {
        const x = width / 2 + (column - (size - 1) / 2) * cell;
        const hitWidth = Math.min(cell - 3, Math.max(44, bottleWidth + 18));
        const button = buttons[positions.length];
        Object.assign(button.style, {
          left: x - hitWidth / 2 + 'px',
          top: y - 14 + 'px',
          width: hitWidth + 'px',
          height: bottleHeight + 25 + 'px'
        });
        positions.push({ x, y, w: bottleWidth, h: bottleHeight });
      }
      return { y: y + bottleHeight, span: cell * size, cell };
    });
    schedule();
  }

  function startLevel(next) {
    winPending = false;
    level = next;
    state = engine.createState(level);
    selected = null;
    hovered = null;
    invalid = null;
    flight = null;
    lift = [];
    gesture = null;
    setStatus(initialStatus);
    updateControls();
    layout();
  }

  function chooseBottle(index) {
    if (flight || engine.isWon(state) || !state.bottles[index]) return;
    audio.unlock();
    const bottle = state.bottles[index];
    invalid = null;
    if (selected === index) {
      selected = null;
      setStatus(initialStatus);
    } else if (selected === null) {
      if (engine.isSealed(bottle)) {
        reject(index, '这瓶已经封好，选一个还没分好的瓶子。');
        return;
      }
      if (!bottle.length) {
        reject(index, '空瓶用来接颜色。先选有液体的瓶子。');
        return;
      }
      selected = index;
      audio.lift();
      const name = colors[bottle[bottle.length - 1].color].name;
      setStatus('已提起第 ' + (index + 1) + ' 瓶。把' + name + '倒进空瓶或同色瓶。');
    } else {
      const plan = engine.getPour(state, selected, index);
      if (plan) {
        startPour(plan);
        return;
      }
      const reason = engine.isSealed(bottle) ? '这瓶已经封好。' :
        bottle.length === engine.CAPACITY ? '这瓶已经满了。' : '两瓶顶部颜色不同。';
      reject(index, reason + ' 再选一个接收瓶。');
      return;
    }
    updateControls();
    schedule();
  }

  function reject(index, message) {
    invalid = { index, at: performance.now() };
    setStatus(message, 'error');
    schedule();
  }

  function startPour(plan) {
    const reduced = reducedMotion();
    const approach = reduced ? 0 : 245;
    const flow = reduced ? 120 : 293 + plan.count * 74;
    const back = reduced ? 0 : 235;
    const next = engine.pour(state, plan.from, plan.to);
    const sealed = [plan.to, plan.from].filter(index =>
      !engine.isSealed(state.bottles[index]) && engine.isSealed(next.bottles[index]));
    const revealed = next.bottles[plan.from].filter((layer, i) => !layer.hidden && state.bottles[plan.from][i].hidden).length;
    flight = {
      plan, before: state, next, at: performance.now(), reduced, approach, flow, back, sealed, revealed,
      end: approach + flow + Math.max(back, sealed.length && !reduced ? 430 : 0),
      committed: false, corkPlayed: false
    };
    selected = null;
    hovered = null;
    audio.pour(approach / 1000, flow / 1000, state.bottles[plan.to].length, plan.count);
    setStatus('正在倒入' + colors[plan.color].name + '…');
    updateControls();
    schedule();
  }

  function finishPour(animation) {
    flight = null;
    lift = [];
    if (engine.isWon(state)) {
      const firstClear = !save.completed.includes(level.id);
      if (firstClear) save.completed.push(level.id);
      const saved = !firstClear || writeSave();
      setStatus(saved ? '本关分色完成，通关进度已保存。' : '本关分色完成，当前浏览器未能保存进度。', 'success');
      winPending = true;
      audio.win();
    } else if (animation.revealed) {
      setStatus('雾散了。第 ' + (animation.plan.from + 1) + ' 瓶露出新的颜色。', 'success');
    } else if (animation.sealed.length) {
      setStatus(colors[animation.plan.color].name + '已封瓶。', 'success');
    } else {
      setStatus(initialStatus);
    }
    updateControls();
    if (winPending) showWin();
  }

  function showWin() {
    if (!winPending || winDialog.open) return;
    winPending = false;
    const all = save.completed.length === levels.length;
    $('win-title').textContent = all ? '60 关全部完成' : '分色完成';
    $('win-summary').textContent = '第 ' + labelNumber(level.number) + ' 关 · ' + state.moves + ' 步完成';
    $('advance').textContent = level.number === levels.length ? '选择关卡' : '下一关 →';
    winDialog.showModal();
    $('advance').focus();
  }

  function showLevels() {
    $('levels-progress').textContent = '已完成 ' + save.completed.length + ' / ' + levels.length + ' 关';
    const list = $('level-list');
    list.replaceChildren(...levels.map(item => {
      const button = document.createElement('button');
      const done = save.completed.includes(item.id);
      button.type = 'button';
      button.className = 'level-choice' + (done ? ' done' : '');
      button.dataset.level = item.number - 1;
      button.textContent = labelNumber(item.number);
      button.setAttribute('aria-label', '第 ' + item.number + ' 关' + (done ? '，已完成' : ''));
      if (item === level) button.setAttribute('aria-current', 'true');
      return button;
    }));
    levelsDialog.showModal();
    list.children[level.number - 1].focus();
  }

  function syncSettings() {
    $('pattern-setting').checked = save.patterns;
    $('mute-setting').checked = save.muted;
    $('motion-setting').checked = reducedMotion();
    $('motion-setting').disabled = motionQuery.matches;
    $('motion-note').textContent = motionQuery.matches ? '正在遵循系统减弱动效设置' : '缩短倒水过渡，关闭粒子与闪烁';
  }

  function returnToBoard() {
    buttons[0]?.focus({ preventScroll: true });
  }

  controls.addEventListener('pointerdown', event => {
    const button = event.target.closest('.bottle-button');
    if (!button || !event.isPrimary || event.button !== 0) return;
    gesture = { pointer: event.pointerId, button };
    button.setPointerCapture(event.pointerId);
    audio.unlock();
  });
  controls.addEventListener('pointerup', event => {
    if (!gesture || gesture.pointer !== event.pointerId) return;
    const { button } = gesture;
    gesture = null;
    const box = button.getBoundingClientRect();
    if (event.clientX >= box.left && event.clientX <= box.right &&
        event.clientY >= box.top && event.clientY <= box.bottom) chooseBottle(Number(button.dataset.index));
  });
  controls.addEventListener('pointercancel', () => { gesture = null; });
  controls.addEventListener('click', event => {
    const button = event.target.closest('.bottle-button');
    if (button && event.detail === 0) chooseBottle(Number(button.dataset.index));
  });
  controls.addEventListener('pointerover', event => {
    const button = event.target.closest('.bottle-button');
    if (event.pointerType === 'mouse' && button && !flight) {
      hovered = Number(button.dataset.index);
      schedule();
    }
  });
  controls.addEventListener('pointerout', event => {
    if (hovered !== null && event.target.closest('.bottle-button')) {
      hovered = null;
      schedule();
    }
  });
  controls.addEventListener('keydown', event => {
    if (event.key === 'Escape' && selected !== null) {
      chooseBottle(selected);
      return;
    }
    const index = Number(event.target.dataset.index);
    if (!Number.isInteger(index) || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    let next = index;
    if (event.key === 'ArrowLeft') next--;
    if (event.key === 'ArrowRight') next++;
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const origin = positions[index];
      const direction = event.key === 'ArrowUp' ? -1 : 1;
      let distance = Infinity;
      positions.forEach((position, candidate) => {
        if ((position.y - origin.y) * direction > 0 && Math.abs(position.x - origin.x) < distance) {
          distance = Math.abs(position.x - origin.x);
          next = candidate;
        }
      });
    }
    event.preventDefault();
    buttons[clamp(next, 0, buttons.length - 1)].focus();
  });

  $('undo').addEventListener('click', () => {
    if (flight) return;
    const previous = engine.undo(state);
    if (!previous) return;
    audio.unlock();
    audio.rewind();
    const changedCount = state.bottles.length !== previous.bottles.length;
    state = previous;
    selected = null;
    invalid = null;
    lift = [];
    setStatus(changedCount ? '已收回临时空瓶。' : '已撤销上一步。');
    updateControls();
    if (changedCount) layout();
    schedule();
  });
  $('restart').addEventListener('click', () => {
    if (flight) return;
    startLevel(level);
    setStatus('本关已重开。先选一个瓶子。');
  });
  $('rescue').addEventListener('click', () => {
    if (flight) return;
    const next = engine.addBottle(state);
    if (!next) return;
    state = next;
    selected = null;
    invalid = null;
    lift = [];
    audio.unlock();
    audio.lift();
    setStatus('已在末尾加一只 4 格空瓶。');
    updateControls();
    layout();
  });
  $('open-levels').addEventListener('click', showLevels);
  $('open-settings').addEventListener('click', () => { syncSettings(); settingsDialog.showModal(); });
  document.querySelectorAll('[data-close]').forEach(button =>
    button.addEventListener('click', () => button.closest('dialog').close()));
  $('level-list').addEventListener('click', event => {
    const choice = event.target.closest('.level-choice');
    if (!choice) return;
    levelsDialog.close();
    startLevel(levels[Number(choice.dataset.level)]);
    returnToBoard();
  });
  $('replay').addEventListener('click', () => { winDialog.close(); startLevel(level); returnToBoard(); });
  $('advance').addEventListener('click', () => {
    winDialog.close();
    if (level.number === levels.length) showLevels();
    else {
      startLevel(levels[level.number]);
      returnToBoard();
    }
  });
  for (const [id, key] of [['pattern-setting', 'patterns'], ['mute-setting', 'muted'], ['motion-setting', 'reduced']]) {
    $(id).addEventListener('change', event => {
      save[key] = event.target.checked;
      audio.setMuted(save.muted);
      writeSave();
      schedule();
    });
  }
  motionQuery.addEventListener('change', () => { syncSettings(); schedule(); });

  function schedule() {
    if (!frameId) frameId = requestAnimationFrame(render);
  }

  function drawShelves() {
    for (const row of rows) {
      const { y, span, cell } = row;
      const left = Math.max(10, (width - span) / 2 - cell * 0.23);
      const right = width - left;
      const fade = context.createLinearGradient(left, 0, right, 0);
      fade.addColorStop(0, '#a9c7b200');
      fade.addColorStop(0.15, '#a9c7b2a0');
      fade.addColorStop(0.5, '#cfe0cbdd');
      fade.addColorStop(0.85, '#a9c7b2a0');
      fade.addColorStop(1, '#a9c7b200');
      context.fillStyle = fade;
      context.fillRect(left, y + 2, right - left, 6);
      context.fillStyle = '#ffffffa8';
      context.fillRect(left + 7, y + 2, right - left - 14, 1);
      context.fillStyle = '#60806e';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.font = '10px system-ui, sans-serif';
    }
    positions.forEach((position, index) => {
      context.fillText(labelNumber(index + 1), position.x, position.y + position.h + 22);
    });
  }

  function drawSeat(position, isSelected, isHover) {
    const { x, y, w, h } = position;
    context.save();
    context.translate(x, y + h);
    context.scale(1, 0.24);
    const radius = w * 0.84;
    const shadow = context.createRadialGradient(0, 0, w * 0.06, 0, 0, radius);
    shadow.addColorStop(0, isSelected ? '#43766331' : '#315c515b');
    shadow.addColorStop(0.55, isSelected ? '#75ad8f39' : '#4b7a6734');
    shadow.addColorStop(1, '#68977e00');
    context.fillStyle = shadow;
    context.fillRect(-radius, -radius, radius * 2, radius * 2);
    context.restore();
    if (isSelected || isHover) {
      context.beginPath();
      context.ellipse(x, y + h + 3, w * 0.56, 5.5, 0, 0, Math.PI * 2);
      context.strokeStyle = isSelected ? '#5f9879c0' : '#81a9927d';
      context.lineWidth = 1;
      context.stroke();
    }
  }

  function bottlePath(w, h) {
    const neck = w * 0.257;
    const side = w * 0.49;
    context.beginPath();
    context.moveTo(-neck, 1);
    context.lineTo(-neck, h * 0.142);
    context.bezierCurveTo(-neck, h * 0.195, -side, h * 0.188, -side, h * 0.31);
    context.lineTo(-side, h * 0.867);
    context.quadraticCurveTo(-side, h * 0.986, -w * 0.28, h);
    context.quadraticCurveTo(0, h * 1.014, w * 0.28, h);
    context.quadraticCurveTo(side, h * 0.986, side, h * 0.867);
    context.lineTo(side, h * 0.31);
    context.bezierCurveTo(side, h * 0.188, neck, h * 0.195, neck, h * 0.142);
    context.lineTo(neck, 1);
    context.closePath();
  }

  function pack(layers, units = layers.length, revealed) {
    const bands = [];
    for (let i = 0; i < layers.length && i < units; i++) {
      const { color, hidden } = layers[i];
      const covered = hidden && !revealed?.has(i);
      const size = Math.min(1, units - i);
      const last = bands[bands.length - 1];
      if (!covered && last && !last.hidden && last.color === color) last.units += size;
      else bands.push({ color, hidden: covered, units: size });
    }
    return bands;
  }

  function rotatedSurface(w, h, angle) {
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const blend = clamp(Math.abs(angle) / 0.28);
    const samples = [];
    /* 水平切面按照瓶身截面面积定位，倾斜时每格的体积仍然相近。 */
    for (let row = 0; row < 30; row++) {
      const fraction = (row + 0.5) / 30;
      const y = h * fraction;
      const half = w * (fraction < 0.27 ? mix(0.24, 0.48, clamp((fraction - 0.13) / 0.14)) :
        fraction > 0.9 ? mix(0.48, 0.27, (fraction - 0.9) / 0.1) : 0.48);
      const steps = Math.round(half * 20 / w);
      for (let i = -steps; i <= steps; i++) {
        samples.push(i * w / 20 * sin + y * cos);
      }
    }
    samples.sort((a, b) => a - b);
    return units => {
      const index = (samples.length - 1) * (1 - units / 4 * 0.79);
      const lower = Math.floor(index);
      const upper = Math.min(lower + 1, samples.length - 1);
      const sampled = mix(samples[lower], samples[upper], index - lower);
      return mix(h * (0.982 - units * 0.176), sampled, blend);
    };
  }

  function glyph(pattern, x, y, size) {
    const s = size;
    context.beginPath();
    switch (pattern) {
      case 'drop':
        context.moveTo(x, y - s);
        context.quadraticCurveTo(x + s * 1.55, y + s * 0.85, x, y + s);
        context.quadraticCurveTo(x - s * 1.55, y + s * 0.85, x, y - s);
        break;
      case 'diamond':
        context.moveTo(x, y - s);
        context.lineTo(x + s, y);
        context.lineTo(x, y + s);
        context.lineTo(x - s, y);
        context.closePath();
        break;
      case 'slash':
        context.moveTo(x - s, y + s * 0.7);
        context.lineTo(x + s * 0.2, y - s * 0.7);
        context.moveTo(x - s * 0.15, y + s * 0.9);
        context.lineTo(x + s * 1.05, y - s * 0.5);
        break;
      case 'spark':
        context.moveTo(x - s, y);
        context.lineTo(x + s, y);
        context.moveTo(x, y - s);
        context.lineTo(x, y + s);
        context.moveTo(x - s * 0.6, y - s * 0.6);
        context.lineTo(x + s * 0.6, y + s * 0.6);
        context.moveTo(x + s * 0.6, y - s * 0.6);
        context.lineTo(x - s * 0.6, y + s * 0.6);
        break;
      case 'ring':
        context.arc(x, y, s * 0.84, 0, Math.PI * 2);
        break;
      case 'wave':
        context.moveTo(x - s, y);
        context.quadraticCurveTo(x - s * 0.5, y - s, x, y);
        context.quadraticCurveTo(x + s * 0.5, y + s, x + s, y);
        break;
      case 'cross':
        context.moveTo(x - s, y);
        context.lineTo(x + s, y);
        context.moveTo(x, y - s);
        context.lineTo(x, y + s);
        break;
      case 'dots':
        context.moveTo(x - s * 0.35, y - s * 0.45);
        context.arc(x - s * 0.65, y - s * 0.45, s * 0.3, 0, Math.PI * 2);
        context.moveTo(x + s * 0.95, y - s * 0.15);
        context.arc(x + s * 0.65, y - s * 0.15, s * 0.3, 0, Math.PI * 2);
        context.moveTo(x + s * 0.24, y + s * 0.7);
        context.arc(x - s * 0.06, y + s * 0.7, s * 0.3, 0, Math.PI * 2);
        break;
      case 'arch':
        context.moveTo(x - s, y + s * 0.55);
        context.quadraticCurveTo(x, y - s * 1.65, x + s, y + s * 0.55);
        break;
      case 'triangle':
        context.moveTo(x, y - s);
        context.lineTo(x + s, y + s * 0.8);
        context.lineTo(x - s, y + s * 0.8);
        context.closePath();
        break;
      case 'bars':
        context.moveTo(x - s, y - s * 0.43);
        context.lineTo(x + s, y - s * 0.43);
        context.moveTo(x - s * 0.7, y + s * 0.51);
        context.lineTo(x + s * 0.7, y + s * 0.51);
        break;
    }
    context.stroke();
  }

  function drawLiquid(w, h, angle, bands, ripple, bubbles) {
    const surface = Math.abs(angle) > 0.006 ? rotatedSurface(w, h, angle) : units => h * (0.982 - units * 0.176);
    const left = -w * 0.56 - Math.max(0, Math.sin(angle)) * h;
    const right = w * 0.56 + Math.max(0, -Math.sin(angle)) * h;
    const amplitude = 0.65 + (ripple?.strength || 0) * 3;
    const phase = ripple?.phase || 0;
    const wave = (y, x) => y + Math.sin(x / w * Math.PI * 1.8 + phase) * amplitude;
    const waveLine = (y, backwards = false) => {
      for (let i = 0; i <= 18; i++) {
        const x = mix(left, right, backwards ? 1 - i / 18 : i / 18);
        context.lineTo(x, wave(y, x));
      }
    };
    let units = 0;
    context.save();
    context.rotate(-angle);
    bands.forEach((band, index) => {
      const bottom = units === 0 ? surface(0) + h * 0.13 : surface(units);
      units += band.units;
      const top = surface(units);
      const palette = band.hidden ? fog : colors[band.color];
      const gradient = context.createLinearGradient(0, top, 0, Math.max(bottom, top + 1));
      gradient.addColorStop(0, palette.light);
      gradient.addColorStop(0.29, palette.base);
      gradient.addColorStop(1, palette.dark);
      context.beginPath();
      waveLine(top);
      waveLine(bottom, true);
      context.closePath();
      context.fillStyle = gradient;
      context.fill();
      if (band.hidden || save.patterns) {
        context.save();
        context.clip();
        context.lineWidth = 1.25;
        context.lineCap = 'round';
        context.strokeStyle = band.hidden ? '#384f6068' : '#1e27337f';
        const cell = band.hidden ? 12 : 16;
        const steps = Math.ceil((right - left) / cell);
        for (let y = top + cell * 0.46; y < bottom + cell / 2; y += cell) {
          for (let i = 0; i <= steps; i++) {
            const x = i * cell + (left + right - steps * cell) / 2;
            glyph(palette.pattern, x, y, band.hidden ? 2 : 3.4);
          }
        }
        if (band.hidden && Math.abs(angle) < 0.35) {
          const y = (top + Math.min(bottom, surface(0))) / 2;
          context.font = '700 11px system-ui, sans-serif';
          context.textAlign = 'center';
          context.textBaseline = 'middle';
          context.fillStyle = '#314d6095';
          context.beginPath();
          context.arc(0, y, 7, 0, Math.PI * 2);
          context.fill();
          context.fillStyle = '#fff';
          context.fillText('?', 0, y + 0.2);
        }
        context.restore();
      }
      context.beginPath();
      waveLine(top);
      context.strokeStyle = index === bands.length - 1 ? '#ffffffe0' : '#ffffff94';
      context.lineWidth = index === bands.length - 1 ? 1.5 : 0.85;
      context.stroke();
    });
    if (bubbles && units > 0) drawBubbles(w, h, surface(units), bubbles);
    context.restore();
  }

  function drawBubbles(w, h, top, bubbles) {
    for (let i = 0; i < 9; i++) {
      const age = (bubbles.time - i * 59) / 325;
      if (age < 0 || age >= 1 || i * 59 > bubbles.duration) continue;
      const x = Math.sin(i * 2.41) * w * 0.24 + Math.sin(age * 4 + i) * 2;
      const y = top + 4 + (1 - age) * Math.min(h * 0.25, (h - top) * 0.62);
      const radius = 1.15 + (i % 3) * 0.55;
      context.globalAlpha = 0.85 * (1 - age);
      context.lineWidth = 0.9;
      context.strokeStyle = '#f7ffff';
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.stroke();
    }
    context.globalAlpha = 1;
  }

  function drawCork(w, progress) {
    if (progress <= 0) return;
    const corkWidth = w * 0.54;
    const y = -27 * (1 - ease(progress)) - 7 - Math.sin(progress * Math.PI * 2) * (1 - progress) * 3;
    const grain = context.createLinearGradient(-corkWidth / 2, y, corkWidth / 2, y + 12);
    grain.addColorStop(0, '#f5d79c');
    grain.addColorStop(0.38, '#dab47b');
    grain.addColorStop(1, '#9b704d');
    context.save();
    context.globalAlpha = clamp(progress * 4);
    context.beginPath();
    context.moveTo(-corkWidth * 0.55, y + 1);
    context.quadraticCurveTo(-corkWidth * 0.57, y - 2, -corkWidth * 0.42, y - 2.2);
    context.lineTo(corkWidth * 0.42, y - 2.2);
    context.quadraticCurveTo(corkWidth * 0.57, y - 2, corkWidth * 0.55, y + 1);
    context.lineTo(corkWidth * 0.43, y + 11);
    context.quadraticCurveTo(0, y + 13.7, -corkWidth * 0.43, y + 11);
    context.closePath();
    context.fillStyle = grain;
    context.fill();
    context.save();
    context.clip();
    for (let i = 0; i < 22; i++) {
      const x = Math.sin((i + 1) * 4.13) * corkWidth * 0.54;
      const grainY = y + (i * 7.1) % 13;
      context.fillStyle = i % 3 === 0 ? '#fdecbeaa' : '#78523564';
      context.fillRect(x, grainY, 0.8 + (i % 3) * 0.8, 0.7);
    }
    context.restore();
    context.beginPath();
    context.ellipse(0, y + 0.1, corkWidth * 0.51, 2.65, 0, 0, Math.PI * 2);
    context.fillStyle = '#ebcb91';
    context.fill();
    context.strokeStyle = '#fbe4ae';
    context.lineWidth = 0.75;
    context.stroke();
    context.restore();
  }

  function drawBottle(position, bands, options = {}) {
    const { x, y, w, h } = position;
    const { angle = 0, cork = 0, ripple, bubbles } = options;
    const neck = w * 0.27;
    context.save();
    context.translate(x, y);
    context.rotate(angle);

    const glass = context.createLinearGradient(-w / 2, 0, w / 2, 0);
    glass.addColorStop(0, '#9abbad69');
    glass.addColorStop(0.16, '#ffffffe6');
    glass.addColorStop(0.39, '#fffefa47');
    glass.addColorStop(0.69, '#ffffff36');
    glass.addColorStop(0.88, '#d0e4e37e');
    glass.addColorStop(1, '#6c9b9280');
    bottlePath(w, h);
    context.fillStyle = glass;
    context.fill();
    context.save();
    context.clip();
    if (bands.length) drawLiquid(w, h, angle, bands, ripple, bubbles);
    context.fillStyle = glass;
    context.globalAlpha = 0.47;
    context.fillRect(-w, 0, w * 2, h + 3);
    context.globalAlpha = 1;

    context.beginPath();
    context.moveTo(-w * 0.33, h * 0.32);
    context.quadraticCurveTo(-w * 0.38, h * 0.56, -w * 0.33, h * 0.79);
    context.strokeStyle = '#ffffffbf';
    context.lineWidth = Math.max(2, w * 0.063);
    context.lineCap = 'round';
    context.stroke();
    context.beginPath();
    context.moveTo(-w * 0.23, h * 0.26);
    context.lineTo(-w * 0.24, h * 0.38);
    context.moveTo(w * 0.366, h * 0.37);
    context.lineTo(w * 0.366, h * 0.87);
    context.strokeStyle = '#ffffffe0';
    context.lineWidth = 1;
    context.stroke();
    for (let i = 1; i <= 4; i++) {
      const yTick = h * (0.982 - i * 0.176);
      context.beginPath();
      context.moveTo(w * 0.28, yTick);
      context.lineTo(w * 0.42, yTick);
      context.strokeStyle = '#ffffffa7';
      context.lineWidth = 0.85;
      context.stroke();
    }
    context.beginPath();
    context.ellipse(0, h * 0.961, w * 0.33, h * 0.023, 0, 0, Math.PI * 2);
    context.strokeStyle = '#f8fffd99';
    context.lineWidth = 1.25;
    context.stroke();
    context.restore();

    bottlePath(w, h);
    context.strokeStyle = options.active ? '#589578' : '#628d82ab';
    context.lineWidth = options.active ? 1.55 : 1.05;
    context.stroke();
    context.beginPath();
    context.roundRect(-neck * 1.13, -2.8, neck * 2.26, 7.4, 2.6);
    context.fillStyle = '#edfff6b8';
    context.fill();
    context.strokeStyle = '#688f84a6';
    context.lineWidth = 0.9;
    context.stroke();
    context.beginPath();
    context.ellipse(0, -1.6, neck * 1.02, 2.05, 0, 0, Math.PI * 2);
    context.fillStyle = '#e5f4ec';
    context.fill();
    context.strokeStyle = '#fcfff5';
    context.stroke();
    drawCork(w, cork);
    context.restore();
  }

  function drawSparkles(position, progress) {
    if (progress <= 0 || progress >= 1) return;
    for (let i = 0; i < 7; i++) {
      const age = clamp(progress * 1.21 - i * 0.035);
      const angle = Math.PI * (0.08 + i * 0.31);
      const radius = position.w * (0.28 + age * 0.56) + i % 2 * 8;
      const x = position.x + Math.cos(angle) * radius;
      const y = position.y - 6 + Math.sin(angle) * radius * 0.77;
      const size = (i % 2 ? 3.1 : 5.3) * Math.sin(age * Math.PI);
      context.save();
      context.globalAlpha = Math.sin(age * Math.PI);
      context.fillStyle = i % 2 ? '#fff3be' : '#fff';
      context.strokeStyle = '#ebc76d7d';
      context.lineWidth = 0.65;
      context.beginPath();
      context.moveTo(x, y - size);
      context.lineTo(x + size * 0.22, y - size * 0.22);
      context.lineTo(x + size, y);
      context.lineTo(x + size * 0.22, y + size * 0.22);
      context.lineTo(x, y + size);
      context.lineTo(x - size * 0.22, y + size * 0.22);
      context.lineTo(x - size, y);
      context.lineTo(x - size * 0.22, y - size * 0.22);
      context.closePath();
      context.fill();
      context.stroke();
      context.restore();
    }
  }

  function drawStream(from, to, color, progress, side) {
    const start = clamp((progress - 0.86) / 0.14);
    const end = clamp(progress / 0.13);
    if (start >= end) return;
    const pigment = colors[color];
    const x0 = from.x + side * 3;
    const y0 = from.y + 1;
    const x1 = mix(x0, to.x, 0.61);
    const y1 = from.y - 10;
    const y2 = to.y + 15;
    const sample = t => {
      const u = 1 - t;
      return { x: u * u * x0 + 2 * u * t * x1 + t * t * to.x, y: u * u * y0 + 2 * u * t * y1 + t * t * y2 };
    };
    const trace = (offset, stroke, weight) => {
      context.beginPath();
      for (let i = 0; i <= 20; i++) {
        const t = mix(start, end, i / 20);
        const point = sample(t);
        context.lineTo(point.x + offset + Math.sin(t * 18 - progress * 37) * 0.65, point.y);
      }
      context.strokeStyle = stroke;
      context.lineWidth = weight;
      context.stroke();
    };
    const gradient = context.createLinearGradient(x0, y0, to.x, y2);
    gradient.addColorStop(0, pigment.base);
    gradient.addColorStop(0.43, pigment.light);
    gradient.addColorStop(1, pigment.base);
    context.save();
    context.lineCap = 'round';
    context.globalAlpha = 0.48;
    trace(0, pigment.light, 10.5);
    context.globalAlpha = 0.88;
    trace(0, gradient, 6.5);
    trace(-side * 1.5, '#ffffffe6', 1.35);
    for (let i = 0; i < 4; i++) {
      const t = (progress * 5.6 + i * 0.24) % 1;
      if (t <= start || t >= end) continue;
      const point = sample(t);
      context.fillStyle = '#ffffffe0';
      context.beginPath();
      context.ellipse(point.x + side * 0.85, point.y, 0.75, 1.65, -side * 0.35, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  function movingPose(source, target, animation, time) {
    const { approach, flow, back, reduced } = animation;
    if (reduced) return { ...source, angle: 0, side: 1 };
    const edge = target.x - source.x;
    const side = Math.abs(edge) > 1 ? Math.sign(edge) : target.x < width / 2 ? -1 : 1;
    const amount = time < approach ? ease(clamp(time / approach)) :
      time < approach + flow ? 1 : 1 - ease(clamp((time - approach - flow) / back));
    const sway = time > approach && time < approach + flow ? Math.sin((time - approach) / flow * Math.PI) * 0.075 : 0;
    const hoverX = target.x - side * (17 + target.w * 0.31);
    const hoverY = target.y - (28 + target.w * 0.22);
    return {
      ...source, side,
      x: mix(source.x, hoverX, amount),
      y: mix(source.y - 8, hoverY, amount) - Math.sin(amount * Math.PI) * 10 + 8 * (1 - amount) * Number(time >= approach),
      angle: side * (amount * 1.08 + sway)
    };
  }

  function render(now) {
    frameId = 0;
    const elapsed = previousFrame ? clamp(now - previousFrame, 0, 34) : 17;
    previousFrame = now;
    if (!width || !height) return;
    if (invalid && now - invalid.at >= 270) invalid = null;
    let animation = flight;
    let time = 0;
    if (animation) {
      time = Math.max(0, now - animation.at);
      const flowEnd = animation.approach + animation.flow;
      if (!animation.committed && time >= flowEnd) {
        animation.committed = true;
        state = animation.next;
        updateControls();
      }
      if (animation.sealed.length && !animation.corkPlayed && time >= flowEnd + (animation.reduced ? 0 : 110)) {
        animation.corkPlayed = true;
        audio.seal();
      }
      if (time >= animation.end) {
        finishPour(animation);
        animation = null;
      }
    }

    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);
    drawShelves();
    let pending = false;
    const from = animation?.plan.from;
    const to = animation?.plan.to;
    const flowTime = animation ? time - animation.approach : 0;
    const amount = animation ? clamp(flowTime / animation.flow) : 0;
    const settleTime = animation ? flowTime - animation.flow : 0;
    const moving = animation && (!animation.committed || settleTime < animation.back);
    for (let i = 0; i < positions.length; i++) {
      const active = selected === i;
      const hovering = hovered === i && !engine.isSealed(state.bottles[i]);
      const targetLift = reducedMotion() ? 0 : active ? 9 : hovering ? 2 : 0;
      const previous = lift[i] || 0;
      const smoothed = mix(previous, targetLift, 1 - Math.exp(-elapsed / 50));
      lift[i] = Math.abs(smoothed - targetLift) <= 0.15 ? targetLift : smoothed;
      pending ||= lift[i] !== targetLift;
      drawSeat(positions[i], active, hovering);
    }
    for (let i = 0; i < positions.length; i++) {
      if (moving && i === from) continue;
      const origin = positions[i];
      const shakeAge = invalid?.index === i ? clamp((now - invalid.at) / 270) : 1;
      const shake = reducedMotion() ? 0 : (1 - shakeAge) * Math.sin(shakeAge * Math.PI * 5) * 5;
      const position = { ...origin, x: origin.x + shake, y: origin.y - lift[i] };
      let bands = pack(state.bottles[i]);
      let cork = Number(engine.isSealed(state.bottles[i]));
      let ripple;
      let bubbles;
      if (i === to && animation && !animation.committed) {
        const target = animation.before.bottles[to];
        const added = Array.from({ length: animation.plan.count }, () => ({ color: animation.plan.color, hidden: false }));
        bands = pack(target.concat(added), target.length + animation.plan.count * ease(amount));
      }
      if (i === to && animation && !animation.reduced && flowTime > 0) {
        const strength = Math.sin(amount * Math.PI) * 0.65 + 0.35 * (settleTime <= 0 ? 1 : Math.exp(-settleTime / 110));
        ripple = { strength, phase: flowTime / 34 };
        bubbles = { time: flowTime, duration: animation.flow };
      }
      const newlySealed = animation?.sealed.includes(i) && animation.committed;
      if (newlySealed && !animation.reduced) cork = clamp(settleTime / 135);
      drawBottle(position, bands, { cork, active: selected === i, ripple, bubbles });
      if (newlySealed && !animation.reduced) drawSparkles(position, clamp((settleTime - 95) / 335));
    }
    if (moving) {
      const { plan, before, next } = animation;
      const origin = positions[from];
      const target = positions[to];
      const pose = movingPose(origin, target, animation, time);
      const sample = before.bottles[from];
      const units = sample.length - ease(amount) * plan.count;
      const exposed = Math.ceil(units - 0.0001) - 1;
      const revealed = new Set();
      if (sample[exposed]?.hidden && amount > 0) revealed.add(exposed);
      const bands = animation.committed ? pack(next.bottles[from]) : pack(sample, units, revealed);
      if (amount > 0 && amount < 1 && !animation.reduced) {
        drawStream(pose, target, plan.color, amount, pose.side);
      }
      drawBottle(pose, bands, {
        angle: pose.angle, active: true,
        ripple: animation.reduced ? undefined : { strength: Math.sin(amount * Math.PI) * 0.28, phase: time / 65 }
      });
    }
    if (animation || pending || (invalid && !reducedMotion())) schedule();
  }

  audio.setMuted(save.muted);
  syncSettings();
  updateControls();
  layout();
  const resize = () => {
    if (stage.clientWidth !== width || Math.min(window.devicePixelRatio || 1, 2.5) !== pixelRatio) layout();
  };
  new ResizeObserver(resize).observe(stage);
  window.addEventListener('resize', resize);
})();
