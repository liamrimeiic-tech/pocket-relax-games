(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KineticSandLevels = factory();
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const width = 88;
  const height = 58;
  const molds = {
    brick: { name: '方砖模具' },
    round: { name: '圆柱模具' },
    hex: { name: '六角模具' },
    arch: { name: '拱顶模具' },
    gem: { name: '宝石模具' }
  };
  const gems = [
    { name: '海盐晶核', color: '#46c6eb', light: '#e9fbff' },
    { name: '莓果晶核', color: '#ee769d', light: '#fff2f7' },
    { name: '蜂蜜晶核', color: '#f1bb44', light: '#fff9d9' },
    { name: '紫藤晶核', color: '#a78bec', light: '#f7edff' }
  ];

  const blue = ['晴空蓝', '#81d9f4'];
  const mint = ['海盐薄荷', '#82dec4'];
  const lemon = ['柠檬黄', '#ffdf77'];
  const pink = ['莓果粉', '#f78da9'];
  const lilac = ['紫藤紫', '#b69af1'];
  const cream = ['奶油白', '#f6eacb'];
  const coral = ['蜜桃橘', '#ffae79'];
  const jade = ['翡翠绿', '#64c9a7'];
  const violet = ['暮光紫', '#8579d8'];
  const ruby = ['覆盆子红', '#ee7286'];
  const lagoon = ['泻湖蓝', '#63b8e3'];
  const melon = ['蜜瓜绿', '#c6e88c'];
  const foam = ['浪花白', '#e4f5ee'];

  // 层序从顶到底。晶核坐标使用沙块正面的整数网格。
  const recipes = [
    ['午后彩虹', 'brick', [blue, mint, lemon, pink, lilac], [[32, 18], [57, 39]]],
    ['落日熔岩夹层', 'brick', [lemon, coral, ruby, violet], [[43, 30]]],
    ['薄荷草莓千层块', 'brick', [mint, pink, cream, mint, ruby], [[27, 20], [59, 39]]],
    ['极光三色圆柱', 'round', [mint, blue, violet], [[37, 14], [52, 39]]],
    ['星空六角砖', 'hex', [violet, lagoon, lilac, blue], [[37, 15], [61, 29], [34, 43]]],
    ['柠檬雪顶', 'arch', [cream, lemon, coral], [[47, 22], [28, 42]]],
    ['蜜桃汽水', 'round', [cream, coral, pink, lilac], [[31, 17], [55, 35], [41, 45]]],
    ['翡翠折光', 'gem', [blue, mint, jade, lagoon], [[44, 18], [27, 32], [56, 40]]],
    ['春日莓田', 'hex', [pink, cream, melon, jade, mint], [[42, 12], [24, 29], [52, 45]]],
    ['碧海微光', 'arch', [foam, blue, lagoon, violet], [[44, 15], [31, 32], [60, 44]]],
    ['紫藤苏打', 'round', [lilac, pink, blue, mint], [[53, 16], [30, 35], [51, 45]]],
    ['贝壳糖霜', 'brick', [cream, pink, coral, cream, blue], [[23, 14], [61, 22], [39, 36], [65, 44]]],
    ['晨雾花窗', 'arch', [lilac, blue, cream, lemon, coral], [[43, 14], [25, 33], [58, 36]]],
    ['热带果冻', 'gem', [melon, lemon, coral, ruby], [[44, 16], [24, 28], [63, 33], [42, 44]]],
    ['深海荧石', 'hex', [blue, jade, lagoon, violet], [[54, 14], [27, 25], [62, 36], [39, 45]]],
    ['樱吹雪', 'round', [cream, pink, ruby, lilac, cream], [[49, 12], [26, 27], [60, 31], [38, 44]]],
    ['山谷薄荷', 'arch', [melon, mint, jade, lagoon, violet], [[43, 15], [30, 26], [63, 39], [30, 45]]],
    ['蜜蜡棱镜', 'gem', [cream, lemon, coral, ruby, lilac], [[43, 14], [23, 29], [61, 31], [45, 43]]],
    ['云端晚霞', 'hex', [blue, cream, lemon, pink, violet], [[39, 12], [20, 27], [65, 30], [44, 45]]],
    ['幻彩宝藏', 'gem', [lilac, blue, mint, lemon, coral, pink], [[48, 13], [23, 27], [63, 30], [42, 45]]]
  ];

  function outline(shape, y) {
    if (y < 0 || y >= height) return null;
    const depth = Math.min(y, height - 1 - y);
    switch (shape) {
      case 'brick': return [Math.max(0, 3 - depth), width - 1 - Math.max(0, 3 - depth)];
      case 'round': {
        const inset = Math.max(0, Math.ceil(11 - Math.sqrt(22 * depth)));
        return [inset, width - 1 - inset];
      }
      case 'hex': {
        const inset = Math.max(0, Math.round(18 - depth * 1.15));
        return [inset, width - 1 - inset];
      }
      case 'arch': {
        const rise = Math.min(y + 1, 29) / 29;
        const inset = Math.ceil(41 * (1 - Math.sqrt(1 - (1 - rise) ** 2)));
        return [inset + 1, width - 2 - inset];
      }
      case 'gem': {
        const inset = depth < 17 ? 24 - Math.round(depth * 1.36) : 1;
        return [inset, width - 1 - inset];
      }
      default: return null;
    }
  }

  const levels = recipes.map(([name, mold, sands, points], index) => ({
    id: 'ksand-' + String(index + 1).padStart(2, '0'),
    name,
    mold,
    layers: sands.map(([sand, color], layer) => ({
      sand, color,
      start: Math.floor(layer * height / sands.length),
      end: Math.floor((layer + 1) * height / sands.length)
    })),
    crystals: points.map(([x, y], gem) => ({ x, y, ...gems[(gem + index) % gems.length] }))
  }));

  return { width, height, molds, levels, outline };
});
