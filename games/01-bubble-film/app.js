(function () {
  'use strict';

  const { levels, tools, daily } = window.FilmLevels;
  const engine = window.FilmEngine;
  const drawing = window.FilmRenderer;
  const storageKey = 'film-light-workshop.v1';
  const byId = id => document.getElementById(id);
  const number = value => String(value).padStart(2, '0');
  const canvas = byId('surface');
  const stage = canvas.parentElement;
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const toolButtons = Array.from(document.querySelectorAll('[data-tool]'));
  const statsNodes = {
    percent: byId('percent'), flat: byId('flat'), remaining: byId('remaining'),
    bar: byId('progress'), fill: byId('progress-fill')
  };
  const keys = new Set();
  const arrows = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
  const blank = () => ({ completed: [], drafts: {}, current: 1, sound: true, weak: false });
  let canSave = true;

  function load() {
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored === null) return blank();
      const raw = JSON.parse(stored);
      if (raw && Array.isArray(raw.completed)) {
        const drafts = raw.drafts && typeof raw.drafts === 'object' ? raw.drafts : {};
        return { ...blank(), ...raw, drafts };
      }
    } catch {
      // 读取受限时保留当前页面的进度。
    }
    // 无法识别原存档时，不用空白进度覆盖它。
    canSave = false;
    return blank();
  }

  const profile = load();
  const audio = window.FilmAudio.create(profile.sound);
  const renderer = drawing.create(canvas);
  const effects = { trails: [], tool: null, sparks: [], shine: 0, reduced: false };
  const today = daily();
  let level;
  let state;
  let lastNumbers;
  let mode = 'blade';
  let pointer;
  let keyPosition;
  let angle = 0;
  let time;
  let dirty = true;
  let lastSave = 0;
  let microHint = false;

  function persist(keepDraft = true) {
    if (keepDraft && state) profile.drafts[level.id] = engine.snapshot(state);
    if (!canSave) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(profile));
    } catch {
      // 存储不可用时保留当前页面的进度。
    }
  }

  const gallery = byId('gallery-grid');
  const cards = levels.map(item => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gallery-card';
    button.innerHTML = '<canvas aria-hidden="true"></canvas><span class="card-index" aria-hidden="true"></span>' +
      '<span class="card-caption"><span><strong></strong><small></small></span><span class="card-check" aria-hidden="true" hidden>✓</span></span>';
    button.querySelector('.card-index').textContent = number(item.id);
    button.querySelector('strong').textContent = item.title;
    button.querySelector('small').textContent = item.material;
    drawing.thumbnail(button.querySelector('canvas'), item);
    button.addEventListener('click', () => select(item, true));
    gallery.append(button);
    return button;
  });

  function updateGallery() {
    byId('gallery-count').textContent = `已完成 ${profile.completed.length} / ${levels.length}`;
    cards.forEach((card, index) => {
      const item = levels[index];
      const completed = profile.completed.includes(item.id);
      if (item.id === level.id) card.setAttribute('aria-current', 'true');
      else card.removeAttribute('aria-current');
      card.querySelector('.card-check').hidden = !completed;
      card.setAttribute('aria-label', `${number(item.id)} ${item.title}，${item.material}${completed ? '，已完成' : ''}`);
    });
  }

  function announce(message) {
    byId('announcement').textContent = message;
  }

  function updateNumbers() {
    const numbers = engine.stats(state);
    if (!lastNumbers || lastNumbers.percent !== numbers.percent) {
      statsNodes.percent.textContent = numbers.percent;
      statsNodes.fill.style.width = `${numbers.percent}%`;
      statsNodes.bar.setAttribute('aria-valuenow', numbers.percent);
    }
    if (!lastNumbers || lastNumbers.flat !== numbers.flat) statsNodes.flat.textContent = `${numbers.flat}%`;
    if (!lastNumbers || lastNumbers.remaining !== numbers.remaining) statsNodes.remaining.textContent = numbers.remaining;
    const highlight = numbers.remaining <= 3 && state.bubbles.some(b => b.r <= tools.heat.maxRadius);
    if (!lastNumbers || lastNumbers.complete !== numbers.complete || highlight !== microHint) {
      microHint = highlight;
      byId('stage-status').textContent = numbers.complete ? '完美贴合' : '贴合中';
      byId('stage-badge').classList.toggle('is-complete', numbers.complete);
      byId('save').hidden = !numbers.complete;
      byId('next').hidden = !numbers.complete;
      updateTool();
    }
    lastNumbers = numbers;
  }

  function updateTool() {
    toolButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.tool === mode)));
    byId('tool-detail').textContent = tools[mode].detail;
    byId('stage-hint').textContent = state.complete ? '膜面通透无泡，可以保存这件作品'
      : microHint ? '用热风罩住亮圈里的小气泡，按住片刻' : {
      blade: '按住膜面拖动，把气泡推向膜边', fine: '沿边角慢推，或停住刮板压导气泡', heat: '把热风罩住微泡，按住片刻'
    }[mode];
  }

  function releasePointer() {
    if (!pointer) return;
    if (!state.complete && pointer.pending.length) readPointer(1 / 60);
    const id = pointer.id;
    pointer = null;
    state.hold = 0;
    if (canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
    canvas.classList.remove('is-dragging');
    effects.tool = null;
    audio.friction(0, mode);
    dirty = true;
  }

  function select(item, scroll = false, reset = false) {
    releasePointer();
    if (level && !reset) persist();
    level = item;
    profile.current = item.id;
    if (reset) delete profile.drafts[item.id];
    state = engine.create(item, profile.drafts[item.id]);
    lastNumbers = null;
    keys.clear();
    keyPosition = { x: item.width / 2, y: item.height / 2 };
    mode = 'blade';
    angle = 0;
    effects.trails.length = 0;
    effects.tool = null;
    effects.sparks = [];
    effects.shine = 0;
    renderer.setLevel(item);
    byId('stage-index').textContent = number(item.id);
    byId('stage-title').textContent = item.title;
    byId('stage-material').textContent = item.material;
    updateNumbers();
    updateGallery();
    if (scroll) {
      canvas.focus({ preventScroll: true });
      stage.scrollIntoView({ block: window.innerWidth <= 540 ? 'start' : 'center', behavior: effects.reduced ? 'instant' : 'smooth' });
    }
    if (scroll || reset) announce(reset ? `已重铺${item.title}的膜面` : `已切换到${item.title}，${item.material}`);
    persist();
    dirty = true;
  }

  function refreshSettings() {
    effects.reduced = profile.weak || media.matches;
    if (effects.reduced) {
      effects.trails.length = 0;
      effects.sparks.length = 0;
      effects.shine = 0;
    }
    document.documentElement.dataset.reducedMotion = String(effects.reduced);
    byId('motion').setAttribute('aria-pressed', String(effects.reduced));
    byId('motion').title = media.matches ? '已跟随系统的减少动态效果设置' : '减少流光和弹出动画';
    byId('sound').setAttribute('aria-pressed', String(profile.sound));
    byId('sound-text').textContent = profile.sound ? '音效开启' : '音效关闭';
    dirty = true;
  }

  function process(events) {
    for (const event of events) {
      audio.play(event.type, event.r);
      if (event.type === 'complete') {
        if (!profile.completed.includes(level.id)) profile.completed.push(level.id);
        effects.shine = effects.reduced ? 0 : 1;
        updateGallery();
        announce(`${level.title}已完美贴合，贴合度百分之百，可以保存作品。`);
        persist();
      } else if (!effects.reduced) {
        effects.sparks.push({ ...event, life: 0.46 });
      }
    }
  }

  function animateStroke(from, to, dt) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const distance = Math.hypot(dx, dy);
    if (distance >= 0.2) angle = Math.atan2(dy, dx);
    if (!state.complete) {
      process(engine.step(state, { from, to, mode }, dt));
      if (state.complete) audio.friction(0, mode);
      if (!effects.reduced && mode !== 'heat' && distance >= 0.2) {
        effects.trails.push({ ...from, angle, distance, span: tools[mode].span, age: 0 });
        if (effects.trails.length > 48) effects.trails.shift();
      }
    }
    if (mode !== 'heat' && state.hold > (mode === 'fine' ? 0.25 : 0.42)) {
      const edge = engine.nearestEdge(state, to);
      angle = Math.atan2(edge.y, edge.x);
    }
    effects.tool = state.complete ? null : { ...to, mode, angle, hold: state.hold };
    dirty = true;
  }

  function readPointer(dt) {
    const pending = pointer.pending.splice(0);
    if (!pending.length) pending.push(pointer.last);
    let total = 0;
    let from = pointer.last;
    for (const point of pending) {
      total += Math.hypot(point.x - from.x, point.y - from.y);
      from = point;
    }
    audio.friction(total / dt, mode);
    for (const point of pending) {
      const length = Math.hypot(point.x - pointer.last.x, point.y - pointer.last.y);
      if (total && !length) continue;
      animateStroke(pointer.last, point, total ? dt * length / total : dt);
      pointer.last = point;
      if (state.complete) break;
    }
  }

  function readKeyboard(dt) {
    const { x: dx, y: dy } = renderer.direction(
      Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft')),
      Number(keys.has('ArrowDown')) - Number(keys.has('ArrowUp')));
    const from = keyPosition;
    const speed = 315 * dt / (dx && dy ? Math.SQRT2 : 1);
    keyPosition = {
      x: Math.max(-41, Math.min(level.width + 41, from.x + dx * speed)),
      y: Math.max(-41, Math.min(level.height + 41, from.y + dy * speed))
    };
    if (keys.has(' ')) {
      audio.friction(Math.hypot(keyPosition.x - from.x, keyPosition.y - from.y) / dt, mode);
      animateStroke(from, keyPosition, dt);
    } else {
      if (dx || dy) angle = Math.atan2(dy, dx);
      effects.tool = { ...keyPosition, mode, angle };
      audio.friction(0, mode);
      dirty = true;
    }
  }

  function tick(now) {
    const dt = time ? Math.min(Math.max((now - time) / 1000, 0.001), 0.033) : 1 / 60;
    time = now;
    if (effects.trails.length) {
      effects.trails = effects.trails.filter(trail => (trail.age += dt) < 0.23);
      dirty = true;
    }
    if (effects.shine > 0) {
      effects.shine = Math.max(0, effects.shine - dt / 1.05);
      dirty = true;
    }
    if (effects.sparks.length) {
      effects.sparks = effects.sparks.filter(spark => (spark.life -= dt) > 0);
      dirty = true;
    }
    if (pointer && !state.complete) readPointer(dt);
    else if (keys.size && !state.complete) readKeyboard(dt);
    else if (state.bubbles.some(bubble => Math.abs(bubble.vx) + Math.abs(bubble.vy) > 0.04 || bubble.squeeze > 0.006 || bubble.warmth > 0 || bubble.rebound > 0)) {
      process(engine.step(state, null, dt));
      dirty = true;
    }
    if ((pointer || keys.size) && now - lastSave > 1100) {
      persist();
      lastSave = now;
    }
    if (dirty) {
      updateNumbers();
      renderer.draw(state, effects);
      dirty = false;
    }
    requestAnimationFrame(tick);
  }

  function pointerPoint(event, rect) {
    const point = renderer.point(event.clientX, event.clientY, rect);
    return {
      x: Math.max(-96, Math.min(level.width + 96, point.x)),
      y: Math.max(-96, Math.min(level.height + 96, point.y))
    };
  }

  // 部分移动浏览器要到触摸结束才允许启动音频。
  document.addEventListener('pointerdown', audio.unlock, true);
  document.addEventListener('touchend', audio.unlock, { capture: true, passive: true });
  document.addEventListener('keydown', audio.unlock, true);
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  canvas.addEventListener('pointerdown', event => {
    if (pointer || !event.isPrimary || event.button !== 0 || state.complete) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    keys.clear();
    const point = pointerPoint(event);
    pointer = { id: event.pointerId, last: point, pending: [], threshold: event.pointerType === 'touch' ? 1.2 : 0.2 };
    state.hold = 0;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // 捕获不可用时仍由窗口接收后续移动和抬指。
    }
    canvas.classList.add('is-dragging');
    effects.tool = { ...point, mode, angle };
    dirty = true;
  });

  function queuePoint(event, rect) {
    const point = pointerPoint(event, rect);
    const previous = pointer.pending[pointer.pending.length - 1] || pointer.last;
    if (Math.hypot(point.x - previous.x, point.y - previous.y) >= pointer.threshold) pointer.pending.push(point);
  }

  window.addEventListener('pointermove', event => {
    if (!pointer || pointer.id !== event.pointerId || state.complete) return;
    const rect = canvas.getBoundingClientRect();
    for (const sample of event.getCoalescedEvents?.() || []) queuePoint(sample, rect);
    queuePoint(event, rect);
  });

  window.addEventListener('pointerup', event => {
    if (pointer?.id !== event.pointerId) return;
    if (!state.complete) queuePoint(event);
    releasePointer();
    persist();
  });

  function cancelPointer(event) {
    if (pointer?.id !== event.pointerId) return;
    releasePointer();
    persist();
  }

  window.addEventListener('pointercancel', cancelPointer);
  canvas.addEventListener('lostpointercapture', cancelPointer);

  canvas.addEventListener('keydown', event => {
    if ((!arrows.has(event.key) && event.key !== ' ') || pointer || state.complete) return;
    event.preventDefault();
    keys.add(event.key);
  });

  canvas.addEventListener('keyup', event => {
    if (!keys.delete(event.key)) return;
    event.preventDefault();
    if (event.key === ' ') {
      state.hold = 0;
      audio.friction(0, mode);
    }
    persist();
  });

  function stopInput() {
    releasePointer();
    keys.clear();
    effects.tool = null;
    state.hold = 0;
    audio.friction(0, mode);
    persist();
    dirty = true;
  }

  canvas.addEventListener('blur', stopInput);
  window.addEventListener('blur', stopInput);
  window.addEventListener('pagehide', stopInput);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopInput();
  });

  toolButtons.forEach(button => button.addEventListener('click', () => {
    releasePointer();
    mode = button.dataset.tool;
    state.hold = 0;
    updateTool();
    announce(`已选中${tools[mode].name}。${tools[mode].detail}`);
  }));

  byId('sound').addEventListener('click', () => {
    profile.sound = !profile.sound;
    audio.setEnabled(profile.sound);
    refreshSettings();
    persist(false);
  });
  byId('motion').addEventListener('click', () => {
    if (media.matches) {
      announce('弱动态已随系统开启。如需关闭，请调整系统动态效果设置。');
      return;
    }
    profile.weak = !profile.weak;
    refreshSettings();
    persist(false);
  });
  media.addEventListener('change', refreshSettings);
  byId('daily-title').textContent = today.title;
  byId('daily').addEventListener('click', () => select(today, true));
  byId('reset').addEventListener('click', () => select(level, false, true));
  byId('next').addEventListener('click', () => select(levels[level.id % levels.length], true));
  byId('save').addEventListener('click', () => {
    if (!state.complete) return;
    const link = document.createElement('a');
    link.download = `膜光工坊-${number(level.id)}-${level.title}.png`;
    link.href = renderer.exportWork();
    link.click();
    byId('stage-hint').textContent = '作品已准备为图片，请查看浏览器下载';
    announce('作品图片已交给浏览器下载。');
  });

  refreshSettings();
  select(levels.find(item => item.id === profile.current) || levels[0]);
  renderer.resize();
  new ResizeObserver(() => {
    if (renderer.resize() && (pointer || keys.size)) stopInput();
    dirty = true;
  }).observe(canvas);
  requestAnimationFrame(tick);
})();
