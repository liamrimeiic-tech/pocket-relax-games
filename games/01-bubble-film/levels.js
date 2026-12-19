(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FilmLevels = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const width = 520;
  const height = 300;
  const corner = 27;
  const tools = Object.freeze({
    blade: { name: '软胶刮板', short: '大面积推赶', detail: '按住刮板，往最近的膜边推。', span: 57, reach: 23 },
    fine: { name: '精准挤泡', short: '边角细小气泡', detail: '用窄刃推走边角的小气泡，或停在气泡旁向膜边压导。', span: 24, reach: 26 },
    heat: { name: '热风抚平', short: '长按抚平微泡', detail: '罩住细小气泡并停留片刻。较大的气泡请先推向膜边。',
      span: 38, reach: 38, maxRadius: 10, warmup: 0.16, threshold: 0.76 }
  });

  // 颜色依次用于底色、深色、主色、辅色和反光。每件作品使用独立气泡配方。
  const recipes = [
    ['暮光玻璃', '手机钢化膜', 'silk', ['#10112e', '#2b2464', '#8759db', '#eb8a79', '#ffd6a0'], 10, 38],
    ['雨过雕窗', '复古木窗花', 'lattice', ['#182823', '#28483a', '#508369', '#aa8256', '#ebd29f'], 12, 74],
    ['流金折影', '金箔屏风', 'fold', ['#311e20', '#52312a', '#96603a', '#d3a555', '#fff0aa'], 13, 85],
    ['午夜三十三转', '黑胶唱片封套', 'vinyl', ['#171821', '#2a263d', '#534d77', '#c9534a', '#f4ae70'], 12, 109],
    ['夏末来信', '旅行明信片', 'land', ['#172f3d', '#325d65', '#6eaa9f', '#efa986', '#ffe0b1'], 12, 185],
    ['蓝调取景', '相机取景屏', 'view', ['#101c2b', '#20304c', '#3a708e', '#62b1b0', '#d8e5c7'], 14, 124],
    ['青釉浮花', '彩绘瓷釉', 'bloom', ['#162927', '#284d49', '#41817c', '#88beac', '#ece3b8'], 15, 265],
    ['石榴红信笺', '漆面信纸', 'fold', ['#341524', '#592139', '#913052', '#dd775e', '#ffc797'], 14, 323],
    ['月下贝母', '螺钿小盒', 'silk', ['#191d38', '#2e4662', '#8280b3', '#74b9ae', '#e7cfec'], 15, 419],
    ['白露花砖', '复古花砖', 'lattice', ['#182d43', '#315370', '#598ea4', '#a3c3b6', '#f0e6bf'], 16, 132],
    ['苔径与雾', '植物标本卡', 'bloom', ['#1d2921', '#384e2d', '#63814c', '#abaf68', '#e2d8a5'], 16, 272],
    ['莓色黄昏', '随身听面板', 'vinyl', ['#2e1529', '#502440', '#82477c', '#c85b89', '#f5b0a9'], 16, 100],
    ['银砂天台', '星空摄影卡', 'view', ['#141d33', '#293c61', '#666ba2', '#959bc7', '#e2dcec'], 17, 845],
    ['潮水来之前', '海边纪念卡', 'land', ['#122e3b', '#225263', '#4b95a4', '#87c8bb', '#e6ddba'], 18, 605],
    ['琥珀时刻', '树脂托盘', 'silk', ['#361b22', '#62312a', '#aa613a', '#df8a4d', '#ffe1a4'], 17, 394],
    ['织过一阵风', '提花布纹板', 'lattice', ['#2b223b', '#514667', '#726997', '#b58d9b', '#efcbaa'], 19, 885],
    ['暖阳旧地图', '折页地图', 'fold', ['#402a29', '#775348', '#c28b61', '#e1b47d', '#f4d6a5'], 18, 802],
    ['清晨栀子', '花卉玻璃片', 'bloom', ['#1c322c', '#3d6556', '#78977c', '#c0c89b', '#f8efcb'], 20, 923],
    ['群青山脊', '山景书封', 'land', ['#171e41', '#313f78', '#5b75ad', '#a198bd', '#f4c2a1'], 19, 724],
    ['极光入匣', '渐变玻璃盒', 'silk', ['#17263a', '#2b4364', '#4d9b98', '#9a7bc5', '#e0dcaa'], 21, 652]
  ];

  function random(seed) {
    return function () {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function makeBubbles(count, seed, index) {
    if (index === 0) return [
      [85, 91, 16], [168, 67, 9], [240, 122, 22], [374, 59, 12], [410, 103, 19],
      [118, 206, 19], [308, 213, 14], [346, 227, 8], [448, 224, 11], [485, 169, 6]
    ].map(([x, y, r]) => ({ x, y, r }));

    const next = random(seed);
    const bubbles = [];
    while (bubbles.length < count) {
      const r = bubbles.length % 5 === 4 ? 5 + next() * 3 : 8 + next() * 14;
      const x = r + 11 + next() * (width - 2 * r - 22);
      const y = r + 11 + next() * (height - 2 * r - 22);
      if (bubbles.every(other => Math.hypot(x - other.x, y - other.y) > r + other.r + 9)) {
        bubbles.push({ x: Math.round(x), y: Math.round(y), r: Math.round(r) });
      }
    }
    return bubbles;
  }

  const levels = recipes.map(([title, material, pattern, palette, count, seed], index) => ({
    id: index + 1, title, material, pattern, palette, seed, width, height,
    bubbles: makeBubbles(count, seed, index)
  }));

  function daily(date = new Date()) {
    const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
    return levels[(day % levels.length + levels.length) % levels.length];
  }

  return { width, height, corner, levels, tools, daily, random };
});
