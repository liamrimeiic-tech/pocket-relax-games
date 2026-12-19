(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine'));
  else if (typeof define === 'function' && define.amd) define(['./engine'], factory);
  else root.PipetteLevels = factory(root.PipetteEngine);
}(typeof globalThis !== 'undefined' ? globalThis : this, function (engine) {
  'use strict';

  const CHAPTERS = [
    ['蔚蓝海岸', '循着盐风与潮线', 1],
    ['窗台小景', '拾起日常的颜色', 5],
    ['山野绘卷', '沿着山径漫游', 10],
    ['花草标本', '封存一季花信', 12],
    ['点心茶席', '茶烟与甜香', 4],
    ['飞羽图谱', '在风里辨认翅膀', 6],
    ['深海拾光', '听见潮汐之下', 2],
    ['古镇微光', '小巷的灯还亮着', 8],
    ['四时天象', '看万物更替', 11],
    ['金釉珍藏', '留给窑火的高光', 3]
  ].map(([name, description, color], i) => ({ id: i + 1, name, description, color }));

  const STAGES = [
    { name: '画室初试', note: '同色外缘会连成一条虹吸线' },
    { name: '盲盒滴管卡', note: '带问号的滴管到达队首时显色' },
    { name: '金釉扩裂格', note: '金星瓷格被吸走时，会额外带走一格相邻瓷色' }
  ];
  const chapterArt = [
    [
      ['海岸灯塔', a => {
        a.disk(11, 3, 1.6, 1.6, 4);
        a.line(2, 5, 5, 5, 11); a.line(3, 4, 4, 4, 11);
        a.rect(1, 9, 13, 12, 2); a.rect(2, 11, 12, 12, 1);
        a.line(3, 13, 10, 13, 1); a.line(10, 10, 13, 10, 11); a.line(1, 10, 4, 10, 11);
        a.line(2, 12, 4, 12, 2); a.line(10, 12, 12, 12, 2);
        a.rect(5, 4, 9, 11, 7); a.rect(6, 3, 8, 5, 7);
        a.line(4, 5, 10, 5, 3); a.line(5, 4, 9, 4, 3); a.line(6, 3, 8, 3, 3);
        a.line(7, 2, 7, 3, 3); a.rect(5, 8, 9, 9, 3);
        a.rect(7, 6, 8, 7, 10); a.line(7, 10, 7, 11, 8);
        a.line(4, 12, 10, 12, 4);
      }],
      ['潮汐贝壳', a => shell(a, 7, 8, 12, 4, 7)],
      ['越浪帆船', a => { waves(a, 10, 2, 1); sail(a, 7, 9, 3, 7); a.disk(11, 3, 1.4, 1.4, 4); }],
      ['沙湾椰影', a => { waves(a, 8, 2, 1); a.disk(7, 12, 6.3, 2, 7); palm(a, 7, 12, 5, 8); a.disk(11, 4, 1.6, 1.6, 4); }],
      ['海港浮标', a => { waves(a, 9, 11, 1); a.poly([[5, 9], [6, 5], [8, 5], [10, 9], [9, 11], [6, 11]], 3); a.rect(6, 8, 9, 8, 7); a.line(7, 2, 7, 5, 10); a.line(7, 2, 10, 2, 4); }],
      ['晴空风筝', a => { a.poly([[8, 1], [12, 5], [8, 9], [4, 5]], 4); a.poly([[8, 1], [8, 9], [4, 5]], 3); a.line(8, 8, 5, 12, 10); a.line(5, 12, 2, 13, 10); a.line(3, 11, 5, 12, 12); a.line(6, 9, 7, 11, 12); a.line(1, 5, 3, 5, 11); }],
      ['晚霞码头', a => { a.disk(8, 6, 3.7, 3.7, 4); waves(a, 8, 12, 6); a.line(1, 9, 10, 9, 8); a.line(2, 10, 2, 13, 8); a.line(5, 10, 5, 12, 8); a.line(8, 10, 8, 13, 8); }],
      ['寄居小蟹', a => { a.disk(7, 8, 3.8, 3, 3); a.disk(7, 7, 2.8, 2, 4); a.line(4, 9, 1, 12, 3); a.line(10, 9, 13, 12, 3); a.line(4, 8, 1, 7, 3); a.line(10, 8, 13, 7, 3); a.disk(2, 5, 1.8, 1.2, 3); a.disk(12, 5, 1.8, 1.2, 3); a.line(5, 10, 3, 12, 3); a.line(9, 10, 11, 12, 3); a.set(6, 6, 10); a.set(8, 6, 10); }],
      ['浪尖白鸥', a => { waves(a, 10, 2, 1); bird(a, 7, 6, 7, 10, 4, 0); a.line(2, 3, 5, 4, 11); a.disk(11, 3, 1.7, 1.7, 4); }],
      ['月下海湾', a => { crescent(a, 8, 4, 3.4, 4); waves(a, 8, 10, 1); a.line(5, 9, 9, 9, 2); a.line(6, 11, 8, 11, 2); stars(a, [[2, 3], [12, 6]], 11); }]
    ],
    [
      ['窗边绿萝', a => plant(a, 7, 0, 5, 9, 8)],
      ['午睡小猫', a => cat(a, 8, 4, 7, 1)],
      ['晨光咖啡', a => mug(a, 8, 7, 1, 1)],
      ['蓝白花瓶', a => vase(a, 10, 11, 5, 4, 0)],
      ['碎花雨靴', a => { boot(a, 2, 2, 4, 12); boot(a, 7, 4, 12, 7); }],
      ['檐下风铃', a => lantern(a, 4, 1, 3, 8, 2)],
      ['毛线圆团', a => { a.disk(7, 7, 4.6, 4.6, 6); a.disk(7, 7, 3.6, 3.6, 12); a.line(4, 9, 9, 4, 6); a.line(5, 11, 11, 5, 6); a.line(9, 10, 12, 12, 6); a.line(12, 12, 9, 13, 6); a.line(4, 7, 1, 2, 8); a.line(7, 5, 7, 1, 8); }],
      ['露水仙人掌', a => plant(a, 7, 1, 1, 5, 3)],
      ['蓝墙小钟', a => { medallion(a, 7, 7, 5.5, 10, 11, 7); a.line(7, 4, 7, 7, 3); a.line(7, 7, 10, 8, 3); stars(a, [[7, 3], [7, 11], [3, 7], [11, 7]], 4); }],
      ['寄来的信', a => { a.rect(2, 4, 12, 11, 7); a.line(2, 4, 7, 8, 8); a.line(7, 8, 12, 4, 8); a.line(2, 11, 6, 7, 8); a.line(12, 11, 8, 7, 8); a.disk(7, 8, 1.5, 1.5, 3); a.line(4, 2, 10, 2, 11); }]
    ],
    [
      ['松间日出', a => mountain(a, 0, 5, 1, 4)],
      ['雪线之上', a => mountain(a, 1, 10, 11, 6)],
      ['金秋野径', a => mountain(a, 2, 8, 4, 3)],
      ['山里的鹿', a => animal(a, 0, 8, 7, 5)],
      ['风吹麦丘', a => { mountain(a, 3, 9, 5, 4); wheat(a, 3, 12, 7); wheat(a, 10, 13, 4); }],
      ['野菇家族', a => { mushroom(a, 4, 8, 3, 7, 4); mushroom(a, 10, 10, 8, 7, 3); a.line(2, 13, 12, 13, 5); }],
      ['青石拱桥', a => bridge(a, 8, 7, 2, 1)],
      ['山谷溪流', a => { mountain(a, 4, 5, 9, 11); a.poly([[5, 8], [7, 8], [6, 10], [10, 12], [9, 14], [5, 13], [4, 11]], 2); a.line(6, 10, 9, 13, 11); }],
      ['松果俯影', a => { a.disk(7, 8, 3.6, 5.2, 8); for (let y = 5; y <= 11; y += 2) { a.line(5, y, 7, y + 1, 4); a.line(7, y + 1, 9, y, 4); } a.line(7, 3, 7, 1, 5); a.line(7, 3, 11, 2, 5); }],
      ['林中红狐狸', a => animal(a, 1, 3, 7, 8)]
    ],
    [
      ['野雏菊', a => bouquet(a, 0, 7, 4, 5)],
      ['雨后鸢尾', a => bouquet(a, 1, 6, 11, 1)],
      ['双枝虞美人', a => bouquet(a, 2, 3, 4, 5)],
      ['窗前绣球', a => bouquet(a, 3, 2, 6, 5)],
      ['金盏小太阳', a => bouquet(a, 4, 4, 8, 9)],
      ['薄荷叶脉', a => leaves(a, 0, 5, 9, 1)],
      ['三色堇', a => bouquet(a, 5, 6, 4, 9)],
      ['粉山茶', a => bouquet(a, 6, 12, 3, 5)],
      ['蒲公英信', a => { bouquet(a, 7, 7, 4, 5); stars(a, [[10, 4], [12, 2], [13, 5]], 7); }],
      ['紫藤垂影', a => { a.line(2, 3, 12, 2, 5); leaves(a, 1, 5, 9, 1); for (const x of [4, 8, 11]) { a.disk(x, 6, 1.5, 2.7, 6); a.disk(x, 8, 1, 2.1, 12); } }]
    ],
    [
      ['蜂糖松饼', a => sweets(a, 0, 4, 8, 7)],
      ['草莓奶卷', a => sweets(a, 1, 12, 3, 7)],
      ['抹茶拿铁', a => mug(a, 5, 9, 7, 2)],
      ['烤杏仁可颂', a => sweets(a, 2, 4, 8, 7)],
      ['葡萄果酱', a => jar(a, 6, 12, 7)],
      ['桂花茶壶', a => teapot(a, 1, 7, 4)],
      ['柠檬蛋挞', a => sweets(a, 3, 4, 7, 8)],
      ['椰乳布丁', a => sweets(a, 4, 7, 4, 8)],
      ['樱桃糖葫芦', a => { a.line(3, 13, 11, 2, 8); for (const [x, y] of [[5, 10], [7, 7], [9, 4]]) { a.disk(x, y, 1.8, 1.8, 3); a.set(x - 1, y - 1, 12); } a.line(3, 11, 5, 13, 7); }],
      ['蓝釉茶杯', a => mug(a, 10, 2, 4, 0)]
    ],
    [
      ['栖枝山雀', a => { twig(a, 5, 8); bird(a, 7, 6, 4, 5, 8, 0); }],
      ['池畔白鹭', a => { waves(a, 11, 2, 1); heron(a, 7, 10, 4, 7); }],
      ['衔花喜鹊', a => { twig(a, 5, 8); bird(a, 7, 6, 10, 7, 4, 1); a.line(10, 5, 12, 3, 5); a.disk(12, 3, 1.2, 1.2, 12); }],
      ['晨风金翅雀', a => { bird(a, 7, 7, 4, 8, 7, 2); stars(a, [[3, 4], [11, 11]], 11); }],
      ['芦苇野鸭', a => { waves(a, 10, 2, 1); bird(a, 7, 8, 8, 7, 4, 1); a.disk(10, 5, 1.7, 1.5, 1); wheat(a, 2, 12, 5); }],
      ['月夜猫头鹰', a => owl(a, 8, 7, 4, 10)],
      ['纸枝鹦鹉', a => { twig(a, 5, 8); bird(a, 7, 6, 1, 3, 4, 3); }],
      ['云间燕尾', a => { a.line(1, 11, 5, 11, 11); a.line(9, 10, 13, 10, 11); bird(a, 7, 6, 10, 2, 4, 2); }],
      ['赤羽火烈鸟', a => { waves(a, 12, 11, 2); heron(a, 12, 3, 8, 5); }],
      ['青羽孔雀', a => owl(a, 1, 2, 4, 9)]
    ],
    [
      ['珊瑚小丑鱼', a => fish(a, 0, 3, 7, 2, 1)],
      ['水母浮灯', a => jelly(a, 6, 12, 11)],
      ['浪尾海马', a => seahorse(a, 4, 8, 2)],
      ['深蓝鲸歌', a => fish(a, 1, 10, 2, 11, 1)],
      ['长枝红珊瑚', a => coral(a, 3, 12, 4)],
      ['珍珠扇贝', a => shell(a, 7, 8, 6, 12, 7)],
      ['绿背海龟', a => fish(a, 2, 5, 9, 2, 1)],
      ['水晶章鱼', a => jelly(a, 12, 6, 2)],
      ['海底沉瓶', a => { jar(a, 1, 2, 7); waves(a, 12, 2, 10); stars(a, [[3, 4], [12, 2]], 11); }],
      ['星砂宝藏', a => { a.poly([[7, 1], [9, 5], [13, 6], [10, 9], [11, 13], [7, 11], [3, 13], [4, 9], [1, 6], [5, 5]], 4); a.disk(7, 7, 2.5, 2.5, 8); stars(a, [[7, 7], [3, 4], [12, 10]], 7); }]
    ],
    [
      ['青瓦小院', a => house(a, 0, 10, 7, 4)],
      ['桃枝拱门', a => { bridge(a, 8, 7, 6, 12); leaves(a, 1, 5, 9, 12); }],
      ['石阶雨巷', a => house(a, 1, 6, 11, 5)],
      ['节日红灯笼', a => lantern(a, 3, 4, 7, 8, 0)],
      ['湖畔小亭', a => house(a, 2, 1, 8, 4)],
      ['花窗剪影', a => medallion(a, 7, 7, 5.5, 8, 12, 7, true)],
      ['暮色檐角', a => { house(a, 3, 10, 6, 4); crescent(a, 11, 3, 2.2, 4); }],
      ['门前石狮', a => cat(a, 10, 11, 4, 0)],
      ['年轮酒坛', a => jar(a, 8, 4, 7)],
      ['瓦当云纹', a => { medallion(a, 7, 7, 6, 10, 2, 7); a.line(4, 8, 10, 8, 2); a.line(5, 6, 9, 6, 2); a.line(5, 6, 4, 8, 2); a.line(9, 6, 10, 8, 2); }]
    ],
    [
      ['初春晨雨', a => sky(a, 0, 11, 2, 5)],
      ['盛夏晴空', a => sky(a, 1, 7, 11, 4)],
      ['秋风夕照', a => sky(a, 2, 12, 8, 4)],
      ['冬夜初雪', a => sky(a, 3, 10, 11, 7)],
      ['浅紫极光', a => sky(a, 4, 6, 1, 11)],
      ['虹霁远山', a => sky(a, 5, 12, 4, 2)],
      ['东升弦月', a => sky(a, 6, 10, 6, 4)],
      ['雷云闪电', a => sky(a, 7, 6, 10, 4)],
      ['芒种清风', a => sky(a, 8, 5, 9, 4)],
      ['星野银河', a => sky(a, 9, 10, 6, 11)]
    ],
    [
      ['宝蓝盘心', a => medallion(a, 7, 7, 6, 10, 2, 4, true)],
      ['胭脂梅瓶', a => vase(a, 3, 12, 5, 7, 1)],
      ['翡翠折沿碗', a => sweets(a, 3, 1, 9, 4)],
      ['蝶翼花盘', a => butterfly(a, 6, 12, 4, 10)],
      ['龙眼油灯', a => lantern(a, 8, 4, 3, 7, 1)],
      ['云青双耳尊', a => vase(a, 1, 2, 5, 4, 2)],
      ['漆金茶盒', a => { jar(a, 3, 8, 4); stars(a, [[6, 8], [8, 9], [10, 7]], 4); }],
      ['孔雀釉盘', a => butterfly(a, 1, 10, 4, 7)],
      ['窑火锦鲤', a => fish(a, 3, 3, 4, 7, 2)],
      ['曜变金莲', a => { medallion(a, 7, 7, 6.1, 10, 1, 4); bloom(a, 7, 7, 3.5, 4, 7, 8); a.disk(7, 7, 1.9, 1.9, 12); }]
    ]
  ];

  function brush() {
    const pixels = Array(225).fill(0);
    const set = (x, y, color) => {
      if (x >= 0 && x < 15 && y >= 0 && y < 15) pixels[y * 15 + x] = color;
    };
    const rect = (x1, y1, x2, y2, color) => {
      for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) set(x, y, color);
    };
    const line = (x, y, x2, y2, color) => {
      const dx = Math.abs(x2 - x), dy = -Math.abs(y2 - y);
      const sx = x < x2 ? 1 : -1, sy = y < y2 ? 1 : -1;
      let error = dx + dy;
      while (true) {
        set(x, y, color);
        if (x === x2 && y === y2) break;
        const double = 2 * error;
        if (double >= dy) { error += dy; x += sx; }
        if (double <= dx) { error += dx; y += sy; }
      }
    };
    const disk = (cx, cy, rx, ry, color) => {
      for (let y = Math.ceil(cy - ry); y <= cy + ry; y++) {
        for (let x = Math.ceil(cx - rx); x <= cx + rx; x++) {
          if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) set(x, y, color);
        }
      }
    };
    const poly = (points, color) => {
      for (let y = 0; y < 15; y++) {
        for (let x = 0; x < 15; x++) {
          let inside = false;
          for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
            const [ax, ay] = points[i], [bx, by] = points[j];
            if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
          }
          if (inside) set(x, y, color);
        }
      }
      points.forEach(([x, y], i) => {
        const [nextX, nextY] = points[(i + 1) % points.length];
        line(x, y, nextX, nextY, color);
      });
    };
    return { pixels, set, rect, line, disk, poly };
  }

  function stars(a, points, color) {
    for (const [x, y] of points) a.set(x, y, color);
  }

  function waves(a, y, pale, deep) {
    a.line(2, y, 11, y, pale);
    a.line(1, y + 1, 13, y + 1, pale);
    a.line(1, y + 2, 13, y + 2, deep);
    a.line(3, y + 3, 11, y + 3, deep);
    a.line(5, y + 4, 9, y + 4, pale);
    a.line(3, y + 2, 5, y + 2, pale);
    a.line(9, y + 2, 11, y + 2, pale);
  }

  function crescent(a, x, y, size, color) {
    a.disk(x, y, size, size, color);
    a.disk(x + 1.5, y - 1.1, size * 0.78, size * 0.78, 0);
  }

  function shell(a, x, y, main, rib, pearl) {
    a.disk(x, y - 1, 5.6, 4.7, main);
    a.poly([[x - 5, y], [x + 5, y], [x + 2, y + 4], [x - 2, y + 4]], main);
    for (const shift of [-4, -2, 0, 2, 4]) a.line(x + shift, y - 4 + Math.floor(Math.abs(shift) / 2), x, y + 3, rib);
    a.disk(x, y + 2, 1.9, 1.3, pearl);
    a.line(x - 2, y + 4, x + 2, y + 4, rib);
  }

  function sail(a, x, y, main, pale) {
    a.poly([[x, y - 7], [x - 4, y], [x, y]], main);
    a.poly([[x + 1, y - 5], [x + 1, y], [x + 4, y]], pale);
    a.poly([[x - 5, y + 1], [x + 5, y + 1], [x + 3, y + 3], [x - 3, y + 3]], 8);
    a.line(x, y - 6, x, y + 1, 7);
  }

  function palm(a, x, y, green, wood) {
    a.line(x, y, x - 2, y - 7, wood);
    a.line(x + 1, y, x - 1, y - 7, wood);
    for (const [dx, dy] of [[-5, 1], [-4, -2], [-1, -3], [3, -2], [5, 1], [2, 3]]) {
      a.line(x - 2, y - 7, x - 2 + dx, y - 7 + dy, green);
      a.line(x - 2, y - 6, x - 2 + dx, y - 7 + dy, green);
    }
  }

  function plant(a, x, kind, main, pale, pot) {
    a.poly([[x - 4, 9], [x + 4, 9], [x + 3, 13], [x - 3, 13]], pot);
    a.line(x - 4, 10, x + 4, 10, 7);
    if (kind) {
      a.disk(x, 5, 2.2, 4.6, main); a.disk(x - 3, 6, 1.7, 2.2, pale);
      a.disk(x + 3, 5, 1.5, 2.2, main); a.line(x - 2, 7, x + 2, 7, main);
      a.line(x, 3, x, 8, pale); a.set(x + 1, 1, 12);
    } else {
      a.line(x, 9, x, 2, main); a.line(x, 8, x - 4, 5, main); a.line(x, 6, x + 4, 3, main);
      a.disk(x - 3, 4, 2.2, 1.4, pale); a.disk(x + 3, 3, 2.2, 1.5, main);
      a.disk(x - 3, 7, 2.2, 1.2, main); a.disk(x + 3, 6, 2.2, 1.3, pale);
      a.disk(x, 2, 1.4, 1.4, main);
    }
  }

  function cat(a, main, face, pale, sleep) {
    a.disk(8, 9, 4.8, 3.7, main);
    a.disk(5, 6, 3.7, 2.9, main);
    a.poly([[2, 5], [2, 2], [5, 5]], main);
    a.poly([[6, 4], [8, 2], [8, 6]], main);
    a.disk(5, 7, 2.6, 1.7, pale);
    a.line(10, 9, 13, 7, main); a.line(13, 7, 13, 5, main);
    a.line(10, 12, 5, 12, face);
    if (sleep) { a.line(3, 7, 4, 7, face); a.line(6, 7, 7, 7, face); }
    else { a.set(3, 6, face); a.set(7, 6, face); a.rect(6, 9, 9, 11, pale); }
  }

  function mug(a, main, pale, accent, steam) {
    a.poly([[3, 5], [10, 5], [10, 10], [8, 12], [5, 12], [3, 10]], main);
    a.line(10, 6, 12, 6, main); a.line(13, 7, 13, 8, main); a.line(12, 9, 10, 9, main);
    a.line(4, 5, 9, 5, pale); a.line(4, 8, 9, 8, pale);
    a.line(2, 13, 11, 13, accent);
    if (steam) {
      a.line(5, 3, 6, 2, steam === 1 ? 7 : 11);
      a.line(6, 2, 5, 1, steam === 1 ? 7 : 11);
      a.line(8, 3, 9, 2, steam === 1 ? 7 : 11);
    }
  }

  function vase(a, main, rim, leaf, accent, kind) {
    if (kind === 0) {
      a.line(7, 8, 7, 2, leaf); a.line(6, 7, 4, 4, leaf); a.line(7, 7, 10, 4, leaf);
      a.disk(7, 2, 1.4, 1.4, accent); a.disk(4, 4, 1.2, 1.2, accent); a.disk(10, 3, 1.4, 1.4, rim);
    }
    a.rect(5, 5, 9, 6, main);
    a.poly([[6, 6], [8, 6], [8, 7], [11, 9], [11, 11], [9, 13], [5, 13], [3, 11], [3, 9], [6, 7]], main);
    a.line(4, 9, 10, 9, rim); a.line(4, 11, 10, 11, rim); a.line(5, 13, 9, 13, rim);
    a.set(5, 10, accent); a.set(8, 10, accent);
    if (kind === 1) a.disk(7, 10, 2.1, 1.1, accent);
    if (kind === 2) { a.line(5, 6, 2, 6, rim); a.line(2, 6, 2, 9, rim); a.line(9, 6, 12, 6, rim); a.line(12, 6, 12, 9, rim); }
  }

  function boot(a, x, y, main, trim) {
    a.poly([[x, y], [x + 4, y], [x + 3, y + 5], [x + 5, y + 6], [x + 5, y + 8], [x, y + 8], [x - 1, y + 6]], main);
    a.line(x, y + 1, x + 4, y + 1, trim); a.line(x, y + 7, x + 5, y + 7, trim);
    a.set(x + 1, y + 3, trim); a.set(x + 2, y + 5, trim);
  }

  function lantern(a, main, trim, tassel, wood, style) {
    const x = style === 2 ? 8 : 7;
    a.line(x, 1, x, 4, wood);
    a.disk(x, 7, style === 1 ? 3.4 : 4.4, 3.7, main);
    a.line(x - 3, 4, x + 3, 4, trim); a.line(x - 3, 10, x + 3, 10, trim);
    a.line(x - 2, 5, x - 3, 7, trim); a.line(x - 3, 7, x - 2, 9, trim);
    a.line(x + 2, 5, x + 3, 7, trim); a.line(x + 3, 7, x + 2, 9, trim);
    a.line(x, 10, x, 13, tassel); a.line(x - 1, 12, x - 1, 13, tassel);
    a.line(x + 1, 12, x + 1, 13, tassel);
  }

  function medallion(a, x, y, size, rim, band, center, floral) {
    a.disk(x, y, size, size, rim);
    a.disk(x, y, size - 1.1, size - 1.1, band);
    a.disk(x, y, size - 2.2, size - 2.2, rim);
    if (floral) bloom(a, x, y, 2.8, center, band, 4);
    else a.disk(x, y, size - 3.3, size - 3.3, center);
  }

  function mountain(a, scene, main, low, sun) {
    const peak = 3 + scene % 4;
    a.disk(11 - scene % 3, 3 + scene % 2, 1.7, 1.7, sun);
    a.poly([[1, 11], [peak, 4], [7, 7], [9, 5 + scene % 2], [13, 11], [13, 13], [1, 13]], main);
    a.poly([[1, 12], [4, 9], [7, 11], [10, 8], [13, 11], [13, 13], [1, 13]], low);
    if (scene === 1) a.poly([[2, 8], [4, 4], [7, 7], [5, 7], [4, 6]], 7);
    if (scene === 0) {
      a.poly([[1, 10], [2, 5], [3, 10]], 1);
      a.poly([[4, 12], [5, 7], [6, 12]], 1);
    }
    if (scene === 2) a.line(3, 12, 9, 12, 7);
  }

  function wheat(a, x, y, color) {
    a.line(x, y, x, y - 6, color);
    a.line(x, y - 2, x - 2, y - 4, color);
    a.line(x, y - 3, x + 2, y - 5, color);
    a.line(x, y - 4, x - 1, y - 6, color);
  }

  function animal(a, fox, main, pale, accent) {
    a.disk(7, 9, 4, 2.6, main); a.disk(10, 6, 2.8, 2.6, main);
    a.line(5, 10, 5, 13, main); a.line(8, 10, 8, 13, main);
    a.disk(11, 7, 1.6, 1.1, pale); a.set(11, 5, accent);
    if (fox) {
      a.poly([[8, 6], [8, 2], [10, 5], [12, 2], [12, 6]], main);
      a.disk(3, 9, 2.2, 1.4, main); a.set(1, 9, pale); a.set(2, 9, pale);
    } else {
      a.line(9, 5, 8, 2, accent); a.line(8, 3, 6, 2, accent);
      a.line(11, 4, 12, 1, accent); a.line(11, 3, 13, 2, accent);
      stars(a, [[5, 8], [6, 9], [7, 8]], pale);
    }
  }

  function mushroom(a, x, y, main, pale, accent) {
    a.rect(x - 1, y - 1, x + 1, y + 3, pale);
    a.poly([[x - 3, y], [x - 2, y - 3], [x, y - 4], [x + 2, y - 3], [x + 3, y]], main);
    a.line(x - 2, y + 1, x + 2, y + 1, accent);
    stars(a, [[x - 1, y - 2], [x + 1, y - 1]], pale);
  }

  function bridge(a, main, pale, water, accent) {
    waves(a, 10, water, accent);
    a.poly([[1, 10], [3, 6], [6, 4], [8, 4], [11, 6], [13, 10], [10, 10], [9, 8], [5, 8], [4, 10]], main);
    a.line(4, 6, 10, 6, pale); a.line(6, 5, 8, 5, pale);
    a.line(2, 9, 4, 9, pale); a.line(10, 9, 12, 9, pale);
  }

  function bloom(a, x, y, size, main, center, petals) {
    const offsets = petals === 4 ? [[-1, 0], [1, 0], [0, -1], [0, 1]] :
      [[0, -1], [1, -0.35], [0.6, 0.85], [-0.6, 0.85], [-1, -0.35]];
    for (const [dx, dy] of offsets) {
      a.disk(x + dx * size * 0.63, y + dy * size * 0.63, size * 0.59, size * 0.59, main);
    }
    a.disk(x, y, Math.max(0.9, size * 0.32), Math.max(0.9, size * 0.32), center);
  }

  function bouquet(a, form, main, heart, leaf) {
    const patterns = [
      [[4, 5, 2.5], [9, 4, 3], [11, 8, 1.6]], [[5, 4, 3], [10, 6, 2.8]],
      [[4, 5, 3.3], [10, 6, 3.1]], [[5, 5, 3.1], [9, 5, 3], [7, 7, 2.9]],
      [[7, 5, 4.3]], [[4, 7, 2.8], [8, 4, 2.7], [11, 7, 2.6]],
      [[7, 5, 3.9], [11, 9, 2]], [[5, 6, 3.2]]
    ];
    for (const [x, y] of patterns[form]) a.line(7, 13, x, y + 1, leaf);
    a.poly([[7, 11], [3, 8], [4, 11]], leaf);
    a.poly([[7, 12], [11, 9], [11, 11]], leaf);
    patterns[form].forEach(([x, y, size], i) => bloom(a, x, y, size, form === 3 && i === 2 ? heart : main,
      form === 3 && i === 2 ? main : heart, form === 1 || form === 5 ? 5 : 4));
  }

  function leaves(a, form, main, light, vein) {
    a.line(6, 13, 9, 2, vein);
    for (const [x, y, side] of [[8, 5, 1], [8, 7, -1], [7, 9, 1], [7, 11, -1]]) {
      const shift = form ? -2 : 0;
      a.poly([[x, y + shift], [x + side * 2, y - 2 + shift], [x + side * 4, y - 2 + shift],
        [x + side * 3, y + shift]], side === 1 ? main : light);
      a.line(x, y + shift, x + side * 3, y - 2 + shift, vein);
    }
  }

  function sweets(a, kind, main, trim, pale) {
    if (kind === 0) {
      for (let y = 11; y >= 6; y -= 2) { a.disk(7, y, 5, 1.8, trim); a.disk(7, y - 1, 5, 1.5, main); }
      a.rect(5, 4, 8, 5, pale); a.line(3, 13, 11, 13, pale);
    } else if (kind === 1) {
      a.poly([[2, 7], [3, 5], [9, 4], [12, 6], [12, 10], [8, 11], [3, 11]], main);
      a.disk(9, 8, 3.6, 3.2, pale); a.disk(9, 8, 2.1, 2, trim); a.rect(9, 7, 10, 8, main);
      a.line(3, 12, 12, 12, trim);
    } else if (kind === 2) {
      a.disk(7, 7, 5.4, 3.5, main); a.disk(7, 10, 3.7, 2.9, 0);
      a.disk(7, 6, 2.2, 3.2, main); a.line(5, 4, 4, 8, trim);
      a.line(9, 4, 10, 8, trim); a.line(7, 4, 7, 7, pale);
    } else {
      a.poly([[2, 7], [12, 7], [11, 10], [9, 12], [5, 12], [3, 10]], kind === 3 ? pale : main);
      a.disk(7, 7, 5.2, 2.2, main); a.disk(7, 6, 3.8, 1.5, trim);
      a.disk(7, 5, 1.4, 1.2, kind === 3 ? main : pale); a.line(4, 13, 10, 13, trim);
    }
  }

  function jar(a, main, cap, label) {
    a.poly([[4, 5], [10, 5], [11, 7], [11, 11], [10, 12], [4, 12], [3, 11], [3, 7]], main);
    a.rect(4, 3, 10, 5, cap); a.line(4, 5, 10, 5, label);
    a.disk(7, 9, 2.5, 2, label); a.line(6, 9, 8, 9, cap);
  }

  function teapot(a, main, band, knob) {
    a.disk(7, 8, 4.4, 3.6, main); a.rect(5, 4, 9, 5, band); a.rect(6, 3, 8, 3, knob);
    a.poly([[4, 6], [1, 5], [2, 8], [4, 9]], main);
    a.line(10, 6, 12, 6, main); a.line(13, 7, 13, 8, main); a.line(12, 9, 10, 9, main);
    a.line(4, 8, 10, 8, band); a.line(5, 12, 9, 12, knob);
  }

  function twig(a, leaf, wood) {
    a.line(2, 12, 12, 10, wood);
    a.line(2, 12, 1, 10, leaf); a.line(10, 10, 13, 8, leaf);
    a.line(10, 11, 12, 12, leaf); a.line(2, 13, 5, 12, wood);
  }

  function bird(a, x, y, main, wing, beak, kind) {
    a.disk(x, y + 2, 3.9, 2.8, main);
    a.disk(x + 2, y - 1, 2.1, 2, main);
    a.line(x + 4, y - 1, x + 5, y, beak);
    a.set(x + 2, y - 1, 10);
    if (kind === 2) {
      a.poly([[x - 2, y + 2], [x - 5, y - 3], [x, y - 1], [x + 2, y + 2]], wing);
      a.poly([[x - 1, y], [x, y - 4], [x + 2, y - 2], [x + 2, y + 1]], main);
    } else a.disk(x - 1, y + 2, 2.5, 1.7, wing);
    a.poly([[x - 3, y + 1], [x - 6, y + (kind === 3 ? 5 : 2)], [x - 3, y + 3]], kind === 1 ? main : wing);
    if (kind !== 2) a.line(x + 1, y + 4, x + 1, y + 5, beak);
  }

  function heron(a, main, wing, beak, plume) {
    a.disk(6, 8, 4, 2.1, main);
    a.disk(5, 8, 2.5, 1.3, wing);
    a.line(8, 8, 10, 6, main); a.line(10, 6, 9, 3, main); a.line(9, 3, 11, 2, main);
    a.rect(10, 2, 11, 3, main); a.line(12, 3, 13, 3, beak);
    a.line(7, 9, 7, 12, beak); a.line(6, 9, 4, 11, beak);
    a.set(10, 2, plume); a.line(3, 9, 1, 8, wing);
  }

  function owl(a, main, pale, eye, surround) {
    a.disk(7, 7, 5.3, 5.2, surround);
    a.disk(7, 8, 3.9, 4.1, main); a.disk(7, 10, 2.8, 2.5, pale);
    a.poly([[3, 5], [4, 2], [7, 5], [10, 2], [11, 5], [10, 8], [4, 8]], main);
    a.disk(5, 6, 1.7, 1.3, pale); a.disk(9, 6, 1.7, 1.3, pale);
    a.set(5, 6, eye); a.set(9, 6, eye); a.set(7, 7, eye);
    a.set(5, 12, eye); a.set(9, 12, eye);
  }

  function fish(a, form, main, band, pale, water) {
    if (form === 2) {
      a.disk(7, 8, 4.5, 3.6, main); a.disk(8, 8, 2.9, 2.4, band);
      a.disk(11, 6, 1.6, 1.6, main); a.disk(5, 4, 2, 1.2, main);
      a.disk(6, 11, 2, 1.2, main); a.line(3, 9, 2, 11, main);
      a.set(11, 6, 10);
    } else {
      a.disk(7, 7, 4.6, form === 1 ? 3 : 3.4, main);
      a.poly([[4, 7], [1, 4], [1, 10]], form === 1 ? main : band);
      if (form === 1) {
        a.disk(8, 8, 3.1, 1.7, band); a.line(9, 3, 11, 2, pale); a.line(9, 3, 8, 2, pale);
      } else {
        a.line(5, 5, 5, 9, band); a.line(7, 4, 7, 10, band);
        if (form === 3) a.poly([[6, 4], [8, 2], [9, 5]], band);
      }
      a.set(10, 6, 10);
    }
    a.line(3, 12, 12, 12, water); a.line(6, 13, 10, 13, pale);
    stars(a, [[12, 4], [13, 2], [3, 3]], pale);
  }

  function jelly(a, main, tentacle, pale) {
    a.disk(7, 6, 4.5, 3.6, main); a.line(2, 7, 12, 7, tentacle); a.line(4, 5, 8, 5, pale);
    for (const x of [4, 6, 8, 10]) {
      a.line(x, 8, x, 10, tentacle);
      a.line(x, 10, x + 1, x % 4 ? 13 : 12, tentacle);
    }
    stars(a, [[2, 11], [12, 4], [13, 9]], pale);
  }

  function seahorse(a, main, band, water) {
    a.disk(8, 4, 2.8, 2.6, main); a.rect(9, 4, 12, 5, main); a.set(9, 3, 10);
    a.disk(7, 8, 2.8, 3.1, main); a.line(6, 6, 9, 7, band);
    a.line(5, 8, 9, 9, band); a.line(6, 10, 9, 10, band);
    a.line(7, 10, 8, 13, main); a.line(8, 13, 10, 12, main); a.set(10, 11, main);
    a.poly([[4, 6], [4, 9], [6, 8]], water);
    stars(a, [[3, 11], [13, 8], [12, 2]], water);
  }

  function coral(a, main, light, sand) {
    a.rect(6, 7, 8, 12, main);
    for (const [x, y] of [[3, 3], [5, 2], [7, 2], [9, 3], [12, 4]]) {
      a.line(7, 10, x, y + 1, main); a.line(x, y + 1, x, y, light);
    }
    a.line(4, 6, 2, 5, light); a.line(10, 7, 13, 7, light);
    a.line(2, 13, 12, 13, sand); a.line(5, 12, 9, 12, sand);
  }

  function house(a, style, roof, wall, glow) {
    const x = style === 1 ? 5 : 7;
    a.rect(x - 3, 7, x + 3, 11, wall);
    a.poly([[x - 6, 7], [x - 4, 6], [x, 3], [x + 4, 6], [x + 6, 7]], roof);
    a.line(x - 4, 7, x + 4, 7, roof);
    a.rect(x - 1, 8, x + 1, 11, glow);
    a.line(x - 5, 12, x + 5, 12, style === 2 ? 2 : 8);
    if (style === 0) { a.line(2, 5, 2, 11, 5); a.disk(2, 5, 1.4, 1.5, 9); }
    if (style === 1) { a.rect(10, 5, 12, 10, roof); a.line(8, 13, 11, 11, wall); }
    if (style === 2) { a.line(2, 13, 12, 13, 1); a.line(4, 8, 4, 11, roof); a.line(10, 8, 10, 11, roof); }
    if (style === 3) { a.line(4, 9, 10, 9, roof); a.line(1, 11, 3, 11, glow); }
  }

  function sky(a, kind, main, pale, accent) {
    if (kind <= 3 || kind === 7) {
      if (kind === 1 || kind === 2) a.disk(10, 4, 2.9, 2.9, accent);
      a.disk(5, 6, 3.1, 2.3, main); a.disk(8, 6, 3, 2.6, main);
      a.rect(3, 6, 10, 8, main); a.line(3, 8, 10, 8, pale);
      if (kind === 0) for (const x of [4, 7, 10]) a.line(x, 10, x - 1, 12, pale);
      if (kind === 1) a.line(2, 11, 11, 11, pale);
      if (kind === 2) waves(a, 9, pale, main);
      if (kind === 3) stars(a, [[3, 10], [6, 12], [9, 10], [12, 12]], accent);
      if (kind === 7) a.poly([[7, 8], [10, 8], [8, 10], [9, 10], [5, 14], [6, 11], [5, 11]], accent);
    } else if (kind === 4 || kind === 9) {
      a.poly([[1, 10], [4, 6], [8, 7], [12, 2], [13, 4], [9, 10], [5, 9], [2, 13]], main);
      a.line(2, 11, 5, 8, pale); a.line(5, 8, 8, 9, pale); a.line(8, 9, 12, 4, pale);
      stars(a, [[3, 4], [6, 5], [8, 3], [11, 10], [12, 12], [5, 12]], accent);
    } else if (kind === 5) {
      a.disk(7, 9, 6, 6, main); a.disk(7, 9, 4.8, 4.8, pale); a.disk(7, 9, 3.8, 3.8, accent);
      a.disk(7, 9, 2.6, 2.6, 0); a.rect(0, 10, 14, 14, 0); waves(a, 9, 11, accent);
    } else if (kind === 6) {
      crescent(a, 8, 6, 4.2, accent); waves(a, 10, pale, main);
      stars(a, [[3, 3], [12, 4], [12, 7]], pale);
    } else {
      for (const x of [4, 7, 10]) wheat(a, x, 12, x === 7 ? main : accent);
      a.line(2, 5, 6, 5, pale); a.line(8, 3, 12, 3, pale); a.line(10, 5, 13, 5, pale);
    }
  }

  function butterfly(a, wing, shade, spots, body) {
    for (const offset of [-3, 3]) {
      a.disk(7 + offset, 5, 3.3, 3.4, wing); a.disk(7 + offset, 9, 2.7, 2.7, shade);
      a.disk(7 + offset, 5, 1.5, 1.5, spots); a.set(7 + offset, 9, spots);
    }
    a.line(7, 5, 7, 11, body); a.line(7, 5, 5, 2, body); a.line(7, 5, 9, 2, body);
  }

  function randomFor(seed) {
    let value = seed | 0;
    return () => {
      value ^= value << 13;
      value ^= value >>> 17;
      value ^= value << 5;
      return (value >>> 0) / 4294967296;
    };
  }

  function boardFor(draw, size) {
    const art = brush();
    draw(art);
    return Array.from({ length: size * size }, (_, i) => {
      const x = Math.floor((i % size + 0.5) * 15 / size);
      const y = Math.floor((Math.floor(i / size) + 0.5) * 15 / size);
      return art.pixels[y * 15 + x];
    });
  }

  function glazeFor(tiles, grid, id, random) {
    const gold = Array(grid.size).fill(0);
    if (id < 46) return gold;
    const candidates = tiles.flatMap((color, i) => color &&
      grid.links[i].filter(j => j >= 0 && tiles[j]).length >= 2 ? [[i, random()]] : []);
    candidates.sort((a, b) => a[1] - b[1]);
    const choices = [];
    for (const [i] of candidates) {
      if (choices.some(j => Math.abs(i % grid.width - j % grid.width) +
        Math.abs(Math.floor(i / grid.width) - Math.floor(j / grid.width)) < 3)) continue;
      choices.push(i);
      gold[i] = 1;
      if (choices.length >= 3 + Math.floor((id - 46) / 18)) break;
    }
    return gold;
  }

  function layQueues(cards, id) {
    const queues = [[], [], []];
    const offset = id < 4 ? 0 : id % 3;
    cards.forEach((card, i) => {
      const column = (i + offset) % 3;
      queues[column].push({
        ...card,
        blind: id >= 21 && queues[column].length > 0 && (card.id * 7 + id * 3) % (id < 46 ? 5 : 4) < 2
      });
    });
    return queues;
  }

  function replayScript(level, queues, cards) {
    let state = engine.createState({ ...level, queues });
    for (const card of cards) {
      const column = state.queues.findIndex(queue => queue[0]?.id === card.id);
      if (column < 0) return null;
      state = engine.playCard(state, column);
      if (!state || state.waste) return null;
    }
    return engine.exactFinish(state) ? state : null;
  }

  function reverseDeal(level, random) {
    const { id, tiles, gold, grid } = level;
    const remaining = tiles.slice();
    const palette = engine.colorCounts(tiles).flatMap((count, color) => count ? [color] : []);
    const peeled = [];
    let previous = 0;
    let left = tiles.filter(Boolean).length;
    while (left) {
      const edges = engine.edgeMask(remaining, grid);
      const available = palette.map(color => {
        const plan = engine.planBatch(remaining, gold, grid, color, 6, { edges });
        const score = plan && plan.events.length * 1.5 + random() * 4 + Number(color === previous) * 0.7;
        return { color, plan, score };
      }).filter(choice => choice.plan).sort((a, b) => b.score - a.score);
      const { color, plan } = available[0];
      const last = peeled[peeled.length - 1];
      if (last?.color === color && last.capacity + plan.paid <= (id <= 20 ? 13 : 18)) {
        last.capacity += plan.paid;
      } else peeled.push({ color, capacity: plan.paid });
      for (const event of plan.events) remaining[event.index] = 0;
      left -= plan.events.length;
      previous = color;
    }

    // 从最后一段开始回填配额，再把时间顺序分入三个队列。
    const cards = [];
    for (let i = peeled.length - 1; i >= 0; i--) cards.unshift({ id: i + 1, ...peeled[i] });
    let queues = layQueues(cards, id);
    let proof = replayScript(level, queues, cards);
    if (!proof) throw new Error('第 ' + id + ' 关的反向配卡无法回放');

    // 尝试预支稍后露出的同色配额，制造可被其他滴管接力的等待槽。
    let merges = 0;
    if (id > 4) {
      for (let i = 0; i < cards.length - 2 && merges < (id < 21 ? 1 : 2); i++) {
        const current = cards[i];
        const later = cards.findIndex((card, j) => j > i && current.color === card.color);
        if (later < i + 2 || later > i + 5 || current.capacity + cards[later].capacity > 18) continue;
        const trial = cards.slice();
        trial[i] = { ...current, capacity: current.capacity + cards[later].capacity };
        trial.splice(later, 1);
        const trialQueues = layQueues(trial, id);
        const outcome = replayScript(level, trialQueues, trial);
        if (!outcome) continue;
        cards.splice(0, cards.length, ...trial);
        queues = trialQueues;
        proof = outcome;
        merges++;
      }
    }
    return { queues, palette, freeLedger: proof.free };
  }

  function makeLevel(id, title, draw) {
    const chapter = CHAPTERS[Math.floor((id - 1) / 10)];
    const size = id === 1 ? 15 : 14 + id % 3;
    const grid = engine.makeGrid(size, size);
    const tiles = boardFor(draw, size);
    const random = randomFor(id * 73471 + 912173);
    const gold = glazeFor(tiles, grid, id, random);
    const stage = STAGES[id <= 20 ? 0 : id <= 45 ? 1 : 2];
    const level = { id, title, chapter, stage, width: size, height: size, tiles, gold, grid };
    return { ...level, ...reverseDeal(level, random) };
  }

  const cache = new Map();
  function getLevel(id) {
    const definition = chapterArt[Math.floor((id - 1) / 10)]?.[(id - 1) % 10];
    if (!definition) return null;
    if (!cache.has(id)) cache.set(id, makeLevel(id, ...definition));
    return cache.get(id);
  }

  function levelTitle(id) {
    return chapterArt[Math.floor((id - 1) / 10)]?.[(id - 1) % 10]?.[0] || '';
  }

  function dailyInfo(date = new Date()) {
    const year = date.getFullYear(), month = date.getMonth() + 1, day = date.getDate();
    const key = [year, month, day].map(part => String(part).padStart(2, '0')).join('-');
    const days = Math.floor(Date.UTC(year, month - 1, day) / 86400000);
    return { key, id: (days * 37 % 100 + 100) % 100 + 1 };
  }

  return { CHAPTERS, STAGES, COUNT: 100, getLevel, levelTitle, dailyInfo };
}));
