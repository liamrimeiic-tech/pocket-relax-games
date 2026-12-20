/* 茶筅点茶打沫 — 纯离线核心物理与状态机引擎（UMD 模块，无 DOM 依赖） */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MatchaWhiskEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STAGES = ['sift', 'pour', 'whisk', 'serve', 'done'];
  var MAX_DT = 0.05;
  var BUBBLE_COUNT = 64;
  var MAX_RIPPLES = 16;

  /* 确定性伪随机数生成器，保证关卡泡沫分布与自动化测试可复现 */
  function createRng(seed) {
    var a = (seed >>> 0) || 1;
    return function next() {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(val, min, max) {
    if (val < min) return min;
    if (val > max) return max;
    return val;
  }

  function clamp01(val) {
    return clamp(val, 0, 1);
  }

  function dist(ax, ay, bx, by) {
    var dx = ax - bx;
    var dy = ay - by;
    return Math.sqrt(dx * dx + dy * dy);
  }

  /* 将坐标限制在茶碗内径单位圆内 */
  function clampToBowl(x, y, maxRadius) {
    var rMax = typeof maxRadius === 'number' ? maxRadius : 0.92;
    var r = Math.sqrt(x * x + y * y);
    if (r > rMax && r > 0) {
      var scale = rMax / r;
      return { x: x * scale, y: y * scale };
    }
    return { x: x, y: y };
  }

  /* 构造 13 个径向采样区（碗心 1 + 内环 4 + 外环 8） */
  function createZones() {
    var zones = [{ x: 0, y: 0, ring: 0, powder: 0, wetness: 0, slurry: 0, whisked: 0, foam: 0 }];
    var i;
    for (i = 0; i < 4; i++) {
      var a1 = Math.PI / 4 + (i * Math.PI) / 2;
      zones.push({
        x: Math.cos(a1) * 0.39,
        y: Math.sin(a1) * 0.39,
        ring: 1,
        powder: 0,
        wetness: 0,
        slurry: 0,
        whisked: 0,
        foam: 0
      });
    }
    for (i = 0; i < 8; i++) {
      var a2 = (i * Math.PI) / 4;
      zones.push({
        x: Math.cos(a2) * 0.72,
        y: Math.sin(a2) * 0.72,
        ring: 2,
        powder: 0,
        wetness: 0,
        slurry: 0,
        whisked: 0,
        foam: 0
      });
    }
    return zones;
  }

  /* 生成初始泡沫粒子池，随击拂从大泡分裂为蟹眼沫与翡翠乳沫 */
  function createBubbles(rng) {
    var bubbles = [];
    for (var i = 0; i < BUBBLE_COUNT; i++) {
      var angle = rng() * Math.PI * 2;
      var rad = Math.sqrt(rng()) * 0.80;
      var tier = i < 18 ? 2 : (i < 42 ? 1 : 0);
      var baseR = tier === 2 ? (0.062 + rng() * 0.044) : (tier === 1 ? (0.030 + rng() * 0.022) : (0.011 + rng() * 0.011));
      bubbles.push({
        id: i,
        x: Math.cos(angle) * rad,
        y: Math.sin(angle) * rad,
        vx: (rng() - 0.5) * 0.06,
        vy: (rng() - 0.5) * 0.06,
        r: baseR,
        initR: baseR,
        tier: tier,
        phase: rng() * Math.PI * 2,
        orbitBias: (rng() < 0.5 ? -1 : 1) * (0.4 + rng() * 0.6)
      });
    }
    return bubbles;
  }

  /* 规范化本地存档，确保 'free' 绝不混入 completed */
  function normalizeSave(raw) {
    var base = {
      completed: [],
      best: {},
      settings: {
        muted: false,
        reducedMotion: false
      }
    };
    if (!raw || typeof raw !== 'object') return base;

    if (Array.isArray(raw.completed)) {
      var seen = Object.create(null);
      for (var i = 0; i < raw.completed.length; i++) {
        var id = raw.completed[i];
        if (typeof id === 'string' && id !== 'free' && /^matcha-\d{2}$/.test(id) && !seen[id]) {
          seen[id] = true;
          base.completed.push(id);
        }
      }
      base.completed.sort();
    }

    if (raw.best && typeof raw.best === 'object') {
      var keys = Object.keys(raw.best);
      for (var j = 0; j < keys.length; j++) {
        var k = keys[j];
        if (k !== 'free' && /^matcha-\d{2}$/.test(k) && raw.best[k] && typeof raw.best[k] === 'object') {
          var rec = raw.best[k];
          base.best[k] = {
            score: clamp(Math.round(Number(rec.score) || 0), 0, 100),
            stars: clamp(Math.round(Number(rec.stars) || 1), 1, 3),
            fineness: clamp01(Number(rec.fineness) || 0)
          };
        }
      }
    }

    if (raw.settings && typeof raw.settings === 'object') {
      base.settings.muted = Boolean(raw.settings.muted);
      base.settings.reducedMotion = Boolean(raw.settings.reducedMotion);
    }

    return base;
  }

  /* 写入关卡完成记录（'free' 自动忽略，不写入 completed 与 best） */
  function markLevelCompleted(save, levelId, result) {
    var next = normalizeSave(save);
    if (typeof levelId !== 'string' || levelId === 'free' || !/^matcha-\d{2}$/.test(levelId)) {
      return next;
    }
    if (next.completed.indexOf(levelId) === -1) {
      next.completed.push(levelId);
      next.completed.sort();
    }
    if (result && typeof result === 'object') {
      var score = clamp(Math.round(Number(result.score) || 0), 0, 100);
      var stars = clamp(Math.round(Number(result.stars) || 1), 1, 3);
      var fineness = clamp01(Number(result.fineness) || 0);
      var prev = next.best[levelId];
      if (!prev || score >= prev.score) {
        next.best[levelId] = {
          score: score,
          stars: prev ? Math.max(prev.stars, stars) : stars,
          fineness: prev ? Math.max(prev.fineness, fineness) : fineness
        };
      }
    }
    return next;
  }

  /* 根据成绩计算茶品品级与星级 */
  function evaluateResult(state) {
    var params = state.params;
    var waterSpan = Math.max(0.16, params.waterMax - params.waterMin);
    var waterDiff = Math.abs(state.waterLevel - params.waterIdeal);
    var waterAccuracy = clamp01(1 - waterDiff / (waterSpan * 1.45));

    var scoreRaw =
      state.fineness * 30 +
      state.coverage * 16 +
      state.siftEvenness * 14 +
      waterAccuracy * 14 +
      state.bitingRim * 11 +
      state.gatherProgress * 15;

    /* 小额鼓励分：避免完成全部四步后出现过低分数 */
    var score = clamp(Math.round(scoreRaw + 4), 60, 100);
    var stars = score >= 91 ? 3 : (score >= 81 ? 2 : 1);
    var grade = score >= 94
      ? '点茶绝品'
      : (score >= 88 ? '一品妙手' : (score >= 80 ? '二品雅制' : '三品清赏'));

    return {
      levelId: state.level.id,
      isFree: state.isFree,
      score: score,
      stars: stars,
      grade: grade,
      fineness: state.fineness,
      coverage: state.coverage,
      siftEvenness: state.siftEvenness,
      clumpLevel: state.clumpLevel,
      waterLevel: state.waterLevel,
      waterIdeal: params.waterIdeal,
      waterAccuracy: waterAccuracy,
      bitingRim: state.bitingRim,
      gatherProgress: state.gatherProgress,
      strokes: state.strokes,
      wBursts: state.wBursts,
      timeSec: Math.round(state.elapsed * 10) / 10
    };
  }

  /* 创建一席新的点茶模拟实例 */
  function createGame(levelConfig, options) {
    var opts = options || {};
    var level = levelConfig || {};
    var rawParams = level.params || {};
    var params = {
      powderTarget: typeof rawParams.powderTarget === 'number' ? rawParams.powderTarget : 1.0,
      waterMin: typeof rawParams.waterMin === 'number' ? rawParams.waterMin : 0.62,
      waterMax: typeof rawParams.waterMax === 'number' ? rawParams.waterMax : 0.82,
      waterIdeal: typeof rawParams.waterIdeal === 'number' ? rawParams.waterIdeal : 0.72,
      targetFineness: typeof rawParams.targetFineness === 'number' ? rawParams.targetFineness : 0.76,
      targetCoverage: typeof rawParams.targetCoverage === 'number' ? rawParams.targetCoverage : 0.76,
      targetGather: typeof rawParams.targetGather === 'number' ? rawParams.targetGather : 0.82,
      whiskSpeedBias: typeof rawParams.whiskSpeedBias === 'number' ? rawParams.whiskSpeedBias : 1.0,
      clumpSensitivity: typeof rawParams.clumpSensitivity === 'number' ? rawParams.clumpSensitivity : 0.65,
      waterTemp: typeof rawParams.waterTemp === 'number' ? rawParams.waterTemp : 76,
      bubbleSeed: typeof rawParams.bubbleSeed === 'number' ? rawParams.bubbleSeed : 101
    };

    var rng = createRng(params.bubbleSeed);
    var isFree = Boolean(opts.isFree || level.id === 'free');

    var state = {
      level: level,
      params: params,
      isFree: isFree,
      stage: 'sift',
      elapsed: 0,
      paused: false,
      pointerActive: false,
      pointerX: 0,
      pointerY: 0,
      prevX: 0,
      prevY: 0,
      vx: 0,
      vy: 0,
      speed: 0,
      lastDirX: 0,
      lastDirY: 0,
      lastSiftZone: -1,
      siftStayTime: 0,
      pouring: false,
      pourPointX: 0.08,
      pourPointY: -0.06,

      /* 筛粉阶段指标 */
      powderTotal: 0,
      powderProgress: 0,
      siftEvenness: 0,
      clumpLevel: 0,
      siftReady: false,
      siftAutoTimer: 0,

      /* 注汤阶段指标 */
      waterLevel: 0,
      waterInRange: false,
      waterOver: false,
      pourAutoTimer: 0,
      slurryRatio: 0,
      tempC: 24,

      /* 击拂阶段指标 */
      coarseBubble: 1.0,
      mediumBubble: 0.0,
      microfoam: 0.0,
      fineness: 0.0,
      coverage: 0.0,
      bitingRim: 0.0,
      whiskEnergy: 0.0,
      strokes: 0,
      wBursts: 0,
      combo: 0,
      comboTimer: 0,
      reversalFlash: 0,
      strokeStyle: '轻柔连拂',
      whiskReady: false,
      whiskAutoTimer: 0,

      /* 收筅与奉茶阶段指标 */
      gatherProgress: 0,
      gatherAngleAccum: 0,
      lastAngle: null,
      gatherWarningTimer: 0,
      readyToServe: false,
      result: null,

      /* 实体池 */
      zones: createZones(),
      bubbles: createBubbles(rng),
      ripples: [],
      stageCue: '',
      statusNote: '轻摇茶筛，均匀筛入抹茶粉',
      events: []
    };

    function emit(type, payload) {
      state.events.push({ type: type, payload: payload || null });
    }

    function addRipple(x, y, maxR, kind) {
      if (state.ripples.length >= MAX_RIPPLES) {
        state.ripples.shift();
      }
      state.ripples.push({
        x: x,
        y: y,
        r: 0.04,
        maxR: maxR || 0.45,
        alpha: kind === 'pour' ? 0.55 : 0.36,
        kind: kind || 'whisk'
      });
    }

    function recomputePowderMetrics() {
      var zones = state.zones;
      var targetPerZone = (params.powderTarget * 0.72) / zones.length * 1.15;
      var sum = 0;
      var covered = 0;
      var maxP = 0;
      var i;
      for (i = 0; i < zones.length; i++) {
        var p = zones[i].powder;
        sum += p;
        if (p > targetPerZone * 0.38) covered++;
        if (p > maxP) maxP = p;
      }
      var mean = sum / zones.length;
      var sqDiff = 0;
      for (i = 0; i < zones.length; i++) {
        var d = zones[i].powder - mean;
        sqDiff += d * d;
      }
      var std = Math.sqrt(sqDiff / zones.length);
      var covRatio = covered / zones.length;
      var balance = mean > 0.001 ? clamp01(1 - std / (mean * 1.25 + 0.04)) : 0;

      state.powderTotal = sum;
      state.powderProgress = clamp01(sum / params.powderTarget);
      state.siftEvenness = clamp01(covRatio * 0.55 + balance * 0.45);
      var clumpExcess = mean > 0.01 ? clamp01((maxP / mean - 1.35) / 1.4) : 0;
      state.clumpLevel = clamp01(state.clumpLevel * 0.85 + clumpExcess * params.clumpSensitivity * 0.35);
      state.siftReady = state.powderProgress >= 0.72;
    }

    function recomputeWhiskMetrics() {
      var zones = state.zones;
      var covered = 0;
      var outerWhisk = 0;
      var outerCount = 0;
      for (var i = 0; i < zones.length; i++) {
        var z = zones[i];
        covered += clamp01(z.whisked);
        if (z.ring === 2) {
          outerWhisk += clamp01(z.whisked);
          outerCount++;
        }
      }
      var rawCov = covered / zones.length;
      state.coverage = clamp01(rawCov * 0.82 + state.microfoam * 0.18);
      state.fineness = clamp01(state.microfoam * 0.72 + (1 - state.coarseBubble) * 0.28);
      var outerRatio = outerCount > 0 ? outerWhisk / outerCount : 0;
      state.bitingRim = clamp01(state.fineness * 0.56 + outerRatio * 0.44);

      if (state.fineness >= params.targetFineness && state.coverage >= params.targetCoverage) {
        if (!state.whiskReady) {
          state.whiskReady = true;
          emit('whiskReady', { fineness: state.fineness, coverage: state.coverage });
          if (!state.isFree) {
            state.statusNote = '乳沫已成！轻旋茶筅聚出月牙浮丘';
          } else {
            state.statusNote = '细腻咬盏已成，可继续赏沫或收筅聚丘';
          }
        }
      }
    }

    function syncBubbles(dt, shear) {
      var bubbles = state.bubbles;
      var f = state.fineness;
      var targetCoarseCount = Math.round((1 - clamp01(f * 1.18)) * 20);
      var targetMedCount = Math.round(clamp01(1 - Math.abs(f - 0.45) * 1.8) * 28);
      var swirl = state.stage === 'serve' ? (0.45 + state.speed * 0.35) : (state.speed * 0.42);
      var cx = state.pointerActive ? state.pointerX : 0;
      var cy = state.pointerActive ? state.pointerY : 0;

      for (var i = 0; i < bubbles.length; i++) {
        var b = bubbles[i];
        /* 按细腻度平滑降级气泡层级：大泡 -> 蟹眼泡 -> 翡翠乳沫 */
        if (i < targetCoarseCount) {
          b.tier = 2;
        } else if (i < targetCoarseCount + targetMedCount) {
          b.tier = 1;
        } else {
          b.tier = 0;
        }

        var goalR = b.tier === 2
          ? b.initR * (0.95 - f * 0.38)
          : (b.tier === 1 ? (0.022 + (1 - f) * 0.020) : (0.008 + (1 - f) * 0.006));
        b.r += (goalR - b.r) * Math.min(1, dt * 6.5);

        /* 流体牵引与收筅聚拢 */
        var dx = cx - b.x;
        var dy = cy - b.y;
        var d = Math.sqrt(dx * dx + dy * dy) + 0.001;

        if (state.stage === 'whisk' && shear > 0.01 && d < 0.56) {
          var kick = (0.56 - d) * shear * 0.65;
          b.vx += state.vx * kick * dt * 2.2 + (dx / d) * -0.18 * kick * dt;
          b.vy += state.vy * kick * dt * 2.2 + (dy / d) * -0.18 * kick * dt;
        }

        if (state.stage === 'serve') {
          /* 收筅缓慢向中心聚出“月牙浮丘” */
          var toCenter = 0.25 + state.gatherProgress * 0.65;
          var ang = Math.atan2(b.y, b.x);
          b.vx += (-b.x * toCenter + -Math.sin(ang) * swirl * 0.5) * dt;
          b.vy += (-b.y * toCenter + Math.cos(ang) * swirl * 0.5) * dt;
        } else {
          /* 轻微漂移与绕流 */
          b.phase += dt * (1.2 + Math.abs(b.orbitBias));
          b.vx += Math.cos(b.phase) * 0.015 * dt;
          b.vy += Math.sin(b.phase * 0.9) * 0.015 * dt;
          if (state.pouring) {
            var pdx = b.x - state.pourPointX;
            var pdy = b.y - state.pourPointY;
            var pd = Math.sqrt(pdx * pdx + pdy * pdy) + 0.02;
            if (pd < 0.48) {
              b.vx += (pdx / pd) * 0.35 * dt;
              b.vy += (pdy / pd) * 0.35 * dt;
            }
          }
        }

        b.vx *= Math.pow(0.28, dt);
        b.vy *= Math.pow(0.28, dt);
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        var clamped = clampToBowl(b.x, b.y, 0.88 - b.r);
        if (clamped.x !== b.x || clamped.y !== b.y) {
          b.vx *= -0.35;
          b.vy *= -0.35;
          b.x = clamped.x;
          b.y = clamped.y;
        }
      }
    }

    /* 在指定位置撒入茶粉 */
    function siftAt(nx, ny, dt, intensity) {
      if (state.stage !== 'sift') return;
      var clampedDt = clamp(dt || 0, 0, MAX_DT);
      if (clampedDt <= 0) return;
      var pt = clampToBowl(nx, ny, 0.86);
      var power = typeof intensity === 'number' ? clamp(intensity, 0.2, 2.2) : 1.0;

      var zones = state.zones;
      var nearestIdx = 0;
      var nearestDist = 99;
      var amount = clampedDt * 0.34 * power;

      for (var i = 0; i < zones.length; i++) {
        var z = zones[i];
        var d = dist(pt.x, pt.y, z.x, z.y);
        if (d < nearestDist) {
          nearestDist = d;
          nearestIdx = i;
        }
        var weight = Math.exp(-(d * d) / 0.26);
        z.powder += amount * weight * 0.42;
      }

      if (nearestIdx === state.lastSiftZone) {
        state.siftStayTime += clampedDt;
        if (state.siftStayTime > 0.35) {
          state.clumpLevel = clamp01(state.clumpLevel + clampedDt * 0.14 * params.clumpSensitivity);
        }
      } else {
        state.lastSiftZone = nearestIdx;
        state.siftStayTime = 0;
        /* 晃动移动可把已聚结的茶粉轻抖散开 */
        state.clumpLevel = clamp01(state.clumpLevel - clampedDt * 0.28);
      }

      recomputePowderMetrics();
      emit('sift', { x: pt.x, y: pt.y, intensity: power, progress: state.powderProgress });

      if (state.powderProgress >= 1.0) {
        state.statusNote = '茶粉铺匀，即将执壶注汤';
      } else if (state.clumpLevel > 0.48) {
        state.statusNote = '轻晃散开，避免茶粉堆在同一处';
      } else {
        state.statusNote = '轻摇茶筛，翠粉细落铺满碗底';
      }
    }

    /* 控制注汤水流开关 */
    function setPouring(active, nx, ny) {
      if (state.stage !== 'pour') {
        state.pouring = false;
        return;
      }
      var nextActive = Boolean(active);
      if (typeof nx === 'number' && typeof ny === 'number') {
        var pt = clampToBowl(nx, ny, 0.56);
        state.pourPointX = pt.x;
        state.pourPointY = pt.y;
      }
      if (nextActive && !state.pouring) {
        state.pourAutoTimer = 0;
        addRipple(state.pourPointX, state.pourPointY, 0.55, 'pour');
        emit('pourStart', { level: state.waterLevel });
      } else if (!nextActive && state.pouring) {
        emit('pourStop', { level: state.waterLevel, inRange: state.waterInRange });
      }
      state.pouring = nextActive;
    }

    /* 执行一次击拂剪切 */
    function applyWhiskShear(nx, ny, speed, dx, dy, dt) {
      var clampedDt = clamp(dt || 0.016, 0.001, MAX_DT);
      var pt = clampToBowl(nx, ny, 0.88);
      var isWBurst = false;

      /* 检测 W / M 字或快速往复折返 */
      var dirX = Math.abs(dx) > 0.006 ? (dx > 0 ? 1 : -1) : 0;
      var dirY = Math.abs(dy) > 0.006 ? (dy > 0 ? 1 : -1) : 0;
      var flippedX = dirX !== 0 && state.lastDirX !== 0 && dirX !== state.lastDirX;
      var flippedY = dirY !== 0 && state.lastDirY !== 0 && dirY !== state.lastDirY;
      if (dirX !== 0) state.lastDirX = dirX;
      if (dirY !== 0) state.lastDirY = dirY;

      if ((flippedX || flippedY) && speed > 0.42) {
        isWBurst = true;
        state.wBursts++;
        state.combo = Math.min(24, state.combo + 1);
        state.comboTimer = 1.1;
        state.reversalFlash = 1.0;
        state.strokeStyle = 'W 字疾拂';
        addRipple(pt.x, pt.y, 0.42, 'burst');
      } else if (speed > 0.95) {
        state.strokeStyle = '轻快连拂';
      } else if (speed > 0.16) {
        state.strokeStyle = '缓旋匀沫';
      }

      /* 轻松连拂友好度：只要稳定移动，就给予温和且连续的剪切效率 */
      var effectiveSpeed = Math.min(3.6, Math.max(0.28, speed));
      var burstMult = isWBurst ? 1.48 : 1.0;
      var clumpDrag = 1 - state.clumpLevel * 0.10;
      var overWaterDrag = state.waterOver ? 0.90 : 1.0;
      var shear = effectiveSpeed * clampedDt * 0.16 * params.whiskSpeedBias * burstMult * clumpDrag * overWaterDrag;

      /* 气泡三相演进：粗泡 -> 蟹眼泡 -> 翡翠乳沫 */
      var breakCoarse = shear * 0.64;
      var actualCoarse = Math.min(state.coarseBubble, breakCoarse);
      state.coarseBubble = clamp01(state.coarseBubble - actualCoarse);
      state.mediumBubble = clamp01(state.mediumBubble + actualCoarse * 0.92);

      var refineMed = shear * (0.48 + (1 - state.coarseBubble) * 0.36);
      var actualMed = Math.min(state.mediumBubble, refineMed);
      state.mediumBubble = clamp01(state.mediumBubble - actualMed);
      state.microfoam = clamp01(state.microfoam + actualMed * 0.94 + shear * 0.085);

      /* 径向区域覆盖度推进（附带温和流体扩散，避免边缘卡死） */
      var zones = state.zones;
      for (var i = 0; i < zones.length; i++) {
        var z = zones[i];
        var d = dist(pt.x, pt.y, z.x, z.y);
        var localGain = Math.exp(-(d * d) / 0.34);
        var diffuseGain = 0.11;
        var gain = clampedDt * (0.36 * localGain + diffuseGain) * params.whiskSpeedBias * (isWBurst ? 1.3 : 1.0) * (0.68 + Math.min(1.5, speed * 0.45));
        z.whisked = clamp01(z.whisked + gain);
        z.foam = clamp01(state.microfoam * 0.8 + z.whisked * 0.2);
      }

      state.whiskEnergy = clamp01(state.whiskEnergy + clampedDt * (isWBurst ? 2.8 : 1.2));
      state.strokes++;
      recomputeWhiskMetrics();

      if (Math.abs(dx) + Math.abs(dy) > 0.06 && state.ripples.length < MAX_RIPPLES && (state.strokes % 3 === 0)) {
        addRipple(pt.x, pt.y, 0.28, 'whisk');
      }

      emit('whisk', {
        x: pt.x,
        y: pt.y,
        speed: speed,
        fineness: state.fineness,
        isWBurst: isWBurst
      });
      return shear;
    }

    /* 收筅缓慢画圈，聚出居中“月牙浮丘” */
    function applyGatherStep(nx, ny, speed, dt) {
      var clampedDt = clamp(dt || 0.016, 0.001, MAX_DT);
      var pt = clampToBowl(nx, ny, 0.86);
      var ang = Math.atan2(pt.y, pt.x);
      var r = Math.sqrt(pt.x * pt.x + pt.y * pt.y);

      if (state.lastAngle !== null && r > 0.06) {
        var deltaA = ang - state.lastAngle;
        while (deltaA > Math.PI) deltaA -= Math.PI * 2;
        while (deltaA < -Math.PI) deltaA += Math.PI * 2;
        if (speed <= 3.0) {
          var gain = Math.abs(deltaA) * 0.085 + clampedDt * 0.08;
          state.gatherAngleAccum += Math.abs(deltaA);
          state.gatherProgress = clamp01(state.gatherProgress + gain);
          state.statusNote = state.gatherProgress >= params.targetGather
            ? '月牙浮丘已成，轻点“奉茶入录”'
            : '慢旋收筅，聚拢碗心月牙浮丘';
          emit('gather', { progress: state.gatherProgress });
        } else {
          state.gatherWarningTimer = 0.9;
          state.statusNote = '放慢画圈，轻柔收拢茶沫';
        }
      } else {
        state.gatherProgress = clamp01(state.gatherProgress + clampedDt * 0.18);
      }
      state.lastAngle = ang;

      if (state.gatherProgress >= params.targetGather && !state.readyToServe) {
        state.readyToServe = true;
        emit('gatherReady', { gatherProgress: state.gatherProgress });
      }
    }

    /* 切换阶段 */
    function setStage(targetStage, force) {
      if (STAGES.indexOf(targetStage) === -1) return false;
      if (targetStage === state.stage) return true;

      state.pouring = false;
      state.siftAutoTimer = 0;
      state.pourAutoTimer = 0;
      state.whiskAutoTimer = 0;
      state.lastAngle = null;

      if (targetStage === 'pour') {
        if (!force && state.powderTotal < params.powderTarget * 0.35 && !state.isFree) {
          return false;
        }
        state.stage = 'pour';
        state.statusNote = '按住陶壶注汤，停在翠绿刻度带';
        emit('stageChange', { stage: 'pour' });
        return true;
      }

      if (targetStage === 'whisk') {
        if (!force && state.waterLevel < 0.25 && !state.isFree) {
          return false;
        }
        /* 若玩家未筛满直接切到击拂，保持合理默认茶粉浓度防止空碗 */
        if (state.powderTotal < params.powderTarget * 0.25) {
          for (var i = 0; i < state.zones.length; i++) {
            state.zones[i].powder = Math.max(state.zones[i].powder, params.powderTarget / state.zones.length);
          }
          recomputePowderMetrics();
        }
        if (state.waterLevel < 0.35) {
          state.waterLevel = params.waterIdeal * 0.85;
          state.slurryRatio = 1;
        }
        state.stage = 'whisk';
        state.statusNote = 'W 字快速击拂，打碎大泡成雪沫';
        emit('stageChange', { stage: 'whisk' });
        return true;
      }

      if (targetStage === 'serve') {
        state.stage = 'serve';
        state.readyToServe = state.gatherProgress >= params.targetGather;
        state.statusNote = '放慢画圈收筅，聚出居中月牙浮丘';
        emit('stageChange', { stage: 'serve' });
        return true;
      }

      if (targetStage === 'sift') {
        state.stage = 'sift';
        state.statusNote = '轻摇茶筛，均匀筛入抹茶粉';
        emit('stageChange', { stage: 'sift' });
        return true;
      }

      return false;
    }

    /* 推进至下一段工序（用于按钮直达） */
    function advanceStage() {
      if (state.stage === 'sift') {
        if (state.powderProgress >= 0.65 || state.isFree) {
          return setStage('pour', true);
        }
        return false;
      }
      if (state.stage === 'pour') {
        if (state.waterLevel >= 0.42 || state.isFree) {
          return setStage('whisk', true);
        }
        return false;
      }
      if (state.stage === 'whisk') {
        if (state.whiskReady || state.fineness >= 0.55 || state.isFree) {
          return setStage('serve', true);
        }
        return false;
      }
      if (state.stage === 'serve') {
        return Boolean(serveTea());
      }
      return false;
    }

    /* 完成奉茶并结算茶录 */
    function serveTea() {
      if (state.stage !== 'serve') {
        if (state.stage === 'whisk' && (state.whiskReady || state.isFree)) {
          setStage('serve', true);
        } else {
          return null;
        }
      }
      /* 直接奉茶时给予轻柔收筅补齐（手动画满则更高分） */
      state.pouring = false;
      state.pointerActive = false;
      if (state.gatherProgress < 0.72) {
        state.gatherProgress = Math.max(state.gatherProgress, 0.72);
      }
      state.readyToServe = true;
      state.stage = 'done';
      state.result = evaluateResult(state);
      state.statusNote = '一瓯茶毕，收入茶录';
      emit('serve', state.result);
      return state.result;
    }

    /* 指针按下 */
    function pointerDown(nx, ny) {
      if (state.paused || state.stage === 'done') return;
      var pt = clampToBowl(nx, ny, 0.90);
      state.pointerActive = true;
      state.pointerX = pt.x;
      state.pointerY = pt.y;
      state.prevX = pt.x;
      state.prevY = pt.y;
      state.vx = 0;
      state.vy = 0;
      state.speed = 0;
      state.lastAngle = Math.atan2(pt.y, pt.x);

      if (state.stage === 'pour') {
        setPouring(true, pt.x, pt.y);
      } else if (state.stage === 'sift') {
        siftAt(pt.x, pt.y, 0.025, 0.95);
      } else if (state.stage === 'whisk') {
        addRipple(pt.x, pt.y, 0.25, 'whisk');
      }
    }

    /* 指针移动 */
    function pointerMove(nx, ny, dt) {
      if (state.paused || state.stage === 'done' || !state.pointerActive) return;
      var clampedDt = clamp(dt || 0.016, 0.004, MAX_DT);
      var pt = clampToBowl(nx, ny, 0.90);
      var dx = pt.x - state.pointerX;
      var dy = pt.y - state.pointerY;
      var d = Math.sqrt(dx * dx + dy * dy);
      var speed = d / clampedDt;

      state.prevX = state.pointerX;
      state.prevY = state.pointerY;
      state.pointerX = pt.x;
      state.pointerY = pt.y;
      state.vx = dx / clampedDt;
      state.vy = dy / clampedDt;
      state.speed = speed;

      if (state.stage === 'sift') {
        var shakeIntensity = clamp(0.85 + speed * 0.45, 0.85, 2.0);
        siftAt(pt.x, pt.y, clampedDt, shakeIntensity);
      } else if (state.stage === 'pour') {
        var pourPt = clampToBowl(pt.x, pt.y, 0.56);
        state.pourPointX = pourPt.x;
        state.pourPointY = pourPt.y;
      } else if (state.stage === 'whisk') {
        if (d > 0.002) {
          applyWhiskShear(pt.x, pt.y, speed, dx, dy, clampedDt);
        }
      } else if (state.stage === 'serve') {
        applyGatherStep(pt.x, pt.y, speed, clampedDt);
      }
    }

    /* 指针抬起 */
    function pointerUp() {
      state.pointerActive = false;
      state.vx = 0;
      state.vy = 0;
      state.speed = 0;
      state.lastAngle = null;
      if (state.stage === 'pour' && state.pouring) {
        setPouring(false);
      }
    }

    /* 安全中断（pointercancel / blur / visibilitychange） */
    function cancelPointer() {
      state.pointerActive = false;
      state.pouring = false;
      state.vx = 0;
      state.vy = 0;
      state.speed = 0;
      state.lastAngle = null;
      state.lastDirX = 0;
      state.lastDirY = 0;
    }

    /* 主时间步进 */
    function step(dt) {
      if (state.paused) return;
      var clampedDt = clamp(dt || 0, 0, MAX_DT);
      if (clampedDt <= 0) return;

      if (state.stage !== 'done') {
        state.elapsed += clampedDt;
      }

      /* 衰减动画信号 */
      state.reversalFlash = Math.max(0, state.reversalFlash - clampedDt * 2.8);
      state.whiskEnergy = Math.max(0, state.whiskEnergy - clampedDt * 0.9);
      state.gatherWarningTimer = Math.max(0, state.gatherWarningTimer - clampedDt);
      if (state.comboTimer > 0) {
        state.comboTimer -= clampedDt;
        if (state.comboTimer <= 0) {
          state.combo = 0;
        }
      }

      /* 更新涟漪 */
      for (var rIdx = state.ripples.length - 1; rIdx >= 0; rIdx--) {
        var rp = state.ripples[rIdx];
        rp.r += clampedDt * (rp.kind === 'pour' ? 0.65 : 0.48);
        rp.alpha -= clampedDt * (rp.kind === 'pour' ? 0.58 : 0.72);
        if (rp.alpha <= 0 || rp.r >= rp.maxR) {
          state.ripples.splice(rIdx, 1);
        }
      }

      /* 筛粉阶段：静止按住时也会细微落粉；满粉后柔顺切入注汤 */
      if (state.stage === 'sift') {
        if (state.pointerActive && state.powderProgress < 1.0) {
          siftAt(state.pointerX, state.pointerY, clampedDt * 0.55, 0.72);
        }
        if (!state.isFree && state.powderProgress >= 1.0) {
          state.siftAutoTimer += clampedDt;
          if (state.siftAutoTimer >= 0.55) {
            setStage('pour', true);
          }
        }
      }

      /* 注汤阶段：持续上升水位并润湿溶解茶粉 */
      if (state.stage === 'pour') {
        if (state.pouring) {
          var prevWater = state.waterLevel;
          state.waterLevel = Math.min(1.22, state.waterLevel + clampedDt * 0.38);
          state.tempC += (params.waterTemp - state.tempC) * Math.min(1, clampedDt * 2.8);
          var zones = state.zones;
          var wetSum = 0;
          for (var zIdx = 0; zIdx < zones.length; zIdx++) {
            var z = zones[zIdx];
            var dz = dist(state.pourPointX, state.pourPointY, z.x, z.y);
            var wetGain = clampedDt * (0.85 + Math.exp(-(dz * dz) / 0.4) * 0.9);
            z.wetness = clamp01(z.wetness + wetGain);
            z.slurry = clamp01(z.slurry + wetGain * 0.75);
            wetSum += z.wetness;
          }
          state.slurryRatio = wetSum / zones.length;

          if (Math.floor(state.waterLevel * 12) !== Math.floor(prevWater * 12)) {
            addRipple(state.pourPointX, state.pourPointY, 0.62, 'pour');
          }
        }

        state.waterInRange = state.waterLevel >= params.waterMin && state.waterLevel <= params.waterMax;
        state.waterOver = state.waterLevel > params.waterMax;

        if (state.waterOver) {
          state.statusNote = '汤量略丰满，松手即可执筅点茶';
        } else if (state.waterInRange) {
          state.statusNote = '恰到好处！松手进入击拂';
          if (!state.pouring && !state.isFree) {
            state.pourAutoTimer += clampedDt;
            if (state.pourAutoTimer >= 0.68) {
              setStage('whisk', true);
            }
          }
        } else if (state.waterLevel > 0.02) {
          state.statusNote = '继续按住陶壶，注至翠绿刻度线';
        }
      }

      /* 击拂阶段：自动达标平滑进入收筅（自由模式常驻击拂赏沫） */
      if (state.stage === 'whisk' && !state.isFree && state.whiskReady) {
        state.whiskAutoTimer += clampedDt;
        if (state.whiskAutoTimer >= 0.85) {
          setStage('serve', true);
        }
      }

      /* 收筅阶段持续轻微收敛泡泡 */
      syncBubbles(clampedDt, state.stage === 'whisk' && state.pointerActive ? state.whiskEnergy : 0);

      /* 若未在移动，平滑衰减瞬时速度 */
      if (!state.pointerActive) {
        state.speed *= Math.pow(0.05, clampedDt);
      }
    }

    function drainEvents() {
      if (state.events.length === 0) return [];
      var list = state.events;
      state.events = [];
      return list;
    }

    function setPaused(paused) {
      state.paused = Boolean(paused);
      if (state.paused) {
        cancelPointer();
      }
    }

    function getSnapshot() {
      return {
        levelId: state.level.id,
        stage: state.stage,
        isFree: state.isFree,
        powderProgress: state.powderProgress,
        siftEvenness: state.siftEvenness,
        clumpLevel: state.clumpLevel,
        waterLevel: state.waterLevel,
        waterInRange: state.waterInRange,
        waterOver: state.waterOver,
        fineness: state.fineness,
        coverage: state.coverage,
        bitingRim: state.bitingRim,
        coarseBubble: state.coarseBubble,
        mediumBubble: state.mediumBubble,
        microfoam: state.microfoam,
        gatherProgress: state.gatherProgress,
        whiskReady: state.whiskReady,
        readyToServe: state.readyToServe,
        strokes: state.strokes,
        wBursts: state.wBursts,
        result: state.result
      };
    }

    return {
      state: state,
      pointerDown: pointerDown,
      pointerMove: pointerMove,
      pointerUp: pointerUp,
      cancelPointer: cancelPointer,
      siftAt: siftAt,
      setPouring: setPouring,
      setStage: setStage,
      advanceStage: advanceStage,
      serveTea: serveTea,
      step: step,
      setPaused: setPaused,
      drainEvents: drainEvents,
      getSnapshot: getSnapshot
    };
  }

  return {
    STAGES: STAGES,
    MAX_DT: MAX_DT,
    createRng: createRng,
    clamp01: clamp01,
    normalizeSave: normalizeSave,
    markLevelCompleted: markLevelCompleted,
    createGame: createGame
  };
});
