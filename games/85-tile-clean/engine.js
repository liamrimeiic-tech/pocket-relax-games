/**
 * 高压洗砖去苔 —— 核心污垢模拟与状态机引擎
 * 纯逻辑实现，零 DOM 依赖；采用 UMD 包装兼容浏览器与 Node 自动化测试
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TileCleanEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_GRID_SIZE = 48;
  const HIGHLIGHT_THRESHOLD = 0.88;
  const COMPLETE_THRESHOLD = 0.96;
  const CELL_CLEAR_EPS = 0.025;
  const W_DUST = 0.34;
  const W_MOSS = 0.36;
  const W_GRIME = 0.30;
  const FINISH_DURATION = 1.15;
  const SAVE_KEY = 'tile-clean-save-v1';

  /**
   * 双喷头物理参数配置
   * wide（宽扇水幕）：扫面大，快速扫除表层浮尘/薄苔；对厚苔与黑垢效率较低
   * turbo（强力旋喷）：水柱集中旋转，高效击碎厚青苔与砖缝黑垢
   */
  const NOZZLES = {
    wide: {
      id: 'wide',
      name: '宽扇水幕',
      shortDesc: '大面积扫除浮尘薄苔',
      radiusX: 0.138,
      radiusY: 0.048,
      stepSpacing: 0.026,
      powerDust: 0.62,
      powerMoss: 0.10,
      powerGrime: 0.05,
      wetBoost: 0.85
    },
    turbo: {
      id: 'turbo',
      name: '强力旋喷',
      shortDesc: '聚焦击碎厚苔与黑垢',
      radiusX: 0.060,
      radiusY: 0.060,
      stepSpacing: 0.018,
      powerDust: 0.44,
      powerMoss: 0.58,
      powerGrime: 0.54,
      wetBoost: 1.0
    }
  };

  /**
   * 确定性伪随机数生成器 (Mulberry32)
   */
  function createRng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp01(v) {
    if (v <= 0) return 0;
    if (v >= 1) return 1;
    return v;
  }

  function getNozzleConfig(nozzleId) {
    return NOZZLES[nozzleId] || NOZZLES.wide;
  }

  /**
   * 根据关卡配置生成三层确定性污垢场：
   * - dust: 表层浮尘泥浆与薄苔
   * - moss: 顽固厚青苔（团簇自然分布，偏砖缝）
   * - grime: 深色黑垢（沿砖缝及潮湿死角聚集）
   */
  function generateDirtField(level) {
    const size = Math.max(12, Math.min(96, level.gridSize || DEFAULT_GRID_SIZE));
    const total = size * size;
    const cfg = level.dirt || {};
    const rng = createRng(cfg.seed || (level.index || 1) * 1337);
    const cols = Math.max(1, level.tileCols || 3);
    const rows = Math.max(1, level.tileRows || 3);

    const dust = new Float32Array(total);
    const moss = new Float32Array(total);
    const grime = new Float32Array(total);
    const wet = new Float32Array(total);

    // 预生成厚苔丛生团簇中心
    const mossClusters = [];
    const mCount = Math.max(2, cfg.mossClusters || 5);
    for (let i = 0; i < mCount; i++) {
      mossClusters.push({
        x: 0.1 + rng() * 0.8,
        y: 0.1 + rng() * 0.8,
        r: 0.13 + rng() * 0.18,
        strength: 0.55 + rng() * 0.45
      });
    }

    // 预生成深色黑垢斑块中心
    const grimePatches = [];
    const gCount = Math.max(1, cfg.grimePatches || 3);
    for (let i = 0; i < gCount; i++) {
      grimePatches.push({
        x: 0.08 + rng() * 0.84,
        y: 0.08 + rng() * 0.84,
        r: 0.11 + rng() * 0.16,
        strength: 0.50 + rng() * 0.50
      });
    }

    // 平滑低频相位，用于浮尘自然波纹
    const ph1 = rng() * Math.PI * 2;
    const ph2 = rng() * Math.PI * 2;
    const ph3 = rng() * Math.PI * 2;

    const dustBase = cfg.dustBase !== undefined ? cfg.dustBase : 0.70;
    const dustVar = cfg.dustVar !== undefined ? cfg.dustVar : 0.22;
    const mossBase = cfg.mossBase !== undefined ? cfg.mossBase : 0.35;
    const mossVar = cfg.mossVar !== undefined ? cfg.mossVar : 0.30;
    const grimeBase = cfg.grimeBase !== undefined ? cfg.grimeBase : 0.18;
    const grimeGroutBoost = cfg.grimeGroutBoost !== undefined ? cfg.grimeGroutBoost : 0.50;

    let initialDirtSum = 0;

    for (let gy = 0; gy < size; gy++) {
      const ny = (gy + 0.5) / size;
      // 距离最近砖缝（含四周石台内边缘）的归一化距离
      const ty = ny * rows;
      const distTileY = Math.min(ty - Math.floor(ty), Math.ceil(ty) - ty) / rows;
      const edgeDistY = Math.min(ny, 1 - ny);

      for (let gx = 0; gx < size; gx++) {
        const nx = (gx + 0.5) / size;
        const idx = gy * size + gx;
        const tx = nx * cols;
        const distTileX = Math.min(tx - Math.floor(tx), Math.ceil(tx) - tx) / cols;
        const edgeDistX = Math.min(nx, 1 - nx);

        const minGroutDist = Math.min(distTileX, distTileY);
        const groutFactor = clamp01(1 - minGroutDist / 0.036);
        const borderFactor = clamp01(1 - Math.min(edgeDistX, edgeDistY) / 0.09);

        // 表层浮尘：全屏柔和覆盖，伴随微起伏与细粒感
        const wave = 0.5 + 0.5 * Math.sin(nx * 9.5 + ph1) * Math.cos(ny * 8.2 + ph2);
        const grain = rng();
        let dVal = dustBase + (wave - 0.5) * dustVar * 1.4 + (grain - 0.5) * 0.16;
        dVal += borderFactor * 0.12;
        dVal = clamp01(dVal);

        // 厚青苔：围绕团簇与砖缝/边缘聚集
        let mCluster = 0;
        for (let k = 0; k < mossClusters.length; k++) {
          const c = mossClusters[k];
          const dx = nx - c.x;
          const dy = ny - c.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < c.r) {
            const f = 1 - dist / c.r;
            mCluster = Math.max(mCluster, f * f * c.strength);
          }
        }
        const mWave = 0.5 + 0.5 * Math.cos((nx + ny) * 11.0 + ph3);
        let mVal = mossBase * 0.35 + mCluster * (0.65 + mossVar) + groutFactor * 0.42 + borderFactor * 0.18 + (mWave - 0.5) * 0.16 + (rng() - 0.5) * 0.12;
        if (mVal < 0.08) mVal = 0;
        mVal = clamp01(mVal);

        // 黑垢：重点附着在砖缝和潮湿斑块中心
        let gPatch = 0;
        for (let k = 0; k < grimePatches.length; k++) {
          const p = grimePatches[k];
          const dx = nx - p.x;
          const dy = ny - p.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < p.r) {
            const f = 1 - dist / p.r;
            gPatch = Math.max(gPatch, f * f * p.strength);
          }
        }
        let gVal = grimeBase * 0.30 + groutFactor * grimeGroutBoost + gPatch * 0.58 + borderFactor * 0.14 + (rng() - 0.5) * 0.10;
        if (gVal < 0.07) gVal = 0;
        gVal = clamp01(gVal);

        dust[idx] = dVal;
        moss[idx] = mVal;
        grime[idx] = gVal;
        wet[idx] = 0;

        initialDirtSum += dVal * W_DUST + mVal * W_MOSS + gVal * W_GRIME;
      }
    }

    return {
      size,
      dust,
      moss,
      grime,
      wet,
      initialDirtSum: Math.max(initialDirtSum, 0.0001)
    };
  }

  /**
   * 创建关卡运行时状态机
   */
  function createSession(level, options) {
    const opts = options || {};
    const field = generateDirtField(level);
    const highlightThreshold = level.highlightThreshold !== undefined ? level.highlightThreshold : HIGHLIGHT_THRESHOLD;
    const completeThreshold = level.completeThreshold !== undefined ? level.completeThreshold : COMPLETE_THRESHOLD;

    const session = {
      levelId: level.id,
      level,
      size: field.size,
      dust: field.dust,
      moss: field.moss,
      grime: field.grime,
      wet: field.wet,
      initialDirtSum: field.initialDirtSum,
      remainingDirtSum: field.initialDirtSum,
      cleanliness: 0,
      percent: 0,
      nozzle: opts.nozzle && NOZZLES[opts.nozzle] ? opts.nozzle : 'wide',
      highlightThreshold,
      completeThreshold,
      highlightActive: false,
      state: 'playing', // playing | finishing | completed
      finishProgress: 0,
      dryProgress: 0,
      elapsedSeconds: 0,
      totalStrokes: 0,
      lastSprayAngle: 0,
      dirtyRect: { minX: 0, minY: 0, maxX: field.size - 1, maxY: field.size - 1 },
      hasDirtyRect: true,
      cleanSparkCount: 0,

      setNozzle(nozzleId) {
        if (NOZZLES[nozzleId]) {
          this.nozzle = nozzleId;
          return true;
        }
        return false;
      },

      getNozzle() {
        return getNozzleConfig(this.nozzle);
      },

      canHighlight() {
        return this.state === 'playing' && this.cleanliness >= this.highlightThreshold;
      },

      setHighlight(enabled) {
        if (enabled && !this.canHighlight()) {
          this.highlightActive = false;
          return false;
        }
        this.highlightActive = Boolean(enabled);
        return this.highlightActive;
      },

      toggleHighlight() {
        return this.setHighlight(!this.highlightActive);
      },

      _markDirty(gx, gy) {
        if (!this.hasDirtyRect) {
          this.dirtyRect.minX = gx;
          this.dirtyRect.maxX = gx;
          this.dirtyRect.minY = gy;
          this.dirtyRect.maxY = gy;
          this.hasDirtyRect = true;
        } else {
          if (gx < this.dirtyRect.minX) this.dirtyRect.minX = gx;
          if (gx > this.dirtyRect.maxX) this.dirtyRect.maxX = gx;
          if (gy < this.dirtyRect.minY) this.dirtyRect.minY = gy;
          if (gy > this.dirtyRect.maxY) this.dirtyRect.maxY = gy;
        }
      },

      consumeDirtyRect() {
        if (!this.hasDirtyRect) return null;
        const rect = {
          minX: this.dirtyRect.minX,
          minY: this.dirtyRect.minY,
          maxX: this.dirtyRect.maxX,
          maxY: this.dirtyRect.maxY
        };
        this.hasDirtyRect = false;
        return rect;
      },

      recomputeCleanliness() {
        const total = this.size * this.size;
        let sum = 0;
        for (let i = 0; i < total; i++) {
          sum += this.dust[i] * W_DUST + this.moss[i] * W_MOSS + this.grime[i] * W_GRIME;
        }
        this.remainingDirtSum = sum;
        if (this.state === 'completed') {
          this.cleanliness = 1;
          this.percent = 100;
        } else {
          this.cleanliness = clamp01(1 - sum / this.initialDirtSum);
          this.percent = Math.min(99, Math.floor(this.cleanliness * 100 + 0.0001));
          if (this.cleanliness >= 0.9999) {
            this.percent = 100;
          }
        }
        return this.cleanliness;
      },

      /**
       * 对两点线段进行插值高压冲刷，彻底防止快划漏洗
       * x0, y0, x1, y1 为归一化坐标 [0, 1]
       */
      spraySegment(x0, y0, x1, y1, dt, overrideNozzle) {
        const emptyResult = {
          steps: 0,
          removedDust: 0,
          removedMoss: 0,
          removedGrime: 0,
          removedTotal: 0,
          newlyCleanedCells: 0,
          triggeredFinish: false,
          hitPoints: []
        };
        if (this.state !== 'playing') return emptyResult;

        const nozzle = getNozzleConfig(overrideNozzle || this.nozzle);
        const safeDt = Math.max(0.008, Math.min(0.12, dt === undefined ? 0.032 : dt));
        const dx = x1 - x0;
        const dy = y1 - y0;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const steps = Math.min(72, Math.max(1, Math.ceil(dist / nozzle.stepSpacing)));

        // 宽扇水幕垂直于主要移动方向微倾，模拟顺手横推水刀；移动太小时保持水平宽扇
        let angle = this.lastSprayAngle;
        if (nozzle.id === 'wide' && dist > 0.004) {
          const moveAngle = Math.atan2(dy, dx);
          // 目标：宽边尽量垂直于移动方向
          angle = moveAngle + Math.PI * 0.5;
          this.lastSprayAngle = angle;
        } else if (nozzle.id === 'turbo') {
          angle = 0;
        }

        const cosA = Math.cos(-angle);
        const sinA = Math.sin(-angle);
        const rx = nozzle.radiusX;
        const ry = nozzle.radiusY;
        const maxR = Math.max(rx, ry);
        const invRx = 1 / rx;
        const invRy = 1 / ry;
        const size = this.size;

        // 单步强度：移动越密不至于叠爆，静态长按也有饱满冲力
        const stepFactor = Math.min(1.15, (safeDt / 0.016) * (steps > 1 ? 0.85 : 0.72));

        let removedDust = 0;
        let removedMoss = 0;
        let removedGrime = 0;
        let newlyCleanedCells = 0;
        const hitPoints = [];

        for (let s = 0; s < steps; s++) {
          const t = steps === 1 ? 1 : s / (steps - 1);
          const cx = x0 + dx * t;
          const cy = y0 + dy * t;
          if (cx < -maxR || cx > 1 + maxR || cy < -maxR || cy > 1 + maxR) continue;

          const minGx = Math.max(0, Math.floor((cx - maxR) * size));
          const maxGx = Math.min(size - 1, Math.ceil((cx + maxR) * size));
          const minGy = Math.max(0, Math.floor((cy - maxR) * size));
          const maxGy = Math.min(size - 1, Math.ceil((cy + maxR) * size));

          if (s === 0 || s === steps - 1 || s % 2 === 0) {
            hitPoints.push({ x: cx, y: cy });
          }

          for (let gy = minGy; gy <= maxGy; gy++) {
            const ny = (gy + 0.5) / size;
            const py = ny - cy;
            for (let gx = minGx; gx <= maxGx; gx++) {
              const nx = (gx + 0.5) / size;
              const px = nx - cx;

              // 旋转到喷嘴局部坐标系判断椭圆衰减
              const lx = (px * cosA - py * sinA) * invRx;
              const ly = (px * sinA + py * cosA) * invRy;
              const d2 = lx * lx + ly * ly;
              if (d2 >= 1) continue;

              const falloff = Math.pow(1 - Math.sqrt(d2), 0.75);
              const idx = gy * size + gx;

              const prevDust = this.dust[idx];
              const prevMoss = this.moss[idx];
              const prevGrime = this.grime[idx];
              const prevTotal = prevDust * W_DUST + prevMoss * W_MOSS + prevGrime * W_GRIME;

              // 冲水立即增加湿润度，让砖面水润发亮
              const nextWet = Math.min(1, this.wet[idx] + nozzle.wetBoost * falloff * 0.85);
              if (nextWet > this.wet[idx]) {
                this.wet[idx] = nextWet;
                this._markDirty(gx, gy);
              }

              if (prevTotal <= 0) continue;

              let nd = prevDust;
              let nm = prevMoss;
              let ng = prevGrime;

              if (nd > 0) {
                nd = Math.max(0, nd - nozzle.powerDust * falloff * stepFactor);
              }
              // 厚青苔与砖缝黑垢有微弱的表层浮尘遮护：若浮尘极厚，旋喷或宽扇仍可渗入击碎
              const shield = prevDust > 0.75 && nozzle.id === 'wide' ? 0.55 : 1.0;
              if (nm > 0) {
                nm = Math.max(0, nm - nozzle.powerMoss * falloff * stepFactor * shield);
              }
              if (ng > 0) {
                ng = Math.max(0, ng - nozzle.powerGrime * falloff * stepFactor * shield);
              }

              // 消除肉眼不可见的小尾数残留，提升收尾爽感
              if (nd < CELL_CLEAR_EPS) nd = 0;
              if (nm < CELL_CLEAR_EPS) nm = 0;
              if (ng < CELL_CLEAR_EPS) ng = 0;

              const dDust = prevDust - nd;
              const dMoss = prevMoss - nm;
              const dGrime = prevGrime - ng;

              if (dDust > 0 || dMoss > 0 || dGrime > 0) {
                this.dust[idx] = nd;
                this.moss[idx] = nm;
                this.grime[idx] = ng;
                removedDust += dDust;
                removedMoss += dMoss;
                removedGrime += dGrime;

                const deltaSum = dDust * W_DUST + dMoss * W_MOSS + dGrime * W_GRIME;
                this.remainingDirtSum = Math.max(0, this.remainingDirtSum - deltaSum);
                this._markDirty(gx, gy);

                const newTotal = nd * W_DUST + nm * W_MOSS + ng * W_GRIME;
                if (prevTotal > 0 && newTotal <= 0) {
                  newlyCleanedCells++;
                }
              }
            }
          }
        }

        this.totalStrokes++;
        this.cleanSparkCount += newlyCleanedCells;
        this.cleanliness = clamp01(1 - this.remainingDirtSum / this.initialDirtSum);
        this.percent = Math.min(99, Math.floor(this.cleanliness * 100 + 0.0001));

        let triggeredFinish = false;
        if (this.cleanliness >= this.completeThreshold && this.state === 'playing') {
          this.startFinishing();
          triggeredFinish = true;
        }

        return {
          steps,
          removedDust,
          removedMoss,
          removedGrime,
          removedTotal: removedDust + removedMoss + removedGrime,
          newlyCleanedCells,
          triggeredFinish,
          hitPoints
        };
      },

      startFinishing() {
        if (this.state !== 'playing') return false;
        this.state = 'finishing';
        this.finishProgress = 0;
        this.highlightActive = false;
        return true;
      },

      /**
       * 推进计时、风干动画、自动收尾冲净水幕与晒干闪烁
       */
      tick(dt, reducedMotion) {
        const safeDt = Math.max(0, Math.min(0.1, dt || 0));
        if (safeDt <= 0) return { finishedNow: false, wetChanged: false };

        let wetChanged = false;
        let finishedNow = false;
        const size = this.size;
        const total = size * size;

        if (this.state === 'playing') {
          this.elapsedSeconds += safeDt;
          // 湿润水膜温和风干
          const dryRate = 0.045 * safeDt;
          for (let i = 0; i < total; i++) {
            const w = this.wet[i];
            if (w > 0) {
              const nw = w - dryRate;
              this.wet[i] = nw > 0.005 ? nw : 0;
              wetChanged = true;
              const gy = (i / size) | 0;
              const gx = i - gy * size;
              this._markDirty(gx, gy);
            }
          }
        } else if (this.state === 'finishing') {
          this.elapsedSeconds += safeDt;
          const dur = reducedMotion ? 0.42 : FINISH_DURATION;
          this.finishProgress = Math.min(1, this.finishProgress + safeDt / dur);
          // 一道斜向清水光浪从左上扫至右下，将所有残余污渍瞬间清零并拉满湿润光泽
          const wavePos = this.finishProgress * 2.25;
          for (let gy = 0; gy < size; gy++) {
            const ny = (gy + 0.5) / size;
            for (let gx = 0; gx < size; gx++) {
              const nx = (gx + 0.5) / size;
              if (nx + ny <= wavePos) {
                const idx = gy * size + gx;
                if (this.dust[idx] > 0 || this.moss[idx] > 0 || this.grime[idx] > 0 || this.wet[idx] < 0.92) {
                  this.dust[idx] = 0;
                  this.moss[idx] = 0;
                  this.grime[idx] = 0;
                  this.wet[idx] = Math.max(this.wet[idx], 0.95);
                  this._markDirty(gx, gy);
                }
              }
            }
          }
          this.recomputeCleanliness();
          if (this.finishProgress >= 1) {
            this.dust.fill(0);
            this.moss.fill(0);
            this.grime.fill(0);
            this.remainingDirtSum = 0;
            this.state = 'completed';
            this.cleanliness = 1;
            this.percent = 100;
            this.dryProgress = 0;
            this.hasDirtyRect = true;
            this.dirtyRect = { minX: 0, minY: 0, maxX: size - 1, maxY: size - 1 };
            finishedNow = true;
          }
        } else if (this.state === 'completed') {
          if (this.dryProgress < 1) {
            this.dryProgress = Math.min(1, this.dryProgress + safeDt / (reducedMotion ? 0.5 : 1.5));
            const targetWet = Math.max(0, 1 - this.dryProgress * 1.15);
            for (let i = 0; i < total; i++) {
              if (this.wet[i] > targetWet) {
                this.wet[i] = targetWet;
                wetChanged = true;
              }
            }
            if (wetChanged) {
              this.hasDirtyRect = true;
              this.dirtyRect = { minX: 0, minY: 0, maxX: size - 1, maxY: size - 1 };
            }
          }
        }

        return { finishedNow, wetChanged };
      },

      /**
       * 获取残余未洗净格点列表（供高亮层闪烁与自动脚本定位）
       */
      getRemainingCells(limit) {
        const size = this.size;
        const list = [];
        for (let gy = 0; gy < size; gy++) {
          for (let gx = 0; gx < size; gx++) {
            const idx = gy * size + gx;
            const dirt = this.dust[idx] * W_DUST + this.moss[idx] * W_MOSS + this.grime[idx] * W_GRIME;
            if (dirt > 0.01) {
              list.push({
                gx,
                gy,
                x: (gx + 0.5) / size,
                y: (gy + 0.5) / size,
                dirt,
                dust: this.dust[idx],
                moss: this.moss[idx],
                grime: this.grime[idx]
              });
            }
          }
        }
        list.sort(function (a, b) {
          return b.dirt - a.dirt;
        });
        return limit && limit > 0 ? list.slice(0, limit) : list;
      },

      /**
       * 聚簇出最明显的几个残斑焦点坐标，用于残斑高亮提示靶标
       */
      getHotspots(maxCount) {
        const count = maxCount || 5;
        const cells = this.getRemainingCells(0);
        const picked = [];
        const minDist2 = 0.12 * 0.12;
        for (let i = 0; i < cells.length && picked.length < count; i++) {
          const c = cells[i];
          let tooClose = false;
          for (let j = 0; j < picked.length; j++) {
            const dx = c.x - picked[j].x;
            const dy = c.y - picked[j].y;
            if (dx * dx + dy * dy < minDist2) {
              tooClose = true;
              break;
            }
          }
          if (!tooClose) {
            picked.push(c);
          }
        }
        return picked;
      }
    };

    session.recomputeCleanliness();
    return session;
  }

  /**
   * 存档数据结构规范化与容错解析
   */
  function normalizeSave(raw, validLevelIds) {
    const validSet = Array.isArray(validLevelIds) ? new Set(validLevelIds) : null;
    let parsed = raw;
    if (typeof raw === 'string') {
      try {
        parsed = JSON.parse(raw);
      } catch (_err) {
        parsed = null;
      }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      parsed = {};
    }

    const completed = [];
    const seen = new Set();
    if (Array.isArray(parsed.completed)) {
      for (let i = 0; i < parsed.completed.length; i++) {
        const id = parsed.completed[i];
        if (typeof id !== 'string' || seen.has(id)) continue;
        if (validSet && !validSet.has(id)) continue;
        seen.add(id);
        completed.push(id);
      }
    }

    const bestTimes = {};
    if (parsed.bestTimes && typeof parsed.bestTimes === 'object' && !Array.isArray(parsed.bestTimes)) {
      const keys = Object.keys(parsed.bestTimes);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const v = Number(parsed.bestTimes[k]);
        if (validSet && !validSet.has(k)) continue;
        if (Number.isFinite(v) && v >= 0 && v < 86400) {
          bestTimes[k] = Math.round(v * 10) / 10;
        }
      }
    }

    let lastLevelId = typeof parsed.lastLevelId === 'string' ? parsed.lastLevelId : 'tile-01';
    if (validSet && !validSet.has(lastLevelId)) {
      lastLevelId = validLevelIds[0] || 'tile-01';
    }

    return {
      version: 1,
      completed,
      bestTimes,
      lastLevelId,
      muted: Boolean(parsed.muted),
      reducedMotion: typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : null
    };
  }

  function markLevelCompleted(save, levelId, elapsedSeconds, validLevelIds) {
    const next = normalizeSave(save, validLevelIds);
    const isValid = !Array.isArray(validLevelIds) || validLevelIds.indexOf(levelId) !== -1;
    if (!isValid) return next;

    if (next.completed.indexOf(levelId) === -1) {
      next.completed.push(levelId);
    }
    const t = Number(elapsedSeconds);
    if (Number.isFinite(t) && t >= 0 && t < 86400) {
      const rounded = Math.max(0.1, Math.round(t * 10) / 10);
      if (next.bestTimes[levelId] === undefined || rounded < next.bestTimes[levelId]) {
        next.bestTimes[levelId] = rounded;
      }
    }
    next.lastLevelId = levelId;
    return next;
  }

  return {
    SAVE_KEY,
    DEFAULT_GRID_SIZE,
    HIGHLIGHT_THRESHOLD,
    COMPLETE_THRESHOLD,
    W_DUST,
    W_MOSS,
    W_GRIME,
    NOZZLES,
    getNozzleConfig,
    createRng,
    generateDirtField,
    createSession,
    normalizeSave,
    markLevelCompleted
  };
});
