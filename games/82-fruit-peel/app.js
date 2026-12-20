(function () {
  'use strict';

  var SAVE_KEY = 'fruit-peel-save-v1';

  var LevelsMod = window.FruitPeelLevels;
  var Engine = window.FruitPeelEngine;
  var AudioMod = window.FruitPeelAudio;

  if (!LevelsMod || !Engine || !Array.isArray(LevelsMod.levels) || LevelsMod.levels.length === 0) {
    return;
  }

  var LEVELS = LevelsMod.levels;
  var TWO_PI = Math.PI * 2;

  // DOM 元素缓存
  var dom = {
    canvas: document.getElementById('game-canvas'),
    holder: document.getElementById('canvas-holder'),
    fruitIndex: document.getElementById('fruit-index'),
    fruitName: document.getElementById('fruit-name'),
    fruitSubtitle: document.getElementById('fruit-subtitle'),
    progressBadge: document.getElementById('progress-badge'),
    statusPill: document.getElementById('status-pill'),
    statusText: document.getElementById('status-text'),
    metricCoverage: document.getElementById('metric-coverage'),
    metricTurns: document.getElementById('metric-turns'),
    plateCard: document.getElementById('plate-card'),
    plateMedal: document.getElementById('plate-medal'),
    plateTitle: document.getElementById('plate-title'),
    plateTexture: document.getElementById('plate-texture'),
    statRibbon: document.getElementById('stat-ribbon'),
    statTurns: document.getElementById('stat-turns'),
    statBreaks: document.getElementById('stat-breaks'),
    btnGallery: document.getElementById('btn-gallery'),
    btnCloseGallery: document.getElementById('btn-close-gallery'),
    galleryModal: document.getElementById('gallery-modal'),
    galleryGrid: document.getElementById('gallery-grid'),
    gallerySummary: document.getElementById('gallery-summary'),
    btnMute: document.getElementById('btn-mute'),
    muteIcon: document.getElementById('mute-icon'),
    btnMotion: document.getElementById('btn-motion'),
    motionIcon: document.getElementById('motion-icon'),
    btnReset: document.getElementById('btn-reset'),
    btnStep: document.getElementById('btn-step'),
    btnSkipNext: document.getElementById('btn-skip-next'),
    btnReplay: document.getElementById('btn-replay'),
    btnNext: document.getElementById('btn-next')
  };

  var ctx = dom.canvas ? dom.canvas.getContext('2d') : null;
  if (!ctx) return;

  /** 读取系统减弱动效偏好 */
  function readSystemReducedMotion() {
    try {
      return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_err) {
      return false;
    }
  }

  /** 安全读取与清洗本地存档 */
  function loadSave() {
    var fallback = {
      version: 1,
      completed: [],
      records: {},
      currentLevelId: LEVELS[0].id,
      muted: false,
      reducedMotion: readSystemReducedMotion()
    };
    try {
      var raw = window.localStorage.getItem(SAVE_KEY);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return fallback;

      var validIds = {};
      for (var i = 0; i < LEVELS.length; i++) {
        validIds[LEVELS[i].id] = true;
      }

      var completedSet = {};
      var completed = [];
      if (Array.isArray(parsed.completed)) {
        for (var c = 0; c < parsed.completed.length; c++) {
          var id = parsed.completed[c];
          if (typeof id === 'string' && validIds[id] && !completedSet[id]) {
            completedSet[id] = true;
            completed.push(id);
          }
        }
      }

      var records = {};
      if (parsed.records && typeof parsed.records === 'object') {
        Object.keys(parsed.records).forEach(function (k) {
          if (!validIds[k]) return;
          var r = parsed.records[k];
          if (!r || typeof r !== 'object') return;
          records[k] = {
            flawless: Boolean(r.flawless),
            maxRibbonCm: Number.isFinite(Number(r.maxRibbonCm)) ? Number(r.maxRibbonCm) : 0,
            turns: Number.isFinite(Number(r.turns)) ? Number(r.turns) : 0,
            breaks: Number.isFinite(Number(r.breaks)) ? Number(r.breaks) : 0
          };
        });
      }

      var currentId = typeof parsed.currentLevelId === 'string' && validIds[parsed.currentLevelId]
        ? parsed.currentLevelId
        : LEVELS[0].id;

      return {
        version: 1,
        completed: completed,
        records: records,
        currentLevelId: currentId,
        muted: Boolean(parsed.muted),
        reducedMotion: typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : fallback.reducedMotion
      };
    } catch (_err) {
      return fallback;
    }
  }

  /** 安全写入本地存档 */
  function writeSave(data) {
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch (_err) {
      // 无痕模式或存储受限时静默降级
    }
  }

  var saveData = loadSave();
  var audio = AudioMod && typeof AudioMod.createAudio === 'function'
    ? AudioMod.createAudio({ muted: saveData.muted })
    : {
      unlock: function () { return false; },
      setMuted: function (m) { return Boolean(m); },
      isMuted: function () { return saveData.muted; },
      startScrape: function () {},
      updateScrape: function () {},
      stopScrape: function () {},
      playStart: function () {},
      playBreak: function () {},
      playFinishCurl: function () {},
      playPlateDrop: function () {},
      destroy: function () {}
    };

  var currentLevelIdx = Math.max(0, LEVELS.findIndex(function (lv) {
    return lv.id === saveData.currentLevelId;
  }));
  var state = Engine.createState(LEVELS[currentLevelIdx], { reducedMotion: saveData.reducedMotion });

  // 视图几何缓存
  var view = {
    width: 390,
    height: 460,
    dpr: 1,
    cx: 195,
    cy: 225,
    scale: 1
  };

  var activePointerId = null;
  var rafId = null;
  var lastFrameTs = 0;
  var pulseClock = 0;
  var prevPhase = state.phase;
  var prevBreaks = state.breaks;

  /** 同步减弱动效与静音开关按钮状态 */
  function applyPreferencesUI() {
    document.body.classList.toggle('reduced-motion', Boolean(saveData.reducedMotion));
    state.reducedMotion = Boolean(saveData.reducedMotion);

    dom.btnMotion.setAttribute('aria-pressed', saveData.reducedMotion ? 'true' : 'false');
    dom.motionIcon.textContent = saveData.reducedMotion ? '○' : '✦';

    dom.btnMute.setAttribute('aria-pressed', saveData.muted ? 'true' : 'false');
    dom.muteIcon.textContent = saveData.muted ? '🔇' : '♫';
  }

  /** 统计金章数量 */
  function countFlawless() {
    var total = 0;
    Object.keys(saveData.records).forEach(function (k) {
      if (saveData.records[k] && saveData.records[k].flawless) {
        total += 1;
      }
    });
    return total;
  }

  /** 更新顶部水果标题与进度徽章 */
  function syncHeaderUI() {
    var lv = state.level;
    dom.fruitIndex.textContent = String(lv.index).padStart(2, '0');
    dom.fruitName.textContent = lv.name;
    dom.fruitSubtitle.textContent = lv.subtitle;
    dom.progressBadge.textContent = saveData.completed.length + '/' + LEVELS.length;
  }

  /** 刷新轻量状态条、数据与结算卡 */
  function syncHudUI() {
    var pct = Math.min(100, Math.round(state.coverage * 100));
    dom.metricCoverage.textContent = pct + '%';
    dom.metricTurns.textContent = state.turns.toFixed(1) + ' 圈';

    dom.statusPill.classList.remove('is-peeling', 'is-break', 'is-plate');

    if (state.phase === 'start') {
      dom.statusText.textContent = '按住金环顺时针画圈起皮';
    } else if (state.phase === 'peel') {
      if (state.breakHintTimer > 0 && !state.activeRibbon) {
        dom.statusPill.classList.add('is-break');
        dom.statusText.textContent = '皮断啦，从金环处续削即可';
      } else if (state.wrongDirHintTimer > 0) {
        dom.statusText.textContent = '顺着箭头方向画圈削哦';
      } else if (!state.activeRibbon) {
        dom.statusPill.classList.add('is-break');
        dom.statusText.textContent = '按住果面断点继续旋削';
      } else if (state.breaks === 0) {
        dom.statusPill.classList.add('is-peeling');
        dom.statusText.textContent = '一刀不断中 · 保持匀速绕圈';
      } else {
        dom.statusPill.classList.add('is-peeling');
        dom.statusText.textContent = '已续削 · 中途断皮 ' + state.breaks + ' 次';
      }
    } else if (state.phase === 'finishing') {
      dom.statusPill.classList.add('is-plate');
      dom.statusText.textContent = '薄皮收尾中，即将落盘…';
    } else if (state.phase === 'plate') {
      dom.statusPill.classList.add('is-plate');
      dom.statusText.textContent = state.flawless ? '恭喜达成「一刀不断」' : '已顺利去皮并落入白瓷果盘';
    }

    if (state.phase === 'plate') {
      var stats = Engine.getStats(state);
      dom.plateCard.hidden = false;
      dom.plateTitle.textContent = state.level.name + '已去皮';
      dom.plateTexture.textContent = state.level.texture;
      dom.statRibbon.textContent = stats.maxRibbonCm.toFixed(1) + ' cm';
      dom.statTurns.textContent = stats.turns.toFixed(1) + ' 圈';
      dom.statBreaks.textContent = stats.breaks + ' 次';

      if (stats.flawless) {
        dom.plateMedal.textContent = '★ 一刀不断';
        dom.plateMedal.classList.remove('is-normal');
      } else {
        dom.plateMedal.textContent = '去皮完成';
        dom.plateMedal.classList.add('is-normal');
      }

      var isLast = currentLevelIdx === LEVELS.length - 1;
      dom.btnNext.textContent = isLast ? '回到第 1 颗' : '下一颗水果';
    } else {
      dom.plateCard.hidden = true;
    }

    dom.btnStep.disabled = state.phase === 'finishing' || state.phase === 'plate';
    dom.btnStep.style.opacity = dom.btnStep.disabled ? '0.52' : '1';
  }

  /** 构建 20 格水果图鉴 */
  function renderGallery() {
    dom.gallerySummary.textContent = '已入盘 ' + saveData.completed.length + ' / ' + LEVELS.length + ' · 金章 ' + countFlawless() + ' 枚';
    dom.galleryGrid.innerHTML = '';

    var doneMap = {};
    for (var i = 0; i < saveData.completed.length; i++) {
      doneMap[saveData.completed[i]] = true;
    }

    for (var j = 0; j < LEVELS.length; j++) {
      (function (idx) {
        var lv = LEVELS[idx];
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'gallery-item';
        if (idx === currentLevelIdx) btn.classList.add('is-current');
        if (doneMap[lv.id]) btn.classList.add('is-done');
        btn.setAttribute('aria-label', '选择第 ' + lv.index + ' 颗：' + lv.name);

        var noSpan = document.createElement('span');
        noSpan.className = 'gallery-no';
        noSpan.textContent = String(lv.index).padStart(2, '0');
        btn.appendChild(noSpan);

        var rec = saveData.records[lv.id];
        if (rec && rec.flawless) {
          var goldMark = document.createElement('span');
          goldMark.className = 'gallery-mark is-gold';
          goldMark.textContent = '★';
          btn.appendChild(goldMark);
        } else if (doneMap[lv.id]) {
          var doneMark = document.createElement('span');
          doneMark.className = 'gallery-mark is-done';
          doneMark.textContent = '✓';
          btn.appendChild(doneMark);
        }

        var swatch = document.createElement('span');
        swatch.className = 'gallery-swatch';
        swatch.style.background = 'radial-gradient(circle at 35% 30%, ' + lv.palette.skinHighlight + ' 0%, ' + lv.palette.skinMain + ' 62%, ' + lv.palette.skinShadow + ' 100%)';

        var inner = document.createElement('span');
        inner.className = 'gallery-swatch-inner';
        inner.style.background = lv.palette.fleshMain;
        swatch.appendChild(inner);
        btn.appendChild(swatch);

        var nameSpan = document.createElement('span');
        nameSpan.className = 'gallery-name';
        nameSpan.textContent = lv.name;
        btn.appendChild(nameSpan);

        btn.addEventListener('click', function () {
          audio.unlock();
          selectLevel(idx);
          closeGallery();
        });

        dom.galleryGrid.appendChild(btn);
      })(j);
    }
  }

  function openGallery() {
    renderGallery();
    dom.galleryModal.hidden = false;
    dom.btnGallery.setAttribute('aria-expanded', 'true');
  }

  function closeGallery() {
    dom.galleryModal.hidden = true;
    dom.btnGallery.setAttribute('aria-expanded', 'false');
  }

  /** 保存关卡完成记录 */
  function persistCompletion() {
    var stats = Engine.getStats(state);
    var id = state.level.id;
    if (saveData.completed.indexOf(id) === -1) {
      saveData.completed.push(id);
    }
    var prev = saveData.records[id];
    saveData.records[id] = {
      flawless: Boolean((prev && prev.flawless) || stats.flawless),
      maxRibbonCm: Math.max(prev ? prev.maxRibbonCm : 0, stats.maxRibbonCm),
      turns: Math.max(prev ? prev.turns : 0, stats.turns),
      breaks: prev ? Math.min(prev.breaks, stats.breaks) : stats.breaks
    };
    saveData.currentLevelId = id;
    writeSave(saveData);
    syncHeaderUI();
  }

  /** 切换关卡或重削当前水果 */
  function selectLevel(idx) {
    var safeIdx = ((idx % LEVELS.length) + LEVELS.length) % LEVELS.length;
    currentLevelIdx = safeIdx;
    activePointerId = null;
    audio.stopScrape();
    state = Engine.createState(LEVELS[safeIdx], { reducedMotion: saveData.reducedMotion });
    prevPhase = state.phase;
    prevBreaks = state.breaks;
    saveData.currentLevelId = LEVELS[safeIdx].id;
    writeSave(saveData);
    resizeCanvas();
    syncHeaderUI();
    syncHudUI();
  }

  /** 重新计算高 DPR 画布尺寸与果实缩放比 */
  function resizeCanvas() {
    var rect = dom.holder.getBoundingClientRect();
    var w = Math.max(260, Math.floor(rect.width || window.innerWidth || 390));
    var h = Math.max(220, Math.floor(rect.height || 420));
    var dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

    view.width = w;
    view.height = h;
    view.dpr = dpr;
    view.cx = w * 0.5;
    view.cy = h * 0.45;
    var minDim = Math.min(w * 0.88, h * 0.72);
    view.scale = Math.max(0.66, Math.min(1.18, minDim / 270));

    // 让断皮自然垂落到木砧板下部而不飞出屏幕
    state.floorY = Math.min(210, (h - view.cy) / view.scale - 22);

    dom.canvas.width = Math.round(w * dpr);
    dom.canvas.height = Math.round(h * dpr);
  }

  /** 屏幕坐标转换为果实本地坐标（果心为原点） */
  function screenToLocal(clientX, clientY) {
    var rect = dom.canvas.getBoundingClientRect();
    var sx = clientX - rect.left;
    var sy = clientY - rect.top;
    return {
      x: (sx - view.cx) / view.scale,
      y: (sy - view.cy) / view.scale
    };
  }

  /** 安全触发短促震动反馈 */
  function vibrate(ms) {
    if (saveData.reducedMotion) return;
    try {
      if (navigator && typeof navigator.vibrate === 'function') {
        navigator.vibrate(ms);
      }
    } catch (_err) {
      // 忽略不支持的设备
    }
  }

  // ==================== Canvas 绘制函数 ====================

  /** 构造水果外轮廓路径（用于果肉、果皮剪裁） */
  function traceFruitPath(level, scale, offsetX, offsetY) {
    var steps = 110;
    ctx.beginPath();
    for (var i = 0; i <= steps; i++) {
      var theta = (i / steps) * TWO_PI;
      var pt = Engine.getFruitPoint(level, theta, scale);
      var x = pt.x + (offsetX || 0);
      var y = pt.y + (offsetY || 0);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  /** 构造阿基米德螺旋剩余果皮闭合路径 */
  function traceRemainingPeelPath(currentState) {
    var lv = currentState.level;
    var progress = currentState.angleProgress;
    var total = currentState.totalAngle;
    var steps = 168;
    ctx.beginPath();
    for (var i = 0; i <= steps; i++) {
      var t = progress + (i / steps) * TWO_PI;
      var theta = Engine.START_ANGLE + t;
      var scale = t < TWO_PI
        ? 1.0
        : Engine.getSpiralNormRadius(t - TWO_PI, total);
      var pt = Engine.getFruitPoint(lv, theta, Math.max(0.002, scale));
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.closePath();
  }

  /** 绘制浅橡木圆形砧板 */
  function drawWoodBoard(alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    var boardR = 148;

    // 投射阴影
    ctx.beginPath();
    ctx.arc(0, 14, boardR + 4, 0, TWO_PI);
    ctx.fillStyle = 'rgba(72, 48, 26, 0.14)';
    ctx.fill();

    // 木板底厚度侧边
    ctx.beginPath();
    ctx.arc(0, 8, boardR, 0, TWO_PI);
    ctx.fillStyle = '#C9A882';
    ctx.fill();

    // 砧板盘面
    var grad = ctx.createRadialGradient(-45, -52, 16, 0, 0, boardR);
    grad.addColorStop(0, '#F0DFC2');
    grad.addColorStop(0.68, '#E0C59E');
    grad.addColorStop(1, '#CEAD83');
    ctx.beginPath();
    ctx.arc(0, 0, boardR, 0, TWO_PI);
    ctx.fillStyle = grad;
    ctx.fill();

    // 浅木纹弧线装饰
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(130, 92, 54, 0.12)';
    ctx.lineWidth = 1.6;
    for (var i = -5; i <= 5; i++) {
      ctx.beginPath();
      var y = i * 26;
      ctx.moveTo(-boardR, y - 6);
      ctx.bezierCurveTo(-40, y + (i % 2 === 0 ? 10 : -8), 40, y + (i % 2 === 0 ? -8 : 10), boardR, y + 4);
      ctx.stroke();
    }
    ctx.restore();

    // 内圈微凹线
    ctx.beginPath();
    ctx.arc(0, 0, boardR - 10, 0, TWO_PI);
    ctx.strokeStyle = 'rgba(138, 96, 56, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  /** 绘制温润白瓷果盘与入盘暖光涟漪 */
  function drawPorcelainPlate(plateProgress) {
    if (plateProgress <= 0.01) return;
    ctx.save();
    var ease = 1 - Math.pow(1 - Math.min(1, plateProgress), 3);
    ctx.globalAlpha = ease;
    var plateR = 148;

    // 暖光扩散圈
    if (!state.reducedMotion) {
      var haloR = plateR + 8 + ease * 28;
      var haloGrad = ctx.createRadialGradient(0, 0, plateR * 0.72, 0, 0, haloR);
      haloGrad.addColorStop(0, state.flawless ? 'rgba(240, 189, 72, 0.34)' : 'rgba(245, 224, 184, 0.32)');
      haloGrad.addColorStop(1, 'rgba(255, 244, 210, 0)');
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, TWO_PI);
      ctx.fillStyle = haloGrad;
      ctx.fill();
    }

    // 盘底柔影
    ctx.beginPath();
    ctx.ellipse(0, 14, plateR * 0.96, plateR * 0.9, 0, 0, TWO_PI);
    ctx.fillStyle = 'rgba(72, 50, 32, 0.16)';
    ctx.fill();

    // 外圈瓷沿
    var rimGrad = ctx.createLinearGradient(-plateR, -plateR, plateR, plateR);
    rimGrad.addColorStop(0, '#FFFFFF');
    rimGrad.addColorStop(0.55, '#F5F0E7');
    rimGrad.addColorStop(1, '#DED5C6');
    ctx.beginPath();
    ctx.arc(0, 0, plateR, 0, TWO_PI);
    ctx.fillStyle = rimGrad;
    ctx.fill();

    // 细金描边（一刀不断为亮金，普通为柔米灰）
    ctx.beginPath();
    ctx.arc(0, 0, plateR - 8, 0, TWO_PI);
    ctx.strokeStyle = state.flawless ? 'rgba(220, 168, 42, 0.65)' : 'rgba(176, 158, 134, 0.38)';
    ctx.lineWidth = state.flawless ? 2.6 : 1.5;
    ctx.stroke();

    // 内凹盘井
    var wellGrad = ctx.createRadialGradient(-20, -28, 10, 0, 0, plateR - 22);
    wellGrad.addColorStop(0, '#FFFFFF');
    wellGrad.addColorStop(0.75, '#FAF6EE');
    wellGrad.addColorStop(1, '#EAE1D3');
    ctx.beginPath();
    ctx.arc(0, 0, plateR - 24, 0, TWO_PI);
    ctx.fillStyle = wellGrad;
    ctx.fill();

    ctx.restore();
  }

  /** 绘制各种水果特有的水润果肉内部纹理 */
  function drawFleshDetail(level) {
    var p = level.palette;
    var r = level.radius * Math.min(level.aspectX, level.aspectY);

    ctx.save();
    switch (level.fleshDetail) {
      case 'citrusSegments': {
        // 柑橘瓣肉与白色细橘络
        var segCount = level.shape === 'grapefruit' ? 10 : 8;
        ctx.strokeStyle = p.fleshCore;
        ctx.lineWidth = 4;
        for (var i = 0; i < segCount; i++) {
          var a = (i / segCount) * TWO_PI + 0.12;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * r * 1.1, Math.sin(a) * r * 1.1);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.14, 0, TWO_PI);
        ctx.fillStyle = p.fleshCore;
        ctx.fill();
        // 瓣间浅色籽点
        ctx.fillStyle = p.seed;
        for (var s = 0; s < segCount; s += 2) {
          var sa = ((s + 0.5) / segCount) * TWO_PI + 0.12;
          ctx.beginPath();
          ctx.ellipse(Math.cos(sa) * r * 0.28, Math.sin(sa) * r * 0.28, 3.2, 5.2, sa + Math.PI / 2, 0, TWO_PI);
          ctx.fill();
        }
        break;
      }
      case 'appleCore': {
        var coreG = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 0.34);
        coreG.addColorStop(0, p.fleshCore);
        coreG.addColorStop(1, 'rgba(255, 247, 223, 0)');
        ctx.fillStyle = coreG;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.34, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = p.seed;
        for (var k = 0; k < 5; k++) {
          var ka = (k / 5) * TWO_PI - Math.PI / 2;
          ctx.beginPath();
          ctx.ellipse(Math.cos(ka) * r * 0.16, Math.sin(ka) * r * 0.16, 3.2, 6, ka + Math.PI / 2, 0, TWO_PI);
          ctx.fill();
        }
        break;
      }
      case 'pearDots': {
        ctx.fillStyle = 'rgba(202, 182, 132, 0.26)';
        for (var pd = 0; pd < 34; pd++) {
          var pa = pd * 2.39996;
          var pr = Math.sqrt((pd + 1) / 36) * r * 0.85;
          ctx.beginPath();
          ctx.arc(Math.cos(pa) * pr, Math.sin(pa) * pr, 1.5, 0, TWO_PI);
          ctx.fill();
        }
        ctx.fillStyle = p.seed;
        for (var ps = 0; ps < 4; ps++) {
          var psa = (ps / 4) * TWO_PI + 0.4;
          ctx.beginPath();
          ctx.ellipse(Math.cos(psa) * r * 0.15, Math.sin(psa) * r * 0.15, 2.8, 5, psa + Math.PI / 2, 0, TWO_PI);
          ctx.fill();
        }
        break;
      }
      case 'peachBlush': {
        var blush = ctx.createRadialGradient(0, 0, r * 0.08, 0, 0, r * 0.56);
        blush.addColorStop(0, p.fleshCore);
        blush.addColorStop(0.55, 'rgba(235, 118, 120, 0.25)');
        blush.addColorStop(1, 'rgba(255, 230, 220, 0)');
        ctx.fillStyle = blush;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.56, 0, TWO_PI);
        ctx.fill();
        break;
      }
      case 'mangoFiber': {
        ctx.strokeStyle = 'rgba(232, 138, 22, 0.22)';
        ctx.lineWidth = 2.4;
        for (var m = 0; m < 12; m++) {
          var ma = (m / 12) * TWO_PI;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ma) * r * 0.18, Math.sin(ma) * r * 0.18);
          ctx.quadraticCurveTo(Math.cos(ma + 0.22) * r * 0.5, Math.sin(ma + 0.22) * r * 0.5, Math.cos(ma) * r * 0.88, Math.sin(ma) * r * 0.88);
          ctx.stroke();
        }
        break;
      }
      case 'figSeeds': {
        ctx.fillStyle = p.fleshCore;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.28, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = p.seed;
        for (var fs = 0; fs < 36; fs++) {
          var fa = fs * 2.39996;
          var fr = r * 0.2 + Math.sqrt((fs + 0.5) / 36) * r * 0.45;
          ctx.beginPath();
          ctx.arc(Math.cos(fa) * fr, Math.sin(fa) * fr, 2.2, 0, TWO_PI);
          ctx.fill();
        }
        break;
      }
      case 'kiwiRing': {
        // 辐射浅绿白芯与黑籽环
        ctx.fillStyle = p.fleshCore;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.27, r * 0.31, 0, 0, TWO_PI);
        ctx.fill();
        ctx.strokeStyle = 'rgba(242, 246, 207, 0.55)';
        ctx.lineWidth = 2;
        for (var kr = 0; kr < 18; kr++) {
          var kra = (kr / 18) * TWO_PI;
          ctx.beginPath();
          ctx.moveTo(Math.cos(kra) * r * 0.24, Math.sin(kra) * r * 0.26);
          ctx.lineTo(Math.cos(kra) * r * 0.58, Math.sin(kra) * r * 0.62);
          ctx.stroke();
        }
        ctx.fillStyle = p.seed;
        for (var ks = 0; ks < 22; ks++) {
          var ksa = (ks / 22) * TWO_PI;
          ctx.beginPath();
          ctx.ellipse(Math.cos(ksa) * r * 0.42, Math.sin(ksa) * r * 0.45, 2.2, 3.8, ksa + Math.PI / 2, 0, TWO_PI);
          ctx.fill();
        }
        break;
      }
      case 'guavaSeeds': {
        ctx.fillStyle = p.fleshCore;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.48, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = p.seed;
        for (var gs = 0; gs < 24; gs++) {
          var ga = gs * 2.39996;
          var gr = r * 0.12 + Math.sqrt((gs + 0.5) / 24) * r * 0.32;
          ctx.beginPath();
          ctx.arc(Math.cos(ga) * gr, Math.sin(ga) * gr, 2.3, 0, TWO_PI);
          ctx.fill();
        }
        break;
      }
      case 'persimmonStar': {
        ctx.fillStyle = p.fleshCore;
        for (var st = 0; st < 8; st++) {
          var sta = (st / 8) * TWO_PI;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(Math.cos(sta + 0.16) * r * 0.35, Math.sin(sta + 0.16) * r * 0.35, Math.cos(sta) * r * 0.54, Math.sin(sta) * r * 0.54);
          ctx.quadraticCurveTo(Math.cos(sta - 0.16) * r * 0.35, Math.sin(sta - 0.16) * r * 0.35, 0, 0);
          ctx.fill();
        }
        break;
      }
      case 'passionSeeds': {
        ctx.fillStyle = p.seed;
        for (var pas = 0; pas < 28; pas++) {
          var paa = pas * 2.39996;
          var par = Math.sqrt((pas + 0.5) / 28) * r * 0.66;
          ctx.beginPath();
          ctx.ellipse(Math.cos(paa) * par, Math.sin(paa) * par, 3.6, 5.2, paa, 0, TWO_PI);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(Math.cos(paa) * par - 1, Math.sin(paa) * par - 1.5, 1.1, 0, TWO_PI);
          ctx.fillStyle = 'rgba(255, 240, 175, 0.72)';
          ctx.fill();
          ctx.fillStyle = p.seed;
        }
        break;
      }
      case 'dragonSeeds': {
        ctx.fillStyle = p.seed;
        for (var ds = 0; ds < 42; ds++) {
          var da = ds * 2.39996;
          var dr = Math.sqrt((ds + 0.5) / 42) * r * 0.84;
          ctx.beginPath();
          ctx.ellipse(Math.cos(da) * dr, Math.sin(da) * dr, 2, 3.2, da, 0, TWO_PI);
          ctx.fill();
        }
        break;
      }
      case 'papayaCore': {
        ctx.fillStyle = p.fleshCore;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.32, r * 0.44, 0, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = p.seed;
        for (var pps = 0; pps < 20; pps++) {
          var ppa = pps * 2.39996;
          var ppr = Math.sqrt((pps + 0.5) / 20) * r * 0.28;
          ctx.beginPath();
          ctx.arc(Math.cos(ppa) * ppr * 0.88, Math.sin(ppa) * ppr * 1.15, 3.6, 0, TWO_PI);
          ctx.fill();
        }
        break;
      }
      default:
        break;
    }
    ctx.restore();
  }

  /** 绘制水润果肉主体（整果底层） */
  function drawFleshLayer(level, isPlated) {
    var p = level.palette;
    var r = level.radius;

    ctx.save();
    // 果实立体落地阴影
    ctx.save();
    ctx.translate(4, 12);
    traceFruitPath(level, 1.0);
    ctx.fillStyle = 'rgba(65, 42, 24, 0.2)';
    ctx.fill();
    ctx.restore();

    traceFruitPath(level, 1.0);
    var fleshGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.34, r * 0.12, 0, 0, r * 1.2);
    fleshGrad.addColorStop(0, p.fleshHighlight);
    fleshGrad.addColorStop(0.58, p.fleshMain);
    fleshGrad.addColorStop(1, p.fleshCore);
    ctx.fillStyle = fleshGrad;
    ctx.fill();

    ctx.save();
    ctx.clip();
    drawFleshDetail(level);

    // 柔和湿润边暗角（强化立体饱满感）
    var rimShade = ctx.createRadialGradient(0, 0, r * 0.56, 0, 0, r * 1.16);
    rimShade.addColorStop(0, 'rgba(0,0,0,0)');
    rimShade.addColorStop(1, 'rgba(90, 52, 28, 0.14)');
    ctx.fillStyle = rimShade;
    ctx.fillRect(-r * 1.4, -r * 1.4, r * 2.8, r * 2.8);

    // 水润斜向高光弧
    ctx.beginPath();
    ctx.ellipse(-r * 0.34, -r * 0.36, r * 0.32, r * 0.14, -0.7, 0, TWO_PI);
    ctx.fillStyle = isPlated ? 'rgba(255, 255, 255, 0.48)' : 'rgba(255, 255, 255, 0.34)';
    ctx.fill();

    if (isPlated && !state.reducedMotion) {
      var glint = 0.25 + 0.2 * Math.sin(pulseClock * 3.4);
      ctx.beginPath();
      ctx.arc(-r * 0.42, -r * 0.42, r * 0.08, 0, TWO_PI);
      ctx.fillStyle = 'rgba(255, 255, 255, ' + glint.toFixed(2) + ')';
      ctx.fill();
    }
    ctx.restore();

    // 细微果肉外轮廓线
    traceFruitPath(level, 1.0);
    ctx.strokeStyle = 'rgba(130, 95, 65, 0.18)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.restore();
  }

  /** 绘制果皮专属纹理 */
  function drawSkinPattern(level) {
    var p = level.palette;
    var r = level.radius;

    ctx.save();
    if (level.pattern === 'stripes') {
      ctx.strokeStyle = p.skinAccent;
      ctx.globalAlpha = 0.24;
      ctx.lineWidth = 6;
      for (var i = -5; i <= 5; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 18, -r * 1.2);
        ctx.quadraticCurveTo(i * 29, 0, i * 18, r * 1.2);
        ctx.stroke();
      }
    } else if (level.pattern === 'speckles' || level.pattern === 'pores') {
      ctx.fillStyle = level.pattern === 'pores' ? p.skinShadow : p.skinAccent;
      ctx.globalAlpha = level.pattern === 'pores' ? 0.22 : 0.4;
      var count = level.pattern === 'pores' ? 68 : 42;
      for (var j = 0; j < count; j++) {
        var ang = j * 2.39996;
        var rad = Math.sqrt((j + 0.5) / count) * r * 1.02;
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * rad, Math.sin(ang) * rad, level.pattern === 'pores' ? 1.8 : 2.1, 0, TWO_PI);
        ctx.fill();
      }
    } else if (level.pattern === 'fuzz') {
      ctx.fillStyle = p.skinAccent;
      ctx.globalAlpha = 0.28;
      for (var f = 0; f < 56; f++) {
        var fa = f * 2.39996;
        var fr = Math.sqrt((f + 0.5) / 56) * r * 0.98;
        ctx.beginPath();
        ctx.arc(Math.cos(fa) * fr, Math.sin(fa) * fr, 1.5, 0, TWO_PI);
        ctx.fill();
      }
    } else if (level.pattern === 'blush') {
      var bg = ctx.createRadialGradient(r * 0.36, -r * 0.16, r * 0.12, r * 0.2, 0, r * 0.95);
      bg.addColorStop(0, p.skinAccent);
      bg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.46;
      ctx.fillStyle = bg;
      ctx.fillRect(-r * 1.4, -r * 1.4, r * 2.8, r * 2.8);
    } else if (level.pattern === 'veins') {
      ctx.strokeStyle = p.skinAccent;
      ctx.globalAlpha = 0.32;
      ctx.lineWidth = 2.4;
      for (var v = -4; v <= 4; v++) {
        ctx.beginPath();
        ctx.moveTo(v * 14, -r * 1.1);
        ctx.quadraticCurveTo(v * 27, 0, v * 12, r * 1.1);
        ctx.stroke();
      }
    } else if (level.pattern === 'scales') {
      // 火龙果嫩绿鳞尖装饰
      ctx.fillStyle = p.skinAccent;
      ctx.globalAlpha = 0.85;
      for (var sc = 0; sc < 7; sc++) {
        var sa = (sc / 7) * TWO_PI + 0.3;
        var sx = Math.cos(sa) * r * 0.88;
        var sy = Math.sin(sa) * r * 0.94;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(sa + 0.4);
        ctx.beginPath();
        ctx.moveTo(-6, 10);
        ctx.quadraticCurveTo(2, -14, 14, -4);
        ctx.quadraticCurveTo(4, 10, -6, 10);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  /** 绘制尚未削去的果皮与白黄海绵切口边 */
  function drawRemainingPeel(currentState) {
    if (currentState.phase === 'plate' || currentState.angleProgress >= currentState.totalAngle - 0.005) {
      return;
    }

    var lv = currentState.level;
    var p = lv.palette;
    var r = lv.radius;
    var untouched = currentState.angleProgress <= 0.002;

    ctx.save();
    if (untouched) {
      traceFruitPath(lv, 1.0);
    } else {
      // 海绵白边厚度层（让削口呈现立体质感）
      traceRemainingPeelPath(currentState);
      ctx.strokeStyle = p.pith;
      ctx.lineWidth = 5.5;
      ctx.lineJoin = 'round';
      ctx.stroke();

      traceRemainingPeelPath(currentState);
    }

    var skinGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.38, r * 0.14, 0, 0, r * 1.18);
    skinGrad.addColorStop(0, p.skinHighlight);
    skinGrad.addColorStop(0.58, p.skinMain);
    skinGrad.addColorStop(1, p.skinShadow);
    ctx.fillStyle = skinGrad;
    ctx.fill();

    ctx.save();
    ctx.clip();
    drawSkinPattern(lv);

    // 柔润窗光反射高光
    ctx.beginPath();
    ctx.ellipse(-r * 0.36, -r * 0.38, r * 0.28, r * 0.12, -0.68, 0, TWO_PI);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.fill();
    ctx.restore();

    if (!untouched) {
      // 削口径向内切边高光
      var blade = Engine.getBladeGeometry(currentState);
      ctx.beginPath();
      ctx.moveTo(blade.inner.x, blade.inner.y);
      ctx.lineTo(blade.outer.x, blade.outer.y);
      ctx.strokeStyle = p.pith;
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    ctx.restore();
  }

  /** 绘制果蒂、叶片或花萼 */
  function drawStem(level, alpha) {
    if (alpha <= 0.02 || level.stemStyle === 'none') return;
    ctx.save();
    ctx.globalAlpha = alpha;
    var topPt = Engine.getFruitPoint(level, -Math.PI * 0.5, 0.9);
    ctx.translate(topPt.x, topPt.y + 8);

    if (level.stemStyle === 'wood' || level.stemStyle === 'leaf') {
      // 木质小果蒂
      ctx.beginPath();
      ctx.moveTo(-2, 8);
      ctx.quadraticCurveTo(2, -14, 9, -22);
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#6B492D';
      ctx.stroke();

      if (level.stemStyle === 'leaf' || level.shape === 'apple' || level.shape === 'pear') {
        ctx.save();
        ctx.translate(6, -12);
        ctx.rotate(-0.35);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(16, -16, 30, -4);
        ctx.quadraticCurveTo(14, 10, 0, 0);
        ctx.fillStyle = '#5F9A48';
        ctx.fill();
        ctx.strokeStyle = '#3E6E2C';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
    } else if (level.stemStyle === 'calyx') {
      // 柿子/蜜柚四瓣小萼片
      ctx.fillStyle = '#66873B';
      for (var c = 0; c < 4; c++) {
        ctx.save();
        ctx.rotate((c / 4) * TWO_PI + 0.4);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(8, -12, 16, -2);
        ctx.quadraticCurveTo(8, 6, 0, 0);
        ctx.fill();
        ctx.restore();
      }
    } else if (level.stemStyle === 'button') {
      ctx.beginPath();
      ctx.arc(0, 2, 7.5, 0, TWO_PI);
      ctx.fillStyle = '#6E8242';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 2, 3.2, 0, TWO_PI);
      ctx.fillStyle = '#4B5B28';
      ctx.fill();
    } else if (level.stemStyle === 'crown') {
      ctx.fillStyle = '#735737';
      ctx.beginPath();
      ctx.ellipse(0, 2, 9, 5, 0, 0, TWO_PI);
      ctx.fill();
    }
    ctx.restore();
  }

  /** 绘制双面立体卷曲弹性果皮长带 */
  function drawRibbon(ribbon) {
    if (!ribbon || ribbon.nodes.length < 2) return;
    var nodes = ribbon.nodes;
    var n = nodes.length;

    ctx.save();
    ctx.globalAlpha = ribbon.opacity;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 先画一层淡阴影，增加悬浮剥离纵深感
    ctx.beginPath();
    ctx.moveTo(nodes[0].x + 5, nodes[0].y + 8);
    for (var sh = 1; sh < n; sh++) {
      ctx.lineTo(nodes[sh].x + 5, nodes[sh].y + 8);
    }
    ctx.strokeStyle = 'rgba(65, 42, 22, 0.14)';
    ctx.lineWidth = Math.max(8, (nodes[0].width || 16) * 0.9);
    ctx.stroke();

    // 分段绘制双面翻转效果（外皮色 vs 内层浅白海绵层）
    for (var i = 0; i < n - 1; i++) {
      var a = nodes[i];
      var b = nodes[i + 1];
      var dx = b.x - a.x;
      var dy = b.y - a.y;
      var len = Math.hypot(dx, dy) || 1;
      var nx = -dy / len;
      var ny = dx / len;
      var w = ((a.width || 16) * 0.48) * (1 - (i / n) * 0.28);
      var showInner = Math.sin(i * 0.28 + (a.curlPhase || 0)) > 0.22;

      ctx.beginPath();
      ctx.moveTo(a.x + nx * w, a.y + ny * w);
      ctx.lineTo(b.x + nx * w, b.y + ny * w);
      ctx.lineTo(b.x - nx * w, b.y - ny * w);
      ctx.lineTo(a.x - nx * w, a.y - ny * w);
      ctx.closePath();

      ctx.fillStyle = showInner ? ribbon.pith : ribbon.skinMain;
      ctx.fill();

      // 细微边缘高光勾线
      ctx.strokeStyle = showInner ? ribbon.skinShadow : ribbon.skinHighlight;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(a.x + nx * w, a.y + ny * w);
      ctx.lineTo(b.x + nx * w, b.y + ny * w);
      ctx.stroke();
    }

    ctx.restore();
  }

  /** 绘制汁滴和果皮小碎屑 */
  function drawParticles() {
    var list = state.particles;
    if (!list.length) return;
    ctx.save();
    for (var i = 0; i < list.length; i++) {
      var pt = list[i];
      var t = pt.life / pt.maxLife;
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      if (pt.kind === 'chip') {
        ctx.rect(pt.x - pt.size * 0.6, pt.y - pt.size * 0.4, pt.size * 1.2, pt.size * 0.8);
      } else {
        ctx.arc(pt.x, pt.y, pt.size, 0, TWO_PI);
      }
      ctx.fill();
      if (pt.kind === 'juice') {
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath();
        ctx.arc(pt.x - pt.size * 0.25, pt.y - pt.size * 0.28, pt.size * 0.32, 0, TWO_PI);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** 绘制起点/断点金环与顺时针环向指引箭头 */
  function drawGuideAndBlade() {
    if (state.phase === 'plate' || state.phase === 'finishing') return;
    var blade = Engine.getBladeGeometry(state);
    var pulse = state.reducedMotion ? 0 : Math.sin(pulseClock * 4.2);

    // 未起刀或断皮待续：绘出清晰环向虚线箭头与呼吸金环
    if (state.phase === 'start' || !state.activeRibbon) {
      var guideR = blade.idealDist + 22;
      ctx.save();
      ctx.strokeStyle = 'rgba(218, 152, 32, 0.85)';
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 6]);
      var arcStart = blade.theta + 0.14;
      var arcEnd = blade.theta + 1.05;
      ctx.beginPath();
      ctx.arc(0, 0, guideR, arcStart, arcEnd, false);
      ctx.stroke();
      ctx.setLineDash([]);

      // 顺时针箭头尖
      var tipX = Math.cos(arcEnd) * guideR;
      var tipY = Math.sin(arcEnd) * guideR;
      var arrowDir = arcEnd + Math.PI * 0.5;
      ctx.translate(tipX, tipY);
      ctx.rotate(arrowDir);
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(-5, -6);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-5, 6);
      ctx.closePath();
      ctx.fillStyle = '#D98916';
      ctx.fill();
      ctx.restore();

      // 呼吸金环
      ctx.save();
      ctx.translate(blade.mid.x, blade.mid.y);
      ctx.beginPath();
      ctx.arc(0, 0, 17 + pulse * 3.5, 0, TWO_PI);
      ctx.strokeStyle = 'rgba(229, 169, 36, 0.9)';
      ctx.lineWidth = 3.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 7.5, 0, TWO_PI);
      ctx.fillStyle = '#FFE8A0';
      ctx.fill();
      ctx.strokeStyle = '#C97B0E';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      return;
    }

    // 正常旋削时绘制紧贴刀锋的小巧木柄削皮刀
    ctx.save();
    ctx.translate(blade.mid.x, blade.mid.y);
    ctx.rotate(blade.outAngle + 0.35);

    // 金属弧刃
    ctx.beginPath();
    ctx.moveTo(-12, -2);
    ctx.lineTo(14, -4);
    ctx.lineTo(18, 2);
    ctx.lineTo(-10, 4);
    ctx.closePath();
    ctx.fillStyle = '#E5EBF0';
    ctx.fill();
    ctx.strokeStyle = '#6D7A84';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // 暖木刀柄
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(14, -5.5, 30, 11, 5) : ctx.rect(14, -5.5, 30, 11);
    ctx.fillStyle = '#8F5934';
    ctx.fill();
    ctx.strokeStyle = '#5D361B';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // 刀锋闪点
    if (state.bladeSpeed > 0.25) {
      ctx.beginPath();
      ctx.arc(-8, 0, 3.5, 0, TWO_PI);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fill();
    }
    ctx.restore();
  }

  /** 主渲染函数 */
  function render() {
    ctx.save();
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, view.width, view.height);

    // 入盘阶段把盘子平滑上移，避开底部结算卡片
    var plateShiftY = 0;
    if (state.phase === 'plate') {
      var ease = 1 - Math.pow(1 - state.plateAnimProgress, 3);
      plateShiftY = -ease * Math.min(72, view.height * 0.14);
    }

    ctx.translate(view.cx, view.cy + plateShiftY);
    ctx.scale(view.scale, view.scale);

    // 木砧板与白瓷果盘交替过渡
    var plateP = state.phase === 'plate' ? state.plateAnimProgress : 0;
    drawWoodBoard(1 - plateP);
    drawPorcelainPlate(plateP);

    // 已落下的断皮（装盘后淡静在盘边）
    for (var i = 0; i < state.fallenRibbons.length; i++) {
      drawRibbon(state.fallenRibbons[i]);
    }

    // 果实本体轻微落盘回弹动画
    ctx.save();
    if (state.phase === 'plate' && !state.reducedMotion) {
      var bounce = 1 + Math.sin(Math.min(1, plateP) * Math.PI) * 0.05;
      ctx.scale(bounce, bounce);
    }
    drawFleshLayer(state.level, state.phase === 'plate');
    drawRemainingPeel(state);
    var stemAlpha = state.phase === 'plate' ? 0.92 : (1 - Math.max(0, state.coverage - 0.8) * 2.5);
    drawStem(state.level, Math.max(0.28, stemAlpha));
    ctx.restore();

    // 正在卷落垂挂的活跃果皮长带
    drawRibbon(state.activeRibbon);

    // 汁滴微粒
    drawParticles();

    // 起点金环 / 削皮小刀
    drawGuideAndBlade();

    ctx.restore();
  }

  /** 动画主循环 */
  function frame(ts) {
    if (!lastFrameTs) lastFrameTs = ts;
    var dt = Math.min(0.05, Math.max(0, (ts - lastFrameTs) / 1000));
    lastFrameTs = ts;
    pulseClock += dt;

    Engine.updatePhysics(state, dt);

    // 检测断皮与阶段跃迁以触发拟真音效及存档
    if (state.breaks > prevBreaks) {
      prevBreaks = state.breaks;
      audio.playBreak();
      vibrate(24);
    }
    if (state.phase !== prevPhase) {
      if (state.phase === 'finishing') {
        audio.playFinishCurl();
        vibrate(14);
      } else if (state.phase === 'plate') {
        audio.playPlateDrop(state.flawless);
        vibrate(state.flawless ? 32 : 18);
      }
      prevPhase = state.phase;
    }

    if (Engine.consumeCompletion(state)) {
      persistCompletion();
    }

    if (state.dragging && state.phase === 'peel') {
      audio.updateScrape(state.bladeSpeed);
    } else if (state.bladeSpeed <= 0.04) {
      audio.stopScrape();
    }

    syncHudUI();
    render();
    rafId = window.requestAnimationFrame(frame);
  }

  /** 释放正在进行中的拖拽（供 pointerup/pointercancel/blur/visibilitychange 共用） */
  function cancelActivePointer() {
    if (activePointerId !== null) {
      try {
        if (dom.canvas.hasPointerCapture && dom.canvas.hasPointerCapture(activePointerId)) {
          dom.canvas.releasePointerCapture(activePointerId);
        }
      } catch (_err) {
        // 忽略释放失败
      }
      activePointerId = null;
    }
    Engine.endPeel(state);
    audio.stopScrape();
  }

  // ==================== 交互事件绑定 ====================

  dom.canvas.addEventListener('pointerdown', function (evt) {
    if (activePointerId !== null) return;
    audio.unlock();
    if (state.phase === 'finishing' || state.phase === 'plate') return;

    activePointerId = evt.pointerId;
    try {
      dom.canvas.setPointerCapture(evt.pointerId);
    } catch (_err) {
      // 忽略部分旧浏览器不支持
    }

    var local = screenToLocal(evt.clientX, evt.clientY);
    var res = Engine.startPeel(state, local.x, local.y);
    if (res.started) {
      audio.playStart();
      if (state.phase === 'peel') {
        audio.startScrape();
      }
    }
    syncHudUI();
  });

  dom.canvas.addEventListener('pointermove', function (evt) {
    if (activePointerId === null || evt.pointerId !== activePointerId) return;
    var local = screenToLocal(evt.clientX, evt.clientY);
    var res = Engine.stepDrag(state, local.x, local.y);
    if (res.advanced > 0) {
      audio.updateScrape(state.bladeSpeed);
    }
    if (res.broke) {
      audio.playBreak();
      vibrate(24);
      prevBreaks = state.breaks;
    }
  });

  dom.canvas.addEventListener('pointerup', function (evt) {
    if (activePointerId !== evt.pointerId) return;
    cancelActivePointer();
  });

  dom.canvas.addEventListener('pointercancel', function () {
    cancelActivePointer();
  });

  // 防止页面切换或窗口失焦时刮皮音卡住、拖拽状态泄漏
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      cancelActivePointer();
      lastFrameTs = 0;
    }
  });

  window.addEventListener('blur', function () {
    cancelActivePointer();
    lastFrameTs = 0;
  });

  window.addEventListener('resize', function () {
    resizeCanvas();
  });

  // 按钮事件
  dom.btnReset.addEventListener('click', function () {
    audio.unlock();
    selectLevel(currentLevelIdx);
  });

  dom.btnStep.addEventListener('click', function () {
    audio.unlock();
    if (state.phase === 'finishing' || state.phase === 'plate') return;
    var moved = Engine.advanceTap(state, 0.72);
    if (moved > 0) {
      audio.playStart();
      audio.updateScrape(0.65);
    }
    syncHudUI();
  });

  dom.btnSkipNext.addEventListener('click', function () {
    audio.unlock();
    selectLevel(currentLevelIdx + 1);
  });

  dom.btnReplay.addEventListener('click', function () {
    audio.unlock();
    selectLevel(currentLevelIdx);
  });

  dom.btnNext.addEventListener('click', function () {
    audio.unlock();
    selectLevel(currentLevelIdx + 1);
  });

  dom.btnGallery.addEventListener('click', function () {
    audio.unlock();
    openGallery();
  });

  dom.btnCloseGallery.addEventListener('click', function () {
    closeGallery();
  });

  dom.galleryModal.addEventListener('click', function (evt) {
    if (evt.target === dom.galleryModal) {
      closeGallery();
    }
  });

  dom.btnMute.addEventListener('click', function () {
    saveData.muted = !saveData.muted;
    audio.setMuted(saveData.muted);
    if (!saveData.muted) {
      audio.unlock();
      audio.playStart();
    }
    writeSave(saveData);
    applyPreferencesUI();
  });

  dom.btnMotion.addEventListener('click', function () {
    saveData.reducedMotion = !saveData.reducedMotion;
    writeSave(saveData);
    applyPreferencesUI();
  });

  // 键盘快捷操作（桌面端同样顺滑）
  window.addEventListener('keydown', function (evt) {
    if (evt.key === 'Escape' && !dom.galleryModal.hidden) {
      closeGallery();
      return;
    }
    if (evt.key === ' ' || evt.key === 'Enter') {
      if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
      evt.preventDefault();
      audio.unlock();
      if (state.phase === 'plate') {
        selectLevel(currentLevelIdx + 1);
      } else {
        Engine.advanceTap(state, 0.72);
        audio.playStart();
      }
    } else if (evt.key === 'r' || evt.key === 'R') {
      selectLevel(currentLevelIdx);
    } else if (evt.key === 'n' || evt.key === 'N') {
      selectLevel(currentLevelIdx + 1);
    } else if (evt.key === 'm' || evt.key === 'M') {
      saveData.muted = !saveData.muted;
      audio.setMuted(saveData.muted);
      writeSave(saveData);
      applyPreferencesUI();
    }
  });

  // 启动初始化
  applyPreferencesUI();
  resizeCanvas();
  syncHeaderUI();
  syncHudUI();
  rafId = window.requestAnimationFrame(frame);

  window.addEventListener('beforeunload', function () {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    audio.destroy();
  });
})();
