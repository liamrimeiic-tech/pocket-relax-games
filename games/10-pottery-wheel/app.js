(function () {
  'use strict';

  const engine = window.PotteryEngine;
  const { levels, glazes } = window.PotteryLevels;
  const renderer = window.PotteryRenderer;
  const audio = window.PotteryAudio.createAudio();
  const { PHASE, PASS_SCORE, clamp } = engine;
  const levelById = new Map(levels.map(level => [level.id, level]));
  const glazeById = new Map(glazes.map(glaze => [glaze.id, glaze]));
  const storageKey = 'sushou-pottery-wheel-v1';
  const $ = id => document.getElementById(id);
  const canvas = $('wheel');
  const stage = renderer.createStage(canvas);
  const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const dateFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
  let visible = 'workshop';
  let pointer = null;
  let keyboard = false;
  let band = 0.5;
  let effect = null;
  let frame = 0;
  let clock = 0;
  let previousTime = 0;
  let persistTimer = 0;
  let drawnPreview = null;
  const glazeControls = new Map();

  function load() {
    const state = { selection: levels[0].id, lastCommission: levels[0].id, drafts: {}, shelf: [], sound: false, motion: null, guide: true };
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (!saved || typeof saved !== 'object') return state;
      if (saved.selection === 'free' || levelById.has(saved.selection)) state.selection = saved.selection;
      if (levelById.has(saved.lastCommission)) state.lastCommission = saved.lastCommission;
      state.sound = saved.sound === true;
      state.motion = typeof saved.motion === 'boolean' ? saved.motion : null;
      state.guide = saved.guide !== false;
      for (const [key, draft] of Object.entries(saved.drafts ?? {})) {
        if (key !== 'free' && !levelById.has(key)) continue;
        if (draft?.levelId !== (key === 'free' ? null : key) || !engine.validProfile(draft.profile)
          || !Object.values(PHASE).includes(draft.phase) || !glazeById.has(draft.glazeId)) continue;
        state.drafts[key] = draft;
      }
      if (Array.isArray(saved.shelf)) state.shelf = saved.shelf.filter(piece => piece && typeof piece.id === 'string'
        && typeof piece.title === 'string' && Number.isFinite(piece.date) && glazeById.has(piece.glazeId)
        && engine.validProfile(piece.profile) && (piece.levelId === null || levelById.has(piece.levelId)));
    } catch {
      $('notice').textContent = '暂时无法读取本地存档。';
      $('notice').hidden = false;
    }
    return state;
  }

  const state = load();
  const level = () => levelById.get(state.selection) ?? null;
  const session = () => state.drafts[state.selection] ??= engine.createSession(level());
  const reduced = () => state.motion ?? systemMotion.matches;

  function persist() {
    if (persistTimer) clearTimeout(persistTimer);
    persistTimer = 0;
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      $('notice').hidden = true;
    } catch {
      $('notice').textContent = '浏览器未能保存陶房进度。本页打开时仍可照常制作和保存留影。';
      $('notice').hidden = false;
    }
  }

  function announce(message) { $('announcement').textContent = message; }

  function button(label, className) {
    const item = document.createElement('button');
    item.type = 'button'; item.className = className; item.textContent = label;
    return item;
  }

  function currentPiece() {
    return state.shelf.find(piece => piece.id === session().pieceId);
  }

  function frameAt(now) {
    frame = 0;
    if (visible !== 'workshop') return;
    const draft = session();
    const spinning = draft.phase === PHASE.SHAPE && !reduced();
    if (spinning && previousTime) clock += Math.min((now - previousTime) / 1000, 0.05);
    previousTime = now;
    let animation = null;
    if (effect) {
      const progress = (now - effect.started) / effect.duration;
      if (!reduced() && progress < 1) animation = { kind: effect.kind, progress: Math.max(0, progress) };
      else effect = null;
    }
    stage.draw(draft, level(), {
      clock,
      target: draft.phase === PHASE.SHAPE && state.guide,
      touch: pointer ?? (keyboard && draft.phase === PHASE.SHAPE ? { height: band, side: 1, guide: true } : null),
      effect: animation,
    });
    if (spinning || animation) requestDraw();
    else previousTime = 0;
  }

  function requestDraw() {
    if (!frame && visible === 'workshop') frame = requestAnimationFrame(frameAt);
  }

  function updateControls() {
    $('sound').setAttribute('aria-pressed', String(state.sound));
    $('motion').setAttribute('aria-pressed', String(reduced()));
    $('guide').setAttribute('aria-pressed', String(state.guide));
    audio.configure(state.sound, visible === 'workshop' && session().phase === PHASE.SHAPE && !document.hidden);
  }

  function updateScore() {
    const selected = level();
    const score = engine.similarity(session().profile, selected?.profile);
    if (selected) {
      $('score').firstChild.nodeValue = String(score);
      $('similarity-bar').value = score;
      $('threshold').textContent = score >= PASS_SCORE ? '轮廓已达标，可以停轮。' : `达到 ${PASS_SCORE}% 即可停轮定型`;
    }
    $('stop').disabled = Boolean(selected) && score < PASS_SCORE;
  }

  function updateWorkshop() {
    const selected = level();
    const draft = session();
    const shaping = draft.phase === PHASE.SHAPE;
    const glazing = draft.phase === PHASE.GLAZE;
    const fired = draft.phase === PHASE.FIRED;
    $('commission-tab').toggleAttribute('aria-current', Boolean(selected));
    $('free-tab').toggleAttribute('aria-current', !selected);
    for (const tab of ['commission-tab', 'free-tab']) if ($(tab).hasAttribute('aria-current')) $(tab).setAttribute('aria-current', 'page');

    $('intro-text').textContent = selected ? '循着古瓷的轮廓，把一捧湿泥慢慢拉成器。' : '从一捧湿泥开始，器物的轮廓由你决定。';
    $('level-index').textContent = selected ? `委托 ${String(levels.indexOf(selected) + 1).padStart(2, '0')} / ${levels.length}` : '自由拉坯';
    $('level-title').textContent = selected?.title ?? '你手里的泥';
    $('level-description').textContent = selected?.description ?? '从足底到口沿，每一段都可以推宽或收窄。';
    $('tip').textContent = selected?.tip ?? '拉出满意的轮廓后，随时可以停轮选釉。';
    $('piece-preview').hidden = !selected;
    if (selected && drawnPreview !== selected.id) {
      renderer.thumbnail($('piece-preview'), selected.profile, selected.glazeId, selected);
      drawnPreview = selected.id;
    }
    $('similarity-section').hidden = !selected;
    $('guide').hidden = !selected || !shaping;
    $('shape-panel').hidden = !shaping;
    $('glaze-panel').hidden = !glazing;
    $('fired-panel').hidden = !fired;
    $('step-shape').classList.toggle('done', !shaping);
    $('step-shape').toggleAttribute('aria-current', shaping);
    if (shaping) $('step-shape').setAttribute('aria-current', 'step');
    $('step-glaze').setAttribute('aria-current', 'step');
    if (shaping) $('step-glaze').removeAttribute('aria-current');
    canvas.toggleAttribute('data-resting', !shaping);
    canvas.tabIndex = shaping ? 0 : -1;
    canvas.setAttribute('aria-label', shaping ? '陶坯。上和下选择高度，左键向内收，右键向外推。' : '陶器预览');
    $('stage-status').toggleAttribute('data-resting', !shaping);
    $('stage-status').lastChild.nodeValue = shaping ? '陶轮运转中' : glazing ? '陶轮已停' : '出窑成器';
    if (shaping) {
      $('stage-instructions').replaceChildren('向内拖收腰', Object.assign(document.createElement('span'), { className: 'hint-dot', textContent: '·' }), '向外拖鼓腹');
    } else {
      $('stage-instructions').textContent = fired ? glazeById.get(draft.glazeId).title : draft.poured ? '已淋釉，待入窑' : '陶坯待上釉';
    }
    updateScore();
    const glaze = glazeById.get(draft.glazeId);
    if (glazing) {
      for (const [id, control] of glazeControls) control.setAttribute('aria-pressed', String(id === draft.glazeId));
      $('glaze-note').textContent = draft.poured ? `已淋上${glaze.title}，可以入窑烧制。` : `${glaze.note}。${selected?.glazeId === glaze.id ? '此器型推荐用釉。' : ''}`;
      $('pour').disabled = draft.poured;
      $('fire').disabled = !draft.poured;
    }
    if (fired) {
      $('fired-name').textContent = selected?.title ?? '自在手作';
      const score = currentPiece()?.score;
      $('fired-note').textContent = `${glaze.title}${typeof score === 'number' ? ` · 相似度 ${score}%` : ''}。作品已收入博古架。`;
      $('save-png').disabled = !currentPiece();
      $('replay').hidden = !selected;
      $('next').textContent = selected ? (levels.indexOf(selected) === levels.length - 1 ? '返回器型图谱' : '下一款委托 →') : '再取一捧泥 →';
    }
    updateControls();
    requestDraw();
  }

  function openWorkshop(selection) {
    if (levelById.has(selection)) state.lastCommission = selection;
    visible = 'workshop';
    state.selection = selection;
    effect = null;
    pointer = null;
    band = 0.5;
    $('shelf').hidden = true;
    $('workshop').hidden = false;
    $('shelf-tab').removeAttribute('aria-current');
    stage.resize();
    updateWorkshop();
    persist();
  }

  function savePortrait(piece) {
    const portrait = renderer.portrait(piece, levelById.get(piece.levelId), dateFormat.format(piece.date));
    const link = document.createElement('a');
    link.download = `素手陶轮-${piece.title}-${glazeById.get(piece.glazeId).title}.png`;
    link.href = portrait.toDataURL('image/png');
    document.body.append(link);
    link.click();
    link.remove();
    announce('已生成陶器留影。');
  }

  function openShelf(focus = true) {
    visible = 'shelf';
    effect = null;
    previousTime = 0;
    $('shelf').hidden = false;
    $('workshop').hidden = true;
    $('commission-tab').removeAttribute('aria-current');
    $('free-tab').removeAttribute('aria-current');
    $('shelf-tab').setAttribute('aria-current', 'page');
    $('shelf-description').textContent = state.shelf.length ? `已收藏 ${state.shelf.length} 件亲手烧成的陶器。` : '从陶轮到窑火，每件烧成的作品都会收藏在这里。';
    const grid = $('shelf-grid');
    grid.replaceChildren();
    if (!state.shelf.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = '博古架还空着，回陶轮烧一件自己的器物吧。';
      grid.append(empty);
    }
    for (const piece of state.shelf.slice().reverse()) {
      const card = document.createElement('article');
      card.className = 'shelf-card';
      const preview = document.createElement('canvas');
      preview.width = 360; preview.height = 252;
      preview.setAttribute('aria-hidden', 'true');
      renderer.thumbnail(preview, piece.profile, piece.glazeId, levelById.get(piece.levelId));
      const title = document.createElement('h2');
      title.textContent = piece.title;
      const info = document.createElement('p');
      info.className = 'muted';
      info.textContent = `${glazeById.get(piece.glazeId).title}${typeof piece.score === 'number' ? ` · ${piece.score}%` : ''} · ${dateFormat.format(piece.date)}`;
      const download = button('保存留影', 'outline wide');
      download.setAttribute('aria-label', `保存${piece.title}留影`);
      download.addEventListener('click', () => savePortrait(piece));
      card.append(preview, title, info, download);
      grid.append(card);
    }
    if (focus) $('shelf-title').focus();
    updateControls();
  }

  function openCatalog() {
    const grid = $('catalog-grid');
    grid.replaceChildren();
    const complete = new Set(state.shelf.map(piece => piece.levelId));
    for (const [index, item] of levels.entries()) {
      const card = button('', 'catalog-card');
      if (item.id === state.selection) card.setAttribute('aria-current', 'true');
      const preview = document.createElement('canvas');
      preview.width = 165; preview.height = 120;
      preview.setAttribute('aria-hidden', 'true');
      renderer.thumbnail(preview, item.profile, item.glazeId, item);
      const title = document.createElement('strong');
      title.textContent = item.title;
      const caption = document.createElement('span');
      caption.textContent = `${String(index + 1).padStart(2, '0')} · ${complete.has(item.id) ? '已出窑' : '委托'}`;
      card.append(preview, title, caption);
      card.addEventListener('click', () => {
        $('catalog').close();
        openWorkshop(item.id);
        $('open-catalog').focus();
      });
      grid.append(card);
    }
    $('catalog').showModal();
  }

  function action(type, options = {}) {
    const draft = session();
    const updated = engine.transition(draft, { type, ...options }, level());
    if (updated === draft) return false;
    state.drafts[state.selection] = updated;
    if (type === 'pull') {
      if (!persistTimer) persistTimer = setTimeout(persist, 260);
      updateScore();
      requestDraw();
      return true;
    }
    if (type === 'fire') {
      const date = Date.now();
      const id = `${date}-${state.shelf.length + 1}`;
      updated.pieceId = id;
      state.shelf.push(engine.makePiece(updated, level(), id, date));
    }
    persist();
    updateWorkshop();
    return true;
  }

  function playEffect(kind, duration) {
    effect = { kind, duration, started: performance.now() };
    audio[kind]();
    requestDraw();
  }

  function pullAt(height, strength) {
    if (strength && action('pull', { height, amount: strength })) audio.movement(Math.abs(strength));
  }

  function pointerCoords(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', event => {
    if (pointer || event.button !== 0 || session().phase !== PHASE.SHAPE) return;
    const { x, y } = pointerCoords(event);
    const g = stage.geometry(level());
    const rimExtension = session().profile.at(-1) * g.scale * 0.23;
    if (Math.abs(x - g.x) > g.scale * 1.5 || y < g.base - g.height - rimExtension - 12 || y > g.base + 20) return;
    const height = clamp((g.base - y) / g.height, 0, 1);
    keyboard = false;
    pointer = { id: event.pointerId, x, side: x < g.x ? -1 : 1, height };
    canvas.setPointerCapture(event.pointerId);
    audio.unlock();
    requestDraw();
  });

  canvas.addEventListener('pointermove', event => {
    if (event.pointerId !== pointer?.id) return;
    const { x, y } = pointerCoords(event);
    const g = stage.geometry(level());
    const dx = (x - pointer.x) * pointer.side;
    const height = clamp((g.base - y) / g.height, 0, 1);
    // 大步拖动细分为数次连续推拉，保持触屏和鼠标的力度一致。
    const count = Math.max(1, Math.ceil(Math.abs(dx) / (g.scale * engine.MAX_PULL * 0.8)));
    for (let i = 1; i <= count; i++) {
      const t = pointer.height + (height - pointer.height) * i / count;
      pullAt(t, dx / count / g.scale);
    }
    pointer.x = x;
    pointer.height = height;
    requestDraw();
  });

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, event => {
    if (event.pointerId !== pointer?.id) return;
    pointer = null;
    if (persistTimer) persist();
    requestDraw();
  });

  canvas.addEventListener('focus', () => {
    keyboard = canvas.matches(':focus-visible');
    requestDraw();
  });
  canvas.addEventListener('blur', () => { keyboard = false; requestDraw(); });
  canvas.addEventListener('keydown', event => {
    if (session().phase !== PHASE.SHAPE || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    keyboard = true;
    audio.unlock();
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      band = clamp(band + (event.key === 'ArrowUp' ? 1 : -1) / (engine.SEGMENTS - 1), 0, 1);
      announce(`触点在距足底 ${Math.round(band * 100)}% 的高度。`);
    } else {
      pullAt(band, event.key === 'ArrowRight' ? 0.032 : -0.032);
      const score = engine.similarity(session().profile, level()?.profile);
      announce(score === null ? (event.key === 'ArrowRight' ? '已推宽。' : '已收窄。') : `相似度 ${score}%。`);
    }
    requestDraw();
  });

  for (const glaze of glazes) {
    const control = button(glaze.title, 'glaze-chip');
    const color = document.createElement('span');
    color.className = 'swatch';
    color.style.background = `radial-gradient(circle at 34% 25%, ${glaze.colors[2]}, ${glaze.colors[3]} 41%, ${glaze.colors[0]} 93%)`;
    color.setAttribute('aria-hidden', 'true');
    control.prepend(color);
    control.addEventListener('click', () => action('choose', { glazeId: glaze.id }));
    glazeControls.set(glaze.id, control);
    $('glaze-options').append(control);
  }

  $('commission-tab').addEventListener('click', () => openWorkshop(state.lastCommission));
  $('free-tab').addEventListener('click', () => openWorkshop('free'));
  $('shelf-tab').addEventListener('click', () => openShelf());
  $('fired-shelf').addEventListener('click', () => openShelf());
  $('back-to-wheel').addEventListener('click', () => {
    openWorkshop(state.selection);
    $(state.selection === 'free' ? 'free-tab' : 'commission-tab').focus();
  });
  $('open-catalog').addEventListener('click', openCatalog);
  $('open-help').addEventListener('click', () => $('help').showModal());
  $('guide').addEventListener('click', () => {
    state.guide = !state.guide;
    persist(); updateControls(); requestDraw();
  });
  $('sound').addEventListener('click', () => {
    state.sound = !state.sound;
    persist(); updateControls(); audio.unlock();
  });
  $('motion').addEventListener('click', () => {
    state.motion = !reduced();
    persist(); updateControls(); requestDraw();
  });
  systemMotion.addEventListener('change', () => { updateControls(); requestDraw(); });
  $('reset').addEventListener('click', () => {
    state.drafts[state.selection] = engine.createSession(level());
    band = 0.5;
    persist(); updateWorkshop(); announce('已换上一捧新泥。');
  });
  $('stop').addEventListener('click', () => {
    audio.unlock();
    if (action('stop')) {
      glazeControls.get(session().glazeId).focus();
      announce('已停轮，可以选釉。');
    }
  });
  $('pour').addEventListener('click', () => {
    audio.unlock();
    if (action('pour')) {
      playEffect('pour', 1030);
      $('fire').focus();
      announce('已淋釉，可以入窑。');
    }
  });
  $('fire').addEventListener('click', () => {
    audio.unlock();
    if (action('fire')) {
      playEffect('fire', 1200);
      $('save-png').focus();
      announce('作品已烧成并收入博古架。');
    }
  });
  $('save-png').addEventListener('click', () => savePortrait(currentPiece()));
  function freshClay() {
    state.drafts[state.selection] = engine.createSession(level());
    openWorkshop(state.selection);
    canvas.focus();
  }
  $('replay').addEventListener('click', freshClay);
  $('next').addEventListener('click', () => {
    if (!level()) {
      freshClay();
    } else {
      const next = levels[levels.indexOf(level()) + 1];
      if (next) { openWorkshop(next.id); canvas.focus(); }
      else openCatalog();
    }
  });
  new ResizeObserver(() => { stage.resize(); requestDraw(); }).observe(canvas);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && persistTimer) persist();
    updateControls();
  });
  window.addEventListener('pagehide', () => { if (persistTimer) persist(); });
  stage.resize();
  updateWorkshop();
})();
