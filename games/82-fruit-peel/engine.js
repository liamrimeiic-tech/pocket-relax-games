(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FruitPeelEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
  'use strict';

  var TWO_PI = Math.PI * 2;
  var START_ANGLE = -Math.PI * 0.42; // 起点位于右上方，符合右手/单指自然起刀直觉
  var MAX_ACTIVE_NODES = 120;
  var MAX_FALLEN_RIBBONS = 6;
  var MAX_PARTICLES = 64;
  var FINISH_DURATION = 0.68; // 最后薄皮自动卷落的丝滑收尾时长（秒）

  /** 限制数值在 [min, max] 区间 */
  function clamp(val, min, max) {
    if (val < min) return min;
    if (val > max) return max;
    return val;
  }

  /** 将角度差规范到 (-PI, PI] */
  function wrapAngleDelta(delta) {
    while (delta > Math.PI) delta -= TWO_PI;
    while (delta <= -Math.PI) delta += TWO_PI;
    return delta;
  }

  /** 计算指定方位角上果形轮廓的归一化半径系数（绕中心 theta = 0 为右侧） */
  function getShapeFactor(shape, theta) {
    var c = Math.cos(theta);
    var s = Math.sin(theta);
    switch (shape) {
      case 'apple':
        return 1 + 0.045 * Math.cos(2 * theta) - 0.065 * Math.exp(-Math.pow((s + 1) * 3.2, 2)) - 0.035 * Math.exp(-Math.pow((s - 1) * 3.5, 2));
      case 'pear':
        return 1 + 0.08 * s - 0.14 * Math.exp(-Math.pow((s + 0.92) * 2.1, 2));
      case 'peach':
        return 1 + 0.035 * s - 0.06 * Math.exp(-Math.pow((s + 0.95) * 3.0, 2)) + 0.045 * Math.exp(-Math.pow((s - 0.98) * 3.0, 2));
      case 'mango':
        return 1 + 0.07 * Math.sin(theta + 0.35) + 0.045 * Math.cos(2 * theta - 0.45);
      case 'fig':
        return 1 + 0.095 * s - 0.18 * Math.exp(-Math.pow((s + 0.96) * 2.1, 2));
      case 'lemon':
        return 1 + 0.09 * Math.exp(-Math.pow((s + 0.98) * 3.6, 2)) + 0.09 * Math.exp(-Math.pow((s - 0.98) * 3.6, 2)) - 0.04 * c * c;
      case 'persimmon':
        return 1 + 0.025 * Math.cos(4 * theta);
      case 'dragon':
        return 1 + 0.035 * Math.cos(5 * theta + 0.2) + 0.045 * Math.exp(-Math.pow((s + 0.96) * 2.8, 2));
      case 'papaya':
        return 1 + 0.06 * s - 0.09 * Math.exp(-Math.pow((s + 0.95) * 2.4, 2));
      case 'grapefruit':
      case 'citrus':
        return 1 + 0.015 * Math.cos(3 * theta);
      case 'kiwi':
      case 'oval':
      default:
        return 1 + 0.018 * Math.cos(2 * theta);
    }
  }

  /**
   * 给定果形与基准半径，计算局部坐标 (x, y)（果心为原点）。
   * scale 为相对外缘的缩放（0~1）。
   */
  function getFruitPoint(level, theta, scale) {
    var factor = getShapeFactor(level.shape, theta);
    var rx = level.radius * level.aspectX * factor * scale;
    var ry = level.radius * level.aspectY * factor * scale;
    return {
      x: Math.cos(theta) * rx,
      y: Math.sin(theta) * ry
    };
  }

  /** 返回当前进度对应的螺旋归一化半径 (1 -> 0) */
  function getSpiralNormRadius(progress, totalAngle) {
    if (totalAngle <= 0) return 0;
    return clamp(1 - progress / totalAngle, 0, 1);
  }

  /** 返回当前刀锋所在的位置与切口内外径信息 */
  function getBladeGeometry(state) {
    var level = state.level;
    var theta = START_ANGLE + state.angleProgress;
    var innerScale = getSpiralNormRadius(state.angleProgress, state.totalAngle);
    var outerScale = state.angleProgress < TWO_PI
      ? 1.0
      : getSpiralNormRadius(state.angleProgress - TWO_PI, state.totalAngle);
    var innerPt = getFruitPoint(level, theta, innerScale);
    var outerPt = getFruitPoint(level, theta, outerScale);
    var midScale = (innerScale + outerScale) * 0.5;
    var midPt = getFruitPoint(level, theta, midScale);
    var stripWidth = Math.hypot(outerPt.x - innerPt.x, outerPt.y - innerPt.y);

    // 切线方向（顺时针前进）与径向外法线
    var tangentAngle = theta + Math.PI * 0.5;
    var outAngle = Math.atan2(midPt.y, midPt.x);

    return {
      theta: theta,
      innerScale: innerScale,
      outerScale: outerScale,
      midScale: midScale,
      inner: innerPt,
      outer: outerPt,
      mid: midPt,
      stripWidth: Math.max(stripWidth, 10),
      tangentAngle: tangentAngle,
      outAngle: outAngle,
      idealDist: Math.hypot(midPt.x, midPt.y)
    };
  }

  /** 生成一条初始空的果皮带 */
  function createRibbon(level) {
    return {
      nodes: [],
      fallen: false,
      age: 0,
      opacity: 1,
      lengthPx: 0,
      skinMain: level.palette.skinMain,
      skinHighlight: level.palette.skinHighlight,
      skinShadow: level.palette.skinShadow,
      pith: level.palette.pith
    };
  }

  /** 在当前果皮带上记录一个新的切点节点（尾部随物理自由垂落） */
  function appendRibbonNode(state, blade, stepArc) {
    var ribbon = state.activeRibbon;
    if (!ribbon) {
      ribbon = createRibbon(state.level);
      state.activeRibbon = ribbon;
    }

    var bandWidth = clamp(
      blade.stripWidth * state.level.ribbonWidthFactor,
      10,
      state.level.radius * 0.32
    );
    var x = blade.mid.x;
    var y = blade.mid.y;
    var outX = Math.cos(blade.outAngle);
    var outY = Math.sin(blade.outAngle);
    var tanX = Math.cos(blade.tangentAngle);
    var tanY = Math.sin(blade.tangentAngle);

    if (ribbon.nodes.length > 0) {
      var prev = ribbon.nodes[0];
      var segDist = Math.hypot(x - prev.x, y - prev.y);
      if (segDist < 5.5) return;
      ribbon.lengthPx += segDist;
      if (state.ribbonLengthPx + segDist > state.maxRibbonLengthPx) {
        state.maxRibbonLengthPx = state.ribbonLengthPx + segDist;
      }
      state.ribbonLengthPx += segDist;
      state.totalRibbonLengthPx += segDist;
      // 固定旧头部转为自由摆动质点，并赋予微弱向外剥离卷曲速度
      prev.pinned = false;
      prev.vx += outX * (18 + 26 * clamp(stepArc * 6, 0, 1)) - tanX * 16;
      prev.vy += outY * (14 + 20 * clamp(stepArc * 6, 0, 1)) + 18;
      prev.restDist = clamp(segDist, 6, 18);
    }

    ribbon.nodes.unshift({
      x: x,
      y: y,
      vx: outX * 14,
      vy: outY * 10 + 12,
      pinned: true,
      restDist: 9,
      width: bandWidth,
      curlPhase: state.angleProgress * 1.4,
      age: 0
    });

    if (ribbon.nodes.length > MAX_ACTIVE_NODES) {
      ribbon.nodes.pop();
    }
  }

  /** 生成微小汁滴或果皮碎屑 */
  function spawnJuice(state, blade, count, isBreakBurst) {
    var palette = state.level.palette;
    var total = isBreakBurst ? count : count;
    for (var i = 0; i < total; i++) {
      if (state.particles.length >= MAX_PARTICLES) {
        state.particles.shift();
      }
      var spread = isBreakBurst ? 1.8 : 0.9;
      var seed = ((state.particleSeq++) * 9301 + 49297) % 233280;
      var r1 = seed / 233280;
      var seed2 = (seed * 9301 + 49297) % 233280;
      var r2 = seed2 / 233280;
      var seed3 = (seed2 * 9301 + 49297) % 233280;
      var r3 = seed3 / 233280;

      var dirAngle = blade.outAngle + (r1 - 0.5) * spread + (isBreakBurst ? 0 : 0.35);
      var speed = (isBreakBurst ? 95 : 55) + r2 * (isBreakBurst ? 120 : 85);
      var isPeelChip = r3 > 0.72;
      state.particles.push({
        x: blade.mid.x,
        y: blade.mid.y,
        vx: Math.cos(dirAngle) * speed,
        vy: Math.sin(dirAngle) * speed - (isBreakBurst ? 35 : 22),
        size: isPeelChip ? (2.4 + r1 * 2.2) : (1.8 + r2 * 2.8),
        life: 0,
        maxLife: isBreakBurst ? (0.45 + r3 * 0.28) : (0.34 + r3 * 0.25),
        color: isPeelChip ? palette.skinMain : palette.juice,
        kind: isPeelChip ? 'chip' : 'juice'
      });
    }
  }

  /** 将当前活跃皮带物理约束推进一个子步 */
  function integrateRibbon(ribbon, dt, floorY, reducedMotion) {
    var nodes = ribbon.nodes;
    var n = nodes.length;
    if (n === 0) return;

    var gravity = ribbon.fallen ? 560 : 390;
    var damping = ribbon.fallen ? 0.94 : 0.92;
    var swayAmp = reducedMotion ? 8 : 34;

    for (var i = 0; i < n; i++) {
      var node = nodes[i];
      node.age += dt;
      if (node.pinned) continue;

      // 轻微横向自然卷曲晃动，让长带像弹性螺旋一样垂落
      var sway = Math.sin(node.curlPhase + node.age * 2.4 + i * 0.32) * swayAmp;
      node.vx += sway * dt;
      node.vy += gravity * dt;

      node.vx *= damping;
      node.vy *= damping;

      node.x += node.vx * dt;
      node.y += node.vy * dt;

      if (node.y > floorY) {
        node.y = floorY;
        node.vy *= -0.14;
        node.vx *= 0.68;
      }
    }

    // 距离约束松弛迭代（3 次迭代足以保持稳定不拉裂）
    var iters = ribbon.fallen ? 2 : 3;
    for (var k = 0; k < iters; k++) {
      for (var j = 1; j < n; j++) {
        var a = nodes[j - 1];
        var b = nodes[j];
        var dx = b.x - a.x;
        var dy = b.y - a.y;
        var dist = Math.hypot(dx, dy) || 0.0001;
        var rest = a.restDist || 9;
        var diff = (dist - rest) / dist;
        if (a.pinned) {
          b.x -= dx * diff;
          b.y -= dy * diff;
        } else {
          var half = diff * 0.5;
          a.x += dx * half;
          a.y += dy * half;
          b.x -= dx * half;
          b.y -= dy * half;
        }
        if (b.y > floorY) b.y = floorY;
        if (a.y > floorY) a.y = floorY;
      }
    }
  }

  /** 创建关卡运行状态 */
  function createState(level, options) {
    if (!level || !level.id) {
      throw new Error('缺少有效的关卡配置');
    }
    var opts = options || {};
    var totalAngle = Math.max(TWO_PI * 1.5, level.targetTurns * TWO_PI);
    var state = {
      level: level,
      phase: 'start', // start | peel | finishing | plate
      angleProgress: 0,
      totalAngle: totalAngle,
      coverage: 0,
      turns: 0,
      dragging: false,
      lastPointerAngle: null,
      lastPointerDist: null,
      radialStrain: 0,
      breaks: 0,
      breakHintTimer: 0,
      wrongDirHintTimer: 0,
      currentChainArc: 0,
      maxChainArc: 0,
      ribbonLengthPx: 0,
      maxRibbonLengthPx: 0,
      totalRibbonLengthPx: 0,
      elapsedTime: 0,
      finishTimer: 0,
      finishStartAngle: 0,
      plateAnimProgress: 0,
      bladeSpeed: 0,
      flawless: false,
      reducedMotion: Boolean(opts.reducedMotion),
      activeRibbon: null,
      fallenRibbons: [],
      particles: [],
      particleSeq: 1,
      floorY: level.radius * 2.1,
      juiceEmitAccum: 0,
      lastEvent: null,
      pendingCompletion: false,
      completedReported: false
    };
    return state;
  }

  /** 根据角度进度刷新覆盖率、圈数与连击指标 */
  function syncMetrics(state) {
    state.coverage = clamp(state.angleProgress / state.totalAngle, 0, 1);
    state.turns = state.angleProgress / TWO_PI;
  }

  /** 将 cm 指标按水果真实长度比例换算 */
  function getStats(state) {
    var oneTurnRefPx = TWO_PI * state.level.radius * 0.72;
    var pxToCm = state.level.ribbonLengthCm / Math.max(1, oneTurnRefPx);
    return {
      levelId: state.level.id,
      phase: state.phase,
      coverage: Number(state.coverage.toFixed(4)),
      turns: Number(state.turns.toFixed(2)),
      breaks: state.breaks,
      flawless: state.breaks === 0 && (state.phase === 'plate' || state.phase === 'finishing'),
      maxRibbonCm: Number((state.maxRibbonLengthPx * pxToCm).toFixed(1)),
      totalRibbonCm: Number((state.totalRibbonLengthPx * pxToCm).toFixed(1)),
      elapsedSec: Number(state.elapsedTime.toFixed(1))
    };
  }

  /** 主动触发一次断皮，保留断点以便平滑续削 */
  function triggerBreak(state, reason) {
    if (state.phase !== 'peel' && state.phase !== 'start') return false;
    var blade = getBladeGeometry(state);
    if (state.activeRibbon && state.activeRibbon.nodes.length > 1) {
      var fallen = state.activeRibbon;
      fallen.fallen = true;
      fallen.age = 0;
      for (var i = 0; i < fallen.nodes.length; i++) {
        fallen.nodes[i].pinned = false;
        fallen.nodes[i].vy += 45 + i * 2;
        fallen.nodes[i].vx += (Math.cos(blade.outAngle) * 42) - 18;
      }
      state.fallenRibbons.push(fallen);
      if (state.fallenRibbons.length > MAX_FALLEN_RIBBONS) {
        state.fallenRibbons.shift();
      }
    }
    state.activeRibbon = null;
    state.breaks += 1;
    state.currentChainArc = 0;
    state.ribbonLengthPx = 0;
    state.radialStrain = 0;
    state.breakHintTimer = 2.6;
    spawnJuice(state, blade, state.reducedMotion ? 4 : 9, true);
    state.lastEvent = {
      type: 'break',
      reason: reason || 'radial',
      breaks: state.breaks
    };
    return true;
  }

  /** 进入丝滑收尾阶段（最后薄皮自动卷落，随后落入白瓷果盘） */
  function enterFinishing(state) {
    if (state.phase === 'finishing' || state.phase === 'plate') return;
    state.phase = 'finishing';
    state.dragging = false;
    state.finishTimer = 0;
    state.finishStartAngle = state.angleProgress;
    state.bladeSpeed = 0;
    state.flawless = state.breaks === 0;
    state.lastEvent = {
      type: 'finishing',
      flawless: state.flawless
    };
  }

  /** 推进指定弧度并生成皮带、汁滴反馈 */
  function advanceArc(state, dAngle, options) {
    if (state.phase === 'finishing' || state.phase === 'plate') return 0;
    if (!Number.isFinite(dAngle) || dAngle <= 0) return 0;

    if (state.phase === 'start') {
      state.phase = 'peel';
      state.lastEvent = { type: 'start' };
    }

    var opts = options || {};
    var maxStep = opts.maxStep || 0.72;
    var remaining = state.totalAngle - state.angleProgress;
    var actual = clamp(dAngle, 0, Math.min(maxStep, remaining));
    if (actual <= 0) return 0;

    // 拆小步采样，确保单次大角度推进也能绘出圆滑连续的螺旋皮带
    var subSteps = Math.max(1, Math.ceil(actual / 0.14));
    var subArc = actual / subSteps;
    for (var s = 0; s < subSteps; s++) {
      state.angleProgress = Math.min(state.totalAngle, state.angleProgress + subArc);
      state.currentChainArc += subArc;
      if (state.currentChainArc > state.maxChainArc) {
        state.maxChainArc = state.currentChainArc;
      }
      var blade = getBladeGeometry(state);
      appendRibbonNode(state, blade, subArc);

      state.juiceEmitAccum += subArc;
      if (state.juiceEmitAccum >= (state.reducedMotion ? 0.45 : 0.22)) {
        state.juiceEmitAccum = 0;
        spawnJuice(state, blade, state.reducedMotion ? 1 : 2, false);
      }
    }

    syncMetrics(state);
    state.bladeSpeed = clamp(actual * 4.5, 0.15, 1.0);

    if (!opts.skipTargetCheck && state.coverage >= state.level.targetCoverage) {
      enterFinishing(state);
    }

    return actual;
  }

  /**
   * 压刀起皮（或断皮后从断点重新压刀续削）。
   * lx, ly 为相对于果心的本地坐标。
   */
  function startPeel(state, lx, ly) {
    if (state.phase === 'finishing' || state.phase === 'plate') {
      return { started: false, reason: state.phase };
    }
    var pointerAngle = Math.atan2(ly, lx);
    var pointerDist = Math.hypot(lx, ly);

    state.dragging = true;
    state.lastPointerAngle = pointerAngle;
    state.lastPointerDist = pointerDist;
    state.radialStrain = 0;

    if (state.phase === 'start') {
      state.phase = 'peel';
      var blade = getBladeGeometry(state);
      appendRibbonNode(state, blade, 0.04);
      state.lastEvent = { type: 'start' };
      return { started: true, resumed: false };
    }

    // 断皮后或松手后续削：立刻接上当前刀锋位置，绝不卡死
    if (!state.activeRibbon) {
      var resumeBlade = getBladeGeometry(state);
      appendRibbonNode(state, resumeBlade, 0.04);
      state.breakHintTimer = 0;
      state.lastEvent = { type: 'resume' };
      return { started: true, resumed: true };
    }

    state.lastEvent = { type: 'touch' };
    return { started: true, resumed: true };
  }

  /**
   * 拖拽旋削一步。
   * lx, ly 为相对于果心的本地坐标。
   */
  function stepDrag(state, lx, ly) {
    if (!state.dragging || state.phase === 'finishing' || state.phase === 'plate') {
      return { advanced: 0, broke: false };
    }
    if (!Number.isFinite(lx) || !Number.isFinite(ly)) {
      return { advanced: 0, broke: false };
    }

    var pointerAngle = Math.atan2(ly, lx);
    var pointerDist = Math.hypot(lx, ly);

    if (state.lastPointerAngle === null) {
      state.lastPointerAngle = pointerAngle;
      state.lastPointerDist = pointerDist;
      return { advanced: 0, broke: false };
    }

    var rawDelta = wrapAngleDelta(pointerAngle - state.lastPointerAngle);
    state.lastPointerAngle = pointerAngle;
    state.lastPointerDist = pointerDist;

    // 过滤极端跃迁和果心极近处的抖动噪声
    if (pointerDist < 12) {
      return { advanced: 0, broke: false };
    }

    // 径向偏移检测：明显拉出果外或猛拽偏离超过宽容阈值时轻断皮
    var blade = getBladeGeometry(state);
    var outerLimit = state.level.radius * Math.max(state.level.aspectX, state.level.aspectY) * (1 + state.level.breakTolerance);
    var radialError = Math.abs(pointerDist - blade.idealDist);
    var maxAllowedError = state.level.radius * state.level.breakTolerance * 1.18;

    // 只在已经开始削了一小段且指针仍在果面外圈剧烈偏离时触发断皮，避免起手误伤
    var severelyOutside = pointerDist > outerLimit;
    var farOffTrack = radialError > maxAllowedError && state.currentChainArc > 0.35;
    if (severelyOutside || farOffTrack) {
      state.radialStrain += 0.55;
      if (state.radialStrain >= 1.0 && state.currentChainArc > 0.25 && state.activeRibbon) {
        triggerBreak(state, severelyOutside ? 'outside' : 'radial');
        return { advanced: 0, broke: true };
      }
      if (severelyOutside) {
        // 明显偏出果外时不再推进削皮覆盖率，保留紧绷预警直到断皮
        state.bladeSpeed = Math.max(0, state.bladeSpeed * 0.65);
        return { advanced: 0, broke: false, strained: true };
      }
    } else {
      state.radialStrain = Math.max(0, state.radialStrain - 0.12);
    }

    // 反向拖动给温和提醒，不扣分不断皮
    if (rawDelta < -0.14) {
      state.wrongDirHintTimer = 1.4;
      state.bladeSpeed = Math.max(0, state.bladeSpeed * 0.6);
      return { advanced: 0, broke: false, wrongDirection: true };
    }

    if (rawDelta <= 0.002) {
      return { advanced: 0, broke: false };
    }

    // 顺时针旋削正常推进
    var advanced = advanceArc(state, rawDelta, { maxStep: 0.68 });
    return { advanced: advanced, broke: false };
  }

  /** 松手停止拖拽（皮带保持悬垂晃动，随时可续削） */
  function endPeel(state) {
    state.dragging = false;
    state.lastPointerAngle = null;
    state.lastPointerDist = null;
    state.radialStrain = 0;
    state.bladeSpeed = 0;
  }

  /** 轻点辅助推进一小段弧度，兼顾桌面点击与手机轻触 */
  function advanceTap(state, amount) {
    if (state.phase === 'finishing' || state.phase === 'plate') return 0;
    var step = typeof amount === 'number' && amount > 0 ? amount : 0.62;
    return advanceArc(state, step, { maxStep: 0.9 });
  }

  /** 每帧物理与动画推进 */
  function updatePhysics(state, rawDt) {
    var dt = clamp(Number.isFinite(rawDt) ? rawDt : 0, 0, 0.05);
    if (dt <= 0) return state.lastEvent;

    if (state.phase === 'peel') {
      state.elapsedTime += dt;
    }

    if (state.breakHintTimer > 0) {
      state.breakHintTimer = Math.max(0, state.breakHintTimer - dt);
    }
    if (state.wrongDirHintTimer > 0) {
      state.wrongDirHintTimer = Math.max(0, state.wrongDirHintTimer - dt);
    }

    // 刀刃速度自然衰减
    state.bladeSpeed = Math.max(0, state.bladeSpeed - dt * 2.8);

    // 收尾阶段：丝滑卷落最后薄皮并过渡到白瓷果盘
    if (state.phase === 'finishing') {
      state.finishTimer += dt;
      var t = clamp(state.finishTimer / FINISH_DURATION, 0, 1);
      var eased = 1 - Math.pow(1 - t, 3);
      var targetAngle = state.finishStartAngle + (state.totalAngle - state.finishStartAngle) * eased;
      var delta = targetAngle - state.angleProgress;
      if (delta > 0.001) {
        state.angleProgress = targetAngle;
        syncMetrics(state);
        var blade = getBladeGeometry(state);
        appendRibbonNode(state, blade, delta);
        if (Math.floor(t * 6) !== Math.floor(Math.max(0, t - dt / FINISH_DURATION) * 6)) {
          spawnJuice(state, blade, state.reducedMotion ? 1 : 2, false);
        }
      }

      if (t >= 1) {
        // 最后一条果皮带从顶端轻盈落向果盘外沿
        if (state.activeRibbon && state.activeRibbon.nodes.length > 0) {
          var finalRibbon = state.activeRibbon;
          finalRibbon.fallen = true;
          for (var rf = 0; rf < finalRibbon.nodes.length; rf++) {
            finalRibbon.nodes[rf].pinned = false;
            finalRibbon.nodes[rf].vx += 35;
            finalRibbon.nodes[rf].vy += 28;
          }
          state.fallenRibbons.push(finalRibbon);
          if (state.fallenRibbons.length > MAX_FALLEN_RIBBONS) {
            state.fallenRibbons.shift();
          }
          state.activeRibbon = null;
        }
        state.angleProgress = state.totalAngle;
        syncMetrics(state);
        state.phase = 'plate';
        state.plateAnimProgress = 0;
        state.flawless = state.breaks === 0;
        if (!state.completedReported) {
          state.completedReported = true;
          state.pendingCompletion = true;
        }
        state.lastEvent = {
          type: 'plate',
          flawless: state.flawless
        };
      }
    } else if (state.phase === 'plate') {
      state.plateAnimProgress = clamp(state.plateAnimProgress + dt * 1.45, 0, 1);
    }

    // 物理子步更新所有果皮带
    var subDt = dt * 0.5;
    for (var sub = 0; sub < 2; sub++) {
      if (state.activeRibbon) {
        integrateRibbon(state.activeRibbon, subDt, state.floorY, state.reducedMotion);
      }
      for (var fr = 0; fr < state.fallenRibbons.length; fr++) {
        var fRibbon = state.fallenRibbons[fr];
        fRibbon.age += subDt;
        integrateRibbon(fRibbon, subDt, state.floorY, state.reducedMotion);
        if (state.phase === 'plate') {
          fRibbon.opacity = Math.max(0.28, 1 - state.plateAnimProgress * 0.72);
        }
      }
    }

    // 更新汁滴和碎屑粒子
    for (var p = state.particles.length - 1; p >= 0; p--) {
      var pt = state.particles[p];
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        state.particles.splice(p, 1);
        continue;
      }
      pt.vy += 320 * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }

    return state.lastEvent;
  }

  /** 消费一次完成事件标记（方便 app 层只写入一次存档和音效） */
  function consumeCompletion(state) {
    if (state.pendingCompletion) {
      state.pendingCompletion = false;
      return true;
    }
    return false;
  }

  return {
    TWO_PI: TWO_PI,
    START_ANGLE: START_ANGLE,
    createState: createState,
    getShapeFactor: getShapeFactor,
    getFruitPoint: getFruitPoint,
    getSpiralNormRadius: getSpiralNormRadius,
    getBladeGeometry: getBladeGeometry,
    startPeel: startPeel,
    stepDrag: stepDrag,
    endPeel: endPeel,
    advanceTap: advanceTap,
    triggerBreak: triggerBreak,
    updatePhysics: updatePhysics,
    getStats: getStats,
    consumeCompletion: consumeCompletion
  };
});
