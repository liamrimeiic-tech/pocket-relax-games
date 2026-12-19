(function () {
  'use strict';

  // 防止重复挂载返回悬浮钮。
  if (document.getElementById('pocket-back-pill')) return;

  const STORAGE_KEY = 'pocket-back-pill-pos-v1';
  const pill = document.createElement('button');
  pill.id = 'pocket-back-pill';
  pill.type = 'button';
  pill.textContent = '← 合集';
  pill.setAttribute('aria-label', '返回掌心解压小游戏合集');

  // 使用独立内联样式，避免受各款游戏自身 CSS 规则干扰。
  Object.assign(pill.style, {
    position: 'fixed',
    right: '14px',
    bottom: 'calc(env(safe-area-inset-bottom, 0px) + 14px)',
    zIndex: '2147483640',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: '38px',
    padding: '0 14px',
    borderRadius: '999px',
    border: '1px solid rgba(255, 255, 255, 0.24)',
    background: 'rgba(21, 22, 28, 0.72)',
    color: '#f5f6fa',
    fontSize: '13px',
    fontWeight: '600',
    lineHeight: '1',
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif',
    letterSpacing: '0.02em',
    boxShadow: '0 6px 20px rgba(0, 0, 0, 0.28)',
    backdropFilter: 'blur(10px)',
    webkitBackdropFilter: 'blur(10px)',
    cursor: 'pointer',
    touchAction: 'none',
    userSelect: 'none',
    webkitUserSelect: 'none',
    webkitTapHighlightColor: 'transparent',
    transition: 'opacity 180ms ease, transform 120ms ease',
    opacity: '0.88'
  });

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), Math.max(min, max));
  }

  function applyPosition(left, top) {
    const rect = pill.getBoundingClientRect();
    const width = rect.width || 80;
    const height = rect.height || 38;
    const maxLeft = window.innerWidth - width - 8;
    const maxTop = window.innerHeight - height - 8;
    const safeLeft = clamp(left, 8, maxLeft);
    const safeTop = clamp(top, 8, maxTop);
    pill.style.left = safeLeft + 'px';
    pill.style.top = safeTop + 'px';
    pill.style.right = 'auto';
    pill.style.bottom = 'auto';
    return { left: safeLeft, top: safeTop };
  }

  function restorePosition() {
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
      if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
        applyPosition(saved.x, saved.y);
      }
    } catch {
      // 忽略本地存储读取异常。
    }
  }

  let dragState = null;
  let moved = false;

  pill.addEventListener('pointerdown', function (event) {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const rect = pill.getBoundingClientRect();
    dragState = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originLeft: rect.left,
      originTop: rect.top
    };
    moved = false;
    pill.style.opacity = '1';
    pill.style.transform = 'scale(0.96)';
    try {
      pill.setPointerCapture(event.pointerId);
    } catch {
      // 部分旧浏览器不支持指针捕获。
    }
  });

  pill.addEventListener('pointermove', function (event) {
    if (!dragState || event.pointerId !== dragState.id) return;
    const dx = event.clientX - dragState.startX;
    const dy = event.clientY - dragState.startY;
    if (!moved && Math.hypot(dx, dy) > 6) moved = true;
    if (moved) {
      applyPosition(dragState.originLeft + dx, dragState.originTop + dy);
    }
  });

  function finishDrag(event) {
    if (!dragState || event.pointerId !== dragState.id) return;
    pill.style.opacity = '0.88';
    pill.style.transform = 'scale(1)';
    if (moved) {
      const rect = pill.getBoundingClientRect();
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ x: Math.round(rect.left), y: Math.round(rect.top) }));
      } catch {
        // 忽略本地存储写入异常。
      }
    } else {
      window.location.href = '../../index.html';
    }
    dragState = null;
  }

  pill.addEventListener('pointerup', finishDrag);
  pill.addEventListener('pointercancel', function () {
    dragState = null;
    moved = false;
    pill.style.opacity = '0.88';
    pill.style.transform = 'scale(1)';
  });

  window.addEventListener('resize', function () {
    if (pill.style.left && pill.style.left !== 'auto') {
      const rect = pill.getBoundingClientRect();
      applyPosition(rect.left, rect.top);
    }
  });

  function mount() {
    document.body.appendChild(pill);
    restorePosition();
  }

  if (document.body) {
    mount();
  } else {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
  }
}());
