(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.OrigamiStarLevels = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * 治愈系彩纸色板（全部使用柔和手账纸感配色）
   * - hex: 彩纸主色
   * - lightHex: 鼓面高光与反面浅纸色
   * - shadeHex: 折痕与背光面暗色
   * - strokeHex: 细柔描边色，保证浅色纸条在奶油棉纸背景上清晰可辨
   */
  var PALETTE_LIST = [
    { id: 'sakura', name: '樱花粉', hex: '#f4a7b9', lightHex: '#fdd5df', shadeHex: '#d97a92', strokeHex: '#b95c74' },
    { id: 'peach-mist', name: '浅桃雾', hex: '#f8c4a6', lightHex: '#fde1d0', shadeHex: '#d99a78', strokeHex: '#b97b5b' },
    { id: 'moon-white', name: '月光白', hex: '#f7f3ea', lightHex: '#ffffff', shadeHex: '#dfd7c6', strokeHex: '#b7ae9c' },
    { id: 'lemon', name: '柠黄', hex: '#f6df74', lightHex: '#fdf1b5', shadeHex: '#d4b845', strokeHex: '#a98e27' },
    { id: 'soda-blue', name: '汽水蓝', hex: '#9ed7ee', lightHex: '#ccecf9', shadeHex: '#6eb2cd', strokeHex: '#4f8da7' },
    { id: 'snow-white', name: '雪融白', hex: '#eef4f7', lightHex: '#ffffff', shadeHex: '#cedae1', strokeHex: '#9fb0ba' },
    { id: 'peach-orange', name: '蜜桃橘', hex: '#f5a582', lightHex: '#fccdb8', shadeHex: '#d57d59', strokeHex: '#b05d3c' },
    { id: 'sunset-pink', name: '霞光粉', hex: '#f295a2', lightHex: '#fac7cf', shadeHex: '#cd6c7b', strokeHex: '#a64d5b' },
    { id: 'cream-yellow', name: '奶霜黄', hex: '#fae5a2', lightHex: '#fef3d0', shadeHex: '#dbc06e', strokeHex: '#b59a4a' },
    { id: 'mint', name: '薄荷绿', hex: '#9ed8be', lightHex: '#cbeee0', shadeHex: '#6eb295', strokeHex: '#4d8d72' },
    { id: 'moss', name: '苔原绿', hex: '#86b896', lightHex: '#b7d9c2', shadeHex: '#5e926f', strokeHex: '#436f52' },
    { id: 'fog-white', name: '晨雾白', hex: '#eef2eb', lightHex: '#fafcf8', shadeHex: '#ced6c8', strokeHex: '#a1ad99' },
    { id: 'lavender', name: '浅薰紫', hex: '#cbb6e6', lightHex: '#e6dbf6', shadeHex: '#9f85c4', strokeHex: '#7d64a1' },
    { id: 'sky-blue', name: '晴空蓝', hex: '#8ec4ea', lightHex: '#c2e0f6', shadeHex: '#629cc7', strokeHex: '#457aa1' },
    { id: 'sea-salt', name: '海盐白', hex: '#e8f1f2', lightHex: '#fafefe', shadeHex: '#c4d5d8', strokeHex: '#94aab0' },
    { id: 'raspberry', name: '覆盆粉', hex: '#e67e9a', lightHex: '#f5b7c8', shadeHex: '#be5572', strokeHex: '#953953' },
    { id: 'cheese-white', name: '乳酪白', hex: '#f9f0dc', lightHex: '#fffaf0', shadeHex: '#dfd1b3', strokeHex: '#b5a687' },
    { id: 'caramel', name: '焦糖茶', hex: '#d39d72', lightHex: '#e9c8ad', shadeHex: '#ab744b', strokeHex: '#845431' },
    { id: 'honey', name: '蜂蜜金', hex: '#eec164', lightHex: '#f7dfa9', shadeHex: '#c79737', strokeHex: '#9e721d' },
    { id: 'wisteria', name: '紫藤紫', hex: '#a994d4', lightHex: '#d3c7eb', shadeHex: '#7f69ae', strokeHex: '#604b8b' },
    { id: 'dusk-slate', name: '暮蓝灰', hex: '#9aaac2', lightHex: '#c9d3e1', shadeHex: '#70819c', strokeHex: '#50607a' },
    { id: 'lychee', name: '冰荔白', hex: '#f8ecef', lightHex: '#fff9fa', shadeHex: '#ddcbd0', strokeHex: '#b49ea4' },
    { id: 'coral', name: '珊瑚粉', hex: '#f29086', lightHex: '#fac4be', shadeHex: '#cb665c', strokeHex: '#a3483f' },
    { id: 'wheat', name: '麦穗金', hex: '#e9c97b', lightHex: '#f5e3b8', shadeHex: '#c29f4f', strokeHex: '#9b7b31' },
    { id: 'apricot', name: '暖杏橘', hex: '#f5ba7d', lightHex: '#fbdab7', shadeHex: '#d19151', strokeHex: '#a96e34' },
    { id: 'grape-green', name: '青提绿', hex: '#b6db8c', lightHex: '#d9efc0', shadeHex: '#8ab45e', strokeHex: '#688e40' },
    { id: 'rose', name: '玫瑰红', hex: '#d87382', lightHex: '#edb1ba', shadeHex: '#b04a59', strokeHex: '#8a323f' },
    { id: 'dusty-pink', name: '干枯粉', hex: '#d9a1a8', lightHex: '#edd0d4', shadeHex: '#b37981', strokeHex: '#8f5860' },
    { id: 'champagne', name: '香槟金', hex: '#e7cfa0', lightHex: '#f5e8ce', shadeHex: '#bfa574', strokeHex: '#977f51' },
    { id: 'ginkgo', name: '银杏黄', hex: '#f2cb5d', lightHex: '#fae4a5', shadeHex: '#cba235', strokeHex: '#a27d1c' },
    { id: 'aurora-teal', name: '极光青', hex: '#6ec9c2', lightHex: '#b1e7e2', shadeHex: '#439d96', strokeHex: '#2b7a74' },
    { id: 'night-blue', name: '星夜蓝', hex: '#5f7bb0', lightHex: '#9fb4d8', shadeHex: '#3f5788', strokeHex: '#2a3f68' },
    { id: 'dream-violet', name: '幻梦紫', hex: '#957ec9', lightHex: '#c7b8e8', shadeHex: '#6d56a3', strokeHex: '#503b80' },
    { id: 'starlight-white', name: '星屑白', hex: '#f3f1fb', lightHex: '#ffffff', shadeHex: '#d4cfe4', strokeHex: '#a6a0bc' },
    { id: 'seafoam', name: '海沫青', hex: '#92d5cf', lightHex: '#c6ebe7', shadeHex: '#62ada7', strokeHex: '#448882' },
    { id: 'pearl', name: '珍珠白', hex: '#f5f0e8', lightHex: '#ffffff', shadeHex: '#d7cfc1', strokeHex: '#aea596' },
    { id: 'matcha', name: '抹茶绿', hex: '#93b874', lightHex: '#c4dba9', shadeHex: '#6b914c', strokeHex: '#4d6d33' },
    { id: 'red-bean', name: '红豆沙', hex: '#b67477', lightHex: '#d9b0b2', shadeHex: '#8d4f52', strokeHex: '#6b3638' },
    { id: 'pine', name: '松针绿', hex: '#6b9a84', lightHex: '#a6c8b7', shadeHex: '#48735f', strokeHex: '#325444' },
    { id: 'amber', name: '琥珀橘', hex: '#e59a58', lightHex: '#f4c9a1', shadeHex: '#bd7231', strokeHex: '#94541c' }
  ];

  var PALETTE_MAP = {};
  for (var i = 0; i < PALETTE_LIST.length; i += 1) {
    PALETTE_MAP[PALETTE_LIST[i].id] = PALETTE_LIST[i];
  }

  function getColor(colorId) {
    return PALETTE_MAP[colorId] || PALETTE_LIST[0];
  }

  function buildRecipe(entries) {
    var recipe = [];
    for (var idx = 0; idx < entries.length; idx += 1) {
      var color = getColor(entries[idx][0]);
      recipe.push({
        colorId: color.id,
        name: color.name,
        hex: color.hex,
        lightHex: color.lightHex,
        shadeHex: color.shadeHex,
        strokeHex: color.strokeHex,
        count: entries[idx][1]
      });
    }
    return recipe;
  }

  function makeLevel(index, title, subtitle, note, glassTint, ribbonColor, backdropColor, entries) {
    var padded = index < 10 ? '0' + index : String(index);
    var recipe = buildRecipe(entries);
    var total = 0;
    for (var k = 0; k < recipe.length; k += 1) {
      total += recipe[k].count;
    }
    return {
      id: 'ostar-' + padded,
      index: index,
      title: title,
      subtitle: subtitle,
      note: note,
      isFree: false,
      glassTint: glassTint,
      ribbonColor: ribbonColor,
      backdropColor: backdropColor,
      targetCount: total,
      recipe: recipe
    };
  }

  var levels = [
    makeLevel(1, '初春樱海', '三色轻柔 · 4 颗封瓶', '愿你所见皆温柔', '#fdeef2', '#e48ba1', '#fbf3ee', [
      ['sakura', 2], ['peach-mist', 1], ['moon-white', 1]
    ]),
    makeLevel(2, '柠檬苏打', '气泡清爽 · 4 颗封瓶', '气泡里藏着小开心', '#eef8fb', '#78bad6', '#f7f5e8', [
      ['lemon', 2], ['soda-blue', 1], ['snow-white', 1]
    ]),
    makeLevel(3, '晚霞蜜桃', '落日余温 · 5 颗封瓶', '把落日折进玻璃瓶', '#fcefe8', '#df8576', '#fbf1e9', [
      ['peach-orange', 2], ['sunset-pink', 2], ['cream-yellow', 1]
    ]),
    makeLevel(4, '薄荷森林', '清浅微风 · 5 颗封瓶', '深呼吸，慢慢长', '#edf7f2', '#6fa788', '#f2f6ef', [
      ['mint', 2], ['moss', 2], ['fog-white', 1]
    ]),
    makeLevel(5, '奶油星云', '柔雾晚安 · 5 颗封瓶', '今晚会有好梦', '#f4effa', '#b197d1', '#f7f2f6', [
      ['cream-yellow', 2], ['lavender', 2], ['moon-white', 1]
    ]),
    makeLevel(6, '晴空风铃', '澈蓝轻响 · 5 颗封瓶', '听风替你捎来问候', '#ecf5fb', '#6ba6d1', '#f2f5f7', [
      ['sky-blue', 2], ['soda-blue', 2], ['sea-salt', 1]
    ]),
    makeLevel(7, '莓果奶盖', '酸甜绵密 · 6 颗封瓶', '甜甜的小确幸', '#fceef3', '#d46c88', '#f9f1ef', [
      ['raspberry', 2], ['sakura', 2], ['cheese-white', 2]
    ]),
    makeLevel(8, '琥珀茶话', '午后暖焙 · 6 颗封瓶', '偷得浮生半日暖', '#f9f1e5', '#b98253', '#f7f0e4', [
      ['caramel', 2], ['honey', 2], ['cream-yellow', 2]
    ]),
    makeLevel(9, '紫藤暮雨', '静谧黄昏 · 6 颗封瓶', '雨声是最安静的歌', '#f1eef8', '#8c77b8', '#f2f0f5', [
      ['wisteria', 2], ['lavender', 2], ['dusk-slate', 2]
    ]),
    makeLevel(10, '海盐荔枝', '微凉夏夜 · 6 颗封瓶', '清爽如夏日晚风', '#eef7f7', '#dc8781', '#f6f3f2', [
      ['lychee', 2], ['soda-blue', 2], ['coral', 2]
    ]),
    makeLevel(11, '向阳麦浪', '晴日丰收 · 6 颗封瓶', '光总会落在你身上', '#fbf4e2', '#d0a34c', '#f8f2e4', [
      ['wheat', 2], ['lemon', 2], ['apricot', 2]
    ]),
    makeLevel(12, '青提冰露', '脆爽午间 · 6 颗封瓶', '清甜不腻的每一天', '#f0f7ea', '#80af61', '#f3f6ec', [
      ['grape-green', 2], ['mint', 2], ['snow-white', 2]
    ]),
    makeLevel(13, '玫瑰晚安', '柔暖烛光 · 7 颗封瓶', '今夜不必赶路', '#f9edf0', '#b85c6b', '#f8f0ed', [
      ['rose', 2], ['dusty-pink', 2], ['moon-white', 2], ['champagne', 1]
    ]),
    makeLevel(14, '银杏信笺', '落叶金黄 · 7 颗封瓶', '秋风写了长长的信', '#faf2df', '#c4963a', '#f7f0e1', [
      ['ginkgo', 3], ['honey', 2], ['caramel', 2]
    ]),
    makeLevel(15, '夜幕极光', '深空流光 · 7 颗封瓶', '抬头就有一片星河', '#e5edf4', '#508f99', '#e8edf2', [
      ['aurora-teal', 2], ['night-blue', 2], ['dream-violet', 2], ['starlight-white', 1]
    ]),
    makeLevel(16, '珊瑚礁梦', '浅海暖粉 · 7 颗封瓶', '心事随浪轻轻漂', '#eef6f5', '#d97e74', '#f6f2ed', [
      ['coral', 2], ['peach-orange', 2], ['seafoam', 2], ['pearl', 1]
    ]),
    makeLevel(17, '抹茶红豆', '日系茶点 · 7 颗封瓶', '人间烟火刚刚好', '#eff5ea', '#a4696d', '#f4f2e8', [
      ['matcha', 3], ['red-bean', 2], ['cheese-white', 2]
    ]),
    makeLevel(18, '云朵棉糖', '四色蓬松 · 8 颗封瓶', '软绵绵地拥抱世界', '#f6f1f8', '#9eb8db', '#f7f2f3', [
      ['sakura', 2], ['sky-blue', 2], ['lavender', 2], ['cream-yellow', 2]
    ]),
    makeLevel(19, '雪松壁炉', '冬日木屋 · 8 颗封瓶', '窗外落雪，室内温暖', '#eef3ef', '#bc7a44', '#f3eee6', [
      ['pine', 2], ['amber', 2], ['caramel', 2], ['snow-white', 2]
    ]),
    makeLevel(20, '银河许愿', '星海终章 · 8 颗封瓶', '二十瓶星愿，全部送给你', '#e7edf5', '#7e73b8', '#eaeef3', [
      ['night-blue', 2], ['aurora-teal', 2], ['dream-violet', 2], ['champagne', 1], ['moon-white', 1]
    ])
  ];

  var free = {
    id: 'free',
    index: 0,
    title: '自由折星瓶',
    subtitle: '随意挑色 · 无限堆叠',
    note: '每一颗星都算数',
    isFree: true,
    glassTint: '#f2f7f6',
    ribbonColor: '#c98e6d',
    backdropColor: '#f6efe2',
    targetCount: null,
    recipe: PALETTE_LIST.map(function (c) {
      return {
        colorId: c.id,
        name: c.name,
        hex: c.hex,
        lightHex: c.lightHex,
        shadeHex: c.shadeHex,
        strokeHex: c.strokeHex,
        count: null
      };
    })
  };

  return {
    levels: levels,
    free: free,
    palette: PALETTE_LIST,
    getColor: getColor
  };
});
