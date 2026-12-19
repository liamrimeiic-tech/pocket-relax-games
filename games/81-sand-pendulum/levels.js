(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SandPendulumLevels = factory();
  }
}(typeof window === 'object' ? window : globalThis, function () {
  'use strict';

  // 相位以弧度计，决定推荐起摆点和悬索松手时的回弹方向。
  const charts = [
    ['椭圆单环', '月相', 1, 1, 0.59, 0.62, 0.05, 1.18, 2.7, false, 1, 'quartz'],
    ['四叶谐振结', '织纹', 2, 3, 0.61, 0.60, 0.15, 0.82, 2.8, false, 1, 'gold'],
    ['双纽丝线', '织纹', 1, 2, 0.65, 0.53, 0.18, 0.96, 2.5, false, 1, 'indigo'],
    ['玫瑰螺线', '花木', 1, 1, 0.63, 0.65, 0.11, 1.38, 2.7, true, 3, 'rouge'],
    ['松果星芒', '花木', 3, 5, 0.59, 0.65, -0.12, 0.75, 2.9, false, 1, 'gold'],
    ['蜂巢交叉环', '织纹', 3, 4, 0.59, 0.60, 0.20, 1.08, 3.1, false, 1, 'quartz'],
    ['鹤羽双翎', '花木', 2, 5, 0.56, 0.66, -0.20, 0.62, 2.5, false, 1, 'quartz'],
    ['蟾宫桂影', '月相', 4, 5, 0.60, 0.63, 0.28, 1.05, 2.8, false, 1, 'indigo'],
    ['流云回廊', '织纹', 3, 7, 0.64, 0.56, -0.15, 1.25, 2.5, false, 1, 'quartz'],
    ['金蕊重瓣', '花木', 2, 3, 0.64, 0.61, 0.12, 0.88, 2.8, true, 2, 'gold'],
    ['珊瑚折枝', '花木', 4, 7, 0.57, 0.63, 0.31, 0.61, 2.6, false, 1, 'rouge'],
    ['天琴弦影', '星轨', 5, 6, 0.64, 0.58, -0.18, 0.80, 2.8, false, 1, 'gold'],
    ['海棠连璧', '花木', 2, 5, 0.62, 0.61, 0.27, 1.17, 2.8, true, 2, 'rouge'],
    ['玉璇交轮', '星轨', 3, 8, 0.64, 0.56, 0.11, 0.83, 2.6, false, 1, 'indigo'],
    ['银河叠渡', '星轨', 5, 8, 0.59, 0.64, -0.22, 1.11, 2.5, false, 1, 'quartz'],
    ['参商织梭', '星轨', 5, 7, 0.63, 0.57, 0.23, 0.72, 2.7, false, 1, 'gold'],
    ['潮汐双旋', '月相', 1, 2, 0.62, 0.63, 0.14, 1.22, 2.6, true, 3, 'indigo'],
    ['北斗回环', '星轨', 6, 7, 0.60, 0.62, -0.15, 0.92, 2.6, false, 1, 'gold'],
    ['赤道星网', '星轨', 7, 8, 0.62, 0.60, 0.19, 1.32, 2.5, false, 1, 'rouge'],
    ['周天合璧', '星轨', 4, 5, 0.63, 0.62, -0.21, 1.06, 2.5, true, 2, 'quartz']
  ];

  const levels = charts.map((chart, index) => {
    const [name, family, x, y, amplitudeX, amplitudeY, phaseX, phaseY,
      aperture, damping, turns, color] = chart;
    return {
      id: 'pendul-' + String(index + 1).padStart(2, '0'),
      name, family, ratio: [x, y], fork: Math.round(1000 * x / y) / 10,
      amplitudeX, amplitudeY, phaseX, phaseY, aperture, damping, turns, color
    };
  });

  const free = {
    id: 'free', name: '自由沙盘', family: '自由调谐', ratio: [2, 3], fork: 66.7,
    amplitudeX: 0.60, amplitudeY: 0.62, phaseX: 0.15, phaseY: 1.00,
    aperture: 2.8, damping: false, turns: 1, color: 'gold'
  };

  return { levels, free };
}));
