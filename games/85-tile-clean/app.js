/**
 * 高压洗砖去苔 —— 浏览器主程序
 * 负责高清程序化花砖纹理、三层污垢双线性遮罩合成、水枪粒子手感、
 * 移动端触控与安全事件清理、本地存档与图鉴界面。
 */
(function () {
  'use strict';

  const SAVE_KEY = 'tile-clean-save-v1';
  const BOARD_PX = 576;
  const MAX_PARTICLES = 180;
  const MAX_SPARKLES = 24;

  const LevelsMod = window.TileCleanLevels;
  const EngineMod = window.TileCleanEngine;
  const AudioMod = window.TileCleanAudio;

  if (!LevelsMod || !EngineMod || !AudioMod) {
    return;
  }

  const levels = LevelsMod.levels || [];
  const validIds = levels.map(function (lv) { return lv.id; });

  // DOM 缓存
  const canvas = document.getElementById('tile-canvas');
  const ctx = canvas.getContext('2d');
  const boardFrame = document.getElementById('board-frame');

  const btnGallery = document.getElementById('btn-gallery');
  const btnCloseGallery = document.getElementById('btn-close-gallery');
  const btnOpenGalleryWin = document.getElementById('btn-open-gallery-win');
  const galleryModal = document.getElementById('gallery-modal');
  const galleryGrid = document.getElementById('gallery-grid');
  const galleryProgress = document.getElementById('gallery-progress');

  const levelIndexBadge = document.getElementById('level-index-badge');
  const levelNameEl = document.getElementById('level-name');
  const levelRegionEl = document.getElementById('level-region');
  const levelSubtitleEl = document.getElementById('level-subtitle');

  const cleanPercentEl = document.getElementById('clean-percent');
  const cleanProgressbar = document.getElementById('clean-progressbar');
  const cleanBarFill = document.getElementById('clean-bar-fill');

  const btnMute = document.getElementById('btn-mute');
  const btnMotion = document.getElementById('btn-motion');

  const btnNozzleWide = document.getElementById('btn-nozzle-wide');
  const btnNozzleTurbo = document.getElementById('btn-nozzle-turbo');
  const btnHighlight = document.getElementById('btn-highlight');
  const highlightSub = document.getElementById('highlight-sub');
  const btnReset = document.getElementById('btn-reset');
  const resetLabel = document.getElementById('reset-label');
  const resetSub = document.getElementById('reset-sub');

  const hintDot = document.querySelector('.hint-dot');
  const nozzleTip = document.getElementById('nozzle-tip');
  const stageToast = document.getElementById('stage-toast');

  const completeCard = document.getElementById('complete-card');
  const completeStamp = document.getElementById('complete-stamp');
  const completeTitle = document.getElementById('complete-title');
  const completeMeta = document.getElementById('complete-meta');
  const btnReplay = document.getElementById('btn-replay');
  const btnNext = document.getElementById('btn-next');

  // 创建离屏缓冲画布
  function createOffscreen(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  const cleanCanvas = createOffscreen(BOARD_PX, BOARD_PX);
  const cleanCtx = cleanCanvas.getContext('2d');

  const dustTexCanvas = createOffscreen(BOARD_PX, BOARD_PX);
  const mossTexCanvas = createOffscreen(BOARD_PX, BOARD_PX);
  const grimeTexCanvas = createOffscreen(BOARD_PX, BOARD_PX);
  const wetTintCanvas = createOffscreen(BOARD_PX, BOARD_PX);

  const dustCompCanvas = createOffscreen(BOARD_PX, BOARD_PX);
  const dustCompCtx = dustCompCanvas.getContext('2d');
  const mossCompCanvas = createOffscreen(BOARD_PX, BOARD_PX);
  const mossCompCtx = mossCompCanvas.getContext('2d');
  const grimeCompCanvas = createOffscreen(BOARD_PX, BOARD_PX);
  const grimeCompCtx = grimeCompCanvas.getContext('2d');
  const wetCompCanvas = createOffscreen(BOARD_PX, BOARD_PX);
  const wetCompCtx = wetCompCanvas.getContext('2d');

  // 小分辨率双线性平滑遮罩画布（与引擎逻辑网格同尺寸，消除方格锯齿）
  let maskSize = EngineMod.DEFAULT_GRID_SIZE;
  const dustMaskCanvas = createOffscreen(maskSize, maskSize);
  const dustMaskCtx = dustMaskCanvas.getContext('2d');
  const mossMaskCanvas = createOffscreen(maskSize, maskSize);
  const mossMaskCtx = mossMaskCanvas.getContext('2d');
  const grimeMaskCanvas = createOffscreen(maskSize, maskSize);
  const grimeMaskCtx = grimeMaskCanvas.getContext('2d');
  const wetMaskCanvas = createOffscreen(maskSize, maskSize);
  const wetMaskCtx = wetMaskCanvas.getContext('2d');

  let dustMaskData = dustMaskCtx.createImageData(maskSize, maskSize);
  let mossMaskData = mossMaskCtx.createImageData(maskSize, maskSize);
  let grimeMaskData = grimeMaskCtx.createImageData(maskSize, maskSize);
  let wetMaskData = wetMaskCtx.createImageData(maskSize, maskSize);

  const thumbCache = {};

  // 系统“减弱动效”媒体查询
  const reducedMotionQuery = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  // 本地存档读写（安全 try/catch 兜底）
  function loadSave() {
    let raw = null;
    try {
      raw = window.localStorage.getItem(SAVE_KEY);
    } catch (_err) {
      raw = null;
    }
    return EngineMod.normalizeSave(raw, validIds);
  }

  function persistSave(nextSave) {
    saveData = nextSave;
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(saveData));
    } catch (_err) {
      // 无痕模式或受限环境静默降级为内存态
    }
  }

  let saveData = loadSave();
  let reducedMotion = saveData.reducedMotion !== null
    ? saveData.reducedMotion
    : Boolean(reducedMotionQuery && reducedMotionQuery.matches);

  const audio = AudioMod.createAudioEngine({
    windowRef: window,
    muted: saveData.muted
  });

  // 游戏运行时状态
  let currentLevelIndex = Math.max(0, validIds.indexOf(saveData.lastLevelId));
  let session = null;
  let activePointerId = null;
  let lastNormX = 0.5;
  let lastNormY = 0.5;
  let pointerNormX = 0.5;
  let pointerNormY = 0.5;
  let isHovering = false;
  let isSpraying = false;
  let turboSpinAngle = 0;
  let animTime = 0;
  let lastFrameTs = 0;
  let toastTimer = null;
  let resetConfirmUntil = 0;
  let cachedHotspots = [];
  let lastHotspotRefresh = 0;
  let masksDirtyAll = true;
  let shakeAmp = 0;
  let lastCompletedSaved = false;
  let prevHighlightReady = false;

  const particles = [];
  const sparkles = [];

  // ----------------- 通用绘图工具 -----------------

  function shadeHex(hex, percent) {
    const clean = hex.replace('#', '');
    const num = parseInt(clean, 16);
    const amt = Math.round(2.55 * percent);
    const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + amt));
    const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + amt));
    const b = Math.max(0, Math.min(255, (num & 255) + amt));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function drawRoundedRect(c, x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }

  function drawStar(c, cx, cy, outerR, innerR, points, rot) {
    c.beginPath();
    const step = Math.PI / points;
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = rot + i * step;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.closePath();
  }

  function drawPetal(c, cx, cy, rx, ry, angle) {
    c.save();
    c.translate(cx, cy);
    c.rotate(angle);
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(rx * 0.55, -ry, rx, 0);
    c.quadraticCurveTo(rx * 0.55, ry, 0, 0);
    c.closePath();
    c.fill();
    c.restore();
  }

  // ----------------- 20 种高清程序化花砖渲染 -----------------

  function drawSingleTilePattern(c, level, x, y, size, col, row, rng) {
    const p = level.palette;
    const cx = x + size * 0.5;
    const cy = y + size * 0.5;
    const half = size * 0.5;

    // 手工釉面基础微渐变
    const baseGrad = c.createLinearGradient(x, y, x + size, y + size);
    const tint = (rng() - 0.5) * 9;
    baseGrad.addColorStop(0, shadeHex(p.base, 4 + tint));
    baseGrad.addColorStop(1, shadeHex(p.base, -5 + tint));
    c.fillStyle = baseGrad;
    c.fillRect(x, y, size, size);

    switch (level.pattern) {
      case 'bluestone': {
        // 江南青石阶：石板肌理、斜向錾痕与浅色云斑
        for (let i = 0; i < 16; i++) {
          c.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(65,78,74,0.11)';
          c.beginPath();
          c.ellipse(
            x + rng() * size,
            y + rng() * size,
            size * (0.06 + rng() * 0.14),
            size * (0.04 + rng() * 0.09),
            rng() * Math.PI,
            0,
            Math.PI * 2
          );
          c.fill();
        }
        c.strokeStyle = 'rgba(72,82,78,0.16)';
        c.lineWidth = Math.max(1, size * 0.012);
        for (let i = 0; i < 6; i++) {
          const ly = y + size * (0.14 + i * 0.14 + (rng() - 0.5) * 0.04);
          c.beginPath();
          c.moveTo(x + size * 0.08, ly);
          c.lineTo(x + size * 0.92, ly + (rng() - 0.5) * size * 0.04);
          c.stroke();
        }
        c.strokeStyle = p.accent;
        c.globalAlpha = 0.25;
        c.strokeRect(x + size * 0.08, y + size * 0.08, size * 0.84, size * 0.84);
        c.globalAlpha = 1;
        break;
      }

      case 'azulejo': {
        // 葡式蓝白花砖：钴蓝四角弧叶 + 中心十字星花
        c.strokeStyle = p.primary;
        c.lineWidth = size * 0.032;
        c.strokeRect(x + size * 0.04, y + size * 0.04, size * 0.92, size * 0.92);

        const corners = [
          [x, y, 0],
          [x + size, y, Math.PI * 0.5],
          [x + size, y + size, Math.PI],
          [x, y + size, Math.PI * 1.5]
        ];
        for (let i = 0; i < 4; i++) {
          const corner = corners[i];
          c.save();
          c.translate(corner[0], corner[1]);
          c.rotate(corner[2]);
          c.fillStyle = p.primary;
          c.beginPath();
          c.arc(0, 0, size * 0.27, 0, Math.PI * 0.5);
          c.lineTo(0, 0);
          c.closePath();
          c.fill();
          c.fillStyle = p.base;
          c.beginPath();
          c.arc(0, 0, size * 0.18, 0, Math.PI * 0.5);
          c.lineTo(0, 0);
          c.closePath();
          c.fill();
          c.fillStyle = p.secondary;
          drawPetal(c, size * 0.02, size * 0.02, size * 0.34, size * 0.09, Math.PI * 0.25);
          c.restore();
        }

        // 中心八瓣蓝釉花
        c.fillStyle = p.primary;
        for (let k = 0; k < 4; k++) {
          drawPetal(c, cx, cy, size * 0.36, size * 0.12, k * Math.PI * 0.5);
        }
        c.fillStyle = p.secondary;
        for (let k = 0; k < 4; k++) {
          drawPetal(c, cx, cy, size * 0.28, size * 0.085, k * Math.PI * 0.5 + Math.PI * 0.25);
        }
        c.fillStyle = p.base;
        c.beginPath();
        c.arc(cx, cy, size * 0.10, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = p.accent;
        c.beginPath();
        c.arc(cx, cy, size * 0.055, 0, Math.PI * 2);
        c.fill();
        break;
      }

      case 'peranakan': {
        // 南洋娘惹花砖：翠绿菱底 + 珊瑚粉八瓣莲花 + 金黄花芯
        c.fillStyle = p.primary;
        c.beginPath();
        c.moveTo(cx, y + size * 0.06);
        c.lineTo(x + size * 0.94, cy);
        c.lineTo(cx, y + size * 0.94);
        c.lineTo(x + size * 0.06, cy);
        c.closePath();
        c.fill();

        c.fillStyle = p.base;
        drawStar(c, cx, cy, size * 0.34, size * 0.22, 8, 0);
        c.fill();

        c.fillStyle = p.secondary;
        for (let k = 0; k < 8; k++) {
          drawPetal(c, cx, cy, size * 0.28, size * 0.075, k * Math.PI * 0.25);
        }
        c.fillStyle = p.accent;
        c.beginPath();
        c.arc(cx, cy, size * 0.105, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = p.primary;
        c.beginPath();
        c.arc(cx, cy, size * 0.048, 0, Math.PI * 2);
        c.fill();

        // 四角小翡翠叶点
        c.fillStyle = p.accent;
        const pts = [[0.14, 0.14], [0.86, 0.14], [0.86, 0.86], [0.14, 0.86]];
        for (let i = 0; i < 4; i++) {
          c.beginPath();
          c.arc(x + size * pts[i][0], y + size * pts[i][1], size * 0.055, 0, Math.PI * 2);
          c.fill();
        }
        break;
      }

      case 'moroccan': {
        // 摩洛哥几何砖：交织八角星与钴蓝琥珀带
        c.fillStyle = p.primary;
        drawStar(c, cx, cy, size * 0.45, size * 0.29, 8, Math.PI / 8);
        c.fill();
        c.fillStyle = p.base;
        drawStar(c, cx, cy, size * 0.36, size * 0.24, 8, 0);
        c.fill();
        c.fillStyle = p.secondary;
        c.save();
        c.translate(cx, cy);
        c.rotate(Math.PI * 0.25);
        c.fillRect(-size * 0.16, -size * 0.16, size * 0.32, size * 0.32);
        c.restore();
        c.fillStyle = p.accent;
        c.fillRect(cx - size * 0.14, cy - size * 0.14, size * 0.28, size * 0.28);
        c.fillStyle = p.base;
        drawStar(c, cx, cy, size * 0.13, size * 0.06, 8, 0);
        c.fill();
        c.strokeStyle = p.primary;
        c.lineWidth = Math.max(1.5, size * 0.025);
        c.strokeRect(x + size * 0.03, y + size * 0.03, size * 0.94, size * 0.94);
        break;
      }

      case 'sakura': {
        // 樱庭石板路：柔和浅石板 + 落樱五瓣花
        c.strokeStyle = p.secondary;
        c.lineWidth = Math.max(1, size * 0.022);
        c.strokeRect(x + size * 0.05, y + size * 0.05, size * 0.90, size * 0.90);
        const blossomCount = 2 + ((col + row) % 2);
        for (let b = 0; b < blossomCount; b++) {
          const bx = x + size * (0.24 + rng() * 0.52);
          const by = y + size * (0.24 + rng() * 0.52);
          const br = size * (0.14 + rng() * 0.07);
          const rot = rng() * Math.PI * 2;
          c.fillStyle = b % 2 === 0 ? p.primary : p.accent;
          for (let k = 0; k < 5; k++) {
            drawPetal(c, bx, by, br, br * 0.45, rot + k * Math.PI * 0.4);
          }
          c.fillStyle = '#d9697f';
          c.beginPath();
          c.arc(bx, by, br * 0.18, 0, Math.PI * 2);
          c.fill();
        }
        break;
      }

      case 'fishscale': {
        // 水波马赛克：扇贝鱼鳞层次渐蓝
        const rows = 3;
        const r = size * 0.28;
        for (let i = rows; i >= 0; i--) {
          const ry = y + (i / rows) * size + r * 0.35;
          const offset = (i % 2) * (size * 0.25);
          for (let j = -1; j <= 2; j++) {
            const rx = x + j * (size * 0.5) + offset;
            c.fillStyle = (i + j) % 2 === 0 ? p.primary : p.secondary;
            c.beginPath();
            c.arc(rx, ry, r, Math.PI, 0, false);
            c.lineTo(rx + r, ry + r * 0.35);
            c.lineTo(rx - r, ry + r * 0.35);
            c.closePath();
            c.fill();
            c.strokeStyle = p.base;
            c.lineWidth = Math.max(1.2, size * 0.025);
            c.stroke();
            c.fillStyle = 'rgba(255,255,255,0.22)';
            c.beginPath();
            c.arc(rx - r * 0.22, ry - r * 0.38, r * 0.26, 0, Math.PI * 2);
            c.fill();
          }
        }
        break;
      }

      case 'huizhou': {
        // 徽州青砖雕：经典回纹双框 + 团圆瓦当
        c.strokeStyle = p.primary;
        c.lineWidth = size * 0.04;
        c.strokeRect(x + size * 0.09, y + size * 0.09, size * 0.82, size * 0.82);
        c.strokeStyle = p.accent;
        c.lineWidth = size * 0.026;
        c.strokeRect(x + size * 0.18, y + size * 0.18, size * 0.64, size * 0.64);
        c.fillStyle = p.secondary;
        c.beginPath();
        c.arc(cx, cy, size * 0.22, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = p.accent;
        c.lineWidth = size * 0.026;
        c.beginPath();
        c.arc(cx, cy, size * 0.22, 0, Math.PI * 2);
        c.stroke();
        c.strokeStyle = p.base;
        c.lineWidth = size * 0.024;
        c.beginPath();
        c.moveTo(cx - size * 0.15, cy);
        c.lineTo(cx + size * 0.15, cy);
        c.moveTo(cx, cy - size * 0.15);
        c.lineTo(cx, cy + size * 0.15);
        c.stroke();
        c.fillStyle = p.accent;
        c.fillRect(cx - size * 0.05, cy - size * 0.05, size * 0.10, size * 0.10);
        break;
      }

      case 'terracotta': {
        // 托斯卡纳陶砖：窑变暖赭红六边形镶边
        const grad = c.createRadialGradient(cx - size * 0.18, cy - size * 0.18, size * 0.05, cx, cy, size * 0.72);
        grad.addColorStop(0, shadeHex(p.base, 8));
        grad.addColorStop(0.65, p.secondary);
        grad.addColorStop(1, p.primary);
        c.fillStyle = grad;
        c.fillRect(x, y, size, size);
        c.strokeStyle = p.accent;
        c.globalAlpha = 0.55;
        c.lineWidth = size * 0.032;
        c.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = i * Math.PI / 3 + Math.PI / 6;
          const hx = cx + Math.cos(a) * size * 0.36;
          const hy = cy + Math.sin(a) * size * 0.36;
          if (i === 0) c.moveTo(hx, hy);
          else c.lineTo(hx, hy);
        }
        c.closePath();
        c.stroke();
        c.globalAlpha = 1;
        break;
      }

      case 'bamboo': {
        // 京都竹影苔阶：竖拼石板与幽竹剪影
        const stripW = size / 3;
        for (let s = 0; s < 3; s++) {
          c.fillStyle = s % 2 === 0 ? shadeHex(p.base, 3) : shadeHex(p.secondary, 10);
          c.fillRect(x + s * stripW + 1, y, stripW - 2, size);
        }
        c.strokeStyle = p.accent;
        c.globalAlpha = 0.5;
        c.lineWidth = size * 0.036;
        const bx = x + size * (0.3 + (col % 2) * 0.38);
        c.beginPath();
        c.moveTo(bx, y);
        c.lineTo(bx + size * 0.06, y + size);
        c.stroke();
        c.fillStyle = p.primary;
        drawPetal(c, bx + size * 0.03, y + size * 0.35, size * 0.25, size * 0.06, -0.5);
        drawPetal(c, bx + size * 0.04, y + size * 0.65, size * 0.22, size * 0.055, 0.45);
        c.globalAlpha = 1;
        break;
      }

      case 'lemon': {
        // 西西里柠檬砖：地中海蓝方框 + 明黄柠檬果与绿叶
        c.strokeStyle = p.secondary;
        c.lineWidth = size * 0.05;
        c.strokeRect(x + size * 0.07, y + size * 0.07, size * 0.86, size * 0.86);
        c.fillStyle = p.accent;
        drawPetal(c, cx - size * 0.08, cy + size * 0.04, size * 0.30, size * 0.11, -2.25);
        drawPetal(c, cx + size * 0.06, cy - size * 0.08, size * 0.28, size * 0.10, -0.55);
        c.save();
        c.translate(cx, cy + size * 0.03);
        c.rotate(-0.45);
        c.fillStyle = p.primary;
        c.beginPath();
        c.ellipse(0, 0, size * 0.22, size * 0.16, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = 'rgba(255,255,255,0.42)';
        c.beginPath();
        c.ellipse(-size * 0.06, -size * 0.055, size * 0.09, size * 0.038, -0.25, 0, Math.PI * 2);
        c.fill();
        c.restore();
        break;
      }

      case 'pebble': {
        // 雨后鹅卵小径：错落圆润彩石
        c.fillStyle = p.grout;
        c.fillRect(x, y, size, size);
        const stones = [
          [0.24, 0.24, 0.17, 0.13, 0.3, p.base],
          [0.64, 0.22, 0.19, 0.13, -0.2, p.secondary],
          [0.84, 0.56, 0.12, 0.18, 0.1, p.primary],
          [0.50, 0.54, 0.20, 0.15, -0.35, p.accent],
          [0.20, 0.62, 0.15, 0.18, 0.25, p.secondary],
          [0.34, 0.86, 0.18, 0.10, 0.05, p.base],
          [0.72, 0.84, 0.17, 0.11, -0.15, p.base]
        ];
        for (let i = 0; i < stones.length; i++) {
          const st = stones[i];
          c.save();
          c.translate(x + size * st[0], y + size * st[1]);
          c.rotate(st[4] + (rng() - 0.5) * 0.2);
          c.fillStyle = st[5];
          c.beginPath();
          c.ellipse(0, 0, size * st[2], size * st[3], 0, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = 'rgba(255,255,255,0.28)';
          c.beginPath();
          c.ellipse(-size * st[2] * 0.25, -size * st[3] * 0.25, size * st[2] * 0.36, size * st[3] * 0.24, 0, 0, Math.PI * 2);
          c.fill();
          c.restore();
        }
        break;
      }

      case 'dunhuang': {
        // 敦煌藻井纹：朱砂外菱 + 石青内层 + 泥金重瓣莲花
        c.fillStyle = p.primary;
        c.beginPath();
        c.moveTo(cx, y + size * 0.04);
        c.lineTo(x + size * 0.96, cy);
        c.lineTo(cx, y + size * 0.96);
        c.lineTo(x + size * 0.04, cy);
        c.closePath();
        c.fill();

        c.fillStyle = p.secondary;
        c.beginPath();
        c.arc(cx, cy, size * 0.30, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = p.accent;
        c.lineWidth = size * 0.032;
        c.stroke();

        c.fillStyle = p.base;
        for (let k = 0; k < 8; k++) {
          drawPetal(c, cx, cy, size * 0.25, size * 0.075, k * Math.PI * 0.25);
        }
        c.fillStyle = p.accent;
        c.beginPath();
        c.arc(cx, cy, size * 0.09, 0, Math.PI * 2);
        c.fill();
        break;
      }

      case 'persian': {
        // 波斯琉璃星：孔雀蓝绿镶金八角琉璃
        c.fillStyle = p.secondary;
        c.fillRect(x, y, size, size);
        c.fillStyle = p.primary;
        drawStar(c, cx, cy, size * 0.44, size * 0.22, 8, 0);
        c.fill();
        c.strokeStyle = p.accent;
        c.lineWidth = size * 0.03;
        c.stroke();
        c.fillStyle = p.base;
        drawStar(c, cx, cy, size * 0.25, size * 0.14, 8, Math.PI / 8);
        c.fill();
        c.fillStyle = p.accent;
        c.beginPath();
        c.arc(cx, cy, size * 0.075, 0, Math.PI * 2);
        c.fill();
        break;
      }

      case 'terrazzo': {
        // 海盐方格釉：奶油水磨石镶彩色几何碎粒
        if ((col + row) % 2 === 1) {
          c.fillStyle = '#e7eff2';
          c.fillRect(x, y, size, size);
        }
        const colors = [p.primary, p.secondary, p.accent, '#b7c2c4'];
        for (let i = 0; i < 16; i++) {
          c.fillStyle = colors[i % colors.length];
          const sx = x + size * (0.1 + rng() * 0.8);
          const sy = y + size * (0.1 + rng() * 0.8);
          const sr = size * (0.04 + rng() * 0.055);
          c.save();
          c.translate(sx, sy);
          c.rotate(rng() * Math.PI);
          c.beginPath();
          c.moveTo(-sr, -sr * 0.5);
          c.lineTo(sr * 0.8, -sr * 0.9);
          c.lineTo(sr, sr * 0.6);
          c.lineTo(-sr * 0.5, sr * 0.9);
          c.closePath();
          c.fill();
          c.restore();
        }
        break;
      }

      case 'coin': {
        // 古刹铜钱阶：叠环圆钱方孔纹
        c.fillStyle = p.secondary;
        c.globalAlpha = 0.22;
        c.fillRect(x, y, size, size);
        c.globalAlpha = 1;
        c.strokeStyle = p.primary;
        c.lineWidth = size * 0.065;
        c.beginPath();
        c.arc(cx, cy, size * 0.34, 0, Math.PI * 2);
        c.stroke();
        c.strokeStyle = p.accent;
        c.lineWidth = size * 0.025;
        c.beginPath();
        c.arc(cx, cy, size * 0.34, 0, Math.PI * 2);
        c.stroke();
        c.fillStyle = p.accent;
        c.fillRect(cx - size * 0.12, cy - size * 0.12, size * 0.24, size * 0.24);
        c.fillStyle = p.base;
        c.fillRect(cx - size * 0.075, cy - size * 0.075, size * 0.15, size * 0.15);
        break;
      }

      case 'checker': {
        // 法式黑白棋盘：象牙八角砖 + 炭墨角菱
        const isDark = (col + row) % 2 === 1;
        if (isDark) {
          c.fillStyle = p.primary;
          c.fillRect(x, y, size, size);
          c.strokeStyle = p.secondary;
          c.lineWidth = size * 0.02;
          c.strokeRect(x + size * 0.08, y + size * 0.08, size * 0.84, size * 0.84);
        } else {
          c.fillStyle = p.base;
          c.fillRect(x, y, size, size);
          c.fillStyle = p.accent;
          const d = size * 0.15;
          const corners = [[x, y], [x + size, y], [x + size, y + size], [x, y + size]];
          for (let i = 0; i < 4; i++) {
            c.beginPath();
            c.moveTo(corners[i][0], corners[i][1] - d);
            c.lineTo(corners[i][0] + d, corners[i][1]);
            c.lineTo(corners[i][0], corners[i][1] + d);
            c.lineTo(corners[i][0] - d, corners[i][1]);
            c.closePath();
            c.fill();
          }
        }
        break;
      }

      case 'lotus': {
        // 山泉荷叶砖：浅碧叠波 + 荷叶 + 粉荷/朱鲤
        c.strokeStyle = 'rgba(255,255,255,0.45)';
        c.lineWidth = size * 0.025;
        for (let r = 1; r <= 3; r++) {
          c.beginPath();
          c.arc(cx, cy, size * r * 0.14, 0.2, Math.PI * 1.4);
          c.stroke();
        }
        c.fillStyle = p.primary;
        c.beginPath();
        c.arc(cx - size * 0.06, cy + size * 0.06, size * 0.25, 0.2, Math.PI * 1.92);
        c.lineTo(cx - size * 0.06, cy + size * 0.06);
        c.closePath();
        c.fill();
        if ((col + row) % 2 === 0) {
          c.fillStyle = p.accent;
          for (let k = 0; k < 6; k++) {
            drawPetal(c, cx + size * 0.12, cy - size * 0.12, size * 0.18, size * 0.065, k * Math.PI / 3);
          }
          c.fillStyle = '#e5a93a';
          c.beginPath();
          c.arc(cx + size * 0.12, cy - size * 0.12, size * 0.045, 0, Math.PI * 2);
          c.fill();
        } else {
          // 小红鲤
          c.save();
          c.translate(cx + size * 0.15, cy - size * 0.10);
          c.rotate(-0.65);
          c.fillStyle = p.secondary;
          c.beginPath();
          c.ellipse(0, 0, size * 0.15, size * 0.06, 0, 0, Math.PI * 2);
          c.fill();
          c.beginPath();
          c.moveTo(-size * 0.13, 0);
          c.lineTo(-size * 0.23, -size * 0.065);
          c.lineTo(-size * 0.23, size * 0.065);
          c.closePath();
          c.fill();
          c.restore();
        }
        break;
      }

      case 'celadon': {
        // 金缮冰裂釉：宋瓷天青 + 细金开片纹
        c.strokeStyle = p.primary;
        c.lineWidth = Math.max(1, size * 0.014);
        for (let i = 0; i < 6; i++) {
          c.beginPath();
          const sx = x + rng() * size;
          const sy = y + rng() * size;
          c.moveTo(sx, sy);
          c.lineTo(sx + (rng() - 0.5) * size * 0.65, sy + (rng() - 0.5) * size * 0.65);
          c.stroke();
        }
        // 两条醒目金缮线
        c.strokeStyle = p.secondary;
        c.lineWidth = Math.max(1.4, size * 0.022);
        c.beginPath();
        c.moveTo(x, y + size * (0.28 + (col % 2) * 0.22));
        c.lineTo(cx, cy + (rng() - 0.5) * size * 0.18);
        c.lineTo(x + size, y + size * (0.72 - (row % 2) * 0.22));
        c.stroke();
        c.beginPath();
        c.moveTo(cx, cy);
        c.lineTo(cx + (rng() - 0.5) * size * 0.3, y + size);
        c.stroke();
        break;
      }

      case 'barcelona': {
        // 巴塞罗那彩花：弧线花瓣 + 暖橘绿对比
        c.fillStyle = p.secondary;
        c.beginPath();
        c.arc(cx, cy, size * 0.38, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = p.base;
        for (let k = 0; k < 4; k++) {
          c.save();
          c.translate(cx, cy);
          c.rotate(k * Math.PI * 0.5 + Math.PI * 0.25);
          c.beginPath();
          c.arc(size * 0.26, 0, size * 0.17, 0, Math.PI * 2);
          c.fill();
          c.restore();
        }
        c.fillStyle = p.primary;
        for (let k = 0; k < 4; k++) {
          drawPetal(c, cx, cy, size * 0.30, size * 0.12, k * Math.PI * 0.5);
        }
        c.fillStyle = p.accent;
        c.beginPath();
        c.arc(cx, cy, size * 0.085, 0, Math.PI * 2);
        c.fill();
        break;
      }

      case 'imperial':
      default: {
        // 御苑九宫龙纹砖：霁蓝描金祥云与团饰
        c.fillStyle = p.primary;
        c.fillRect(x, y, size, size);
        c.strokeStyle = p.secondary;
        c.lineWidth = size * 0.036;
        c.strokeRect(x + size * 0.07, y + size * 0.07, size * 0.86, size * 0.86);
        c.fillStyle = p.accent;
        c.beginPath();
        c.arc(cx, cy, size * 0.24, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = p.secondary;
        c.lineWidth = size * 0.028;
        c.stroke();
        c.fillStyle = p.secondary;
        drawStar(c, cx, cy, size * 0.17, size * 0.08, 8, Math.PI / 8);
        c.fill();
        // 四角云头金点
        const cps = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]];
        for (let i = 0; i < 4; i++) {
          c.beginPath();
          c.arc(x + size * cps[i][0], y + size * cps[i][1], size * 0.055, 0, Math.PI * 2);
          c.fill();
        }
        break;
      }
    }

    // 统一的手工釉面柔光高光与微颗粒质感
    const glaze = c.createLinearGradient(x, y, x, y + size);
    glaze.addColorStop(0, 'rgba(255,255,255,0.16)');
    glaze.addColorStop(0.45, 'rgba(255,255,255,0.02)');
    glaze.addColorStop(1, 'rgba(0,0,0,0.08)');
    c.fillStyle = glaze;
    c.fillRect(x, y, size, size);

    // 砖边斜切高光与底阴影，制造真实凹槽质感
    const bevel = Math.max(1.5, size * 0.022);
    c.strokeStyle = 'rgba(255,255,255,0.34)';
    c.lineWidth = bevel;
    c.beginPath();
    c.moveTo(x + bevel * 0.5, y + size - bevel * 0.5);
    c.lineTo(x + bevel * 0.5, y + bevel * 0.5);
    c.lineTo(x + size - bevel * 0.5, y + bevel * 0.5);
    c.stroke();

    c.strokeStyle = 'rgba(0,0,0,0.22)';
    c.beginPath();
    c.moveTo(x + size - bevel * 0.5, y + bevel * 0.5);
    c.lineTo(x + size - bevel * 0.5, y + size - bevel * 0.5);
    c.lineTo(x + bevel * 0.5, y + size - bevel * 0.5);
    c.stroke();

    // 细腻釉面噪点
    c.fillStyle = 'rgba(255,255,255,0.09)';
    for (let n = 0; n < 10; n++) {
      c.fillRect(x + rng() * size, y + rng() * size, 2, 2);
    }
  }

  function renderCleanTilesTo(targetCanvas, level) {
    const c = targetCanvas.getContext('2d');
    const w = targetCanvas.width;
    const h = targetCanvas.height;
    const cols = level.tileCols || 3;
    const rows = level.tileRows || 3;
    const groutW = Math.max(2, Math.round(w * 0.012));
    const cellW = (w - groutW * (cols + 1)) / cols;
    const cellH = (h - groutW * (rows + 1)) / rows;
    const rng = EngineMod.createRng((level.dirt ? level.dirt.seed : 101) * 31 + 7);

    // 砖缝底槽
    c.fillStyle = level.palette.grout || '#6a6a60';
    c.fillRect(0, 0, w, h);

    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const tx = groutW + col * (cellW + groutW);
        const ty = groutW + r * (cellH + groutW);
        const tileSize = Math.min(cellW, cellH);
        c.save();
        drawRoundedRect(c, tx, ty, cellW, cellH, Math.max(2, w * 0.008));
        c.clip();
        drawSingleTilePattern(c, level, tx, ty, tileSize, col, r, rng);
        c.restore();
      }
    }
  }

  /**
   * 程序化生成三层高拟真污垢纹理贴图：
   * 1) dustTexCanvas: 暖灰黄泥沙薄浮尘
   * 2) mossTexCanvas: 毛茸茸层次丰富的深翠/橄榄厚青苔
   * 3) grimeTexCanvas: 浓重黑褐霉垢与砖缝沉淀斑
   */
  function generateDirtTextures(level) {
    const w = BOARD_PX;
    const h = BOARD_PX;
    const rng = EngineMod.createRng((level.dirt ? level.dirt.seed : 101) * 97 + 13);

    // 1. 浮尘泥浆贴图
    const dc = dustTexCanvas.getContext('2d');
    dc.clearRect(0, 0, w, h);
    dc.fillStyle = '#9c8a6c';
    dc.fillRect(0, 0, w, h);
    for (let i = 0; i < 650; i++) {
      dc.fillStyle = i % 3 === 0 ? 'rgba(130, 112, 82, 0.35)' : (i % 3 === 1 ? 'rgba(182, 168, 134, 0.28)' : 'rgba(96, 86, 65, 0.25)');
      dc.beginPath();
      dc.ellipse(rng() * w, rng() * h, 6 + rng() * 28, 4 + rng() * 18, rng() * Math.PI, 0, Math.PI * 2);
      dc.fill();
    }
    for (let i = 0; i < 1600; i++) {
      dc.fillStyle = i % 2 === 0 ? 'rgba(78, 69, 52, 0.32)' : 'rgba(218, 206, 178, 0.24)';
      dc.fillRect(rng() * w, rng() * h, 2 + rng() * 2, 2);
    }

    // 2. 顽固厚青苔贴图（多层次翠绿/暗苔绿绒感斑点）
    const mc = mossTexCanvas.getContext('2d');
    mc.clearRect(0, 0, w, h);
    mc.fillStyle = '#3d5c28';
    mc.fillRect(0, 0, w, h);
    const mossPalette = ['#2f4d1d', '#496e2a', '#5f8732', '#263c18', '#73943c'];
    for (let i = 0; i < 1200; i++) {
      mc.fillStyle = mossPalette[(rng() * mossPalette.length) | 0];
      mc.globalAlpha = 0.45 + rng() * 0.45;
      mc.beginPath();
      mc.arc(rng() * w, rng() * h, 3 + rng() * 11, 0, Math.PI * 2);
      mc.fill();
    }
    mc.globalAlpha = 0.7;
    for (let i = 0; i < 2400; i++) {
      mc.fillStyle = i % 3 === 0 ? '#88a846' : '#1e3113';
      mc.fillRect(rng() * w, rng() * h, 2, 2 + rng() * 2);
    }
    mc.globalAlpha = 1;

    // 3. 砖缝深色黑垢贴图
    const gc = grimeTexCanvas.getContext('2d');
    gc.clearRect(0, 0, w, h);
    gc.fillStyle = '#24231e';
    gc.fillRect(0, 0, w, h);
    for (let i = 0; i < 720; i++) {
      gc.fillStyle = i % 2 === 0 ? 'rgba(16, 17, 13, 0.55)' : 'rgba(64, 58, 44, 0.42)';
      gc.beginPath();
      gc.ellipse(rng() * w, rng() * h, 4 + rng() * 20, 4 + rng() * 16, rng() * Math.PI, 0, Math.PI * 2);
      gc.fill();
    }
    for (let i = 0; i < 900; i++) {
      gc.fillStyle = 'rgba(12, 12, 10, 0.65)';
      gc.fillRect(rng() * w, rng() * h, 2 + rng() * 2, 2);
    }

    // 4. 湿润光泽压暗 tint（模拟水膜浸湿彩釉后色彩更饱和通透）
    const wc = wetTintCanvas.getContext('2d');
    wc.clearRect(0, 0, w, h);
    wc.fillStyle = level.palette.wetTint || 'rgba(18, 46, 52, 0.24)';
    wc.fillRect(0, 0, w, h);
  }

  // ----------------- 双线性遮罩局部同步 -----------------

  function ensureMaskSize(nextSize) {
    if (nextSize === maskSize) return;
    maskSize = nextSize;
    dustMaskCanvas.width = maskSize;
    dustMaskCanvas.height = maskSize;
    mossMaskCanvas.width = maskSize;
    mossMaskCanvas.height = maskSize;
    grimeMaskCanvas.width = maskSize;
    grimeMaskCanvas.height = maskSize;
    wetMaskCanvas.width = maskSize;
    wetMaskCanvas.height = maskSize;
    dustMaskData = dustMaskCtx.createImageData(maskSize, maskSize);
    mossMaskData = mossMaskCtx.createImageData(maskSize, maskSize);
    grimeMaskData = grimeMaskCtx.createImageData(maskSize, maskSize);
    wetMaskData = wetMaskCtx.createImageData(maskSize, maskSize);
  }

  function composeLayer(compCtx, maskCanvas, texCanvas) {
    compCtx.globalCompositeOperation = 'source-over';
    compCtx.clearRect(0, 0, BOARD_PX, BOARD_PX);
    compCtx.imageSmoothingEnabled = true;
    compCtx.drawImage(maskCanvas, 0, 0, BOARD_PX, BOARD_PX);
    compCtx.globalCompositeOperation = 'source-in';
    compCtx.drawImage(texCanvas, 0, 0, BOARD_PX, BOARD_PX);
    compCtx.globalCompositeOperation = 'source-over';
  }

  function syncMasksFromSession(forceFull) {
    if (!session) return;
    const forceAll = Boolean(forceFull || masksDirtyAll);
    const rect = forceAll
      ? { minX: 0, minY: 0, maxX: session.size - 1, maxY: session.size - 1 }
      : session.consumeDirtyRect();

    if (!rect) return;
    if (forceAll) {
      session.consumeDirtyRect();
      masksDirtyAll = false;
    }

    const size = session.size;
    const dArr = dustMaskData.data;
    const mArr = mossMaskData.data;
    const gArr = grimeMaskData.data;
    const wArr = wetMaskData.data;

    let dustChanged = forceAll;
    let mossChanged = forceAll;
    let grimeChanged = forceAll;
    let wetChanged = forceAll;

    for (let gy = rect.minY; gy <= rect.maxY; gy++) {
      const rowOffset = gy * size;
      for (let gx = rect.minX; gx <= rect.maxX; gx++) {
        const idx = rowOffset + gx;
        const p = idx * 4;
        const dv = session.dust[idx];
        const mv = session.moss[idx];
        const gv = session.grime[idx];
        const wv = session.wet[idx];

        // alpha 略微曲线增强，使薄污迹也清晰可见，便于收尾寻找残斑
        const da = dv > 0 ? Math.min(242, Math.round(Math.pow(dv, 0.78) * 238)) : 0;
        const ma = mv > 0 ? Math.min(255, Math.round(Math.pow(mv, 0.72) * 255)) : 0;
        const ga = gv > 0 ? Math.min(255, Math.round(Math.pow(gv, 0.72) * 255)) : 0;
        const wa = wv > 0 ? Math.min(210, Math.round(wv * 210)) : 0;

        if (dArr[p + 3] !== da) { dArr[p + 3] = da; dustChanged = true; }
        if (mArr[p + 3] !== ma) { mArr[p + 3] = ma; mossChanged = true; }
        if (gArr[p + 3] !== ga) { gArr[p + 3] = ga; grimeChanged = true; }
        if (wArr[p + 3] !== wa) { wArr[p + 3] = wa; wetChanged = true; }
      }
    }

    const rw = rect.maxX - rect.minX + 1;
    const rh = rect.maxY - rect.minY + 1;
    if (dustChanged) {
      dustMaskCtx.putImageData(dustMaskData, 0, 0, rect.minX, rect.minY, rw, rh);
      composeLayer(dustCompCtx, dustMaskCanvas, dustTexCanvas);
    }
    if (mossChanged) {
      mossMaskCtx.putImageData(mossMaskData, 0, 0, rect.minX, rect.minY, rw, rh);
      composeLayer(mossCompCtx, mossMaskCanvas, mossTexCanvas);
    }
    if (grimeChanged) {
      grimeMaskCtx.putImageData(grimeMaskData, 0, 0, rect.minX, rect.minY, rw, rh);
      composeLayer(grimeCompCtx, grimeMaskCanvas, grimeTexCanvas);
    }
    if (wetChanged) {
      wetMaskCtx.putImageData(wetMaskData, 0, 0, rect.minX, rect.minY, rw, rh);
      composeLayer(wetCompCtx, wetMaskCanvas, wetTintCanvas);
    }
  }

  // ----------------- 粒子与闪烁系统 -----------------

  function spawnSprayParticles(nx, ny, nozzleId, res) {
    if (reducedMotion) {
      if (res.newlyCleanedCells > 0 && sparkles.length < 10) {
        sparkles.push({ x: nx, y: ny, life: 0, maxLife: 0.45, size: 7 + Math.random() * 5 });
      }
      return;
    }

    const isTurbo = nozzleId === 'turbo';
    const baseCount = isTurbo ? 4 : 2;
    const hasMoss = res.removedMoss > 0.05;
    const hasGrime = res.removedGrime > 0.04;

    for (let i = 0; i < baseCount; i++) {
      if (particles.length >= MAX_PARTICLES) particles.shift();
      const angle = Math.random() * Math.PI * 2;
      const speed = (isTurbo ? 0.16 : 0.09) + Math.random() * (isTurbo ? 0.24 : 0.14);
      let kind = 'water';
      if (hasMoss && i % 2 === 0) kind = 'moss';
      else if (hasGrime && i === 1) kind = 'grime';

      particles.push({
        x: nx + (Math.random() - 0.5) * (isTurbo ? 0.03 : 0.09),
        y: ny + (Math.random() - 0.5) * (isTurbo ? 0.03 : 0.03),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.06,
        r: kind === 'water' ? 2.2 + Math.random() * 3.0 : 2.6 + Math.random() * 3.2,
        life: 0,
        maxLife: 0.26 + Math.random() * 0.24,
        kind
      });
    }

    if (res.newlyCleanedCells > 0 && sparkles.length < MAX_SPARKLES) {
      sparkles.push({
        x: nx + (Math.random() - 0.5) * 0.08,
        y: ny + (Math.random() - 0.5) * 0.08,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.2,
        size: 8 + Math.random() * 7
      });
    }
  }

  function spawnSunSparkles(count) {
    for (let i = 0; i < count; i++) {
      if (sparkles.length >= MAX_SPARKLES) break;
      sparkles.push({
        x: 0.08 + Math.random() * 0.84,
        y: 0.08 + Math.random() * 0.84,
        life: -Math.random() * 0.55,
        maxLife: 0.72 + Math.random() * 0.35,
        size: 10 + Math.random() * 10
      });
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 0.42 * dt;
      p.vx *= 0.96;
    }

    for (let i = sparkles.length - 1; i >= 0; i--) {
      const s = sparkles[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        sparkles.splice(i, 1);
      }
    }
  }

  // ----------------- HUD 与提示 -----------------

  function showToast(text, durationMs) {
    stageToast.textContent = text;
    stageToast.classList.add('is-visible');
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(function () {
      stageToast.classList.remove('is-visible');
    }, durationMs || 1800);
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function updateHud() {
    if (!session) return;
    const lv = session.level;
    levelIndexBadge.textContent = pad2(lv.index) + '/' + pad2(levels.length);
    levelNameEl.textContent = lv.name;
    levelRegionEl.textContent = lv.region;
    levelSubtitleEl.textContent = lv.subtitle;

    const pct = session.percent;
    cleanPercentEl.textContent = pct + '%';
    cleanProgressbar.setAttribute('aria-valuenow', String(pct));
    cleanBarFill.style.width = pct + '%';
    cleanPercentEl.classList.toggle('is-near', session.state === 'playing' && session.cleanliness >= session.highlightThreshold);
    cleanPercentEl.classList.toggle('is-done', session.state === 'completed');

    // 喷头状态
    const isWide = session.nozzle === 'wide';
    btnNozzleWide.classList.toggle('is-active', isWide);
    btnNozzleWide.setAttribute('aria-pressed', String(isWide));
    btnNozzleTurbo.classList.toggle('is-active', !isWide);
    btnNozzleTurbo.setAttribute('aria-pressed', String(!isWide));

    hintDot.classList.toggle('is-turbo', !isWide);
    if (session.state === 'completed') {
      nozzleTip.textContent = '阳光晒干焕然一新！点击“下一幅”或打开图鉴继续洗砖';
    } else if (isWide) {
      nozzleTip.textContent = '当前：宽扇水幕 — 扫面大，先冲净浮尘薄苔，遇厚苔黑垢切强力旋喷';
    } else {
      nozzleTip.textContent = '当前：强力旋喷 — 水柱聚焦旋转，专门击碎砖缝厚青苔与深色黑垢';
    }

    // 残斑高亮按钮状态
    const ready = session.canHighlight();
    btnHighlight.disabled = !ready;
    btnHighlight.classList.toggle('is-ready', ready);
    btnHighlight.classList.toggle('is-active', session.highlightActive);
    btnHighlight.setAttribute('aria-pressed', String(session.highlightActive));
    if (session.state === 'completed') {
      highlightSub.textContent = '已全净';
    } else if (!ready) {
      const target = Math.round(session.highlightThreshold * 100);
      highlightSub.textContent = target + '% 可用';
    } else {
      highlightSub.textContent = session.highlightActive ? '闪烁提示中' : '点我找残斑';
    }

    if (ready && !prevHighlightReady) {
      showToast('净度已达 88%，可点击“残斑高亮”定位死角', 2600);
    }
    prevHighlightReady = ready;

    // 静音与减弱动效
    const muted = audio.isMuted();
    btnMute.classList.toggle('is-muted', muted);
    btnMute.setAttribute('aria-pressed', String(muted));

    btnMotion.classList.toggle('is-active', reducedMotion);
    btnMotion.setAttribute('aria-pressed', String(reducedMotion));
    document.body.classList.toggle('reduced-motion', reducedMotion);

    // 完成收藏卡
    if (session.state === 'completed') {
      completeCard.hidden = false;
      completeTitle.textContent = lv.name;
      const doneCount = saveData.completed.length;
      const isLast = currentLevelIndex === levels.length - 1;
      completeStamp.textContent = '已洁净 · 收入图鉴';
      completeMeta.textContent = '洗净度 100% · 用时 ' + session.elapsedSeconds.toFixed(1) + ' 秒 · 已收集 ' + doneCount + '/' + levels.length;
      btnNext.textContent = isLast ? '回到第 01 幅' : '下一幅';
    } else {
      completeCard.hidden = true;
    }
  }

  function resetConfirmOff() {
    resetConfirmUntil = 0;
    btnReset.classList.remove('is-confirm');
    resetLabel.textContent = '重置';
    resetSub.textContent = '重新冲刷';
  }

  // ----------------- 关卡加载与切换 -----------------

  function loadLevel(index) {
    stopActiveSpray();
    resetConfirmOff();

    const safeIdx = ((index % levels.length) + levels.length) % levels.length;
    currentLevelIndex = safeIdx;
    const level = levels[safeIdx];
    const prevNozzle = session ? session.nozzle : 'wide';

    session = EngineMod.createSession(level, { nozzle: prevNozzle });
    ensureMaskSize(session.size);
    renderCleanTilesTo(cleanCanvas, level);
    generateDirtTextures(level);

    particles.length = 0;
    sparkles.length = 0;
    cachedHotspots = [];
    lastCompletedSaved = false;
    prevHighlightReady = false;
    masksDirtyAll = true;
    syncMasksFromSession(true);

    const updatedSave = EngineMod.normalizeSave(saveData, validIds);
    updatedSave.lastLevelId = level.id;
    persistSave(updatedSave);

    updateHud();
  }

  // ----------------- 主画布渲染 -----------------

  function drawSparkleStar(x, y, size, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#fff9d8';
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.quadraticCurveTo(0, 0, size, 0);
    ctx.quadraticCurveTo(0, 0, 0, size);
    ctx.quadraticCurveTo(0, 0, -size, 0);
    ctx.quadraticCurveTo(0, 0, 0, -size);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function renderFrame() {
    if (!session) return;

    // 1. 高清干净花砖底图
    ctx.drawImage(cleanCanvas, 0, 0, BOARD_PX, BOARD_PX);

    // 2. 湿润光泽层（让洗净处的花砖水润饱和）
    ctx.drawImage(wetCompCanvas, 0, 0, BOARD_PX, BOARD_PX);

    // 3. 三层污垢双线性遮罩合成：浮尘 -> 厚青苔 -> 砖缝黑垢
    ctx.drawImage(dustCompCanvas, 0, 0, BOARD_PX, BOARD_PX);
    ctx.drawImage(mossCompCanvas, 0, 0, BOARD_PX, BOARD_PX);
    ctx.drawImage(grimeCompCanvas, 0, 0, BOARD_PX, BOARD_PX);

    // 4. 残斑高亮闪烁层
    if (session.highlightActive && session.state === 'playing') {
      const pulse = reducedMotion ? 0.85 : (0.55 + 0.45 * Math.sin(animTime * 8.5));
      const size = session.size;
      const cellPx = BOARD_PX / size;

      // 逐格高亮残余污点
      for (let gy = 0; gy < size; gy++) {
        for (let gx = 0; gx < size; gx++) {
          const idx = gy * size + gx;
          const rem = session.dust[idx] * EngineMod.W_DUST
            + session.moss[idx] * EngineMod.W_MOSS
            + session.grime[idx] * EngineMod.W_GRIME;
          if (rem > 0.015) {
            ctx.fillStyle = 'rgba(255, 206, 56, ' + (0.28 + pulse * 0.42).toFixed(3) + ')';
            ctx.fillRect(gx * cellPx - 1, gy * cellPx - 1, cellPx + 2, cellPx + 2);
          }
        }
      }

      // 靶标圆环指示最大残斑中心
      if (animTime - lastHotspotRefresh > 0.18) {
        cachedHotspots = session.getHotspots(5);
        lastHotspotRefresh = animTime;
      }
      for (let i = 0; i < cachedHotspots.length; i++) {
        const hs = cachedHotspots[i];
        const hx = hs.x * BOARD_PX;
        const hy = hs.y * BOARD_PX;
        const r = 14 + pulse * 8;
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 240, 128, ' + (0.65 + pulse * 0.35).toFixed(3) + ')';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(hx, hy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(196, 118, 6, 0.9)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(hx, hy, r + 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 5. 自动干净收尾清水光浪
    if (session.state === 'finishing') {
      const waveDiag = session.finishProgress * 2.25;
      const bandPx = BOARD_PX * 0.14;
      const cx = (waveDiag * 0.5) * BOARD_PX;
      const cy = (waveDiag * 0.5) * BOARD_PX;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-Math.PI * 0.25);
      const grad = ctx.createLinearGradient(0, -bandPx, 0, bandPx);
      grad.addColorStop(0, 'rgba(215, 248, 255, 0)');
      grad.addColorStop(0.45, 'rgba(210, 246, 255, 0.62)');
      grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.90)');
      grad.addColorStop(1, 'rgba(215, 248, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(-BOARD_PX * 1.6, -bandPx, BOARD_PX * 3.2, bandPx * 2);
      ctx.restore();
    }

    // 6. 通关后阳光晒干扫光
    if (session.state === 'completed' && !reducedMotion) {
      const sweep = ((animTime * 0.36) % 1.8) - 0.4;
      const sx = sweep * BOARD_PX * 1.4;
      ctx.save();
      ctx.rotate(-0.35);
      const sGrad = ctx.createLinearGradient(sx - 90, 0, sx + 90, 0);
      sGrad.addColorStop(0, 'rgba(255, 248, 210, 0)');
      sGrad.addColorStop(0.5, 'rgba(255, 250, 224, 0.28)');
      sGrad.addColorStop(1, 'rgba(255, 248, 210, 0)');
      ctx.fillStyle = sGrad;
      ctx.fillRect(sx - 90, -BOARD_PX, 180, BOARD_PX * 3);
      ctx.restore();
    }

    // 7. 飞溅水沫与苔屑微粒
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      const px = p.x * BOARD_PX;
      const py = p.y * BOARD_PX;
      ctx.globalAlpha = alpha * (p.kind === 'water' ? 0.85 : 0.95);
      if (p.kind === 'water') {
        ctx.fillStyle = '#e8fbff';
      } else if (p.kind === 'moss') {
        ctx.fillStyle = '#4f7a2c';
      } else {
        ctx.fillStyle = '#2e2c26';
      }
      ctx.beginPath();
      ctx.arc(px, py, p.r * (0.6 + alpha * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 8. 砖面洗净“叮铃”十字星芒
    for (let i = 0; i < sparkles.length; i++) {
      const s = sparkles[i];
      if (s.life < 0) continue;
      const t = s.life / s.maxLife;
      const alpha = Math.sin(t * Math.PI);
      const size = s.size * (0.6 + alpha * 0.7);
      drawSparkleStar(s.x * BOARD_PX, s.y * BOARD_PX, size, alpha);
    }

    // 9. 喷头落地水幕与水枪光标
    if (session.state === 'playing' && (isSpraying || isHovering)) {
      const nozzle = session.getNozzle();
      const px = pointerNormX * BOARD_PX;
      const py = pointerNormY * BOARD_PX;
      ctx.save();
      ctx.translate(px, py);
      if (nozzle.id === 'wide') {
        ctx.rotate(session.lastSprayAngle);
        const rx = nozzle.radiusX * BOARD_PX;
        const ry = nozzle.radiusY * BOARD_PX;
        if (isSpraying) {
          const wGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
          wGrad.addColorStop(0, 'rgba(255,255,255,0.88)');
          wGrad.addColorStop(0.55, 'rgba(176,236,252,0.52)');
          wGrad.addColorStop(1, 'rgba(140,220,248,0)');
          ctx.fillStyle = wGrad;
          ctx.beginPath();
          ctx.ellipse(0, 0, rx * 1.08, ry * 1.15, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = isSpraying ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.72)';
        ctx.lineWidth = isSpraying ? 3 : 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const r = nozzle.radiusX * BOARD_PX;
        if (isSpraying) {
          const tGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 1.25);
          tGrad.addColorStop(0, 'rgba(255,255,255,0.95)');
          tGrad.addColorStop(0.5, 'rgba(195,248,236,0.58)');
          tGrad.addColorStop(1, 'rgba(140,225,212,0)');
          ctx.fillStyle = tGrad;
          ctx.beginPath();
          ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.rotate(turboSpinAngle);
        ctx.strokeStyle = isSpraying ? '#ffffff' : 'rgba(255,255,255,0.78)';
        ctx.lineWidth = isSpraying ? 3.2 : 2.2;
        ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.42, 0, Math.PI * 1.3);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 10. 高压微震反馈（减弱动效时关闭）
    if (!reducedMotion && shakeAmp > 0.15) {
      const sx = (Math.random() - 0.5) * shakeAmp;
      const sy = (Math.random() - 0.5) * shakeAmp;
      boardFrame.style.transform = 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px)';
    } else if (boardFrame.style.transform) {
      boardFrame.style.transform = '';
    }
  }

  // ----------------- 动画主循环 -----------------

  function loop(ts) {
    if (!lastFrameTs) lastFrameTs = ts;
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastFrameTs) / 1000));
    lastFrameTs = ts;
    animTime += dt;
    turboSpinAngle += dt * (isSpraying ? 15 : 3.2);
    shakeAmp *= 0.82;

    if (session) {
      // 按住不动时也持续出水冲刷当前位置（解压定点冲厚苔！）
      if (isSpraying && session.state === 'playing') {
        const res = session.spraySegment(pointerNormX, pointerNormY, pointerNormX, pointerNormY, dt);
        if (res.removedTotal > 0) {
          spawnSprayParticles(pointerNormX, pointerNormY, session.nozzle, res);
          audio.updateSpray(session.nozzle, 0.92, res.removedMoss > 0.04 || res.removedGrime > 0.04);
          if (session.nozzle === 'turbo' && !reducedMotion && (res.removedMoss > 0.02 || res.removedGrime > 0.02)) {
            shakeAmp = Math.min(2.6, shakeAmp + 1.0);
          }
          if (res.newlyCleanedCells > 0) {
            audio.playSparkle(session.cleanliness);
          }
        } else {
          audio.updateSpray(session.nozzle, 0.65, false);
        }
        if (res.triggeredFinish) {
          onTriggeredFinish();
        }
      }

      const tickRes = session.tick(dt, reducedMotion);
      syncMasksFromSession(false);

      if (tickRes.finishedNow && !lastCompletedSaved) {
        lastCompletedSaved = true;
        spawnSunSparkles(reducedMotion ? 8 : 18);
        audio.playCompleteChord();
        const nextSave = EngineMod.markLevelCompleted(saveData, session.levelId, session.elapsedSeconds, validIds);
        persistSave(nextSave);
        showToast('花砖焕然一新！已收藏进图鉴', 2400);
      }

      updateParticles(dt);
      updateHud();
      renderFrame();
    }

    window.requestAnimationFrame(loop);
  }

  function onTriggeredFinish() {
    stopActiveSpray();
    audio.playFinishSweep();
    showToast('哗——自动冲净最后水痕！', 1400);
  }

  // ----------------- 指针触控与安全事件 -----------------

  function clientToNorm(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0.5, y: 0.5 };
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height))
    };
  }

  function stopActiveSpray() {
    if (activePointerId !== null && typeof canvas.releasePointerCapture === 'function') {
      try {
        canvas.releasePointerCapture(activePointerId);
      } catch (_err) {}
    }
    activePointerId = null;
    isSpraying = false;
    shakeAmp = 0;
    audio.stopSpray();
  }

  canvas.addEventListener('pointerdown', function (e) {
    if (!session || galleryModal.hidden === false) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    audio.unlock();
    resetConfirmOff();

    if (session.state !== 'playing') return;

    activePointerId = e.pointerId;
    if (typeof canvas.setPointerCapture === 'function') {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (_err) {}
    }
    const pos = clientToNorm(e.clientX, e.clientY);
    pointerNormX = pos.x;
    pointerNormY = pos.y;
    lastNormX = pos.x;
    lastNormY = pos.y;
    isSpraying = true;
    isHovering = true;

    audio.startSpray(session.nozzle);
    const res = session.spraySegment(pos.x, pos.y, pos.x, pos.y, 0.024);
    if (res.removedTotal > 0) {
      spawnSprayParticles(pos.x, pos.y, session.nozzle, res);
      if (res.newlyCleanedCells > 0) audio.playSparkle(session.cleanliness);
    }
    if (res.triggeredFinish) {
      onTriggeredFinish();
    }
  });

  canvas.addEventListener('pointermove', function (e) {
    const pos = clientToNorm(e.clientX, e.clientY);
    isHovering = true;
    if (!isSpraying || e.pointerId !== activePointerId || !session || session.state !== 'playing') {
      pointerNormX = pos.x;
      pointerNormY = pos.y;
      return;
    }
    e.preventDefault();
    const res = session.spraySegment(lastNormX, lastNormY, pos.x, pos.y, 0.022);
    lastNormX = pos.x;
    lastNormY = pos.y;
    pointerNormX = pos.x;
    pointerNormY = pos.y;

    if (res.removedTotal > 0) {
      spawnSprayParticles(pos.x, pos.y, session.nozzle, res);
      audio.updateSpray(session.nozzle, 1.0, res.removedMoss > 0.05 || res.removedGrime > 0.05);
      if (session.nozzle === 'turbo' && !reducedMotion && (res.removedMoss > 0.03 || res.removedGrime > 0.03)) {
        shakeAmp = Math.min(2.8, shakeAmp + 1.2);
      }
      if (res.newlyCleanedCells > 0) {
        audio.playSparkle(session.cleanliness);
      }
    }
    if (res.triggeredFinish) {
      onTriggeredFinish();
    }
  });

  canvas.addEventListener('pointerup', function (e) {
    if (e.pointerId === activePointerId) {
      stopActiveSpray();
    }
  });

  canvas.addEventListener('pointercancel', function (e) {
    if (e.pointerId === activePointerId || activePointerId !== null) {
      stopActiveSpray();
    }
  });

  canvas.addEventListener('pointerleave', function (e) {
    if (e.pointerType === 'mouse' && !isSpraying) {
      isHovering = false;
    }
  });

  // 防止长按右键/上下文菜单打断冲刷
  canvas.addEventListener('contextmenu', function (e) {
    e.preventDefault();
  });

  // 切后台、失焦安全停水并挂起音频循环
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      stopActiveSpray();
      audio.suspend();
    }
  });

  window.addEventListener('blur', function () {
    stopActiveSpray();
    audio.suspend();
  });

  // 系统“减弱动效”动态变更响应
  if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
    reducedMotionQuery.addEventListener('change', function (e) {
      if (saveData.reducedMotion === null) {
        reducedMotion = Boolean(e.matches);
        updateHud();
      }
    });
  }

  // ----------------- 按钮交互与图鉴弹窗 -----------------

  function selectNozzle(nozzleId) {
    audio.unlock();
    audio.playClick();
    resetConfirmOff();
    if (!session) return;
    session.setNozzle(nozzleId);
    if (isSpraying) {
      audio.updateSpray(nozzleId, 0.9, false);
    }
    showToast(nozzleId === 'wide' ? '已切至：宽扇水幕' : '已切至：强力旋喷', 1100);
    updateHud();
  }

  btnNozzleWide.addEventListener('click', function () {
    selectNozzle('wide');
  });

  btnNozzleTurbo.addEventListener('click', function () {
    selectNozzle('turbo');
  });

  btnHighlight.addEventListener('click', function () {
    audio.unlock();
    audio.playClick();
    resetConfirmOff();
    if (!session) return;
    if (!session.canHighlight()) {
      showToast('净度达到 88% 后即可开启残斑高亮', 1600);
      return;
    }
    const active = session.toggleHighlight();
    if (active) {
      cachedHotspots = session.getHotspots(5);
      lastHotspotRefresh = animTime;
      showToast('已高亮剩余残斑，换强力旋喷精准清理', 1800);
    } else {
      showToast('已关闭残斑高亮', 1100);
    }
    updateHud();
  });

  btnReset.addEventListener('click', function () {
    audio.unlock();
    audio.playClick();
    const now = Date.now();
    if (now > resetConfirmUntil) {
      resetConfirmUntil = now + 2600;
      btnReset.classList.add('is-confirm');
      resetLabel.textContent = '再点确认';
      resetSub.textContent = '清空进度';
      showToast('再点一次“重置”即可重新冲刷本关', 1900);
      setTimeout(function () {
        if (Date.now() >= resetConfirmUntil) {
          resetConfirmOff();
        }
      }, 2650);
      return;
    }
    loadLevel(currentLevelIndex);
    showToast('已铺回原始青苔，开始重新冲刷', 1400);
  });

  btnMute.addEventListener('click', function () {
    audio.unlock();
    const nextMuted = !audio.isMuted();
    audio.setMuted(nextMuted);
    if (!nextMuted) audio.playClick();
    const nextSave = EngineMod.normalizeSave(saveData, validIds);
    nextSave.muted = nextMuted;
    persistSave(nextSave);
    showToast(nextMuted ? '已静音' : '已开启拟真水声', 1100);
    updateHud();
  });

  btnMotion.addEventListener('click', function () {
    audio.unlock();
    audio.playClick();
    reducedMotion = !reducedMotion;
    const nextSave = EngineMod.normalizeSave(saveData, validIds);
    nextSave.reducedMotion = reducedMotion;
    persistSave(nextSave);
    showToast(reducedMotion ? '已开启减弱动效' : '已恢复完整水花动效', 1300);
    updateHud();
  });

  btnReplay.addEventListener('click', function () {
    audio.unlock();
    audio.playClick();
    loadLevel(currentLevelIndex);
  });

  btnNext.addEventListener('click', function () {
    audio.unlock();
    audio.playClick();
    loadLevel((currentLevelIndex + 1) % levels.length);
  });

  function renderGallery() {
    galleryProgress.textContent = '已洁净收藏 ' + saveData.completed.length + ' / ' + levels.length + ' 幅';
    galleryGrid.innerHTML = '';

    for (let i = 0; i < levels.length; i++) {
      const lv = levels[i];
      const isDone = saveData.completed.indexOf(lv.id) !== -1;
      const isCurrent = i === currentLevelIndex;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'tile-card' + (isDone ? ' is-completed' : '') + (isCurrent ? ' is-current' : '');
      card.setAttribute('aria-label', '选择第 ' + lv.index + ' 幅：' + lv.name + (isDone ? '（已洁净）' : ''));

      const thumbWrap = document.createElement('div');
      thumbWrap.className = 'tile-thumb-wrap';

      if (!thumbCache[lv.id]) {
        const tc = createOffscreen(144, 144);
        renderCleanTilesTo(tc, lv);
        thumbCache[lv.id] = tc;
      }
      const viewCanvas = createOffscreen(144, 144);
      viewCanvas.getContext('2d').drawImage(thumbCache[lv.id], 0, 0);
      thumbWrap.appendChild(viewCanvas);

      const mossVeil = document.createElement('div');
      mossVeil.className = 'tile-thumb-moss';
      thumbWrap.appendChild(mossVeil);

      if (isDone) {
        const tag = document.createElement('span');
        tag.className = 'tile-done-tag';
        tag.textContent = '已洁净';
        thumbWrap.appendChild(tag);
      }

      const nameEl = document.createElement('span');
      nameEl.className = 'tile-card-name';
      nameEl.textContent = pad2(lv.index) + ' ' + lv.name;

      const metaEl = document.createElement('span');
      metaEl.className = 'tile-card-meta';
      const best = saveData.bestTimes[lv.id];
      metaEl.textContent = isDone && best !== undefined ? (lv.region + ' · ' + best + 's') : lv.region;

      card.appendChild(thumbWrap);
      card.appendChild(nameEl);
      card.appendChild(metaEl);

      card.addEventListener('click', (function (targetIdx) {
        return function () {
          audio.unlock();
          audio.playClick();
          closeGallery();
          loadLevel(targetIdx);
        };
      })(i));

      galleryGrid.appendChild(card);
    }
  }

  function openGallery() {
    stopActiveSpray();
    audio.unlock();
    audio.playClick();
    renderGallery();
    galleryModal.hidden = false;
  }

  function closeGallery() {
    galleryModal.hidden = true;
  }

  btnGallery.addEventListener('click', openGallery);
  btnOpenGalleryWin.addEventListener('click', openGallery);
  btnCloseGallery.addEventListener('click', function () {
    audio.playClick();
    closeGallery();
  });

  galleryModal.addEventListener('click', function (e) {
    if (e.target === galleryModal) {
      closeGallery();
    }
  });

  // 键盘辅助（桌面端快捷切换喷头、高亮与关闭图鉴）
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !galleryModal.hidden) {
      closeGallery();
    } else if (e.key === '1') {
      selectNozzle('wide');
    } else if (e.key === '2') {
      selectNozzle('turbo');
    } else if (e.key === 'h' || e.key === 'H') {
      if (session && session.canHighlight()) btnHighlight.click();
    }
  });

  // 启动游戏
  loadLevel(currentLevelIndex);
  window.requestAnimationFrame(loop);
})();
