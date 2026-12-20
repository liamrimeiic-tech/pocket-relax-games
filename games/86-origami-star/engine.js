(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.OrigamiStarEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SAVE_KEY = 'origami-star-save-v1';
  var STAGES = ['knot', 'wrap', 'puff', 'jar', 'sealing', 'complete'];
  var WRAP_TOTAL = 5;
  var PUFF_EDGES = 5;
  var FREE_MAX_STARS = 48;

  // 归一化玻璃瓶内部物理空间（原点在瓶身几何中心偏上）
  var JAR_SPACE = {
    cx: 0,
    topY: -124,
    neckBottomY: -86,
    shoulderY: -50,
    bottomY: 96,
    halfWidth: 94,
    neckHalfWidth: 42,
    cornerRadius: 24
  };

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeOutCubic(t) {
    var inv = 1 - clamp(t, 0, 1);
    return 1 - inv * inv * inv;
  }

  function easeOutBack(t) {
    var x = clamp(t, 0, 1);
    var c1 = 1.70158;
    var c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function getPentagonVertices(radius, rotation) {
    var rot = typeof rotation === 'number' ? rotation : -Math.PI / 2;
    var verts = [];
    for (var i = 0; i < 5; i += 1) {
      var angle = rot + (i * Math.PI * 2) / 5;
      verts.push({
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius,
        angle: angle
      });
    }
    return verts;
  }

  function getEdgeInfo(verts, edgeIndex) {
    var i = ((edgeIndex % 5) + 5) % 5;
    var a = verts[i];
    var b = verts[(i + 1) % 5];
    var mx = (a.x + b.x) * 0.5;
    var my = (a.y + b.y) * 0.5;
    var dx = b.x - a.x;
    var dy = b.y - a.y;
    var len = Math.hypot(dx, dy) || 1;
    // 指向中心的单位法向量
    var toCenterLen = Math.hypot(-mx, -my) || 1;
    return {
      index: i,
      a: a,
      b: b,
      mx: mx,
      my: my,
      tx: dx / len,
      ty: dy / len,
      nx: -mx / toCenterLen,
      ny: -my / toCenterLen,
      length: len,
      angle: Math.atan2(dy, dx)
    };
  }

  function computeStarRadius(targetCount, isFree, existingCount) {
    if (isFree) {
      var n = existingCount || 0;
      if (n < 14) return 21;
      if (n < 26) return 18;
      if (n < 38) return 15.5;
      return 14;
    }
    var count = targetCount || 6;
    if (count <= 4) return 29;
    if (count <= 5) return 27;
    if (count <= 6) return 25;
    if (count <= 7) return 23.5;
    return 22;
  }

  function isThemeLevelId(id) {
    return typeof id === 'string' && /^ostar-(0[1-9]|1[0-9]|20)$/.test(id);
  }

  /**
   * 规范化存档数据，严格确保 'free' 绝不会进入 completed 数组
   */
  function normalizeSave(raw) {
    var input = raw && typeof raw === 'object' ? raw : {};
    var seen = {};
    var completed = [];
    if (Array.isArray(input.completed)) {
      for (var i = 0; i < input.completed.length; i += 1) {
        var id = input.completed[i];
        if (isThemeLevelId(id) && !seen[id]) {
          seen[id] = true;
          completed.push(id);
        }
      }
    }
    return {
      version: 1,
      completed: completed,
      muted: Boolean(input.muted),
      reducedMotion: typeof input.reducedMotion === 'boolean' ? input.reducedMotion : null,
      lastLevelId: isThemeLevelId(input.lastLevelId) || input.lastLevelId === 'free' ? input.lastLevelId : 'ostar-01',
      freeTotalFolded: typeof input.freeTotalFolded === 'number' && isFinite(input.freeTotalFolded) && input.freeTotalFolded >= 0
        ? Math.floor(input.freeTotalFolded)
        : 0
    };
  }

  function markLevelCompleted(save, levelId) {
    var next = normalizeSave(save);
    if (levelId === 'free' || !isThemeLevelId(levelId)) {
      return next;
    }
    if (next.completed.indexOf(levelId) === -1) {
      next.completed.push(levelId);
    }
    return next;
  }

  function getJarHalfWidthAtY(y) {
    if (y <= JAR_SPACE.neckBottomY) {
      return JAR_SPACE.neckHalfWidth;
    }
    if (y < JAR_SPACE.shoulderY) {
      var t = (y - JAR_SPACE.neckBottomY) / (JAR_SPACE.shoulderY - JAR_SPACE.neckBottomY);
      // 平滑弧形瓶肩
      var eased = t * t * (3 - 2 * t);
      return lerp(JAR_SPACE.neckHalfWidth, JAR_SPACE.halfWidth, eased);
    }
    return JAR_SPACE.halfWidth;
  }

  function resolveStarWalls(star, allowAboveNeck) {
    var r = star.radius;
    var maxImpact = 0;

    // 瓶底碰撞
    if (star.y + r > JAR_SPACE.bottomY) {
      var penBottom = star.y + r - JAR_SPACE.bottomY;
      star.y = JAR_SPACE.bottomY - r;
      if (star.vy > 0) {
        maxImpact = Math.max(maxImpact, Math.abs(star.vy));
        star.vy = star.vy > 28 ? -star.vy * 0.24 : 0;
      }
      star.vx *= 0.86;
      star.angularVel *= 0.86;
      if (penBottom > 2) {
        star.squashX = Math.max(star.squashX, 1.07);
        star.squashY = Math.min(star.squashY, 0.93);
      }
    }

    // 瓶口封顶限制（防止摇晃时飞出瓶口）
    var ceilingY = allowAboveNeck ? JAR_SPACE.topY - 80 : JAR_SPACE.neckBottomY - 6 + r * 0.35;
    if (star.y - r < ceilingY) {
      star.y = ceilingY + r;
      if (star.vy < 0) {
        maxImpact = Math.max(maxImpact, Math.abs(star.vy) * 0.7);
        star.vy = -star.vy * 0.22;
      }
    }

    // 瓶身与瓶肩侧壁碰撞
    var halfW = getJarHalfWidthAtY(star.y);
    var limitX = Math.max(r * 0.5, halfW - r);
    if (star.x < JAR_SPACE.cx - limitX) {
      star.x = JAR_SPACE.cx - limitX;
      if (star.vx < 0) {
        maxImpact = Math.max(maxImpact, Math.abs(star.vx));
        star.vx = -star.vx * 0.32;
      }
      star.angularVel += star.vy * 0.0022;
    } else if (star.x > JAR_SPACE.cx + limitX) {
      star.x = JAR_SPACE.cx + limitX;
      if (star.vx > 0) {
        maxImpact = Math.max(maxImpact, Math.abs(star.vx));
        star.vx = -star.vx * 0.32;
      }
      star.angularVel -= star.vy * 0.0022;
    }

    // 瓶肩斜坡法向修正，避免星星卡在肩角
    if (star.y < JAR_SPACE.shoulderY + r && star.y > JAR_SPACE.neckBottomY) {
      var hwAbove = getJarHalfWidthAtY(star.y - 3);
      var hwBelow = getJarHalfWidthAtY(star.y + 3);
      var slope = (hwBelow - hwAbove) / 6;
      if (Math.abs(star.x) > halfW - r * 1.02 && slope > 0.05) {
        star.vy += slope * 18;
      }
    }

    // 底部圆角柔化
    var cornerStartY = JAR_SPACE.bottomY - JAR_SPACE.cornerRadius;
    if (star.y > cornerStartY) {
      var maxXCorner = JAR_SPACE.halfWidth - JAR_SPACE.cornerRadius;
      if (Math.abs(star.x) > maxXCorner) {
        var cxCorner = star.x > 0 ? maxXCorner : -maxXCorner;
        var dx = star.x - cxCorner;
        var dy = star.y - cornerStartY;
        var dist = Math.hypot(dx, dy);
        var maxDist = Math.max(1, JAR_SPACE.cornerRadius - r * 0.65);
        if (dist > maxDist && dist > 0.001) {
          var nx = dx / dist;
          var ny = dy / dist;
          star.x = cxCorner + nx * maxDist;
          star.y = cornerStartY + ny * maxDist;
          var vn = star.vx * nx + star.vy * ny;
          if (vn > 0) {
            maxImpact = Math.max(maxImpact, vn);
            star.vx -= 1.24 * vn * nx;
            star.vy -= 1.24 * vn * ny;
          }
        }
      }
    }

    return maxImpact;
  }

  /**
   * 折纸幸运星核心游戏状态机与物理引擎
   * 完全脱离 DOM，可直接在 Node 测试中完整运行
   */
  function createGame(levelConfig, options) {
    if (!levelConfig || typeof levelConfig !== 'object') {
      throw new Error('缺少有效关卡配置');
    }
    var opts = options || {};
    var rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    var level = levelConfig;
    var isFree = Boolean(level.isFree || level.id === 'free');
    var recipeMap = {};
    var recipeList = [];

    if (Array.isArray(level.recipe)) {
      for (var i = 0; i < level.recipe.length; i += 1) {
        var entry = level.recipe[i];
        var item = {
          colorId: entry.colorId,
          name: entry.name,
          hex: entry.hex,
          lightHex: entry.lightHex,
          shadeHex: entry.shadeHex,
          strokeHex: entry.strokeHex,
          count: isFree ? null : entry.count
        };
        recipeList.push(item);
        recipeMap[item.colorId] = item;
      }
    }

    // 缠折顺序（顺时针逐边亮起，第 0 步从右上边开始更顺手）
    var WRAP_EDGE_ORDER = [0, 1, 2, 3, 4];

    var state = {
      level: level,
      isFree: isFree,
      stage: 'knot',
      selectedColor: recipeList[0] || {
        colorId: 'sakura',
        name: '樱花粉',
        hex: '#f4a7b9',
        lightHex: '#fdd5df',
        shadeHex: '#d97a92',
        strokeHex: '#b95c74'
      },
      colorCounts: {},
      knotProgress: 0,
      knotSubStep: 0,
      wrapStep: 0,
      wrapLayers: 1,
      wrapDragProgress: 0,
      wrapActiveEdge: WRAP_EDGE_ORDER[0],
      wrapHistory: [],
      pinchedEdges: [false, false, false, false, false],
      pinchDents: [0, 0, 0, 0, 0],
      puffAmount: 0,
      puffPopped: false,
      puffPopScale: 1,
      puffCelebrateTimer: 0,
      flyingStar: null,
      jarStars: [],
      jarAutoNextTimer: 0,
      shakeTimer: 0,
      shakeStrength: 0,
      shakeOffsetX: 0,
      shakeOffsetY: 0,
      shakeAngle: 0,
      corkProgress: 0,
      corkVelocity: 0,
      corkSealed: false,
      labelProgress: 0,
      completedAt: null,
      totalStarSeq: 0,
      particles: [],
      events: [],
      elapsed: 0
    };

    function emit(type, payload) {
      var evt = payload ? Object.assign({ type: type }, payload) : { type: type };
      state.events.push(evt);
    }

    function drainEvents() {
      var list = state.events.slice();
      state.events.length = 0;
      return list;
    }

    function spawnParticles(kind, x, y, count, colorHex) {
      for (var i = 0; i < count; i += 1) {
        var ang = (Math.PI * 2 * i) / Math.max(1, count) + (rng() - 0.5) * 0.45;
        var spd = kind === 'puff' ? 42 + rng() * 68 : 22 + rng() * 44;
        state.particles.push({
          kind: kind,
          x: x,
          y: y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - (kind === 'cork' ? 28 : 10),
          life: 0,
          maxLife: 0.45 + rng() * 0.4,
          size: kind === 'sparkle' ? 3 + rng() * 4 : 2 + rng() * 3,
          color: colorHex || '#fff8e7',
          rotation: rng() * Math.PI * 2
        });
      }
      if (state.particles.length > 72) {
        state.particles.splice(0, state.particles.length - 72);
      }
    }

    function getRecipeStatus() {
      var out = [];
      for (var i = 0; i < recipeList.length; i += 1) {
        var r = recipeList[i];
        var have = state.colorCounts[r.colorId] || 0;
        var remain = isFree ? null : Math.max(0, r.count - have);
        out.push({
          colorId: r.colorId,
          name: r.name,
          hex: r.hex,
          lightHex: r.lightHex,
          shadeHex: r.shadeHex,
          strokeHex: r.strokeHex,
          target: r.count,
          current: have,
          remaining: remain,
          done: !isFree && remain === 0
        });
      }
      return out;
    }

    function getRemainingColors() {
      var status = getRecipeStatus();
      if (isFree) {
        return status;
      }
      var remain = [];
      for (var i = 0; i < status.length; i += 1) {
        if (status[i].remaining > 0) {
          remain.push(status[i]);
        }
      }
      return remain;
    }

    function getNextNeededColor() {
      var remain = getRemainingColors();
      if (remain.length > 0) {
        return recipeMap[remain[0].colorId];
      }
      return state.selectedColor;
    }

    function isGoalReached() {
      if (isFree) {
        return false;
      }
      if (state.jarStars.length < level.targetCount) {
        return false;
      }
      for (var i = 0; i < recipeList.length; i += 1) {
        var r = recipeList[i];
        if ((state.colorCounts[r.colorId] || 0) < r.count) {
          return false;
        }
      }
      return true;
    }

    function resetFoldWorkspace(keepColor) {
      state.knotProgress = 0;
      state.knotSubStep = 0;
      state.wrapStep = 0;
      state.wrapLayers = 1;
      state.wrapDragProgress = 0;
      state.wrapActiveEdge = WRAP_EDGE_ORDER[0];
      state.wrapHistory = [];
      state.pinchedEdges = [false, false, false, false, false];
      state.pinchDents = [0, 0, 0, 0, 0];
      state.puffAmount = 0;
      state.puffPopped = false;
      state.puffPopScale = 1;
      state.puffCelebrateTimer = 0;
      state.jarAutoNextTimer = 0;
      if (!keepColor && !isFree) {
        state.selectedColor = getNextNeededColor();
      }
    }

    function selectColor(colorId) {
      var color = recipeMap[colorId];
      if (!color) {
        return { ok: false, reason: 'unknown-color' };
      }
      if (!isFree) {
        var have = state.colorCounts[colorId] || 0;
        if (have >= color.count) {
          emit('color-blocked', { colorId: colorId, name: color.name });
          return { ok: false, reason: 'color-full' };
        }
      }
      state.selectedColor = color;
      // 如果尚在打结阶段允许随时换色；缠折早期切换也保留友好提示
      if (state.stage === 'knot' && state.knotProgress < 0.99) {
        emit('color-change', { colorId: colorId, name: color.name });
      } else {
        emit('color-change', { colorId: colorId, name: color.name });
      }
      return { ok: true, color: color };
    }

    // —— 阶段一：五角打结 ——
    function advanceKnot(delta) {
      if (state.stage !== 'knot') {
        return { ok: false, stage: state.stage };
      }
      var step = typeof delta === 'number' ? delta : 0.34;
      var prevSub = state.knotSubStep;
      state.knotProgress = clamp(state.knotProgress + step, 0, 1);

      if (state.knotProgress >= 0.72) {
        state.knotSubStep = 2;
      } else if (state.knotProgress >= 0.34) {
        state.knotSubStep = 1;
      } else {
        state.knotSubStep = 0;
      }

      if (state.knotSubStep > prevSub && state.knotProgress < 1) {
        emit('knot-tick', { subStep: state.knotSubStep, progress: state.knotProgress });
      }

      if (state.knotProgress >= 0.999) {
        return completeKnot();
      }
      return { ok: true, stage: state.stage, progress: state.knotProgress, subStep: state.knotSubStep };
    }

    function completeKnot() {
      if (state.stage !== 'knot') {
        return { ok: false, stage: state.stage };
      }
      state.knotProgress = 1;
      state.knotSubStep = 2;
      state.stage = 'wrap';
      state.wrapStep = 0;
      state.wrapLayers = 1;
      state.wrapDragProgress = 0;
      state.wrapActiveEdge = WRAP_EDGE_ORDER[0];
      state.wrapHistory = [];
      spawnParticles('sparkle', 0, 0, 6, state.selectedColor.lightHex);
      emit('knot-done', { colorId: state.selectedColor.colorId });
      return { ok: true, stage: state.stage, wrapStep: state.wrapStep };
    }

    // —— 阶段二：顺边缠折 ——
    function setWrapDrag(progress) {
      if (state.stage !== 'wrap') {
        return 0;
      }
      state.wrapDragProgress = clamp(progress, 0, 1);
      return state.wrapDragProgress;
    }

    function foldNextWrap(edgeIndexOptional) {
      if (state.stage !== 'wrap') {
        return { ok: false, stage: state.stage };
      }
      var expectedEdge = WRAP_EDGE_ORDER[state.wrapStep % WRAP_EDGE_ORDER.length];
      if (typeof edgeIndexOptional === 'number' && edgeIndexOptional !== expectedEdge) {
        // 允许友好容错：如果用户点击相邻边，仅提示而不卡死
        emit('wrap-hint', { expectedEdge: expectedEdge });
        return { ok: false, reason: 'wrong-edge', expectedEdge: expectedEdge };
      }

      state.wrapHistory.push({
        wrapStep: state.wrapStep,
        wrapLayers: state.wrapLayers,
        wrapActiveEdge: state.wrapActiveEdge
      });

      var foldedIndex = state.wrapStep;
      state.wrapStep += 1;
      state.wrapLayers += 1;
      state.wrapDragProgress = 0;
      state.wrapActiveEdge = WRAP_EDGE_ORDER[state.wrapStep % WRAP_EDGE_ORDER.length];

      spawnParticles('dust', 0, 0, 5, state.selectedColor.lightHex);
      emit('wrap-fold', { step: foldedIndex, wrapStep: state.wrapStep, layers: state.wrapLayers });

      if (state.wrapStep >= WRAP_TOTAL) {
        state.stage = 'puff';
        state.pinchedEdges = [false, false, false, false, false];
        state.pinchDents = [0, 0, 0, 0, 0];
        state.puffAmount = 0;
        state.puffPopped = false;
        state.puffPopScale = 1;
        state.puffCelebrateTimer = 0;
        emit('wrap-done', { layers: state.wrapLayers });
      }

      return { ok: true, stage: state.stage, wrapStep: state.wrapStep, layers: state.wrapLayers };
    }

    function commitWrapDrag(threshold) {
      var minThreshold = typeof threshold === 'number' ? threshold : 0.34;
      if (state.stage !== 'wrap') {
        return { ok: false, stage: state.stage };
      }
      if (state.wrapDragProgress >= minThreshold) {
        return foldNextWrap();
      }
      state.wrapDragProgress = 0;
      return { ok: false, reason: 'short-drag' };
    }

    // —— 撤回上一步 ——
    function undo() {
      if (state.stage === 'wrap') {
        if (state.wrapHistory.length > 0 && state.wrapStep > 0) {
          var prev = state.wrapHistory.pop();
          state.wrapStep = prev.wrapStep;
          state.wrapLayers = prev.wrapLayers;
          state.wrapActiveEdge = prev.wrapActiveEdge;
          state.wrapDragProgress = 0;
          emit('undo', { stage: 'wrap', wrapStep: state.wrapStep });
          return { ok: true, stage: state.stage, wrapStep: state.wrapStep };
        }
        // 已在第 0 步时，退回到打结待拉紧态
        state.stage = 'knot';
        state.knotProgress = 0.52;
        state.knotSubStep = 1;
        state.wrapDragProgress = 0;
        emit('undo', { stage: 'knot', knotProgress: state.knotProgress });
        return { ok: true, stage: state.stage, knotProgress: state.knotProgress };
      }

      if (state.stage === 'puff' && !state.puffPopped) {
        // 找到最后一个已捏的边撤销
        for (var i = PUFF_EDGES - 1; i >= 0; i -= 1) {
          if (state.pinchedEdges[i]) {
            state.pinchedEdges[i] = false;
            state.pinchDents[i] = 0;
            recomputePuffAmount();
            emit('undo', { stage: 'puff', edge: i, puffAmount: state.puffAmount });
            return { ok: true, stage: state.stage, pinchedCount: getPinchedCount() };
          }
        }
        // 还没捏边，退回到缠折最后一步
        state.stage = 'wrap';
        state.wrapStep = Math.max(0, WRAP_TOTAL - 1);
        state.wrapLayers = state.wrapStep + 1;
        state.wrapActiveEdge = WRAP_EDGE_ORDER[state.wrapStep % WRAP_EDGE_ORDER.length];
        if (state.wrapHistory.length > state.wrapStep) {
          state.wrapHistory.length = state.wrapStep;
        }
        emit('undo', { stage: 'wrap', wrapStep: state.wrapStep });
        return { ok: true, stage: state.stage, wrapStep: state.wrapStep };
      }

      return { ok: false, reason: 'cannot-undo', stage: state.stage };
    }

    // —— 阶段三：轻捏鼓起成星 ——
    function getPinchedCount() {
      var n = 0;
      for (var i = 0; i < PUFF_EDGES; i += 1) {
        if (state.pinchedEdges[i]) n += 1;
      }
      return n;
    }

    function recomputePuffAmount() {
      var n = getPinchedCount();
      var curve = [0, 0.16, 0.34, 0.54, 0.76, 1];
      state.puffAmount = curve[n] || 0;
    }

    function pinchEdge(edgeIndex) {
      if (state.stage !== 'puff' || state.puffPopped) {
        return { ok: false, stage: state.stage };
      }
      var idx = ((edgeIndex % PUFF_EDGES) + PUFF_EDGES) % PUFF_EDGES;
      if (state.pinchedEdges[idx]) {
        return { ok: false, reason: 'already-pinched', edge: idx };
      }
      state.pinchedEdges[idx] = true;
      state.pinchDents[idx] = 1;
      recomputePuffAmount();
      var count = getPinchedCount();

      if (count < PUFF_EDGES) {
        spawnParticles('dust', 0, 0, 4, state.selectedColor.lightHex);
        emit('pinch-edge', { edge: idx, pinchedCount: count, puffAmount: state.puffAmount });
      } else {
        // 五棱全部捏好 -> “啵！”弹性鼓起成立体幸运星
        state.puffPopped = true;
        state.puffPopScale = 1.28;
        state.puffCelebrateTimer = 0.72;
        spawnParticles('puff', 0, 0, 14, state.selectedColor.lightHex);
        spawnParticles('sparkle', 0, 0, 8, '#fff7cf');
        emit('star-puff', { colorId: state.selectedColor.colorId, name: state.selectedColor.name });
      }

      return {
        ok: true,
        stage: state.stage,
        edge: idx,
        pinchedCount: count,
        puffAmount: state.puffAmount,
        popped: state.puffPopped
      };
    }

    function pinchNextEdge() {
      for (var i = 0; i < PUFF_EDGES; i += 1) {
        if (!state.pinchedEdges[i]) {
          return pinchEdge(i);
        }
      }
      return { ok: false, reason: 'all-pinched', stage: state.stage };
    }

    // —— 阶段四：投瓶与物理堆叠 ——
    function spawnStarInJar(color) {
      // 自由模式超出上限时温柔替换最早的一颗底部星星保持 60fps
      if (isFree && state.jarStars.length >= FREE_MAX_STARS) {
        var removed = state.jarStars.shift();
        if (removed) {
          state.colorCounts[removed.colorId] = Math.max(0, (state.colorCounts[removed.colorId] || 1) - 1);
        }
      }

      var radius = computeStarRadius(level.targetCount, isFree, state.jarStars.length);
      var spawnOffset = (rng() - 0.5) * 36;
      state.totalStarSeq += 1;
      var body = {
        id: 'star-' + state.totalStarSeq,
        colorId: color.colorId,
        name: color.name,
        hex: color.hex,
        lightHex: color.lightHex,
        shadeHex: color.shadeHex,
        strokeHex: color.strokeHex,
        x: spawnOffset,
        y: JAR_SPACE.topY + 12,
        vx: (rng() - 0.5) * 48,
        vy: 120 + rng() * 36,
        angle: (rng() - 0.5) * Math.PI * 0.8,
        angularVel: (rng() - 0.5) * 3.8,
        radius: radius,
        puffSeed: rng(),
        squashX: 1,
        squashY: 1,
        settled: false
      };

      state.jarStars.push(body);
      state.colorCounts[color.colorId] = (state.colorCounts[color.colorId] || 0) + 1;

      // 自由模式动态轻微缩放旧星，让大满贯瓶更美观紧凑
      if (isFree) {
        var targetR = computeStarRadius(null, true, state.jarStars.length);
        for (var i = 0; i < state.jarStars.length; i += 1) {
          state.jarStars[i].radius = targetR;
        }
      }

      emit('star-enter-jar', {
        id: body.id,
        colorId: body.colorId,
        name: body.name,
        count: state.jarStars.length,
        targetCount: isFree ? null : level.targetCount
      });

      if (isGoalReached()) {
        state.stage = 'sealing';
        state.corkProgress = 0;
        state.corkVelocity = 0;
        state.corkSealed = false;
        state.labelProgress = 0;
        state.jarAutoNextTimer = 0;
        emit('jar-full', { count: state.jarStars.length });
      } else {
        state.jarAutoNextTimer = 1.05;
      }

      return body;
    }

    function releaseStarToJar() {
      if (state.stage !== 'puff') {
        return { ok: false, stage: state.stage };
      }
      if (!state.puffPopped) {
        // 如果测试或玩家调用直接释放但未捏完，拒绝以免跳过核心体验
        return { ok: false, reason: 'not-puffed' };
      }
      var color = state.selectedColor;
      state.stage = 'jar';
      state.puffCelebrateTimer = 0;
      state.flyingStar = {
        color: color,
        t: 0,
        duration: 0.34,
        startX: 0,
        startY: 0,
        endX: (rng() - 0.5) * 26,
        endY: JAR_SPACE.topY + 14,
        spin: (rng() - 0.5) * 2.2
      };
      emit('star-drop-start', { colorId: color.colorId, name: color.name });
      return { ok: true, stage: state.stage, colorId: color.colorId };
    }

    function startNextStar() {
      if (state.stage !== 'jar') {
        return { ok: false, stage: state.stage };
      }
      if (state.flyingStar) {
        var color = state.flyingStar.color;
        state.flyingStar = null;
        spawnStarInJar(color);
        if (state.stage === 'sealing') {
          return { ok: true, stage: state.stage };
        }
      }
      if (isGoalReached()) {
        state.stage = 'sealing';
        return { ok: true, stage: state.stage };
      }
      resetFoldWorkspace(false);
      state.stage = 'knot';
      emit('next-star', { colorId: state.selectedColor.colorId, count: state.jarStars.length });
      return { ok: true, stage: state.stage, color: state.selectedColor };
    }

    function shakeBottle(strengthX, strengthY) {
      var sx = typeof strengthX === 'number' ? clamp(strengthX, -1.6, 1.6) : (rng() < 0.5 ? -1 : 1);
      var sy = typeof strengthY === 'number' ? clamp(strengthY, 0, 1.4) : 0.85;
      state.shakeTimer = 0.52;
      state.shakeStrength = Math.max(Math.abs(sx), 0.75);

      for (var i = 0; i < state.jarStars.length; i += 1) {
        var s = state.jarStars[i];
        s.settled = false;
        s.vx += sx * (185 + rng() * 140) + (rng() - 0.5) * 110;
        s.vy -= sy * (210 + rng() * 170);
        s.angularVel += (rng() - 0.5) * 11;
      }

      emit('shake', { count: state.jarStars.length, intensity: state.shakeStrength });
      if (state.jarStars.length > 0) {
        emit('glass-clink', { intensity: clamp(state.shakeStrength * 0.85, 0.35, 1) });
      }
      return { ok: true, count: state.jarStars.length };
    }

    // —— 阶段五：塞上软木塞与手写小纸条 ——
    function setCorkProgress(p) {
      if (state.stage !== 'sealing') {
        return { ok: false, stage: state.stage };
      }
      state.corkProgress = clamp(p, 0, 1);
      if (state.corkProgress >= 0.86) {
        return sealBottle();
      }
      return { ok: true, corkProgress: state.corkProgress };
    }

    function sealBottle() {
      if (state.stage !== 'sealing') {
        return { ok: false, stage: state.stage };
      }
      if (!isGoalReached()) {
        return { ok: false, reason: 'goal-not-reached' };
      }
      state.corkProgress = 1;
      state.corkSealed = true;
      state.labelProgress = 0.08;
      state.stage = 'complete';
      state.completedAt = Date.now();
      // 给瓶内星星一个可爱的轻微震颤
      for (var i = 0; i < state.jarStars.length; i += 1) {
        state.jarStars[i].vy -= 36 + rng() * 26;
        state.jarStars[i].angularVel += (rng() - 0.5) * 2.2;
      }
      spawnParticles('cork', 0, JAR_SPACE.topY, 10, '#ecd3b1');
      spawnParticles('sparkle', 0, JAR_SPACE.shoulderY, 12, '#fff7cf');
      emit('cork-seal', { levelId: level.id });
      emit('level-complete', { levelId: level.id, title: level.title, count: state.jarStars.length });
      return { ok: true, stage: state.stage, levelId: level.id };
    }

    function resetLevel() {
      state.colorCounts = {};
      state.jarStars = [];
      state.flyingStar = null;
      state.corkProgress = 0;
      state.corkSealed = false;
      state.labelProgress = 0;
      state.completedAt = null;
      state.shakeTimer = 0;
      state.shakeOffsetX = 0;
      state.shakeOffsetY = 0;
      state.shakeAngle = 0;
      state.particles = [];
      state.stage = 'knot';
      resetFoldWorkspace(isFree);
      if (!isFree && recipeList.length > 0) {
        state.selectedColor = recipeList[0];
      }
      emit('reset', { levelId: level.id });
      return { ok: true, stage: state.stage };
    }

    function stepJarPhysics(dt) {
      var stars = state.jarStars;
      if (stars.length === 0) {
        return;
      }
      var gravity = 580;
      var maxImpact = 0;
      var subSteps = 2;
      var subDt = dt / subSteps;

      for (var step = 0; step < subSteps; step += 1) {
        for (var i = 0; i < stars.length; i += 1) {
          var s = stars[i];
          s.vy += gravity * subDt;
          s.vx *= Math.pow(0.92, subDt * 60);
          s.vy *= Math.pow(0.992, subDt * 60);
          s.angularVel *= Math.pow(0.94, subDt * 60);

          s.x += s.vx * subDt;
          s.y += s.vy * subDt;
          s.angle += s.angularVel * subDt;

          // 回弹形变恢复
          s.squashX = lerp(s.squashX, 1, Math.min(1, subDt * 12));
          s.squashY = lerp(s.squashY, 1, Math.min(1, subDt * 12));

          var hitWall = resolveStarWalls(s, state.stage === 'jar' && s.y < JAR_SPACE.neckBottomY - 8);
          if (hitWall > maxImpact) {
            maxImpact = hitWall;
          }
        }

        // 两两软碰撞分离与冲量传递（3 轮松弛确保堆积稳固不穿模）
        for (var iter = 0; iter < 3; iter += 1) {
          for (var aIdx = 0; aIdx < stars.length; aIdx += 1) {
            var a = stars[aIdx];
            for (var bIdx = aIdx + 1; bIdx < stars.length; bIdx += 1) {
              var b = stars[bIdx];
              var dx = b.x - a.x;
              var dy = b.y - a.y;
              var distSq = dx * dx + dy * dy;
              var minDist = (a.radius + b.radius) * 0.94;
              if (distSq < minDist * minDist) {
                var dist = Math.sqrt(distSq);
                var nx, ny;
                if (dist < 0.001) {
                  nx = (aIdx % 2 === 0 ? 1 : -1) * 0.707;
                  ny = -0.707;
                  dist = 0.001;
                } else {
                  nx = dx / dist;
                  ny = dy / dist;
                }
                var overlap = (minDist - dist) * 0.52;
                a.x -= nx * overlap;
                a.y -= ny * overlap;
                b.x += nx * overlap;
                b.y += ny * overlap;

                if (iter === 0) {
                  var rvx = b.vx - a.vx;
                  var rvy = b.vy - a.vy;
                  var velAlongNormal = rvx * nx + rvy * ny;
                  if (velAlongNormal < 0) {
                    var j = -(1 + 0.24) * velAlongNormal * 0.5;
                    a.vx -= j * nx;
                    a.vy -= j * ny;
                    b.vx += j * nx;
                    b.vy += j * ny;

                    // 切向微旋转模拟鼓嘟嘟纸星摩擦翻滚
                    var tx = -ny;
                    var ty = nx;
                    var vt = rvx * tx + rvy * ty;
                    var friction = vt * 0.14;
                    a.vx += friction * tx;
                    a.vy += friction * ty;
                    b.vx -= friction * tx;
                    b.vy -= friction * ty;
                    a.angularVel -= vt * 0.006;
                    b.angularVel += vt * 0.006;

                    var relSpeed = Math.abs(velAlongNormal);
                    if (relSpeed > maxImpact) {
                      maxImpact = relSpeed;
                    }
                  }
                }
              }
            }
          }
          // 松弛后再约束墙体，防止被邻居挤出瓶壁
          for (var wIdx = 0; wIdx < stars.length; wIdx += 1) {
            resolveStarWalls(stars[wIdx], false);
          }
        }
      }

      for (var k = 0; k < stars.length; k += 1) {
        var st = stars[k];
        if (Math.hypot(st.vx, st.vy) < 12 && Math.abs(st.angularVel) < 0.15) {
          st.vx = 0;
          st.vy = 0;
          st.angularVel = 0;
          st.settled = true;
        } else {
          st.settled = false;
        }
      }

      if (maxImpact > 58) {
        emit('glass-clink', { intensity: clamp((maxImpact - 45) / 260, 0.2, 1) });
      }
    }

    function tick(rawDt) {
      var dt = clamp(typeof rawDt === 'number' && isFinite(rawDt) ? rawDt : 0.016, 0, 0.05);
      state.elapsed += dt;

      // 弹鼓回弹动效
      if (state.stage === 'puff') {
        for (var i = 0; i < PUFF_EDGES; i += 1) {
          if (state.pinchedEdges[i]) {
            state.pinchDents[i] = lerp(state.pinchDents[i], 1, Math.min(1, dt * 14));
          }
        }
        if (state.puffPopped) {
          state.puffPopScale = lerp(state.puffPopScale, 1, Math.min(1, dt * 9.5));
          state.puffCelebrateTimer -= dt;
          if (state.puffCelebrateTimer <= 0) {
            releaseStarToJar();
          }
        }
      }

      // 飞行投瓶动画
      if (state.stage === 'jar' && state.flyingStar) {
        state.flyingStar.t += dt / state.flyingStar.duration;
        if (state.flyingStar.t >= 1) {
          var color = state.flyingStar.color;
          state.flyingStar = null;
          spawnStarInJar(color);
        }
      } else if (state.stage === 'jar' && state.jarAutoNextTimer > 0) {
        state.jarAutoNextTimer -= dt;
        if (state.jarAutoNextTimer <= 0) {
          startNextStar();
        }
      }

      // 瓶身摇晃阻尼
      if (state.shakeTimer > 0) {
        state.shakeTimer = Math.max(0, state.shakeTimer - dt);
        var decay = state.shakeTimer / 0.52;
        var wave = Math.sin(state.elapsed * 42);
        state.shakeOffsetX = wave * 11 * decay * state.shakeStrength;
        state.shakeOffsetY = Math.abs(Math.cos(state.elapsed * 42)) * -5 * decay * state.shakeStrength;
        state.shakeAngle = wave * 0.095 * decay * state.shakeStrength;
      } else {
        state.shakeOffsetX = lerp(state.shakeOffsetX, 0, Math.min(1, dt * 14));
        state.shakeOffsetY = lerp(state.shakeOffsetY, 0, Math.min(1, dt * 14));
        state.shakeAngle = lerp(state.shakeAngle, 0, Math.min(1, dt * 14));
      }

      // 塞瓶与手写纸条淡入
      if (state.stage === 'complete' && state.labelProgress < 1) {
        state.labelProgress = Math.min(1, state.labelProgress + dt * 2.2);
      }

      // 更新粒子
      for (var pIdx = state.particles.length - 1; pIdx >= 0; pIdx -= 1) {
        var p = state.particles[pIdx];
        p.life += dt;
        if (p.life >= p.maxLife) {
          state.particles.splice(pIdx, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 45 * dt;
        p.vx *= Math.pow(0.95, dt * 60);
      }

      // 更新玻璃瓶物理堆叠
      stepJarPhysics(dt);
    }

    function getSnapshot() {
      return {
        levelId: level.id,
        title: level.title,
        subtitle: level.subtitle,
        note: level.note,
        isFree: isFree,
        stage: state.stage,
        selectedColor: state.selectedColor,
        knotProgress: state.knotProgress,
        knotSubStep: state.knotSubStep,
        wrapStep: state.wrapStep,
        wrapTotal: WRAP_TOTAL,
        wrapLayers: state.wrapLayers,
        wrapActiveEdge: state.wrapActiveEdge,
        wrapDragProgress: state.wrapDragProgress,
        canUndo: (state.stage === 'wrap') || (state.stage === 'puff' && !state.puffPopped),
        pinchedEdges: state.pinchedEdges.slice(),
        pinchedCount: getPinchedCount(),
        puffAmount: state.puffAmount,
        puffPopped: state.puffPopped,
        starCount: state.jarStars.length,
        targetCount: isFree ? null : level.targetCount,
        goalReached: isGoalReached(),
        corkProgress: state.corkProgress,
        corkSealed: state.corkSealed,
        recipeStatus: getRecipeStatus()
      };
    }

    return {
      state: state,
      getSnapshot: getSnapshot,
      getRecipeStatus: getRecipeStatus,
      getRemainingColors: getRemainingColors,
      getNextNeededColor: getNextNeededColor,
      isGoalReached: isGoalReached,
      selectColor: selectColor,
      advanceKnot: advanceKnot,
      completeKnot: completeKnot,
      setWrapDrag: setWrapDrag,
      foldNextWrap: foldNextWrap,
      commitWrapDrag: commitWrapDrag,
      undo: undo,
      pinchEdge: pinchEdge,
      pinchNextEdge: pinchNextEdge,
      releaseStarToJar: releaseStarToJar,
      startNextStar: startNextStar,
      shakeBottle: shakeBottle,
      setCorkProgress: setCorkProgress,
      sealBottle: sealBottle,
      resetLevel: resetLevel,
      tick: tick,
      drainEvents: drainEvents
    };
  }

  return {
    SAVE_KEY: SAVE_KEY,
    STAGES: STAGES,
    WRAP_TOTAL: WRAP_TOTAL,
    PUFF_EDGES: PUFF_EDGES,
    FREE_MAX_STARS: FREE_MAX_STARS,
    JAR_SPACE: JAR_SPACE,
    clamp: clamp,
    lerp: lerp,
    easeOutCubic: easeOutCubic,
    easeOutBack: easeOutBack,
    getPentagonVertices: getPentagonVertices,
    getEdgeInfo: getEdgeInfo,
    computeStarRadius: computeStarRadius,
    isThemeLevelId: isThemeLevelId,
    normalizeSave: normalizeSave,
    markLevelCompleted: markLevelCompleted,
    getJarHalfWidthAtY: getJarHalfWidthAtY,
    createGame: createGame
  };
});
