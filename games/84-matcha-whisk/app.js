/* 茶筅点茶打沫 — 界面控制器、触控手势与高触感 Canvas 2D 渲染器 */
(function () {
  'use strict';

  var SAVE_KEY = 'matcha-whisk-save-v1';

  var dataLib = window.MatchaWhiskLevels;
  var engineLib = window.MatchaWhiskEngine;
  var audioLib = window.MatchaWhiskAudio;

  if (!dataLib || !engineLib || !audioLib) {
    return;
  }

  var levels = dataLib.levels;
  var freeTemplate = dataLib.free;
  var audio = audioLib.createAudioEngine();

  /* 检测系统减弱动效偏好 */
  var prefersReducedMotion = false;
  try {
    if (window.matchMedia) {
      prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  } catch (_err) {
    prefersReducedMotion = false;
  }

  /* 安全读取本地存档 */
  function loadSave() {
    try {
      var rawText = window.localStorage.getItem(SAVE_KEY);
      if (!rawText) {
        var init = engineLib.normalizeSave(null);
        init.settings.reducedMotion = prefersReducedMotion;
        return init;
      }
      var parsed = JSON.parse(rawText);
      var norm = engineLib.normalizeSave(parsed);
      if (!parsed || !parsed.settings || typeof parsed.settings.reducedMotion !== 'boolean') {
        norm.settings.reducedMotion = prefersReducedMotion;
      }
      return norm;
    } catch (_err) {
      var fallback = engineLib.normalizeSave(null);
      fallback.settings.reducedMotion = prefersReducedMotion;
      return fallback;
    }
  }

  function persistSave() {
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch (_err) {
      /* 隐私模式或空间不足时静默忽略 */
    }
  }

  var save = loadSave();
  var reducedMotion = Boolean(save.settings.reducedMotion);
  audio.setMuted(Boolean(save.settings.muted));

  /* 当前运行态 */
  var currentMode = 'story'; /* 'story' | 'free' */
  var currentLevelIndex = 0;
  var freeBowlId = freeTemplate.defaultBowlId || 'matcha-05';
  var freeStrengthId = freeTemplate.defaultStrengthId || 'standard';
  var game = null;
  var activePointerId = null;
  var lastPointerMoveMs = 0;
  var primaryHoldingPour = false;
  var primaryPouredThisPress = false;
  var lastFrameTime = 0;
  var toastTimer = 0;
  var uiRefreshTimer = 0;
  var dustParticles = [];
  var steamWisps = [];
  var splashParticles = [];
  var floatingTexts = [];
  var cachedBgKey = '';
  var bgCacheCanvas = null;

  /* 绑定 DOM */
  var appShell = document.getElementById('appShell');
  var canvas = document.getElementById('teaCanvas');
  var ctx = canvas.getContext('2d');
  var canvasFrame = document.getElementById('canvasFrame');
  var toastHint = document.getElementById('toastHint');
  var guideLine = document.getElementById('guideLine');
  var progressText = document.getElementById('progressText');
  var modeTag = document.getElementById('modeTag');
  var bowlNameEl = document.getElementById('bowlName');
  var goalTag = document.getElementById('goalTag');
  var orderMeta = document.getElementById('orderMeta');
  var orderStars = document.getElementById('orderStars');
  var freeBar = document.getElementById('freeBar');
  var freeSummary = document.getElementById('freeSummary');
  var metric1Label = document.getElementById('metric1Label');
  var metric1Val = document.getElementById('metric1Val');
  var metric1Fill = document.getElementById('metric1Fill');
  var metric1Band = document.getElementById('metric1Band');
  var metric2Label = document.getElementById('metric2Label');
  var metric2Val = document.getElementById('metric2Val');
  var metric2Fill = document.getElementById('metric2Fill');
  var btnReset = document.getElementById('btnReset');
  var btnPrimary = document.getElementById('btnPrimary');
  var btnCatalog = document.getElementById('btnCatalog');
  var btnFree = document.getElementById('btnFree');
  var btnMute = document.getElementById('btnMute');
  var btnMotion = document.getElementById('btnMotion');
  var muteGlyph = document.getElementById('muteGlyph');
  var motionGlyph = document.getElementById('motionGlyph');
  var btnFreeConfig = document.getElementById('btnFreeConfig');

  var welcomeOverlay = document.getElementById('welcomeOverlay');
  var welcomeStats = document.getElementById('welcomeStats');
  var btnStartPlay = document.getElementById('btnStartPlay');
  var btnWelcomeCatalog = document.getElementById('btnWelcomeCatalog');
  var btnWelcomeFree = document.getElementById('btnWelcomeFree');

  var catalogOverlay = document.getElementById('catalogOverlay');
  var catalogSub = document.getElementById('catalogSub');
  var bowlGrid = document.getElementById('bowlGrid');
  var btnCloseCatalog = document.getElementById('btnCloseCatalog');

  var freeOverlay = document.getElementById('freeOverlay');
  var strengthGrid = document.getElementById('strengthGrid');
  var freeBowlGrid = document.getElementById('freeBowlGrid');
  var btnCloseFree = document.getElementById('btnCloseFree');
  var btnApplyFree = document.getElementById('btnApplyFree');

  var resultOverlay = document.getElementById('resultOverlay');
  var resultStamp = document.getElementById('resultStamp');
  var resultTitle = document.getElementById('resultTitle');
  var resultPoem = document.getElementById('resultPoem');
  var resultScore = document.getElementById('resultScore');
  var resultStars = document.getElementById('resultStars');
  var resultMetrics = document.getElementById('resultMetrics');
  var btnNextLevel = document.getElementById('btnNextLevel');
  var btnReplay = document.getElementById('btnReplay');
  var btnResultCatalog = document.getElementById('btnResultCatalog');

  var stageSteps = document.querySelectorAll('.stage-step');

  /* 画布逻辑尺寸（自适应 DPR） */
  var viewSize = 360;
  var bowlCx = 180;
  var bowlCy = 184;
  var bowlInnerR = 128;
  var bowlOuterR = 148;

  /* 寻找第一个未完成关卡 */
  function findFirstIncompleteIndex() {
    for (var i = 0; i < levels.length; i++) {
      if (save.completed.indexOf(levels[i].id) === -1) return i;
    }
    return 0;
  }

  function getLevelById(id) {
    for (var i = 0; i < levels.length; i++) {
      if (levels[i].id === id) return levels[i];
    }
    return levels[0];
  }

  function getStrengthById(id) {
    var list = freeTemplate.strengths || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return list[1] || list[0];
  }

  /* 构建自由模式混合配置 */
  function buildFreeConfig() {
    var bowl = getLevelById(freeBowlId);
    var strength = getStrengthById(freeStrengthId);
    return {
      id: 'free',
      index: 0,
      name: '自由点茶',
      bowlName: bowl.bowlName,
      origin: bowl.origin,
      teaGrade: strength.name,
      mode: 'free',
      modeLabel: '自由',
      foamGoalName: '随心赏沫',
      artPattern: bowl.artPattern,
      patternStyle: bowl.patternStyle,
      difficulty: 0,
      story: freeTemplate.story,
      tip: freeTemplate.tip,
      poem: bowl.poem,
      params: {
        powderTarget: strength.powderTarget,
        waterMin: strength.waterMin,
        waterMax: strength.waterMax,
        waterIdeal: strength.waterIdeal,
        targetFineness: 0.78,
        targetCoverage: 0.78,
        targetGather: 0.85,
        whiskSpeedBias: strength.whiskSpeedBias,
        clumpSensitivity: 0.45,
        waterTemp: strength.waterTemp,
        bubbleSeed: 700 + bowl.index
      },
      palette: {
        outer: bowl.palette.outer,
        inner: bowl.palette.inner,
        innerDeep: bowl.palette.innerDeep,
        rim: bowl.palette.rim,
        rimHighlight: bowl.palette.rimHighlight,
        speck: bowl.palette.speck,
        accent: bowl.palette.accent,
        liquidBase: strength.liquidBase,
        liquidFoam: strength.liquidFoam,
        crestColor: strength.crestColor,
        steamTint: bowl.palette.steamTint
      }
    };
  }

  /* 调整画布 DPR 尺寸 */
  function resizeCanvas() {
    var rect = canvasFrame.getBoundingClientRect();
    var size = Math.max(240, Math.floor(Math.min(rect.width || 340, rect.height || 340)));
    var dpr = Math.min(2.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    viewSize = size;
    bowlCx = size * 0.5;
    bowlCy = size * 0.52;
    bowlInnerR = size * 0.352;
    bowlOuterR = size * 0.412;
    cachedBgKey = '';
  }

  function clientToBowlNormalized(clientX, clientY) {
    var rect = canvas.getBoundingClientRect();
    var sx = ((clientX - rect.left) / Math.max(1, rect.width)) * viewSize;
    var sy = ((clientY - rect.top) / Math.max(1, rect.height)) * viewSize;
    return {
      x: (sx - bowlCx) / bowlInnerR,
      y: (sy - bowlCy) / bowlInnerR
    };
  }

  function showToast(text, duration) {
    if (!text) return;
    toastHint.textContent = text;
    toastHint.classList.add('is-visible');
    toastTimer = duration || 1.6;
  }

  function spawnFloatText(nx, ny, text, color) {
    if (reducedMotion || floatingTexts.length > 8) return;
    floatingTexts.push({
      x: bowlCx + nx * bowlInnerR,
      y: bowlCy + ny * bowlInnerR,
      text: text,
      color: color || '#eef7dc',
      life: 0.72,
      maxLife: 0.72
    });
  }

  function spawnPowderDust(nx, ny, intensity) {
    var count = reducedMotion ? 1 : Math.min(5, Math.ceil((intensity || 1) * 2.5));
    for (var i = 0; i < count; i++) {
      if (dustParticles.length > 90) dustParticles.shift();
      var ang = Math.random() * Math.PI * 2;
      var spd = (0.04 + Math.random() * 0.14) * bowlInnerR;
      dustParticles.push({
        x: bowlCx + nx * bowlInnerR + (Math.random() - 0.5) * 18,
        y: bowlCy + ny * bowlInnerR + (Math.random() - 0.5) * 18,
        vx: Math.cos(ang) * spd * 0.5,
        vy: 26 + Math.random() * 24,
        r: 1.4 + Math.random() * 2.2,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        color: Math.random() < 0.5 ? '#5a913a' : '#73ad4c'
      });
    }
  }

  function spawnSplash(nx, ny, isBurst) {
    if (reducedMotion) return;
    var count = isBurst ? 4 : 2;
    for (var i = 0; i < count; i++) {
      if (splashParticles.length > 48) splashParticles.shift();
      var ang = Math.random() * Math.PI * 2;
      var distSpd = (isBurst ? 52 : 28) + Math.random() * 34;
      splashParticles.push({
        x: bowlCx + nx * bowlInnerR,
        y: bowlCy + ny * bowlInnerR,
        vx: Math.cos(ang) * distSpd,
        vy: Math.sin(ang) * distSpd,
        r: 1.8 + Math.random() * 2.2,
        life: 0.32 + Math.random() * 0.18,
        maxLife: 0.5
      });
    }
  }

  function updateSteam(dt) {
    if (reducedMotion || !game) {
      steamWisps = [];
      return;
    }
    var st = game.state;
    var wantSteam = (st.stage === 'pour' && st.waterLevel > 0.08) || st.stage === 'whisk' || st.stage === 'serve' || st.stage === 'done';
    if (wantSteam && steamWisps.length < 10 && Math.random() < dt * (st.pouring ? 4.2 : 1.7)) {
      steamWisps.push({
        x: bowlCx + (Math.random() - 0.5) * bowlInnerR * 1.15,
        y: bowlCy + (Math.random() - 0.5) * bowlInnerR * 0.65,
        vy: -(16 + Math.random() * 14),
        phase: Math.random() * Math.PI * 2,
        size: 16 + Math.random() * 20,
        life: 2.2 + Math.random() * 1.2,
        maxLife: 3.4
      });
    }
    for (var i = steamWisps.length - 1; i >= 0; i--) {
      var w = steamWisps[i];
      w.life -= dt;
      w.y += w.vy * dt;
      w.phase += dt * 1.9;
      w.x += Math.sin(w.phase) * 10 * dt;
      if (w.life <= 0) steamWisps.splice(i, 1);
    }
  }

  /* 启动指定茶席或自由模式 */
  function startStoryLevel(index) {
    currentMode = 'story';
    currentLevelIndex = Math.max(0, Math.min(levels.length - 1, index));
    var lvl = levels[currentLevelIndex];
    audio.stopPour();
    game = engineLib.createGame(lvl, { isFree: false });
    clearVisualPools();
    cachedBgKey = '';
    updateHeaderAndMeta();
    syncUI(true);
    showToast(lvl.bowlName + ' · ' + lvl.foamGoalName, 1.8);
  }

  function startFreeMode() {
    currentMode = 'free';
    var cfg = buildFreeConfig();
    audio.stopPour();
    game = engineLib.createGame(cfg, { isFree: true });
    clearVisualPools();
    cachedBgKey = '';
    updateHeaderAndMeta();
    syncUI(true);
    showToast('自由点茶 · 随心赏沫', 1.7);
  }

  function clearVisualPools() {
    dustParticles = [];
    steamWisps = [];
    splashParticles = [];
    floatingTexts = [];
    activePointerId = null;
    primaryHoldingPour = false;
    primaryPouredThisPress = false;
  }

  function applySettingsVisual() {
    appShell.classList.toggle('reduced-motion', reducedMotion);
    document.body.classList.toggle('reduced-motion', reducedMotion);
    btnMute.classList.toggle('is-on', audio.isMuted());
    btnMute.setAttribute('aria-pressed', String(audio.isMuted()));
    muteGlyph.textContent = audio.isMuted() ? '默' : '音';
    btnMotion.classList.toggle('is-on', reducedMotion);
    btnMotion.setAttribute('aria-pressed', String(reducedMotion));
    motionGlyph.textContent = reducedMotion ? '静' : '动';
  }

  function updateHeaderAndMeta() {
    var lvl = game.state.level;
    var doneCount = save.completed.length;
    welcomeStats.textContent = '已收入茶录 ' + doneCount + ' / ' + levels.length + ' 席';
    catalogSub.textContent = '已完成 ' + doneCount + ' / ' + levels.length + ' 席 · 择一器皿再启茶席';

    if (currentMode === 'free') {
      progressText.textContent = '自由模式 · 茶录 ' + doneCount + '/20';
      modeTag.textContent = '自由';
      modeTag.classList.add('is-free');
      bowlNameEl.textContent = lvl.bowlName;
      goalTag.textContent = '无限赏沫';
      orderMeta.textContent = lvl.origin + ' · ' + lvl.teaGrade;
      orderStars.textContent = '';
      freeBar.classList.remove('hidden');
      freeSummary.textContent = lvl.bowlName + ' · ' + lvl.teaGrade;
      btnFree.classList.add('is-on');
    } else {
      var num = String(lvl.index).padStart(2, '0');
      progressText.textContent = '第 ' + num + ' 席 · ' + doneCount + '/20';
      modeTag.textContent = lvl.modeLabel;
      modeTag.classList.remove('is-free');
      bowlNameEl.textContent = lvl.bowlName;
      goalTag.textContent = lvl.foamGoalName;
      orderMeta.textContent = lvl.name + ' · ' + lvl.teaGrade;
      var best = save.best[lvl.id];
      orderStars.textContent = best ? '★'.repeat(best.stars) + '☆'.repeat(3 - best.stars) : '未入录';
      freeBar.classList.add('hidden');
      btnFree.classList.remove('is-on');
    }
  }

  /* 同步界面指标、工序珠与主按钮文案 */
  function syncUI(force) {
    if (!game) return;
    var st = game.state;
    var stageOrder = ['sift', 'pour', 'whisk', 'serve'];
    var curIdx = st.stage === 'done' ? 4 : stageOrder.indexOf(st.stage);

    for (var i = 0; i < stageSteps.length; i++) {
      var el = stageSteps[i];
      el.classList.toggle('is-active', i === curIdx);
      el.classList.toggle('is-done', i < curIdx);
    }

    guideLine.textContent = st.statusNote;
    metric1Band.classList.add('hidden');
    btnPrimary.classList.remove('is-ready');
    btnPrimary.disabled = false;

    if (st.stage === 'sift') {
      metric1Label.textContent = '筛粉量';
      metric1Val.textContent = Math.round(st.powderProgress * 100) + '%';
      metric1Fill.style.width = Math.round(st.powderProgress * 100) + '%';
      metric2Label.textContent = '铺匀度';
      metric2Val.textContent = Math.round(st.siftEvenness * 100) + '%';
      metric2Fill.style.width = Math.round(st.siftEvenness * 100) + '%';
      btnPrimary.textContent = st.powderProgress >= 0.65 || st.isFree ? '换壶注汤' : '先晃茶筛铺粉';
      btnPrimary.disabled = !(st.powderProgress >= 0.65 || st.isFree);
      if (st.powderProgress >= 0.9) btnPrimary.classList.add('is-ready');
    } else if (st.stage === 'pour') {
      var wPct = Math.round(Math.min(1, st.waterLevel) * 100);
      metric1Label.textContent = '汤水位';
      metric1Val.textContent = st.waterOver ? '略满' : (st.waterInRange ? '恰好' : wPct + '%');
      metric1Fill.style.width = wPct + '%';
      metric1Band.classList.remove('hidden');
      metric1Band.style.left = Math.round(st.params.waterMin * 100) + '%';
      metric1Band.style.width = Math.round((st.params.waterMax - st.params.waterMin) * 100) + '%';
      metric2Label.textContent = '汤温度';
      metric2Val.textContent = Math.round(st.tempC) + '℃';
      metric2Fill.style.width = Math.round(engineLib.clamp01((st.tempC - 24) / 60) * 100) + '%';
      if (st.waterInRange || st.waterOver) {
        btnPrimary.textContent = '执筅点茶';
        btnPrimary.classList.add('is-ready');
      } else {
        btnPrimary.textContent = st.pouring ? '注汤中…松手停流' : '按住陶壶注汤';
      }
    } else if (st.stage === 'whisk') {
      var fPct = Math.round(st.fineness * 100);
      var targetPct = Math.round(st.params.targetFineness * 100);
      metric1Label.textContent = '细腻度';
      metric1Val.textContent = fPct + '% / ' + targetPct + '%';
      metric1Fill.style.width = fPct + '%';
      metric2Label.textContent = '覆盖与咬盏';
      metric2Val.textContent = Math.round(st.coverage * 100) + '%';
      metric2Fill.style.width = Math.round(st.coverage * 100) + '%';
      if (st.whiskReady || st.isFree) {
        btnPrimary.textContent = st.isFree ? '收筅赏月' : '轻收茶筅';
        btnPrimary.classList.add('is-ready');
      } else {
        btnPrimary.textContent = st.fineness >= 0.55 ? '提前收筅' : 'W 字快拂成沫';
        btnPrimary.disabled = st.fineness < 0.55;
      }
    } else if (st.stage === 'serve') {
      var gPct = Math.round(st.gatherProgress * 100);
      metric1Label.textContent = '月牙浮丘';
      metric1Val.textContent = gPct + '%';
      metric1Fill.style.width = gPct + '%';
      metric2Label.textContent = '乳沫细腻';
      metric2Val.textContent = Math.round(st.fineness * 100) + '%';
      metric2Fill.style.width = Math.round(st.fineness * 100) + '%';
      btnPrimary.textContent = st.gatherProgress >= st.params.targetGather ? '奉茶入录' : '直接奉茶';
      btnPrimary.classList.add('is-ready');
    } else if (st.stage === 'done') {
      metric1Label.textContent = '乳沫细腻';
      metric1Val.textContent = Math.round(st.fineness * 100) + '%';
      metric1Fill.style.width = Math.round(st.fineness * 100) + '%';
      metric2Label.textContent = '咬盏月牙';
      metric2Val.textContent = Math.round(st.gatherProgress * 100) + '%';
      metric2Fill.style.width = Math.round(st.gatherProgress * 100) + '%';
      btnPrimary.textContent = currentMode === 'free' ? '再点一碗' : '下一席';
    }

    if (force) {
      updateHeaderAndMeta();
    }
  }

  /* 打开结案卡片 */
  function openResultModal(result) {
    if (!result) return;
    if (currentMode === 'story' && !result.isFree) {
      save = engineLib.markLevelCompleted(save, result.levelId, result);
      persistSave();
    }
    updateHeaderAndMeta();

    var lvl = game.state.level;
    resultStamp.textContent = result.grade.slice(-2);
    resultTitle.textContent = lvl.bowlName + (currentMode === 'free' ? ' · 赏沫毕' : ' · 奉茶毕');
    resultPoem.textContent = lvl.poem || '白釉盛新翠，雪沫初生香。';
    resultScore.textContent = String(result.score);
    resultStars.textContent = '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars);

    var items = [
      { label: '粉匀', val: Math.round(result.siftEvenness * 100) + '%' },
      { label: '汤准', val: Math.round(result.waterAccuracy * 100) + '%' },
      { label: '细腻', val: Math.round(result.fineness * 100) + '%' },
      { label: '覆盖', val: Math.round(result.coverage * 100) + '%' },
      { label: '咬盏', val: Math.round(result.bitingRim * 100) + '%' },
      { label: '月牙', val: Math.round(result.gatherProgress * 100) + '%' }
    ];
    resultMetrics.innerHTML = '';
    for (var i = 0; i < items.length; i++) {
      var box = document.createElement('div');
      box.className = 'res-box';
      var lbl = document.createElement('div');
      lbl.className = 'res-box-label';
      lbl.textContent = items[i].label;
      var val = document.createElement('div');
      val.className = 'res-box-val';
      val.textContent = items[i].val;
      box.appendChild(lbl);
      box.appendChild(val);
      resultMetrics.appendChild(box);
    }

    if (currentMode === 'free') {
      btnNextLevel.textContent = '继续自由点茶';
    } else if (currentLevelIndex >= levels.length - 1) {
      btnNextLevel.textContent = '回赏第一席';
    } else {
      btnNextLevel.textContent = '下一席 · ' + levels[currentLevelIndex + 1].bowlName;
    }

    resultOverlay.classList.remove('hidden');
  }

  /* 渲染茶录 20 碗网格 */
  function renderCatalogGrid(container, isFreePicker) {
    container.innerHTML = '';
    for (var i = 0; i < levels.length; i++) {
      (function (lvl, idx) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bowl-tile';
        var isCurrent = isFreePicker ? (lvl.id === freeBowlId) : (currentMode === 'story' && idx === currentLevelIndex);
        if (isCurrent) btn.classList.add('is-current');

        var swatch = document.createElement('span');
        swatch.className = 'bowl-swatch';
        swatch.style.background = 'radial-gradient(circle at 35% 30%, ' + lvl.palette.rimHighlight + ' 0%, ' + lvl.palette.inner + ' 42%, ' + lvl.palette.outer + ' 100%)';

        var info = document.createElement('div');
        info.className = 'bowl-tile-info';
        var nm = document.createElement('div');
        nm.className = 'bowl-tile-name';
        nm.textContent = String(lvl.index).padStart(2, '0') + ' ' + lvl.bowlName;
        var meta = document.createElement('div');
        meta.className = 'bowl-tile-meta';
        meta.textContent = isFreePicker ? lvl.origin : (lvl.modeLabel + ' · ' + lvl.foamGoalName);
        info.appendChild(nm);
        info.appendChild(meta);

        btn.appendChild(swatch);
        btn.appendChild(info);

        if (!isFreePicker) {
          var best = save.best[lvl.id];
          if (best) {
            var badge = document.createElement('span');
            badge.className = 'bowl-tile-badge';
            badge.textContent = '★'.repeat(best.stars);
            btn.appendChild(badge);
          }
        }

        btn.addEventListener('click', function () {
          audio.unlock();
          audio.playUiTap();
          if (isFreePicker) {
            freeBowlId = lvl.id;
            renderCatalogGrid(freeBowlGrid, true);
          } else {
            catalogOverlay.classList.add('hidden');
            welcomeOverlay.classList.add('hidden');
            resultOverlay.classList.add('hidden');
            startStoryLevel(idx);
          }
        });

        container.appendChild(btn);
      })(levels[i], i);
    }
  }

  function renderStrengthGrid() {
    strengthGrid.innerHTML = '';
    var list = freeTemplate.strengths || [];
    for (var i = 0; i < list.length; i++) {
      (function (item) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'strength-btn';
        if (item.id === freeStrengthId) btn.classList.add('is-active');
        btn.textContent = item.name;
        btn.addEventListener('click', function () {
          audio.unlock();
          audio.playUiTap();
          freeStrengthId = item.id;
          renderStrengthGrid();
        });
        strengthGrid.appendChild(btn);
      })(list[i]);
    }
  }

  /* ================== Canvas 2D 高触感渲染管线 ================== */

  /* 缓存茶席背景与茶碗釉面，移动端更丝滑省电 */
  function ensureBgCache() {
    var lvl = game.state.level;
    var key = lvl.id + '_' + lvl.patternStyle + '_' + viewSize;
    if (bgCacheCanvas && cachedBgKey === key) return bgCacheCanvas;

    var dpr = Math.min(2.5, window.devicePixelRatio || 1);
    var c = document.createElement('canvas');
    c.width = Math.round(viewSize * dpr);
    c.height = Math.round(viewSize * dpr);
    var g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    /* 1. 榻榻米胡桃木茶席背景 */
    var bgGrad = g.createLinearGradient(0, 0, viewSize, viewSize);
    bgGrad.addColorStop(0, '#e8dfcd');
    bgGrad.addColorStop(0.55, '#dcd0ba');
    bgGrad.addColorStop(1, '#cfc0a6');
    g.fillStyle = bgGrad;
    g.fillRect(0, 0, viewSize, viewSize);

    /* 细密草席纹 */
    g.strokeStyle = 'rgba(116, 98, 70, 0.08)';
    g.lineWidth = 1;
    for (var y = 0; y < viewSize; y += 6) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(viewSize, y);
      g.stroke();
    }

    /* 斜射障子窗柔和光束 */
    var sunGrad = g.createLinearGradient(0, 0, viewSize * 0.85, viewSize * 0.72);
    sunGrad.addColorStop(0, 'rgba(255, 250, 236, 0.34)');
    sunGrad.addColorStop(0.5, 'rgba(255, 250, 236, 0.08)');
    sunGrad.addColorStop(1, 'rgba(255, 250, 236, 0)');
    g.fillStyle = sunGrad;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(viewSize * 0.78, 0);
    g.lineTo(viewSize * 0.42, viewSize);
    g.lineTo(0, viewSize * 0.78);
    g.closePath();
    g.fill();

    /* 2. 编织竹茶托（圆形垫盘） */
    var coasterR = bowlOuterR * 1.13;
    g.save();
    g.translate(bowlCx, bowlCy + 6);
    g.beginPath();
    g.arc(0, 8, coasterR, 0, Math.PI * 2);
    g.fillStyle = 'rgba(48, 38, 22, 0.16)';
    g.fill();

    var cg = g.createRadialGradient(-coasterR * 0.2, -coasterR * 0.2, 8, 0, 0, coasterR);
    cg.addColorStop(0, '#c29f6d');
    cg.addColorStop(0.7, '#9e7949');
    cg.addColorStop(1, '#7a5932');
    g.beginPath();
    g.arc(0, 0, coasterR, 0, Math.PI * 2);
    g.fillStyle = cg;
    g.fill();

    g.strokeStyle = 'rgba(66, 46, 20, 0.22)';
    g.lineWidth = 1.2;
    for (var ri = coasterR * 0.25; ri < coasterR; ri += 9) {
      g.beginPath();
      g.arc(0, 0, ri, 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();

    /* 3. 茶碗落地柔和阴影 */
    g.save();
    var sh = g.createRadialGradient(bowlCx + 4, bowlCy + 14, bowlOuterR * 0.45, bowlCx + 6, bowlCy + 16, bowlOuterR * 1.1);
    sh.addColorStop(0, 'rgba(30, 24, 15, 0.45)');
    sh.addColorStop(0.72, 'rgba(30, 24, 15, 0.16)');
    sh.addColorStop(1, 'rgba(30, 24, 15, 0)');
    g.fillStyle = sh;
    g.beginPath();
    g.arc(bowlCx + 6, bowlCy + 16, bowlOuterR * 1.1, 0, Math.PI * 2);
    g.fill();
    g.restore();

    /* 4. 茶碗外壁与唇边釉彩 */
    var pal = lvl.palette;
    var outerGrad = g.createRadialGradient(
      bowlCx - bowlOuterR * 0.28,
      bowlCy - bowlOuterR * 0.30,
      bowlOuterR * 0.15,
      bowlCx,
      bowlCy,
      bowlOuterR
    );
    outerGrad.addColorStop(0, pal.rimHighlight);
    outerGrad.addColorStop(0.55, pal.outer);
    outerGrad.addColorStop(1, pal.rim);
    g.beginPath();
    g.arc(bowlCx, bowlCy, bowlOuterR, 0, Math.PI * 2);
    g.fillStyle = outerGrad;
    g.fill();

    /* 唇口光泽厚边 */
    var rimGrad = g.createLinearGradient(bowlCx - bowlOuterR, bowlCy - bowlOuterR, bowlCx + bowlOuterR, bowlCy + bowlOuterR);
    rimGrad.addColorStop(0, pal.rimHighlight);
    rimGrad.addColorStop(0.45, pal.rim);
    rimGrad.addColorStop(1, pal.outer);
    g.beginPath();
    g.arc(bowlCx, bowlCy, bowlOuterR - 2, 0, Math.PI * 2);
    g.lineWidth = bowlOuterR - bowlInnerR + 3;
    g.strokeStyle = rimGrad;
    g.stroke();

    /* 5. 茶碗内壁底釉 + 专属窑变纹理 */
    g.save();
    g.beginPath();
    g.arc(bowlCx, bowlCy, bowlInnerR, 0, Math.PI * 2);
    g.clip();

    var innerGrad = g.createRadialGradient(
      bowlCx - bowlInnerR * 0.22,
      bowlCy - bowlInnerR * 0.25,
      bowlInnerR * 0.08,
      bowlCx,
      bowlCy,
      bowlInnerR * 1.05
    );
    innerGrad.addColorStop(0, pal.inner);
    innerGrad.addColorStop(0.68, pal.innerDeep);
    innerGrad.addColorStop(1, pal.rim);
    g.fillStyle = innerGrad;
    g.fillRect(bowlCx - bowlInnerR, bowlCy - bowlInnerR, bowlInnerR * 2, bowlInnerR * 2);

    drawCeramicPattern(g, lvl.patternStyle, pal, bowlCx, bowlCy, bowlInnerR, lvl.params.bubbleSeed);

    /* 内壁柔暗环影增强碗深感 */
    var depthShadow = g.createRadialGradient(bowlCx, bowlCy, bowlInnerR * 0.56, bowlCx, bowlCy, bowlInnerR);
    depthShadow.addColorStop(0, 'rgba(0,0,0,0)');
    depthShadow.addColorStop(1, 'rgba(20, 16, 10, 0.28)');
    g.fillStyle = depthShadow;
    g.fillRect(bowlCx - bowlInnerR, bowlCy - bowlInnerR, bowlInnerR * 2, bowlInnerR * 2);

    g.restore();

    /* 内沿高光细线 */
    g.beginPath();
    g.arc(bowlCx, bowlCy, bowlInnerR + 1, Math.PI * 1.05, Math.PI * 1.88);
    g.strokeStyle = 'rgba(255, 252, 244, 0.42)';
    g.lineWidth = 2;
    g.stroke();

    bgCacheCanvas = c;
    cachedBgKey = key;
    return c;
  }

  /* 针对 20 只名碗绘制程序化窑变/开片/兔毫/莲瓣纹理 */
  function drawCeramicPattern(g, style, pal, cx, cy, r, seed) {
    var rng = engineLib.createRng((seed || 101) * 97 + 13);
    var i;
    g.save();
    g.translate(cx, cy);

    if (style === 'yohen' || style === 'oildrop' || style === 'persimmon') {
      /* 曜变星斑 / 油滴银斑 / 柿红金斑 */
      var count = style === 'oildrop' ? 68 : 34;
      for (i = 0; i < count; i++) {
        var ang = rng() * Math.PI * 2;
        var rad = (0.18 + rng() * 0.78) * r;
        var sx = Math.cos(ang) * rad;
        var sy = Math.sin(ang) * rad;
        var sr = style === 'oildrop' ? (2 + rng() * 4) : (4 + rng() * 9);
        var halo = g.createRadialGradient(sx, sy, 0, sx, sy, sr);
        if (style === 'yohen') {
          halo.addColorStop(0, 'rgba(130, 175, 255, 0.72)');
          halo.addColorStop(0.55, 'rgba(70, 95, 190, 0.45)');
          halo.addColorStop(1, 'rgba(20, 28, 48, 0)');
        } else if (style === 'oildrop') {
          halo.addColorStop(0, 'rgba(218, 224, 238, 0.68)');
          halo.addColorStop(0.6, 'rgba(132, 140, 160, 0.28)');
          halo.addColorStop(1, 'rgba(20, 20, 24, 0)');
        } else {
          halo.addColorStop(0, 'rgba(220, 128, 72, 0.48)');
          halo.addColorStop(1, 'rgba(80, 30, 16, 0)');
        }
        g.fillStyle = halo;
        g.beginPath();
        g.arc(sx, sy, sr, 0, Math.PI * 2);
        g.fill();
      }
    } else if (style === 'hare') {
      /* 建盏兔毫丝纹 */
      for (i = 0; i < 64; i++) {
        var ha = (i / 64) * Math.PI * 2 + (rng() - 0.5) * 0.06;
        g.strokeStyle = i % 2 === 0 ? 'rgba(164, 114, 72, 0.42)' : 'rgba(116, 76, 48, 0.32)';
        g.lineWidth = 1.2 + rng() * 1.4;
        g.beginPath();
        g.moveTo(Math.cos(ha) * r * (0.35 + rng() * 0.2), Math.sin(ha) * r * (0.35 + rng() * 0.2));
        g.lineTo(Math.cos(ha) * r * 1.02, Math.sin(ha) * r * 1.02);
        g.stroke();
      }
    } else if (style === 'celadon' || style === 'yingqing' || style === 'mise') {
      /* 青瓷 / 影青 / 秘色暗刻莲瓣 */
      var petals = 12;
      g.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      g.lineWidth = 1.6;
      for (i = 0; i < petals; i++) {
        var pa = (i / petals) * Math.PI * 2;
        g.save();
        g.rotate(pa);
        g.beginPath();
        g.moveTo(0, r * 0.34);
        g.quadraticCurveTo(r * 0.14, r * 0.65, 0, r * 0.96);
        g.quadraticCurveTo(-r * 0.14, r * 0.65, 0, r * 0.34);
        g.stroke();
        g.restore();
      }
    } else if (style === 'hagi' || style === 'ru' || style === 'jun') {
      /* 贯入开片冰裂纹 / 汝窑蝉翼纹 */
      g.strokeStyle = style === 'ru' ? 'rgba(218, 232, 230, 0.45)' : 'rgba(130, 108, 92, 0.22)';
      g.lineWidth = 1;
      for (i = 0; i < 20; i++) {
        var ca = rng() * Math.PI * 2;
        var cr = rng() * r * 0.5;
        g.beginPath();
        g.moveTo(Math.cos(ca) * cr, Math.sin(ca) * cr);
        for (var seg = 0; seg < 3; seg++) {
          ca += (rng() - 0.5) * 0.8;
          cr += r * (0.15 + rng() * 0.18);
          g.lineTo(Math.cos(ca) * cr, Math.sin(ca) * cr);
        }
        g.stroke();
      }
      if (style === 'jun') {
        var jg = g.createRadialGradient(r * 0.35, -r * 0.32, 4, r * 0.35, -r * 0.32, r * 0.52);
        jg.addColorStop(0, 'rgba(155, 92, 128, 0.45)');
        jg.addColorStop(1, 'rgba(155, 92, 128, 0)');
        g.fillStyle = jg;
        g.beginPath();
        g.arc(r * 0.35, -r * 0.32, r * 0.52, 0, Math.PI * 2);
        g.fill();
      }
    } else if (style === 'hakeme') {
      /* 刷毛目豪放白刷痕 */
      g.strokeStyle = 'rgba(245, 240, 228, 0.45)';
      for (i = 0; i < 16; i++) {
        g.lineWidth = 4 + rng() * 7;
        var startA = rng() * Math.PI * 2;
        g.beginPath();
        g.arc(0, 0, r * (0.28 + rng() * 0.65), startA, startA + 0.6 + rng() * 0.9);
        g.stroke();
      }
    } else if (style === 'mishima') {
      /* 三岛象嵌放射小印纹 */
      g.fillStyle = 'rgba(240, 234, 220, 0.42)';
      for (var ring = 0.45; ring <= 0.85; ring += 0.18) {
        var num = Math.round(ring * 32);
        for (i = 0; i < num; i++) {
          var ma = (i / num) * Math.PI * 2;
          g.beginPath();
          g.arc(Math.cos(ma) * r * ring, Math.sin(ma) * r * ring, 1.8, 0, Math.PI * 2);
          g.fill();
        }
      }
    } else if (style === 'oribe') {
      /* 织部铜绿流釉 */
      var og = g.createRadialGradient(-r * 0.45, -r * 0.45, 10, -r * 0.3, -r * 0.3, r * 0.82);
      og.addColorStop(0, 'rgba(54, 108, 72, 0.66)');
      og.addColorStop(0.65, 'rgba(72, 124, 86, 0.30)');
      og.addColorStop(1, 'rgba(72, 124, 86, 0)');
      g.fillStyle = og;
      g.beginPath();
      g.arc(-r * 0.35, -r * 0.35, r * 0.85, 0, Math.PI * 2);
      g.fill();
    } else {
      /* 素釉铁锈窑点与旋坯圈纹 */
      g.strokeStyle = 'rgba(92, 74, 52, 0.08)';
      g.lineWidth = 1.2;
      for (i = 1; i <= 5; i++) {
        g.beginPath();
        g.arc(0, 0, r * i * 0.18, 0, Math.PI * 2);
        g.stroke();
      }
      g.fillStyle = pal.speck;
      g.globalAlpha = 0.28;
      for (i = 0; i < 36; i++) {
        var da = rng() * Math.PI * 2;
        var dr = Math.sqrt(rng()) * r * 0.94;
        g.beginPath();
        g.arc(Math.cos(da) * dr, Math.sin(da) * dr, 1 + rng() * 2, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    }

    g.restore();
  }

  /* 渲染干燥茶粉堆叠层 */
  function drawPowderLayer(st) {
    if (st.powderTotal <= 0.005 && st.waterLevel <= 0.01) return;
    var dissolve = engineLib.clamp01(st.slurryRatio * 1.15);
    var dryAlpha = 1 - dissolve;
    if (dryAlpha <= 0.02) return;

    ctx.save();
    ctx.beginPath();
    ctx.arc(bowlCx, bowlCy, bowlInnerR - 1, 0, Math.PI * 2);
    ctx.clip();

    var zones = st.zones;
    for (var i = 0; i < zones.length; i++) {
      var z = zones[i];
      if (z.powder <= 0.003) continue;
      var px = bowlCx + z.x * bowlInnerR;
      var py = bowlCy + z.y * bowlInnerR;
      var pr = bowlInnerR * (0.28 + Math.min(0.28, z.powder * 0.6));
      var intensity = Math.min(0.95, z.powder * 6.8) * dryAlpha;
      var pg = ctx.createRadialGradient(px, py, 2, px, py, pr);
      pg.addColorStop(0, 'rgba(68, 126, 46, ' + intensity.toFixed(3) + ')');
      pg.addColorStop(0.55, 'rgba(92, 148, 56, ' + (intensity * 0.65).toFixed(3) + ')');
      pg.addColorStop(1, 'rgba(92, 148, 56, 0)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
    }

    /* 轻微结块颗粒感 */
    if (st.clumpLevel > 0.2) {
      var rng = engineLib.createRng(st.params.bubbleSeed + 55);
      ctx.fillStyle = 'rgba(42, 86, 28, ' + (st.clumpLevel * 0.55 * dryAlpha).toFixed(3) + ')';
      for (var k = 0; k < 18; k++) {
        var ka = rng() * Math.PI * 2;
        var kr = rng() * 0.52 * bowlInnerR;
        ctx.beginPath();
        ctx.arc(bowlCx + Math.cos(ka) * kr, bowlCy + Math.sin(ka) * kr, 2.5 + rng() * 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /* 渲染茶汤、乳沫云层、咬盏白边、泡泡粒子与月牙浮丘 */
  function drawLiquidAndFoam(st, timeSec) {
    if (st.waterLevel <= 0.005) return;
    var pal = st.level.palette;
    var fillRatio = engineLib.clamp01(0.45 + st.waterLevel * 0.55);
    var liqR = bowlInnerR * fillRatio;

    ctx.save();
    ctx.beginPath();
    ctx.arc(bowlCx, bowlCy, liqR, 0, Math.PI * 2);
    ctx.clip();

    /* 1. 茶汤底色（随乳沫细腻度渐亮渐润） */
    var bg = ctx.createRadialGradient(
      bowlCx - liqR * 0.16,
      bowlCy - liqR * 0.18,
      liqR * 0.05,
      bowlCx,
      bowlCy,
      liqR
    );
    bg.addColorStop(0, st.fineness > 0.25 ? pal.liquidFoam : pal.liquidBase);
    bg.addColorStop(0.65, pal.liquidBase);
    bg.addColorStop(1, '#223e1b');
    ctx.globalAlpha = Math.min(0.96, 0.45 + st.waterLevel * 0.65);
    ctx.fillStyle = bg;
    ctx.fillRect(bowlCx - liqR, bowlCy - liqR, liqR * 2, liqR * 2);
    ctx.globalAlpha = 1;

    /* 2. 击拂中各采样区细腻乳沫云垫 */
    if (st.microfoam > 0.02 || st.coverage > 0.02) {
      var zones = st.zones;
      for (var i = 0; i < zones.length; i++) {
        var z = zones[i];
        var zAlpha = engineLib.clamp01(z.whisked * 0.65 + st.microfoam * 0.42);
        if (zAlpha < 0.04) continue;
        var zx = bowlCx + z.x * liqR;
        var zy = bowlCy + z.y * liqR;
        var zr = liqR * 0.54;
        var fg = ctx.createRadialGradient(zx, zy, 0, zx, zy, zr);
        fg.addColorStop(0, hexToRgba(pal.crestColor, zAlpha * 0.62));
        fg.addColorStop(0.55, hexToRgba(pal.liquidFoam, zAlpha * 0.48));
        fg.addColorStop(1, hexToRgba(pal.liquidFoam, 0));
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(zx, zy, zr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    /* 3. 咬盏雪沫环（高细腻度贴合碗沿） */
    if (st.bitingRim > 0.08) {
      ctx.beginPath();
      ctx.arc(bowlCx, bowlCy, liqR - 4, 0, Math.PI * 2);
      ctx.lineWidth = 4 + st.bitingRim * 11;
      ctx.strokeStyle = hexToRgba(pal.crestColor, st.bitingRim * 0.72);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(bowlCx, bowlCy, liqR - 2, 0, Math.PI * 2);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = hexToRgba('#f6faea', st.bitingRim * 0.52);
      ctx.stroke();
    }

    /* 4. 水面涟漪 */
    for (var rIdx = 0; rIdx < st.ripples.length; rIdx++) {
      var rp = st.ripples[rIdx];
      ctx.beginPath();
      ctx.arc(bowlCx + rp.x * bowlInnerR, bowlCy + rp.y * bowlInnerR, rp.r * bowlInnerR, 0, Math.PI * 2);
      ctx.strokeStyle = rp.kind === 'burst'
        ? 'rgba(238, 248, 214, ' + (rp.alpha * 0.85).toFixed(3) + ')'
        : 'rgba(255, 255, 245, ' + (rp.alpha * 0.55).toFixed(3) + ')';
      ctx.lineWidth = rp.kind === 'burst' ? 2.2 : 1.4;
      ctx.stroke();
    }

    /* 5. 三相物理气泡（粗泡 -> 蟹眼泡 -> 翡翠乳沫） */
    var bubbles = st.bubbles;
    for (var bIdx = 0; bIdx < bubbles.length; bIdx++) {
      var b = bubbles[bIdx];
      var bx = bowlCx + b.x * liqR;
      var by = bowlCy + b.y * liqR;
      var br = Math.max(1.5, b.r * liqR);
      if (b.tier === 2) {
        /* 粗大泡：深边暗影 + 明显反光 */
        ctx.fillStyle = 'rgba(32, 62, 22, 0.28)';
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(232, 245, 212, 0.72)';
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 248, 0.82)';
        ctx.beginPath();
        ctx.arc(bx - br * 0.3, by - br * 0.32, Math.max(1, br * 0.26), 0, Math.PI * 2);
        ctx.fill();
      } else if (b.tier === 1) {
        /* 蟹眼泡：珠光柔和 */
        ctx.fillStyle = hexToRgba(pal.crestColor, 0.42);
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(248, 252, 236, 0.58)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      } else {
        /* 微沫：绵密奶油翡翠微点 */
        ctx.fillStyle = hexToRgba('#f2f8e3', 0.34 + st.fineness * 0.32);
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    /* 6. 收筅“月牙浮丘”与关卡专属沫纹 */
    var crestAlpha = st.stage === 'serve'
      ? (0.28 + st.gatherProgress * 0.72)
      : (st.stage === 'done' ? 1 : (st.fineness > 0.78 ? (st.fineness - 0.78) * 1.4 : 0));

    if (crestAlpha > 0.05) {
      drawFoamCrestAndMotif(st, liqR, crestAlpha, pal, timeSec);
    }

    /* 7. 液面柔和反光弧 */
    ctx.beginPath();
    ctx.arc(bowlCx - liqR * 0.14, bowlCy - liqR * 0.16, liqR * 0.76, Math.PI * 1.08, Math.PI * 1.62);
    ctx.strokeStyle = 'rgba(255, 254, 245, 0.22)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.restore();
  }

  /* 绘制居中“月牙浮丘”立体光感与茶花纹样 */
  function drawFoamCrestAndMotif(st, liqR, alpha, pal, timeSec) {
    var moundR = liqR * (0.44 + st.gatherProgress * 0.14);
    var pulse = reducedMotion ? 1 : (1 + Math.sin(timeSec * 2.1) * 0.014);

    ctx.save();
    ctx.translate(bowlCx, bowlCy);
    ctx.globalAlpha = alpha;

    /* 中心乳沫立体丘 */
    var mg = ctx.createRadialGradient(-moundR * 0.22, -moundR * 0.24, 4, 0, 0, moundR * pulse);
    mg.addColorStop(0, '#f4fae8');
    mg.addColorStop(0.5, pal.crestColor);
    mg.addColorStop(0.86, hexToRgba(pal.liquidFoam, 0.45));
    mg.addColorStop(1, 'rgba(220, 240, 190, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(0, 0, moundR * pulse, 0, Math.PI * 2);
    ctx.fill();

    /* 专属沫纹剪影（轻浮奶油浮雕） */
    var pat = st.level.artPattern || 'crescent';
    ctx.strokeStyle = 'rgba(72, 114, 52, 0.24)';
    ctx.fillStyle = 'rgba(250, 253, 240, 0.62)';
    ctx.lineWidth = 1.8;

    if (pat === 'crescent') {
      ctx.beginPath();
      ctx.arc(0, 2, moundR * 0.42, 0.2, Math.PI * 1.45);
      ctx.quadraticCurveTo(-moundR * 0.05, -moundR * 0.04, Math.cos(0.2) * moundR * 0.42, 2 + Math.sin(0.2) * moundR * 0.42);
      ctx.fill();
    } else if (pat === 'lotus') {
      for (var i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i / 6) * Math.PI * 2);
        ctx.beginPath();
        ctx.ellipse(0, -moundR * 0.24, moundR * 0.13, moundR * 0.24, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    } else if (pat === 'pine') {
      for (var p = -2; p <= 2; p++) {
        ctx.beginPath();
        ctx.moveTo(0, moundR * 0.24);
        ctx.lineTo(p * moundR * 0.14, -moundR * (0.28 - Math.abs(p) * 0.05));
        ctx.stroke();
      }
    } else if (pat === 'ripple' || pat === 'mist') {
      for (var r = 0.22; r <= 0.62; r += 0.18) {
        ctx.beginPath();
        ctx.arc(0, 0, moundR * r, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (pat === 'star') {
      for (var s = 0; s < 5; s++) {
        var sa = (s / 5) * Math.PI * 2 - Math.PI / 2;
        ctx.beginPath();
        ctx.arc(Math.cos(sa) * moundR * 0.34, Math.sin(sa) * moundR * 0.34, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (pat === 'cloud') {
      ctx.beginPath();
      ctx.arc(-moundR * 0.18, 2, moundR * 0.18, 0, Math.PI * 2);
      ctx.arc(0, -moundR * 0.08, moundR * 0.22, 0, Math.PI * 2);
      ctx.arc(moundR * 0.2, 4, moundR * 0.16, 0, Math.PI * 2);
      ctx.fill();
    } else {
      /* snow / frost / jade */
      for (var j = 0; j < 7; j++) {
        var ja = (j / 7) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(ja) * moundR * 0.22, Math.sin(ja) * moundR * 0.22, moundR * 0.11, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  /* 注汤刻度引导环（注汤阶段显现） */
  function drawWaterGaugeRing(st) {
    if (st.stage !== 'pour') return;
    ctx.save();
    var rMin = bowlInnerR * (0.45 + st.params.waterMin * 0.55);
    var rMax = bowlInnerR * (0.45 + st.params.waterMax * 0.55);
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = st.waterInRange ? 'rgba(130, 210, 108, 0.92)' : 'rgba(255, 250, 232, 0.72)';
    ctx.lineWidth = st.waterInRange ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.arc(bowlCx, bowlCy, (rMin + rMax) * 0.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  /* 绘制三大拟真手边茶器：黄铜茶筛 / 陶壶注汤 / 80本竹茶筅 */
  function drawActiveUtensil(st, timeSec) {
    if (st.stage === 'done') return;

    if (st.stage === 'sift') {
      var sx = bowlCx + (st.pointerActive ? st.pointerX : Math.sin(timeSec * 1.6) * 0.18) * bowlInnerR;
      var sy = bowlCy + (st.pointerActive ? st.pointerY : -0.1 + Math.cos(timeSec * 1.3) * 0.08) * bowlInnerR - 12;
      drawSifter(sx, sy, st.pointerActive ? Math.sin(timeSec * 28) * 0.09 : 0);
    } else if (st.stage === 'pour') {
      var px = bowlCx + st.pourPointX * bowlInnerR;
      var py = bowlCy + st.pourPointY * bowlInnerR;
      drawKettleAndStream(px, py, st.pouring, st.level.palette);
    } else if (st.stage === 'whisk' || st.stage === 'serve') {
      var idleOrbit = reducedMotion ? 0 : (st.stage === 'serve' ? 0.24 : 0.06);
      var wx = bowlCx + (st.pointerActive ? st.pointerX : Math.cos(timeSec * 1.5) * idleOrbit) * bowlInnerR;
      var wy = bowlCy + (st.pointerActive ? st.pointerY : Math.sin(timeSec * 1.5) * idleOrbit) * bowlInnerR;
      var tiltX = engineLib.clamp01(Math.abs(st.vx) / 3.5) * (st.vx >= 0 ? 1 : -1);
      drawChasen(wx, wy, tiltX * 0.24, st.pointerActive, st.stage === 'serve', timeSec);
    }
  }

  /* 黄铜茶筛 */
  function drawSifter(x, y, tilt) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);

    /* 落粉柔影 */
    ctx.fillStyle = 'rgba(28, 22, 12, 0.22)';
    ctx.beginPath();
    ctx.ellipse(6, 16, 30, 26, 0, 0, Math.PI * 2);
    ctx.fill();

    /* 长柄 */
    var handleGrad = ctx.createLinearGradient(20, -4, 72, -16);
    handleGrad.addColorStop(0, '#c89f52');
    handleGrad.addColorStop(0.5, '#e8cb86');
    handleGrad.addColorStop(1, '#9c7530');
    ctx.strokeStyle = handleGrad;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(26, -6);
    ctx.lineTo(74, -22);
    ctx.stroke();

    /* 金属细网盘 */
    ctx.fillStyle = '#385d2d';
    ctx.beginPath();
    ctx.arc(0, 0, 27, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(220, 200, 145, 0.42)';
    ctx.lineWidth = 0.8;
    for (var m = -20; m <= 20; m += 5) {
      ctx.beginPath();
      ctx.moveTo(m, -24);
      ctx.lineTo(m, 24);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-24, m);
      ctx.lineTo(24, m);
      ctx.stroke();
    }

    /* 黄铜外圈 */
    var rimGrad = ctx.createLinearGradient(-28, -28, 28, 28);
    rimGrad.addColorStop(0, '#f1d691');
    rimGrad.addColorStop(0.5, '#be9344');
    rimGrad.addColorStop(1, '#7f5e24');
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  /* 陶壶与温润水流 */
  function drawKettleAndStream(targetX, targetY, pouring, pal) {
    var spoutX = viewSize * 0.66;
    var spoutY = viewSize * 0.19;
    var bodyX = viewSize * 0.78;
    var bodyY = viewSize * 0.17;

    if (pouring) {
      ctx.save();
      var sGrad = ctx.createLinearGradient(spoutX, spoutY, targetX, targetY);
      sGrad.addColorStop(0, 'rgba(244, 249, 246, 0.9)');
      sGrad.addColorStop(0.65, 'rgba(224, 242, 232, 0.76)');
      sGrad.addColorStop(1, hexToRgba(pal.liquidFoam, 0.85));
      ctx.strokeStyle = sGrad;
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(spoutX, spoutY);
      ctx.quadraticCurveTo(spoutX - 18, (spoutY + targetY) * 0.44, targetX, targetY);
      ctx.stroke();

      /* 水流高光线 */
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.68)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(spoutX + 1, spoutY);
      ctx.quadraticCurveTo(spoutX - 16, (spoutY + targetY) * 0.44, targetX + 1, targetY);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(bodyX, bodyY);
    ctx.rotate(pouring ? -0.32 : -0.06);

    /* 壶身阴影 */
    ctx.fillStyle = 'rgba(32, 26, 18, 0.22)';
    ctx.beginPath();
    ctx.ellipse(6, 16, 36, 28, 0, 0, Math.PI * 2);
    ctx.fill();

    /* 壶嘴 */
    ctx.strokeStyle = '#5c4b3c';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-22, 6);
    ctx.lineTo(-48, 12);
    ctx.stroke();

    /* 陶壶本体 */
    var kg = ctx.createRadialGradient(-10, -10, 6, 0, 0, 38);
    kg.addColorStop(0, '#856e57');
    kg.addColorStop(0.65, '#594737');
    kg.addColorStop(1, '#3b2e22');
    ctx.fillStyle = kg;
    ctx.beginPath();
    ctx.ellipse(0, 0, 34, 28, 0, 0, Math.PI * 2);
    ctx.fill();

    /* 壶盖与竹钮 */
    ctx.strokeStyle = '#9c8369';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -2, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#c9a66b';
    ctx.beginPath();
    ctx.arc(0, -2, 5, 0, Math.PI * 2);
    ctx.fill();

    /* 壶把 */
    ctx.strokeStyle = '#4d3d2f';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(28, -4);
    ctx.lineTo(54, -18);
    ctx.stroke();

    ctx.restore();
  }

  /* 80 本竹茶筅 */
  function drawChasen(x, y, tilt, active, isGather, timeSec) {
    ctx.save();
    ctx.translate(x, y);

    /* 茶筅投影 */
    ctx.fillStyle = 'rgba(24, 34, 16, 0.20)';
    ctx.beginPath();
    ctx.ellipse(8, 12, isGather ? 20 : 25, isGather ? 18 : 22, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(tilt + (active && !isGather && !reducedMotion ? Math.sin(timeSec * 36) * 0.04 : 0));

    /* 竹穗扇形外圈（80 本密丝视觉表现） */
    var tineR = 23;
    ctx.strokeStyle = '#d8bc82';
    ctx.lineWidth = 1.4;
    for (var i = 0; i < 24; i++) {
      var a = (i / 24) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 11, Math.sin(a) * 11);
      ctx.lineTo(Math.cos(a) * tineR, Math.sin(a) * tineR);
      ctx.stroke();
    }

    /* 竹节外围圆环 */
    var crownGrad = ctx.createRadialGradient(-5, -5, 4, 0, 0, 22);
    crownGrad.addColorStop(0, '#f2dfa8');
    crownGrad.addColorStop(0.55, '#c9a35c');
    crownGrad.addColorStop(1, '#8d6b34');
    ctx.strokeStyle = crownGrad;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, tineR - 2, 0, Math.PI * 2);
    ctx.stroke();

    /* 黑线束口 */
    ctx.strokeStyle = '#2d2922';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.stroke();

    /* 竹柄顶部 */
    var handleGrad = ctx.createRadialGradient(-3, -3, 2, 0, 0, 12);
    handleGrad.addColorStop(0, '#f3e1b2');
    handleGrad.addColorStop(0.75, '#bfa060');
    handleGrad.addColorStop(1, '#8c6e38');
    ctx.fillStyle = handleGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 11.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#7b5f30';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  /* 粒子层：落粉、水沫与袅袅热气 */
  function drawParticles() {
    var i;
    /* 茶粉落粒 */
    for (i = 0; i < dustParticles.length; i++) {
      var d = dustParticles[i];
      var da = Math.max(0, d.life / d.maxLife);
      ctx.globalAlpha = da * 0.85;
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }

    /* 击拂微溅水雾 */
    for (i = 0; i < splashParticles.length; i++) {
      var sp = splashParticles[i];
      var sa = Math.max(0, sp.life / sp.maxLife);
      ctx.globalAlpha = sa * 0.8;
      ctx.fillStyle = '#e7f4d2';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r * sa, 0, Math.PI * 2);
      ctx.fill();
    }

    /* 袅袅热气 */
    var steamTint = game.state.level.palette.steamTint || 'rgba(255,255,255,0.5)';
    for (i = 0; i < steamWisps.length; i++) {
      var w = steamWisps[i];
      var ratio = Math.max(0, w.life / w.maxLife);
      ctx.globalAlpha = Math.sin(ratio * Math.PI) * 0.36;
      var sg = ctx.createRadialGradient(w.x, w.y, 1, w.x, w.y, w.size);
      sg.addColorStop(0, steamTint);
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.size, 0, Math.PI * 2);
      ctx.fill();
    }

    /* 浮字反馈 */
    ctx.font = 'bold 13px "Songti SC", "STSong", serif';
    ctx.textAlign = 'center';
    for (i = 0; i < floatingTexts.length; i++) {
      var ft = floatingTexts[i];
      var fa = Math.max(0, ft.life / ft.maxLife);
      ctx.globalAlpha = fa;
      ctx.fillStyle = 'rgba(30, 46, 20, 0.55)';
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }

    ctx.globalAlpha = 1;
  }

  function hexToRgba(hex, alpha) {
    if (!hex || hex.charAt(0) !== '#') return 'rgba(148,191,106,' + alpha + ')';
    var h = hex.slice(1);
    if (h.length === 3) {
      h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    }
    var n = parseInt(h, 16);
    var r = (n >> 16) & 255;
    var g = (n >> 8) & 255;
    var b = n & 255;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + Number(alpha).toFixed(3) + ')';
  }

  /* 更新瞬态视觉粒子 */
  function updateParticles(dt) {
    var i;
    for (i = dustParticles.length - 1; i >= 0; i--) {
      var d = dustParticles[i];
      d.life -= dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.life <= 0) dustParticles.splice(i, 1);
    }
    for (i = splashParticles.length - 1; i >= 0; i--) {
      var sp = splashParticles[i];
      sp.life -= dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= 0.92;
      sp.vy *= 0.92;
      if (sp.life <= 0) splashParticles.splice(i, 1);
    }
    for (i = floatingTexts.length - 1; i >= 0; i--) {
      var ft = floatingTexts[i];
      ft.life -= dt;
      ft.y -= 26 * dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }
    updateSteam(dt);
  }

  /* 消费引擎事件，联动音效与轻提示 */
  function processEngineEvents(dt) {
    var events = game.drainEvents();
    var hasSift = false;
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (ev.type === 'sift') {
        hasSift = true;
        spawnPowderDust(ev.payload.x, ev.payload.y, ev.payload.intensity);
        audio.playSift(ev.payload.intensity);
      } else if (ev.type === 'whisk') {
        audio.playWhiskStroke(ev.payload.speed, ev.payload.fineness, ev.payload.isWBurst);
        if (ev.payload.isWBurst) {
          spawnSplash(ev.payload.x, ev.payload.y, true);
          spawnFloatText(ev.payload.x, ev.payload.y - 0.14, '击拂生花', '#f0fadc');
        } else if (Math.random() < 0.16) {
          spawnSplash(ev.payload.x, ev.payload.y, false);
        }
      } else if (ev.type === 'whiskReady') {
        audio.playStageReady();
        showToast('乳沫细腻！轻旋收筅', 1.8);
      } else if (ev.type === 'gather') {
        audio.playGatherTick(ev.payload.progress);
      } else if (ev.type === 'gatherReady') {
        audio.playStageReady();
        showToast('月牙浮丘已成！', 1.6);
      } else if (ev.type === 'stageChange') {
        audio.playStageReady();
        if (ev.payload.stage === 'pour') showToast('按住陶壶注汤', 1.6);
        if (ev.payload.stage === 'whisk') showToast('W 字快拂成沫', 1.6);
        if (ev.payload.stage === 'serve') showToast('慢旋聚出月牙', 1.6);
        syncUI(true);
      } else if (ev.type === 'serve') {
        audio.stopPour();
        audio.playServeChord(ev.payload.stars);
        openResultModal(ev.payload);
      }
    }
    if (!hasSift && game.state.stage === 'pour') {
      audio.updatePour(game.state.pouring, engineLib.clamp01(game.state.waterLevel), dt);
    } else if (game.state.stage !== 'pour') {
      audio.stopPour();
    }
  }

  /* 主渲染循环 */
  function frame(now) {
    if (!lastFrameTime) lastFrameTime = now;
    var rawDt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    var dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (game && !game.state.paused) {
      game.step(dt);
      processEngineEvents(dt);
      updateParticles(dt);

      if (toastTimer > 0) {
        toastTimer -= dt;
        if (toastTimer <= 0) {
          toastHint.classList.remove('is-visible');
        }
      }

      uiRefreshTimer += dt;
      if (uiRefreshTimer >= 0.08) {
        uiRefreshTimer = 0;
        syncUI(false);
      }

      /* 绘图 */
      var bg = ensureBgCache();
      ctx.drawImage(bg, 0, 0, viewSize, viewSize);
      drawPowderLayer(game.state);
      drawLiquidAndFoam(game.state, now * 0.001);
      drawWaterGaugeRing(game.state);
      drawActiveUtensil(game.state, now * 0.001);
      drawParticles();
    }

    window.requestAnimationFrame(frame);
  }

  /* ================== 事件绑定与安全清理 ================== */

  function handlePointerCancelAll() {
    activePointerId = null;
    primaryHoldingPour = false;
    primaryPouredThisPress = false;
    if (game) game.cancelPointer();
    audio.stopPour();
  }

  canvas.addEventListener('pointerdown', function (e) {
    if (!game) return;
    audio.unlock();
    if (activePointerId !== null && activePointerId !== e.pointerId) return;
    activePointerId = e.pointerId;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (_err) {
      /* 忽略旧浏览器不支持 */
    }
    var pt = clientToBowlNormalized(e.clientX, e.clientY);
    lastPointerMoveMs = performance.now ? performance.now() : Date.now();
    game.pointerDown(pt.x, pt.y);
  });

  canvas.addEventListener('pointermove', function (e) {
    if (!game || activePointerId !== e.pointerId) return;
    var nowMs = performance.now ? performance.now() : Date.now();
    var pDt = Math.min(0.05, Math.max(0.005, (nowMs - lastPointerMoveMs) / 1000));
    lastPointerMoveMs = nowMs;
    var pt = clientToBowlNormalized(e.clientX, e.clientY);
    game.pointerMove(pt.x, pt.y, pDt);
  });

  canvas.addEventListener('pointerup', function (e) {
    if (!game || activePointerId !== e.pointerId) return;
    activePointerId = null;
    game.pointerUp();
    try {
      if (canvas.hasPointerCapture && canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    } catch (_err) {}
  });

  canvas.addEventListener('pointercancel', handlePointerCancelAll);
  window.addEventListener('pointercancel', handlePointerCancelAll);

  /* 前后台切换与失焦安全清理 */
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      handlePointerCancelAll();
      if (game) game.setPaused(true);
      audio.pause();
    } else {
      lastFrameTime = 0;
      if (game) game.setPaused(false);
    }
  });

  window.addEventListener('blur', function () {
    handlePointerCancelAll();
  });

  window.addEventListener('resize', resizeCanvas);

  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      catalogOverlay.classList.add('hidden');
      freeOverlay.classList.add('hidden');
      resultOverlay.classList.add('hidden');
    }
  });

  /* 主按钮：注汤阶段支持长按单手倒水，其余阶段推进工序 */
  btnPrimary.addEventListener('pointerdown', function (e) {
    primaryPouredThisPress = false;
    if (!game || game.state.stage !== 'pour' || game.state.waterInRange || game.state.waterOver) return;
    audio.unlock();
    primaryHoldingPour = true;
    primaryPouredThisPress = true;
    game.setPouring(true, 0.04, -0.02);
    try {
      btnPrimary.setPointerCapture(e.pointerId);
    } catch (_err) {}
  });

  btnPrimary.addEventListener('pointerup', function () {
    if (primaryHoldingPour && game) {
      primaryHoldingPour = false;
      game.setPouring(false);
    }
  });

  btnPrimary.addEventListener('pointercancel', function () {
    if (primaryHoldingPour && game) {
      primaryHoldingPour = false;
      primaryPouredThisPress = false;
      game.setPouring(false);
    }
  });

  btnPrimary.addEventListener('click', function () {
    if (!game) return;
    audio.unlock();
    audio.playUiTap();
    if (game.state.stage === 'pour') {
      if (primaryPouredThisPress) {
        primaryPouredThisPress = false;
        return;
      }
      if (game.state.waterInRange || game.state.waterOver || game.state.waterLevel >= 0.42 || game.state.isFree) {
        game.advanceStage();
      }
      return;
    }
    if (game.state.stage === 'done') {
      resultOverlay.classList.add('hidden');
      if (currentMode === 'free') {
        startFreeMode();
      } else {
        startStoryLevel((currentLevelIndex + 1) % levels.length);
      }
      return;
    }
    if (game.state.stage === 'serve') {
      game.serveTea();
      return;
    }
    game.advanceStage();
    syncUI(true);
  });

  btnReset.addEventListener('click', function () {
    audio.unlock();
    audio.playUiTap();
    resultOverlay.classList.add('hidden');
    if (currentMode === 'free') {
      startFreeMode();
    } else {
      startStoryLevel(currentLevelIndex);
    }
  });

  /* 工序珠点击切工具 */
  for (var sIdx = 0; sIdx < stageSteps.length; sIdx++) {
    (function (stepBtn) {
      stepBtn.addEventListener('click', function () {
        if (!game) return;
        audio.unlock();
        audio.playUiTap();
        var target = stepBtn.getAttribute('data-stage');
        if (currentMode === 'free') {
          game.setStage(target, true);
          syncUI(true);
        } else if (target === game.state.stage) {
          return;
        } else {
          var order = ['sift', 'pour', 'whisk', 'serve'];
          if (order.indexOf(target) < order.indexOf(game.state.stage) && game.state.stage !== 'done') {
            game.setStage(target, true);
            syncUI(true);
          }
        }
      });
    })(stageSteps[sIdx]);
  }

  /* 顶部栏按钮 */
  btnCatalog.addEventListener('click', function () {
    audio.unlock();
    audio.playUiTap();
    renderCatalogGrid(bowlGrid, false);
    catalogOverlay.classList.remove('hidden');
  });

  btnCloseCatalog.addEventListener('click', function () {
    audio.playUiTap();
    catalogOverlay.classList.add('hidden');
  });

  btnFree.addEventListener('click', function () {
    audio.unlock();
    audio.playUiTap();
    welcomeOverlay.classList.add('hidden');
    resultOverlay.classList.add('hidden');
    if (currentMode === 'free') {
      renderStrengthGrid();
      renderCatalogGrid(freeBowlGrid, true);
      freeOverlay.classList.remove('hidden');
    } else {
      startFreeMode();
    }
  });

  btnFreeConfig.addEventListener('click', function () {
    audio.unlock();
    audio.playUiTap();
    renderStrengthGrid();
    renderCatalogGrid(freeBowlGrid, true);
    freeOverlay.classList.remove('hidden');
  });

  btnCloseFree.addEventListener('click', function () {
    audio.playUiTap();
    freeOverlay.classList.add('hidden');
  });

  btnApplyFree.addEventListener('click', function () {
    audio.unlock();
    audio.playUiTap();
    freeOverlay.classList.add('hidden');
    startFreeMode();
  });

  btnMute.addEventListener('click', function () {
    audio.unlock();
    audio.setMuted(!audio.isMuted());
    save.settings.muted = audio.isMuted();
    persistSave();
    applySettingsVisual();
    if (!audio.isMuted()) audio.playUiTap();
  });

  btnMotion.addEventListener('click', function () {
    audio.unlock();
    audio.playUiTap();
    reducedMotion = !reducedMotion;
    save.settings.reducedMotion = reducedMotion;
    persistSave();
    applySettingsVisual();
    showToast(reducedMotion ? '已切换减弱动效' : '已开启柔美动效', 1.4);
  });

  /* 欢迎层按钮 */
  btnStartPlay.addEventListener('click', function () {
    audio.unlock();
    audio.playUiTap();
    welcomeOverlay.classList.add('hidden');
    startStoryLevel(findFirstIncompleteIndex());
  });

  btnWelcomeCatalog.addEventListener('click', function () {
    audio.unlock();
    audio.playUiTap();
    renderCatalogGrid(bowlGrid, false);
    catalogOverlay.classList.remove('hidden');
  });

  btnWelcomeFree.addEventListener('click', function () {
    audio.unlock();
    audio.playUiTap();
    welcomeOverlay.classList.add('hidden');
    startFreeMode();
  });

  /* 结案卡片按钮 */
  btnNextLevel.addEventListener('click', function () {
    audio.unlock();
    audio.playUiTap();
    resultOverlay.classList.add('hidden');
    if (currentMode === 'free') {
      startFreeMode();
    } else if (currentLevelIndex >= levels.length - 1) {
      startStoryLevel(0);
    } else {
      startStoryLevel(currentLevelIndex + 1);
    }
  });

  btnReplay.addEventListener('click', function () {
    audio.unlock();
    audio.playUiTap();
    resultOverlay.classList.add('hidden');
    if (currentMode === 'free') {
      startFreeMode();
    } else {
      startStoryLevel(currentLevelIndex);
    }
  });

  btnResultCatalog.addEventListener('click', function () {
    audio.unlock();
    audio.playUiTap();
    resultOverlay.classList.add('hidden');
    renderCatalogGrid(bowlGrid, false);
    catalogOverlay.classList.remove('hidden');
  });

  /* 初始化 */
  applySettingsVisual();
  resizeCanvas();
  startStoryLevel(findFirstIncompleteIndex());
  window.requestAnimationFrame(frame);
})();
