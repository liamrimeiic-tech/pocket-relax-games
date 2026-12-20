(function () {
  'use strict';

  var SAVE_KEY = 'origami-star-save-v1';

  var LevelsMod = window.OrigamiStarLevels;
  var Engine = window.OrigamiStarEngine;
  var AudioMod = window.OrigamiStarAudio;

  if (!LevelsMod || !Engine) {
    return;
  }

  var audio = AudioMod ? AudioMod.createAudioController() : {
    unlock: function () {},
    suspend: function () {},
    setMuted: function () {},
    isMuted: function () { return true; },
    playKnotPull: function () {},
    playPaperFold: function () {},
    playUndo: function () {},
    playPinchDent: function () {},
    playStarPuff: function () {},
    playGlassClink: function () {},
    playCorkSeal: function () {},
    playMusicBoxFinish: function () {},
    playUiTick: function () {}
  };

  // DOM 引用
  var canvas = document.getElementById('game-canvas');
  var ctx = canvas.getContext('2d');
  var levelTitleEl = document.getElementById('level-title');
  var levelProgressEl = document.getElementById('level-progress');
  var hintTextEl = document.getElementById('hint-text');
  var swatchStripEl = document.getElementById('swatch-strip');
  var toastEl = document.getElementById('toast-banner');
  var stepPills = Array.prototype.slice.call(document.querySelectorAll('.step-pill'));

  var btnLevels = document.getElementById('btn-levels');
  var btnMotion = document.getElementById('btn-motion');
  var btnMute = document.getElementById('btn-mute');
  var muteSymbol = document.getElementById('mute-symbol');
  var btnUndo = document.getElementById('btn-undo');
  var btnPrimary = document.getElementById('btn-primary');
  var btnShake = document.getElementById('btn-shake');

  var levelsModal = document.getElementById('levels-modal');
  var btnCloseLevels = document.getElementById('btn-close-levels');
  var btnEnterFree = document.getElementById('btn-enter-free');
  var freeStatText = document.getElementById('free-stat-text');
  var collectionSummary = document.getElementById('collection-summary');
  var levelsGrid = document.getElementById('levels-grid');

  var completeModal = document.getElementById('complete-modal');
  var completeTitleEl = document.getElementById('complete-title');
  var completeNoteEl = document.getElementById('complete-note');
  var completeMetaEl = document.getElementById('complete-meta');
  var btnReplayLevel = document.getElementById('btn-replay-level');
  var btnNextLevel = document.getElementById('btn-next-level');

  var confirmResetModal = document.getElementById('confirm-reset-modal');
  var btnCancelReset = document.getElementById('btn-cancel-reset');
  var btnConfirmReset = document.getElementById('btn-confirm-reset');

  // 存档读写（完整 try/catch 兼容 file:// 与无痕模式）
  function loadSave() {
    try {
      var raw = window.localStorage.getItem(SAVE_KEY);
      if (!raw) {
        return Engine.normalizeSave({});
      }
      return Engine.normalizeSave(JSON.parse(raw));
    } catch (_err) {
      return Engine.normalizeSave({});
    }
  }

  function persistSave() {
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(saveData));
    } catch (_err) {
      // 忽略存储受限异常
    }
  }

  var saveData = loadSave();

  function getSystemReducedMotion() {
    try {
      return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_err) {
      return false;
    }
  }

  var reducedMotion = saveData.reducedMotion !== null ? saveData.reducedMotion : getSystemReducedMotion();

  function applyMotionSetting() {
    document.documentElement.classList.toggle('reduced-motion', reducedMotion);
    btnMotion.setAttribute('aria-pressed', reducedMotion ? 'true' : 'false');
    btnMotion.title = reducedMotion ? '已开启减弱动效' : '减弱动效';
  }

  function applyMuteSetting() {
    audio.setMuted(saveData.muted);
    btnMute.setAttribute('aria-pressed', saveData.muted ? 'true' : 'false');
    muteSymbol.textContent = saveData.muted ? '静' : '音';
    btnMute.setAttribute('aria-label', saveData.muted ? '已静音，点击开启音效' : '音效已开启，点击静音');
    btnMute.title = saveData.muted ? '已静音' : '开启音效中';
  }

  // 根据 ID 查找关卡
  function findLevel(id) {
    if (id === 'free') {
      return LevelsMod.free;
    }
    for (var i = 0; i < LevelsMod.levels.length; i += 1) {
      if (LevelsMod.levels[i].id === id) {
        return LevelsMod.levels[i];
      }
    }
    return LevelsMod.levels[0];
  }

  function findNextThemeLevel(currentId) {
    for (var i = 0; i < LevelsMod.levels.length; i += 1) {
      if (LevelsMod.levels[i].id === currentId && i + 1 < LevelsMod.levels.length) {
        return LevelsMod.levels[i + 1];
      }
    }
    return null;
  }

  // 核心运行状态
  var currentLevel = findLevel(saveData.lastLevelId);
  var game = Engine.createGame(currentLevel);
  var viewW = 390;
  var viewH = 520;
  var dpr = 1;
  var lastFrameTime = 0;
  var rafId = 0;
  var toastTimer = 0;
  var completeDelayTimer = 0;

  // 平滑镜头插值状态（0 = 折纸台为主，1 = 玻璃瓶居中特写）
  var jarFocusBlend = 0;
  var layoutCache = {
    matX: 195,
    matY: 185,
    matR: 96,
    pentR: 62,
    jarX: 195,
    jarY: 410,
    jarScale: 0.72,
    corkHit: { x: 195, y: 200, r: 46 }
  };

  // 指针交互状态
  var drag = {
    active: false,
    pointerId: null,
    mode: null, // 'knot' | 'wrap' | 'puff' | 'cork' | 'jar-shake'
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    knotAccum: 0,
    shakeAccum: 0,
    moved: false
  };

  // 轻提示
  function showToast(text, durationMs) {
    toastEl.textContent = text;
    toastEl.classList.add('is-visible');
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('is-visible');
    }, durationMs || 1600);
  }

  function resizeCanvas() {
    var rect = canvas.getBoundingClientRect();
    viewW = Math.max(260, Math.round(rect.width));
    viewH = Math.max(220, Math.round(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    computeLayout();
  }

  function computeLayout() {
    // 桌垫居中偏上，玻璃瓶位于下方或特写居中，严格避免竖屏小屏重叠
    var matR = Math.min(viewW * 0.30, viewH * 0.215, 108);
    var matY = Math.max(matR + 14, viewH * 0.30);
    var pentR = matR * 0.56;

    var matBottom = matY + matR;
    var availJarH = Math.max(118, viewH - matBottom - 16);
    var smallJarScale = Math.min(viewW / 480, availJarH / 238, 0.68);
    smallJarScale = Math.max(0.42, smallJarScale);
    var smallJarY = viewH - 106 * smallJarScale - 10;

    var bigJarScale = Math.min(viewW / 270, viewH / 370, 1.16);
    bigJarScale = Math.max(0.72, bigJarScale);
    var bigJarY = viewH * 0.55;

    var b = jarFocusBlend;
    layoutCache.matX = viewW * 0.5;
    layoutCache.matY = matY;
    layoutCache.matR = matR;
    layoutCache.pentR = pentR;
    layoutCache.jarX = viewW * 0.5;
    layoutCache.jarY = Engine.lerp(smallJarY, bigJarY, b);
    layoutCache.jarScale = Engine.lerp(smallJarScale, bigJarScale, b);
    layoutCache.corkHit = {
      x: layoutCache.jarX,
      y: layoutCache.jarY + (Engine.JAR_SPACE.topY - 38 + game.state.corkProgress * 36) * layoutCache.jarScale,
      r: Math.max(44, 52 * layoutCache.jarScale)
    };
  }

  // 加载指定关卡
  function loadLevel(levelId, options) {
    var opts = options || {};
    completeModal.hidden = true;
    levelsModal.hidden = true;
    confirmResetModal.hidden = true;
    if (completeDelayTimer) {
      clearTimeout(completeDelayTimer);
      completeDelayTimer = 0;
    }

    currentLevel = findLevel(levelId);
    game = Engine.createGame(currentLevel);
    saveData.lastLevelId = currentLevel.id;
    persistSave();

    jarFocusBlend = 0;
    clearDragState();
    computeLayout();
    renderSwatches(true);
    syncUI();

    if (!opts.silent) {
      audio.playUiTick();
      showToast(currentLevel.isFree ? '自由折星瓶：挑个喜欢的颜色开始吧' : '新星愿：' + currentLevel.title, 1500);
    }
  }

  function clearDragState() {
    if (drag.active && drag.pointerId !== null && canvas.releasePointerCapture) {
      try {
        if (canvas.hasPointerCapture && canvas.hasPointerCapture(drag.pointerId)) {
          canvas.releasePointerCapture(drag.pointerId);
        }
      } catch (_err) {
        // 忽略释放异常
      }
    }
    drag.active = false;
    drag.pointerId = null;
    drag.mode = null;
    drag.knotAccum = 0;
    drag.shakeAccum = 0;
    drag.moved = false;
    if (game && game.state.stage === 'wrap') {
      game.setWrapDrag(0);
    }
  }

  // —— UI 渲染同步 ——
  function renderSwatches(forceRebuild) {
    var snap = game.getSnapshot();
    var list = snap.recipeStatus;

    if (forceRebuild || swatchStripEl.childElementCount !== (list.length + (snap.isFree ? 1 : 0))) {
      swatchStripEl.innerHTML = '';
      for (var i = 0; i < list.length; i += 1) {
        var item = list[i];
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'swatch-chip';
        chip.setAttribute('data-color-id', item.colorId);

        var dot = document.createElement('span');
        dot.className = 'swatch-dot';
        dot.style.backgroundColor = item.hex;
        dot.style.borderColor = item.strokeHex;

        var label = document.createElement('span');
        label.textContent = item.name;

        chip.appendChild(dot);
        chip.appendChild(label);

        if (!snap.isFree) {
          var cnt = document.createElement('span');
          cnt.className = 'swatch-count';
          cnt.textContent = '×' + item.remaining;
          chip.appendChild(cnt);
        }

        chip.addEventListener('click', (function (colorId) {
          return function () {
            audio.unlock();
            var res = game.selectColor(colorId);
            handleEvents(game.drainEvents());
            if (res.ok) {
              audio.playUiTick();
              syncUI();
            }
          };
        })(item.colorId));

        swatchStripEl.appendChild(chip);
      }

      if (snap.isFree) {
        var clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'swatch-chip';
        clearBtn.setAttribute('data-role', 'free-clear');
        clearBtn.textContent = '倒空重折';
        clearBtn.addEventListener('click', function () {
          audio.unlock();
          audio.playUiTick();
          if (game.state.jarStars.length === 0) {
            showToast('瓶子现在是空的哦');
            return;
          }
          confirmResetModal.hidden = false;
        });
        swatchStripEl.appendChild(clearBtn);
      }
    }

    // 更新选中与剩余数状态
    var chips = swatchStripEl.querySelectorAll('.swatch-chip[data-color-id]');
    for (var j = 0; j < chips.length; j += 1) {
      var btn = chips[j];
      var cid = btn.getAttribute('data-color-id');
      var info = null;
      for (var k = 0; k < list.length; k += 1) {
        if (list[k].colorId === cid) {
          info = list[k];
          break;
        }
      }
      if (!info) continue;
      btn.classList.toggle('is-selected', snap.selectedColor.colorId === cid);
      btn.classList.toggle('is-done', info.done);
      btn.setAttribute('aria-pressed', snap.selectedColor.colorId === cid ? 'true' : 'false');
      if (!snap.isFree) {
        var countEl = btn.querySelector('.swatch-count');
        if (countEl) {
          countEl.textContent = info.done ? '✓' : '×' + info.remaining;
        }
      }
    }
  }

  function syncUI() {
    var snap = game.getSnapshot();
    levelTitleEl.textContent = snap.title;

    if (snap.isFree) {
      levelProgressEl.textContent = '自由模式 · 瓶内 ' + snap.starCount + ' 颗';
    } else {
      var idxText = currentLevel.index < 10 ? '0' + currentLevel.index : String(currentLevel.index);
      levelProgressEl.textContent = '第 ' + idxText + ' 瓶 · ' + snap.starCount + ' / ' + snap.targetCount + ' 颗';
    }

    // 更新四步指示条
    var activeIndex = 0;
    if (snap.stage === 'knot') activeIndex = 0;
    else if (snap.stage === 'wrap') activeIndex = 1;
    else if (snap.stage === 'puff') activeIndex = 2;
    else activeIndex = 3;

    for (var i = 0; i < stepPills.length; i += 1) {
      stepPills[i].classList.toggle('is-active', i === activeIndex);
      stepPills[i].classList.toggle('is-done', i < activeIndex || snap.stage === 'complete');
    }

    // 提示语与主按钮
    btnUndo.disabled = !snap.canUndo;
    btnShake.disabled = snap.starCount === 0;

    if (snap.stage === 'knot') {
      hintTextEl.textContent = snap.knotSubStep === 0
        ? '沿着虚线拖动纸条尾端，穿环折出五边形结'
        : snap.knotSubStep === 1
          ? '继续轻拉纸条，把五角结拉紧压平'
          : '就差一点啦，再轻拉一下完成打结';
      btnPrimary.textContent = '拉紧打结';
    } else if (snap.stage === 'wrap') {
      hintTextEl.textContent = '顺着高亮边翻折纸条（' + snap.wrapStep + ' / ' + snap.wrapTotal + '），越折越厚实';
      btnPrimary.textContent = '翻折 ' + (snap.wrapStep + 1) + '/' + snap.wrapTotal;
    } else if (snap.stage === 'puff') {
      if (snap.puffPopped) {
        hintTextEl.textContent = '啵！饱满的小幸运星折好啦，正在投进星愿瓶';
        btnPrimary.textContent = '投进星瓶';
      } else {
        hintTextEl.textContent = '轻点或按住五条棱边向内轻捏（' + snap.pinchedCount + ' / 5）';
        btnPrimary.textContent = '捏鼓 ' + (snap.pinchedCount + 1) + '/5';
      }
    } else if (snap.stage === 'jar') {
      hintTextEl.textContent = '晃晃瓶身听清脆磕碰声，稍后自动继续折下一颗';
      btnPrimary.textContent = '继续折星';
    } else if (snap.stage === 'sealing') {
      hintTextEl.textContent = '星愿瓶集满啦！把软木塞向下按进瓶口封存吧';
      btnPrimary.textContent = '塞上软木塞';
    } else {
      hintTextEl.textContent = '「' + snap.note + '」· 可以继续晃瓶听星星响';
      var nextLvl = findNextThemeLevel(currentLevel.id);
      btnPrimary.textContent = nextLvl ? '下一瓶' : '选瓶子';
    }

    renderSwatches(false);
  }

  function renderLevelsModal() {
    var doneCount = saveData.completed.length;
    collectionSummary.textContent = '已封存 ' + doneCount + ' / ' + LevelsMod.levels.length + ' 瓶主题星愿';
    freeStatText.textContent = saveData.freeTotalFolded > 0
      ? '已自由折出 ' + saveData.freeTotalFolded + ' 颗幸运星，可随时摇晃堆叠'
      : '随意挑色无限折星，摇晃倾听星星撞击玻璃';
    btnEnterFree.classList.toggle('is-current', currentLevel.id === 'free');

    levelsGrid.innerHTML = '';
    for (var i = 0; i < LevelsMod.levels.length; i += 1) {
      var lvl = LevelsMod.levels[i];
      var isDone = saveData.completed.indexOf(lvl.id) !== -1;
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'level-card' + (isDone ? ' is-done' : '') + (currentLevel.id === lvl.id ? ' is-current' : '');

      var top = document.createElement('div');
      top.className = 'level-card-top';
      var num = document.createElement('span');
      num.className = 'level-num';
      num.textContent = 'No.' + (lvl.index < 10 ? '0' + lvl.index : lvl.index);
      top.appendChild(num);
      if (isDone) {
        var badge = document.createElement('span');
        badge.className = 'level-done-tag';
        badge.textContent = '已封存';
        top.appendChild(badge);
      }

      var title = document.createElement('div');
      title.className = 'level-card-title';
      title.textContent = lvl.title;

      var dotsRow = document.createElement('div');
      dotsRow.className = 'level-card-dots';
      for (var d = 0; d < lvl.recipe.length; d += 1) {
        var dot = document.createElement('span');
        dot.className = 'mini-dot';
        dot.style.backgroundColor = lvl.recipe[d].hex;
        dotsRow.appendChild(dot);
      }
      var countSpan = document.createElement('span');
      countSpan.className = 'level-card-count';
      countSpan.textContent = lvl.targetCount + ' 颗';
      dotsRow.appendChild(countSpan);

      card.appendChild(top);
      card.appendChild(title);
      card.appendChild(dotsRow);

      card.addEventListener('click', (function (targetId) {
        return function () {
          audio.unlock();
          loadLevel(targetId);
        };
      })(lvl.id));

      levelsGrid.appendChild(card);
    }
  }

  function openCompleteModal() {
    var lvl = currentLevel;
    completeTitleEl.textContent = lvl.title;
    completeNoteEl.textContent = '「' + lvl.note + '」';
    completeMetaEl.textContent = '集齐 ' + lvl.targetCount + ' 颗幸运星 · 已存入陈列架（' + saveData.completed.length + '/' + LevelsMod.levels.length + '）';
    var nextLvl = findNextThemeLevel(lvl.id);
    btnNextLevel.textContent = nextLvl ? '下一瓶' : '看看陈列架';
    completeModal.hidden = false;
  }

  // —— 消费引擎事件驱动音效与存档 ——
  function handleEvents(events) {
    var needSync = false;
    for (var i = 0; i < events.length; i += 1) {
      var e = events[i];
      if (e.type === 'knot-tick') {
        audio.playKnotPull(e.progress);
        needSync = true;
      } else if (e.type === 'knot-done') {
        audio.playPaperFold(0);
        needSync = true;
      } else if (e.type === 'wrap-fold') {
        audio.playPaperFold(e.step + 1);
        needSync = true;
      } else if (e.type === 'wrap-done') {
        showToast('纸边叠厚啦，开始轻捏五个棱边吧', 1400);
        needSync = true;
      } else if (e.type === 'wrap-hint') {
        showToast('顺着高亮虚线那条边折过去哦', 1100);
      } else if (e.type === 'undo') {
        audio.playUndo();
        needSync = true;
      } else if (e.type === 'pinch-edge') {
        audio.playPinchDent(e.pinchedCount);
        needSync = true;
      } else if (e.type === 'star-puff') {
        audio.playStarPuff();
        showToast('啵！折好一颗「' + e.name + '」幸运星', 1300);
        needSync = true;
      } else if (e.type === 'star-enter-jar') {
        audio.playGlassClink(0.72);
        if (currentLevel.isFree) {
          saveData.freeTotalFolded += 1;
          persistSave();
        }
        needSync = true;
      } else if (e.type === 'glass-clink') {
        audio.playGlassClink(e.intensity);
      } else if (e.type === 'color-blocked') {
        showToast('「' + e.name + '」已经折够啦，换个颜色吧', 1300);
      } else if (e.type === 'jar-full') {
        showToast('星愿瓶集满啦！向下按紧软木塞封存', 1900);
        needSync = true;
      } else if (e.type === 'next-star') {
        needSync = true;
      } else if (e.type === 'cork-seal') {
        audio.playCorkSeal();
        needSync = true;
      } else if (e.type === 'level-complete') {
        if (!currentLevel.isFree && e.levelId !== 'free') {
          saveData = Engine.markLevelCompleted(saveData, e.levelId);
          persistSave();
        }
        audio.playMusicBoxFinish();
        needSync = true;
        if (completeDelayTimer) {
          clearTimeout(completeDelayTimer);
        }
        completeDelayTimer = setTimeout(openCompleteModal, reducedMotion ? 260 : 920);
      } else if (e.type === 'shake') {
        needSync = true;
      }
    }
    if (needSync) {
      syncUI();
    }
  }

  // —— Canvas 绘制工具 ——
  function traceRoundedRect(x, y, w, h, r) {
    var rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  // 绘制背景阳光手工桌
  function drawDeskBackdrop() {
    var grad = ctx.createLinearGradient(0, 0, 0, viewH);
    grad.addColorStop(0, currentLevel.backdropColor || '#f9f3e8');
    grad.addColorStop(0.72, '#f1e7d5');
    grad.addColorStop(1, '#e4d4be');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, viewW, viewH);

    // 柔和斜窗日光
    ctx.save();
    ctx.fillStyle = 'rgba(255, 252, 244, 0.34)';
    ctx.beginPath();
    ctx.moveTo(viewW * 0.08, 0);
    ctx.lineTo(viewW * 0.46, 0);
    ctx.lineTo(viewW * 0.22, viewH);
    ctx.lineTo(-viewW * 0.08, viewH);
    ctx.closePath();
    ctx.fill();

    // 细腻棉纸颗粒短线（纯离线手账纸感）
    ctx.strokeStyle = 'rgba(138, 108, 82, 0.045)';
    ctx.lineWidth = 1;
    for (var i = 0; i < 24; i += 1) {
      var px = ((i * 89) % viewW);
      var py = ((i * 137) % viewH);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + 9 + (i % 5) * 2, py + ((i % 2 === 0 ? 1 : -1) * 1.5));
      ctx.stroke();
    }

    // 下方木桌沿线（随镜头柔和下移）
    var tableLineY = layoutCache.jarY + Engine.JAR_SPACE.bottomY * layoutCache.jarScale - 4;
    ctx.fillStyle = 'rgba(176, 139, 106, 0.14)';
    ctx.fillRect(0, tableLineY, viewW, viewH - tableLineY);
    ctx.strokeStyle = 'rgba(148, 114, 86, 0.18)';
    ctx.beginPath();
    ctx.moveTo(0, tableLineY);
    ctx.lineTo(viewW, tableLineY);
    ctx.stroke();
    ctx.restore();
  }

  // 绘制圆形缝线棉麻桌垫
  function drawCraftMat(alpha) {
    if (alpha <= 0.02) return;
    var x = layoutCache.matX;
    var y = layoutCache.matY;
    var r = layoutCache.matR;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(102, 74, 52, 0.13)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;

    ctx.fillStyle = '#fdf9f0';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = 'rgba(166, 129, 98, 0.34)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(x, y, r - 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 淡十字定位准线
    ctx.strokeStyle = 'rgba(166, 129, 98, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - r + 24, y);
    ctx.lineTo(x + r - 24, y);
    ctx.moveTo(x, y - r + 24);
    ctx.lineTo(x, y + r - 24);
    ctx.stroke();
    ctx.restore();
  }

  // 画出带厚度折痕的五边形路径
  function tracePentagonPath(verts) {
    ctx.beginPath();
    ctx.moveTo(verts[0].x, verts[0].y);
    for (var i = 1; i < verts.length; i += 1) {
      ctx.lineTo(verts[i].x, verts[i].y);
    }
    ctx.closePath();
  }

  // 画出鼓嘟嘟立体折纸幸运星（用于捏星高潮与玻璃瓶内）
  function drawPuffedStar(x, y, radius, color, angle, squashX, squashY, puffFactor, showOutline) {
    var pf = typeof puffFactor === 'number' ? puffFactor : 1;
    var outerR = radius * (1.02 + pf * 0.14);
    var innerR = outerR * Engine.lerp(0.81, 0.56, pf);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle || 0);
    ctx.scale(squashX || 1, squashY || 1);

    // 生成圆润星形轮廓（5 个饱满尖角 + 5 个柔凹棱腰）
    var tips = [];
    var valleys = [];
    for (var i = 0; i < 5; i += 1) {
      var aTip = -Math.PI / 2 + (i * Math.PI * 2) / 5;
      var aVal = aTip + Math.PI / 5;
      tips.push({ x: Math.cos(aTip) * outerR, y: Math.sin(aTip) * outerR });
      valleys.push({ x: Math.cos(aVal) * innerR, y: Math.sin(aVal) * innerR });
    }

    // 饱满立体剪影
    ctx.beginPath();
    for (var k = 0; k < 5; k += 1) {
      var prevVal = valleys[(k + 4) % 5];
      var tip = tips[k];
      var nextVal = valleys[k];
      var startX = (prevVal.x + tip.x) * 0.5;
      var startY = (prevVal.y + tip.y) * 0.5;
      var endX = (tip.x + nextVal.x) * 0.5;
      var endY = (tip.y + nextVal.y) * 0.5;
      if (k === 0) {
        ctx.moveTo(startX, startY);
      } else {
        ctx.lineTo(startX, startY);
      }
      ctx.quadraticCurveTo(tip.x * 1.07, tip.y * 1.07, endX, endY);
      ctx.quadraticCurveTo(nextVal.x * 0.96, nextVal.y * 0.96, (nextVal.x + tips[(k + 1) % 5].x) * 0.5, (nextVal.y + tips[(k + 1) % 5].y) * 0.5);
    }
    ctx.closePath();

    // 立体鼓面径向渐变
    var grad = ctx.createRadialGradient(-outerR * 0.22, -outerR * 0.24, outerR * 0.08, 0, 0, outerR * 1.08);
    grad.addColorStop(0, color.lightHex);
    grad.addColorStop(0.55, color.hex);
    grad.addColorStop(1, color.shadeHex);
    ctx.fillStyle = grad;
    ctx.fill();

    // 五道立体折脊高光与微暗面
    ctx.save();
    ctx.clip();
    for (var f = 0; f < 5; f += 1) {
      var tPt = tips[f];
      var vPt = valleys[f];
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(tPt.x, tPt.y);
      ctx.lineTo(vPt.x, vPt.y);
      ctx.closePath();
      ctx.fillStyle = f % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(65,42,26,0.08)';
      ctx.fill();
    }
    // 中心饱满柔光点
    ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.beginPath();
    ctx.ellipse(-outerR * 0.14, -outerR * 0.16, outerR * 0.28, outerR * 0.2, -0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (showOutline !== false) {
      ctx.strokeStyle = color.strokeHex;
      ctx.lineWidth = Math.max(1, radius * 0.055);
      ctx.stroke();
    }

    ctx.restore();
  }

  // —— 绘制阶段一：五角打结 ——
  function drawKnotStage(alpha) {
    var s = game.state;
    var color = s.selectedColor;
    var cx = layoutCache.matX;
    var cy = layoutCache.matY;
    var p = s.knotProgress;
    var r = layoutCache.pentR * Engine.lerp(0.84, 0.96, p);
    var stripW = r * 0.62;
    var verts = Engine.getPentagonVertices(r, -Math.PI / 2);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);

    // 淡五边形折痕底影提示
    tracePentagonPath(verts);
    ctx.strokeStyle = 'rgba(132, 102, 78, 0.25)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // 长纸条底带（从右上垂下）
    ctx.save();
    ctx.rotate(Engine.lerp(0.32, 0.18, p));
    ctx.shadowColor = 'rgba(84, 58, 38, 0.15)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = color.lightHex;
    ctx.strokeStyle = color.strokeHex;
    ctx.lineWidth = 1.3;
    var tailLen = Engine.lerp(116, 86, p);
    ctx.fillRect(r * 0.12, -stripW * 0.45, tailLen, stripW * 0.88);
    ctx.strokeRect(r * 0.12, -stripW * 0.45, tailLen, stripW * 0.88);
    ctx.restore();

    // 左侧绕环彩带
    ctx.save();
    ctx.rotate(Engine.lerp(-0.45, -0.1, p));
    ctx.fillStyle = color.hex;
    ctx.strokeStyle = color.strokeHex;
    ctx.lineWidth = 1.4;
    var loopStretch = Engine.lerp(1.42, 1.0, p);
    ctx.beginPath();
    ctx.moveTo(-r * 1.15 * loopStretch, -stripW * 0.45);
    ctx.quadraticCurveTo(-r * 0.15, -stripW * 1.25 * loopStretch, r * 0.56, -stripW * 0.36);
    ctx.lineTo(r * 0.44, stripW * 0.48);
    ctx.quadraticCurveTo(-r * 0.2, -stripW * 0.25, -r * 1.02 * loopStretch, stripW * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 中心逐渐成形的五角打结面
    ctx.save();
    ctx.shadowColor = 'rgba(84, 58, 38, 0.18)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    tracePentagonPath(verts);
    var knotGrad = ctx.createLinearGradient(-r, -r, r, r);
    knotGrad.addColorStop(0, color.lightHex);
    knotGrad.addColorStop(0.5, color.hex);
    knotGrad.addColorStop(1, color.shadeHex);
    ctx.fillStyle = knotGrad;
    ctx.fill();
    ctx.restore();

    tracePentagonPath(verts);
    ctx.strokeStyle = color.strokeHex;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 内部交错折影线
    ctx.strokeStyle = 'rgba(78, 52, 34, 0.22)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(verts[0].x, verts[0].y);
    ctx.lineTo(verts[2].x, verts[2].y);
    ctx.moveTo(verts[1].x, verts[1].y);
    ctx.lineTo(verts[4].x, verts[4].y);
    ctx.stroke();

    // 可拖动尾端把手与柔和虚线箭头
    var handleDist = Engine.lerp(r * 1.38, r * 0.62, p);
    var handleAngle = -Math.PI * 0.18 + (1 - p) * 0.55;
    var hx = Math.cos(handleAngle) * handleDist;
    var hy = Math.sin(handleAngle) * handleDist + 12 * (1 - p);
    var pulse = reducedMotion ? 1 : (1 + Math.sin(s.elapsed * 5.2) * 0.08);

    // 引导弧线指向五边形中心
    ctx.strokeStyle = 'rgba(204, 125, 99, 0.68)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.quadraticCurveTo(hx * 0.5, hy - 14, r * 0.28, -4);
    ctx.stroke();
    ctx.setLineDash([]);

    // 尾端纸片标签
    ctx.save();
    ctx.translate(hx, hy);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = color.hex;
    ctx.strokeStyle = color.strokeHex;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fffbf3';
    ctx.beginPath();
    ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#b3664d';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('拉', 0, 0.5);
    ctx.restore();

    ctx.restore();
  }

  // —— 绘制阶段二：顺边缠折 ——
  function drawWrapStage(alpha) {
    var s = game.state;
    var color = s.selectedColor;
    var cx = layoutCache.matX;
    var cy = layoutCache.matY;
    var r = layoutCache.pentR;
    var verts = Engine.getPentagonVertices(r, -Math.PI / 2);
    var edge = Engine.getEdgeInfo(verts, s.wrapActiveEdge);
    var layers = s.wrapLayers;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);

    // 根据缠折层数绘制叠厚阴影（1..6 层纸边阶梯感）
    for (var l = layers; l >= 1; l -= 1) {
      var off = l * 1.45;
      ctx.beginPath();
      for (var v = 0; v < 5; v += 1) {
        var vx = verts[v].x;
        var vy = verts[v].y + off;
        if (v === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fillStyle = l === layers ? 'rgba(92, 64, 44, 0.14)' : (l % 2 === 0 ? color.shadeHex : color.lightHex);
      ctx.fill();
    }

    // 主体五边形纸面
    tracePentagonPath(verts);
    var faceGrad = ctx.createLinearGradient(-r, -r, r, r);
    faceGrad.addColorStop(0, color.lightHex);
    faceGrad.addColorStop(0.55, color.hex);
    faceGrad.addColorStop(1, color.shadeHex);
    ctx.fillStyle = faceGrad;
    ctx.fill();
    ctx.strokeStyle = color.strokeHex;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // 已折过的柔和折痕斜线
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = 1.2;
    for (var f = 0; f < s.wrapStep; f += 1) {
      var fv = Engine.getEdgeInfo(verts, f);
      ctx.beginPath();
      ctx.moveTo(fv.a.x * 0.9, fv.a.y * 0.9);
      ctx.lineTo(fv.b.x * 0.9, fv.b.y * 0.9);
      ctx.stroke();
    }

    // 当前待翻折的彩纸带（随 wrapDragProgress 翻过亮边）
    var dragP = s.wrapDragProgress;
    var stripLen = r * 1.45;
    var outX = -edge.nx;
    var outY = -edge.ny;
    var foldLerp = Engine.lerp(1, -0.58, dragP);
    ctx.save();
    ctx.shadowColor = 'rgba(84, 58, 38, 0.18)';
    ctx.shadowBlur = 9;
    ctx.shadowOffsetY = 3;
    ctx.beginPath();
    ctx.moveTo(edge.a.x, edge.a.y);
    ctx.lineTo(edge.b.x, edge.b.y);
    ctx.lineTo(edge.b.x + outX * stripLen * foldLerp, edge.b.y + outY * stripLen * foldLerp);
    ctx.lineTo(edge.a.x + outX * stripLen * foldLerp, edge.a.y + outY * stripLen * foldLerp);
    ctx.closePath();
    ctx.fillStyle = dragP > 0.5 ? color.hex : color.lightHex;
    ctx.fill();
    ctx.strokeStyle = color.strokeHex;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();

    // 高亮当前需要翻折的边
    var pulse = reducedMotion ? 1 : (0.72 + Math.sin(s.elapsed * 6) * 0.28);
    ctx.save();
    ctx.strokeStyle = 'rgba(204, 125, 99, ' + (0.65 + pulse * 0.32) + ')';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(edge.a.x, edge.a.y);
    ctx.lineTo(edge.b.x, edge.b.y);
    ctx.stroke();

    // 指向五边形内部的翻折提示圆点
    var btnX = edge.mx + outX * 26;
    var btnY = edge.my + outY * 26;
    ctx.fillStyle = '#fffbf3';
    ctx.strokeStyle = '#cc7d63';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(btnX, btnY, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#b3664d';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('折', btnX, btnY + 0.5);
    ctx.restore();

    ctx.restore();
  }

  // —— 绘制阶段三：轻捏五棱鼓成幸运星 ——
  function drawPuffStage(alpha) {
    var s = game.state;
    var color = s.selectedColor;
    var cx = layoutCache.matX;
    var cy = layoutCache.matY;
    var r = layoutCache.pentR;

    ctx.save();
    ctx.globalAlpha = alpha;

    if (s.puffPopped) {
      // “啵！”弹鼓完成的立体小幸运星光环
      if (!reducedMotion) {
        var ringR = r * (1.12 + (1 - Math.max(0, s.puffCelebrateTimer / 0.72)) * 0.45);
        ctx.strokeStyle = 'rgba(255, 224, 150, ' + Math.max(0, s.puffCelebrateTimer) + ')';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }
      drawPuffedStar(cx, cy, r * 0.92 * s.puffPopScale, color, -0.06 + Math.sin(s.elapsed * 5) * 0.04, 1, 1, 1, true);
      ctx.restore();
      return;
    }

    // 逐步被捏凹的五边形
    var verts = Engine.getPentagonVertices(r, -Math.PI / 2);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.shadowColor = 'rgba(84, 58, 38, 0.16)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;

    ctx.beginPath();
    for (var i = 0; i < 5; i += 1) {
      var info = Engine.getEdgeInfo(verts, i);
      var dent = s.pinchedEdges[i] ? 0.36 * s.pinchDents[i] : 0;
      var cpx = info.mx + info.nx * r * dent;
      var cpy = info.my + info.ny * r * dent;
      if (i === 0) ctx.moveTo(info.a.x, info.a.y);
      ctx.quadraticCurveTo(cpx, cpy, info.b.x, info.b.y);
    }
    ctx.closePath();

    var grad = ctx.createRadialGradient(-r * 0.18, -r * 0.2, r * 0.1, 0, 0, r * 1.15);
    grad.addColorStop(0, color.lightHex);
    grad.addColorStop(0.55 + s.puffAmount * 0.1, color.hex);
    grad.addColorStop(1, color.shadeHex);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    // 描边
    ctx.beginPath();
    for (var j = 0; j < 5; j += 1) {
      var eInfo = Engine.getEdgeInfo(verts, j);
      var dVal = s.pinchedEdges[j] ? 0.36 * s.pinchDents[j] : 0;
      if (j === 0) ctx.moveTo(eInfo.a.x, eInfo.a.y);
      ctx.quadraticCurveTo(eInfo.mx + eInfo.nx * r * dVal, eInfo.my + eInfo.ny * r * dVal, eInfo.b.x, eInfo.b.y);
    }
    ctx.closePath();
    ctx.strokeStyle = color.strokeHex;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // 已经捏进去的星棱折线向中心收敛
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1.25;
    for (var m = 0; m < 5; m += 1) {
      if (s.pinchedEdges[m]) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(verts[m].x * 0.92, verts[m].y * 0.92);
        ctx.stroke();
      }
    }

    // 五条棱边可点击/向内轻捏的提示圆点
    var pulse = reducedMotion ? 1 : (1 + Math.sin(s.elapsed * 5.8) * 0.12);
    for (var k = 0; k < 5; k += 1) {
      if (s.pinchedEdges[k]) continue;
      var edge = Engine.getEdgeInfo(verts, k);
      var px = edge.mx - edge.nx * 5;
      var py = edge.my - edge.ny * 5;
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = '#fffbf3';
      ctx.strokeStyle = '#cc7d63';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 12.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#b3664d';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('捏', 0, 0.5);
      ctx.restore();
    }
    ctx.restore();

    ctx.restore();
  }

  // —— 玻璃星愿瓶路径 ——
  function traceJarBodyPath() {
    var J = Engine.JAR_SPACE;
    ctx.beginPath();
    ctx.moveTo(-J.neckHalfWidth, J.topY);
    ctx.lineTo(-J.neckHalfWidth, J.neckBottomY);
    ctx.bezierCurveTo(
      -J.neckHalfWidth, J.shoulderY - 12,
      -J.halfWidth, J.shoulderY - 18,
      -J.halfWidth, J.shoulderY + 8
    );
    ctx.lineTo(-J.halfWidth, J.bottomY - J.cornerRadius);
    ctx.quadraticCurveTo(-J.halfWidth, J.bottomY, -J.halfWidth + J.cornerRadius, J.bottomY);
    ctx.lineTo(J.halfWidth - J.cornerRadius, J.bottomY);
    ctx.quadraticCurveTo(J.halfWidth, J.bottomY, J.halfWidth, J.bottomY - J.cornerRadius);
    ctx.lineTo(J.halfWidth, J.shoulderY + 8);
    ctx.bezierCurveTo(
      J.halfWidth, J.shoulderY - 18,
      J.neckHalfWidth, J.shoulderY - 12,
      J.neckHalfWidth, J.neckBottomY
    );
    ctx.lineTo(J.neckHalfWidth, J.topY);
    ctx.closePath();
  }

  // 绘制玻璃瓶 + 内部物理堆叠星星 + 软木塞 + 手写小纸条
  function drawWishJar() {
    var s = game.state;
    var J = Engine.JAR_SPACE;
    var scale = layoutCache.jarScale;
    var ox = layoutCache.jarX + s.shakeOffsetX * scale * (reducedMotion ? 0.35 : 1);
    var oy = layoutCache.jarY + s.shakeOffsetY * scale * (reducedMotion ? 0.35 : 1);
    var ang = s.shakeAngle * (reducedMotion ? 0.3 : 1);

    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(ang);
    ctx.scale(scale, scale);

    // 瓶底桌面投影
    ctx.fillStyle = 'rgba(92, 66, 46, 0.14)';
    ctx.beginPath();
    ctx.ellipse(0, J.bottomY + 6, J.halfWidth * 0.88, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // 1. 玻璃背壁柔光底色
    traceJarBodyPath();
    var backGrad = ctx.createLinearGradient(-J.halfWidth, J.topY, J.halfWidth, J.bottomY);
    backGrad.addColorStop(0, 'rgba(255, 255, 255, 0.54)');
    backGrad.addColorStop(0.45, currentLevel.glassTint || 'rgba(244, 249, 250, 0.44)');
    backGrad.addColorStop(1, 'rgba(220, 232, 235, 0.52)');
    ctx.fillStyle = backGrad;
    ctx.fill();

    // 2. 瓶内物理幸运星（裁剪在瓶身内壁）
    ctx.save();
    traceJarBodyPath();
    ctx.clip();

    for (var i = 0; i < s.jarStars.length; i += 1) {
      var st = s.jarStars[i];
      drawPuffedStar(st.x, st.y, st.radius, st, st.angle, st.squashX, st.squashY, 1, true);
    }

    // 瓶内底部厚玻璃折射层
    ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.fillRect(-J.halfWidth, J.bottomY - 11, J.halfWidth * 2, 13);
    ctx.restore();

    // 3. 玻璃外壁描边与高光弧线
    traceJarBodyPath();
    ctx.strokeStyle = 'rgba(130, 148, 152, 0.62)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // 左侧弧形反光条
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-J.halfWidth + 16, J.shoulderY + 26);
    ctx.lineTo(-J.halfWidth + 16, J.bottomY - 28);
    ctx.stroke();

    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(J.halfWidth - 15, J.shoulderY + 34);
    ctx.lineTo(J.halfWidth - 15, J.shoulderY + 86);
    ctx.stroke();
    ctx.restore();

    // 瓶口厚唇环
    traceRoundedRect(-J.neckHalfWidth - 6, J.topY - 6, (J.neckHalfWidth + 6) * 2, 13, 6);
    ctx.fillStyle = 'rgba(246, 251, 252, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(130, 148, 152, 0.68)';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // 4. 软木塞（封瓶阶段可拖拽向下压入；完成态稳稳塞紧）
    if (s.stage === 'sealing' || s.stage === 'complete') {
      var corkFloat = s.stage === 'sealing'
        ? Engine.lerp(-42, -6, s.corkProgress) + (reducedMotion ? 0 : Math.sin(s.elapsed * 4) * 3 * (1 - s.corkProgress))
        : -6;
      ctx.save();
      ctx.translate(0, J.topY + corkFloat);
      ctx.shadowColor = 'rgba(84, 58, 38, 0.18)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      ctx.beginPath();
      ctx.moveTo(-J.neckHalfWidth + 2, -26);
      ctx.lineTo(J.neckHalfWidth - 2, -26);
      ctx.lineTo(J.neckHalfWidth - 7, 16);
      ctx.lineTo(-J.neckHalfWidth + 7, 16);
      ctx.closePath();
      var corkGrad = ctx.createLinearGradient(-40, -24, 40, 16);
      corkGrad.addColorStop(0, '#d8b48c');
      corkGrad.addColorStop(0.55, '#c1966d');
      corkGrad.addColorStop(1, '#9d724c');
      ctx.fillStyle = corkGrad;
      ctx.fill();
      ctx.strokeStyle = '#7e5938';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // 软木纹理小斑点
      ctx.fillStyle = 'rgba(110, 74, 44, 0.28)';
      ctx.beginPath();
      ctx.arc(-16, -12, 2.1, 0, Math.PI * 2);
      ctx.arc(8, -16, 1.8, 0, Math.PI * 2);
      ctx.arc(19, -4, 2.2, 0, Math.PI * 2);
      ctx.arc(-8, 2, 1.6, 0, Math.PI * 2);
      ctx.arc(4, 6, 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 封瓶引导向下虚线箭头
      if (s.stage === 'sealing' && s.corkProgress < 0.8) {
        ctx.save();
        ctx.strokeStyle = '#cc7d63';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(0, J.topY - 78);
        ctx.lineTo(0, J.topY - 12);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    // 5. 瓶颈麻绳丝带与手写小纸条（封存完成后优雅浮现）
    if (s.stage === 'complete' || s.labelProgress > 0.02) {
      var lp = s.labelProgress;
      ctx.save();
      ctx.globalAlpha = lp;
      // 丝带结
      ctx.strokeStyle = currentLevel.ribbonColor || '#cc7d63';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-J.neckHalfWidth - 2, J.neckBottomY + 4);
      ctx.quadraticCurveTo(0, J.neckBottomY + 12, J.neckHalfWidth + 2, J.neckBottomY + 4);
      ctx.stroke();

      // 挂绳
      ctx.strokeStyle = 'rgba(130, 96, 68, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(16, J.neckBottomY + 8);
      ctx.lineTo(38, J.shoulderY + 28);
      ctx.stroke();

      // 手写小纸条
      ctx.translate(38, J.shoulderY + 28);
      ctx.rotate(0.14);
      ctx.shadowColor = 'rgba(84, 58, 38, 0.16)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      traceRoundedRect(-32, 0, 104, 44, 6);
      ctx.fillStyle = '#fffdf6';
      ctx.fill();
      ctx.strokeStyle = 'rgba(164, 129, 96, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#5a4335';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(currentLevel.title, 20, 14, 92);
      ctx.fillStyle = '#8b6d5a';
      ctx.font = '10px sans-serif';
      var shortNote = currentLevel.note.length > 9 ? currentLevel.note.slice(0, 8) + '…' : currentLevel.note;
      ctx.fillText(shortNote, 20, 30, 92);
      ctx.restore();
    }

    // 6. 瓶内右下角极简颗数水贴
    if (s.stage !== 'complete') {
      ctx.save();
      ctx.fillStyle = 'rgba(90, 68, 54, 0.56)';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      var jarText = currentLevel.isFree ? (s.jarStars.length + ' 颗') : (s.jarStars.length + '/' + currentLevel.targetCount);
      ctx.fillText(jarText, 0, J.shoulderY + 20);
      ctx.restore();
    }

    ctx.restore();
  }

  // 绘制正在从桌垫飞入瓶口的幸运星
  function drawFlyingStar() {
    var fs = game.state.flyingStar;
    if (!fs) return;
    var t = Engine.clamp(fs.t, 0, 1);
    var ease = Engine.easeOutCubic(t);
    var sx = layoutCache.matX;
    var sy = layoutCache.matY;
    var ex = layoutCache.jarX + fs.endX * layoutCache.jarScale;
    var ey = layoutCache.jarY + fs.endY * layoutCache.jarScale;
    var x = Engine.lerp(sx, ex, ease);
    var arcLift = Math.sin(t * Math.PI) * 34;
    var y = Engine.lerp(sy, ey, ease) - arcLift;
    var r = Engine.lerp(layoutCache.pentR * 0.85, Engine.computeStarRadius(currentLevel.targetCount, currentLevel.isFree, game.state.jarStars.length) * layoutCache.jarScale, ease);
    drawPuffedStar(x, y, r, fs.color, fs.spin * t * 3, 1, 1, 1, true);
  }

  // 绘制微尘与星光粒子
  function drawParticles() {
    if (reducedMotion) return;
    var list = game.state.particles;
    for (var i = 0; i < list.length; i += 1) {
      var p = list[i];
      var a = Math.max(0, 1 - p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(layoutCache.matX + p.x, layoutCache.matY + p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;
      if (p.kind === 'sparkle') {
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.lineTo(p.size * 0.35, -p.size * 0.35);
        ctx.lineTo(p.size, 0);
        ctx.lineTo(p.size * 0.35, p.size * 0.35);
        ctx.lineTo(0, p.size);
        ctx.lineTo(-p.size * 0.35, p.size * 0.35);
        ctx.lineTo(-p.size, 0);
        ctx.lineTo(-p.size * 0.35, -p.size * 0.35);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function renderFrame() {
    computeLayout();
    ctx.clearRect(0, 0, viewW, viewH);
    drawDeskBackdrop();

    var matAlpha = 1 - Engine.clamp(jarFocusBlend * 1.15, 0, 1);
    drawCraftMat(matAlpha);

    if (matAlpha > 0.03) {
      if (game.state.stage === 'knot') {
        drawKnotStage(matAlpha);
      } else if (game.state.stage === 'wrap') {
        drawWrapStage(matAlpha);
      } else if (game.state.stage === 'puff') {
        drawPuffStage(matAlpha);
      }
    }

    drawWishJar();
    drawFlyingStar();
    drawParticles();
  }

  function loop(now) {
    if (!lastFrameTime) {
      lastFrameTime = now;
    }
    var dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    game.tick(dt);
    handleEvents(game.drainEvents());

    var targetBlend = (game.state.stage === 'jar' || game.state.stage === 'sealing' || game.state.stage === 'complete') ? 1 : 0;
    jarFocusBlend = Engine.lerp(jarFocusBlend, targetBlend, reducedMotion ? 1 : Math.min(1, dt * 6.5));

    renderFrame();
    rafId = window.requestAnimationFrame(loop);
  }

  // —— 指针坐标与命中测试 ——
  function getCanvasPos(ev) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: ev.clientX - rect.left,
      y: ev.clientY - rect.top
    };
  }

  function isPointInJar(px, py) {
    var s = layoutCache.jarScale;
    var J = Engine.JAR_SPACE;
    return (
      px >= layoutCache.jarX - (J.halfWidth + 14) * s &&
      px <= layoutCache.jarX + (J.halfWidth + 14) * s &&
      py >= layoutCache.jarY + (J.topY - 22) * s &&
      py <= layoutCache.jarY + (J.bottomY + 18) * s
    );
  }

  function findNearestUnpinchedEdge(px, py) {
    var dx = px - layoutCache.matX;
    var dy = py - layoutCache.matY;
    var verts = Engine.getPentagonVertices(layoutCache.pentR, -Math.PI / 2);
    var bestIdx = -1;
    var bestDist = 54;
    for (var i = 0; i < 5; i += 1) {
      if (game.state.pinchedEdges[i]) continue;
      var info = Engine.getEdgeInfo(verts, i);
      var d = Math.hypot(dx - info.mx, dy - info.my);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function handlePointerDown(ev) {
    audio.unlock();
    var pos = getCanvasPos(ev);
    drag.active = true;
    drag.pointerId = ev.pointerId;
    drag.startX = pos.x;
    drag.startY = pos.y;
    drag.lastX = pos.x;
    drag.lastY = pos.y;
    drag.knotAccum = 0;
    drag.shakeAccum = 0;
    drag.moved = false;

    if (canvas.setPointerCapture) {
      try {
        canvas.setPointerCapture(ev.pointerId);
      } catch (_err) {
        // 忽略捕获异常
      }
    }

    var stage = game.state.stage;
    if (stage === 'sealing') {
      var distCork = Math.hypot(pos.x - layoutCache.corkHit.x, pos.y - layoutCache.corkHit.y);
      if (distCork < layoutCache.corkHit.r + 18 || isPointInJar(pos.x, pos.y)) {
        drag.mode = 'cork';
        return;
      }
    }

    if ((stage === 'jar' || stage === 'complete') && isPointInJar(pos.x, pos.y)) {
      drag.mode = 'jar-shake';
      return;
    }

    // 折纸过程中点到下方玻璃瓶也可以晃瓶！
    if (isPointInJar(pos.x, pos.y) && game.state.jarStars.length > 0 && pos.y > layoutCache.matY + layoutCache.matR * 0.72) {
      drag.mode = 'jar-shake';
      return;
    }

    if (stage === 'knot') {
      drag.mode = 'knot';
    } else if (stage === 'wrap') {
      drag.mode = 'wrap';
    } else if (stage === 'puff') {
      drag.mode = 'puff';
      if (game.state.puffPopped) {
        game.releaseStarToJar();
        handleEvents(game.drainEvents());
        drag.mode = null;
      } else {
        var edgeIdx = findNearestUnpinchedEdge(pos.x, pos.y);
        if (edgeIdx !== -1) {
          game.pinchEdge(edgeIdx);
          handleEvents(game.drainEvents());
        } else if (Math.hypot(pos.x - layoutCache.matX, pos.y - layoutCache.matY) < layoutCache.matR) {
          // 手机端单手轻点星体也友好捏凹下一条边
          game.pinchNextEdge();
          handleEvents(game.drainEvents());
        }
      }
    }
  }

  function handlePointerMove(ev) {
    if (!drag.active || drag.pointerId !== ev.pointerId) return;
    var pos = getCanvasPos(ev);
    var dx = pos.x - drag.lastX;
    var dy = pos.y - drag.lastY;
    var totalDist = Math.hypot(pos.x - drag.startX, pos.y - drag.startY);
    if (totalDist > 7) {
      drag.moved = true;
    }
    drag.lastX = pos.x;
    drag.lastY = pos.y;

    if (drag.mode === 'knot' && game.state.stage === 'knot') {
      var stepLen = Math.hypot(dx, dy);
      drag.knotAccum += stepLen;
      if (drag.knotAccum > 14) {
        game.advanceKnot(drag.knotAccum / 145);
        drag.knotAccum = 0;
        handleEvents(game.drainEvents());
      }
    } else if (drag.mode === 'wrap' && game.state.stage === 'wrap') {
      var verts = Engine.getPentagonVertices(layoutCache.pentR, -Math.PI / 2);
      var edge = Engine.getEdgeInfo(verts, game.state.wrapActiveEdge);
      var proj = (pos.x - drag.startX) * edge.nx + (pos.y - drag.startY) * edge.ny;
      var prog = Math.max(0, Math.min(1, Math.max(proj, totalDist * 0.65) / 62));
      game.setWrapDrag(prog);
      if (prog >= 0.85) {
        game.foldNextWrap();
        handleEvents(game.drainEvents());
        drag.startX = pos.x;
        drag.startY = pos.y;
      }
    } else if (drag.mode === 'cork' && game.state.stage === 'sealing') {
      var down = Math.max(0, (pos.y - drag.startY) / (68 * layoutCache.jarScale));
      game.setCorkProgress(down);
      handleEvents(game.drainEvents());
    } else if (drag.mode === 'jar-shake') {
      drag.shakeAccum += Math.abs(dx) + Math.abs(dy);
      if (drag.shakeAccum > 38) {
        var dirX = dx >= 0 ? 1 : -1;
        game.shakeBottle(dirX * 0.9, 0.72);
        handleEvents(game.drainEvents());
        drag.shakeAccum = 0;
      }
    }
  }

  function handlePointerUp(ev) {
    if (!drag.active || drag.pointerId !== ev.pointerId) return;
    var mode = drag.mode;
    var moved = drag.moved;
    clearDragState();

    if (mode === 'knot' && game.state.stage === 'knot' && !moved) {
      game.advanceKnot(0.36);
      handleEvents(game.drainEvents());
    } else if (mode === 'wrap' && game.state.stage === 'wrap') {
      if (moved) {
        game.commitWrapDrag(0.3);
      } else {
        game.foldNextWrap();
      }
      handleEvents(game.drainEvents());
    } else if (mode === 'cork' && game.state.stage === 'sealing') {
      if (!moved) {
        game.sealBottle();
      } else if (game.state.corkProgress < 0.86) {
        game.setCorkProgress(0);
      }
      handleEvents(game.drainEvents());
    } else if (mode === 'jar-shake' && !moved) {
      if (game.state.stage === 'jar') {
        game.startNextStar();
      } else {
        game.shakeBottle();
      }
      handleEvents(game.drainEvents());
    }
  }

  function handlePointerCancel() {
    clearDragState();
  }

  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerup', handlePointerUp);
  canvas.addEventListener('pointercancel', handlePointerCancel);

  // 页面切后台或失焦时安全清理交互与音频
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      clearDragState();
      audio.suspend();
    }
  });
  window.addEventListener('blur', function () {
    clearDragState();
    audio.suspend();
  });
  window.addEventListener('resize', resizeCanvas);

  // —— 顶部与底部按钮 ——
  btnLevels.addEventListener('click', function () {
    audio.unlock();
    audio.playUiTick();
    renderLevelsModal();
    levelsModal.hidden = false;
  });

  btnCloseLevels.addEventListener('click', function () {
    audio.playUiTick();
    levelsModal.hidden = true;
  });

  levelsModal.addEventListener('click', function (ev) {
    if (ev.target === levelsModal) {
      levelsModal.hidden = true;
    }
  });

  btnEnterFree.addEventListener('click', function () {
    audio.unlock();
    loadLevel('free');
  });

  btnMute.addEventListener('click', function () {
    saveData.muted = !saveData.muted;
    persistSave();
    applyMuteSetting();
    if (!saveData.muted) {
      audio.unlock();
      audio.playUiTick();
    }
  });

  btnMotion.addEventListener('click', function () {
    audio.unlock();
    reducedMotion = !reducedMotion;
    saveData.reducedMotion = reducedMotion;
    persistSave();
    applyMotionSetting();
    audio.playUiTick();
    showToast(reducedMotion ? '已开启减弱动效' : '已恢复柔和动效', 1200);
  });

  btnUndo.addEventListener('click', function () {
    audio.unlock();
    game.undo();
    handleEvents(game.drainEvents());
    syncUI();
  });

  btnShake.addEventListener('click', function () {
    audio.unlock();
    if (game.state.jarStars.length === 0) {
      showToast('先折一颗幸运星放进瓶子里吧');
      return;
    }
    game.shakeBottle();
    handleEvents(game.drainEvents());
  });

  btnPrimary.addEventListener('click', function () {
    audio.unlock();
    var stage = game.state.stage;
    if (stage === 'knot') {
      game.advanceKnot(0.38);
    } else if (stage === 'wrap') {
      game.foldNextWrap();
    } else if (stage === 'puff') {
      if (game.state.puffPopped) {
        game.releaseStarToJar();
      } else {
        game.pinchNextEdge();
      }
    } else if (stage === 'jar') {
      game.startNextStar();
    } else if (stage === 'sealing') {
      game.sealBottle();
    } else if (stage === 'complete') {
      var nextLvl = findNextThemeLevel(currentLevel.id);
      if (nextLvl) {
        loadLevel(nextLvl.id);
      } else {
        renderLevelsModal();
        levelsModal.hidden = false;
      }
      return;
    }
    handleEvents(game.drainEvents());
    syncUI();
  });

  // 完成卡片按钮
  btnReplayLevel.addEventListener('click', function () {
    audio.unlock();
    loadLevel(currentLevel.id);
  });

  btnNextLevel.addEventListener('click', function () {
    audio.unlock();
    var nextLvl = findNextThemeLevel(currentLevel.id);
    if (nextLvl) {
      loadLevel(nextLvl.id);
    } else {
      completeModal.hidden = true;
      renderLevelsModal();
      levelsModal.hidden = false;
    }
  });

  completeModal.addEventListener('click', function (ev) {
    if (ev.target === completeModal) {
      completeModal.hidden = true;
    }
  });

  // 自由模式清空确认弹窗
  btnCancelReset.addEventListener('click', function () {
    audio.playUiTick();
    confirmResetModal.hidden = true;
  });

  btnConfirmReset.addEventListener('click', function () {
    audio.unlock();
    confirmResetModal.hidden = true;
    game.resetLevel();
    handleEvents(game.drainEvents());
    syncUI();
    showToast('已经倒空，重新挑颜色折吧');
  });

  confirmResetModal.addEventListener('click', function (ev) {
    if (ev.target === confirmResetModal) {
      confirmResetModal.hidden = true;
    }
  });

  // 启动
  applyMotionSetting();
  applyMuteSetting();
  resizeCanvas();
  renderSwatches(true);
  syncUI();
  if (rafId) {
    window.cancelAnimationFrame(rafId);
  }
  rafId = window.requestAnimationFrame(loop);
})();
