(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine'))
  else root.PeelLevels = factory(root.PeelEngine)
})(typeof globalThis === 'object' ? globalThis : this, function (Engine) {
  'use strict'

  // 每幅画使用 16 格坐标系。矩形、椭圆、多边形按顺序覆盖，每条配方独立绘制。
  const galleries = [
    ['丰收集市', '果', ['#f5dfa7','#ebbf75','#ed7057','#b93649','#79a548','#35704f','#fff0c1','#f2a83c'],
      [
        ['红苹果', 'p2 3 6 6 4 8 5 10 4 13 6 13 11 11 14 8 13 5 14 3 11;r3 10 8 3 4;r5 7 2 1 4;p4 7 4 8 2 13 2 11 4;r6 5 7 1 3'],
        ['青梨', 'e4 3 7 10 7;e4 5 3 6 8;r5 8 2 1 3;p5 8 3 10 1 13 2 11 4;r6 6 6 1 3;p7 4 11 11 11 10 13 6 14'],
        ['柑橘', 'e7 2 4 12 10;e2 4 5 9 8;r6 5 7 2 2;p4 8 4 10 2 14 2 12 4;r5 7 3 1 2'],
        ['西瓜切片', 'p5 2 5 14 5 13 10 10 13 6 13 3 10;p4 2 5 14 5 12 10 9 12 7 12 4 10;p2 3 5 13 5 12 9 9 11 7 11 4 9;r3 5 7 1 1;r3 10 7 1 1;r3 7 9 2 1'],
        ['香蕉串', 'p7 2 5 4 3 6 8 10 9 13 7 14 9 11 13 6 13 3 10;p6 3 5 5 7 7 9 11 10 9 12 5 10;r5 2 3 2 2;r5 12 7 2 1'],
        ['紫葡萄', 'e3 4 4 8 6;e3 3 7 10 4;e3 5 9 7 4;e3 7 11 3 3;r2 5 6 2 2;r2 9 8 2 2;r2 7 10 2 2;p4 7 5 6 2 10 2 12 3 9 5'],
        ['菠萝', 'e7 4 6 8 8;p4 4 3 7 4 8 1 9 4 12 3 10 7 6 7;r2 6 8 2 2;r2 9 10 2 2;r2 6 12 2 1;r6 9 7 1 2'],
        ['草莓', 'p2 3 6 5 4 11 4 13 6 12 10 9 14 7 14 4 11;p4 3 5 6 3 7 2 9 4 12 3 13 5 9 6 7 5 5 6;r6 5 7 1 1;r6 9 7 1 1;r6 7 10 1 1;r3 9 11 1 1'],
        ['蓝莓篮', 'r5 5 3 6 1;r5 4 4 1 4;r5 11 4 1 4;e5 3 6 5 4;e3 7 5 6 6;e3 5 6 5 4;p7 2 9 14 9 12 14 4 14;r6 3 10 10 1;r2 4 12 8 1'],
        ['樱桃双果', 'p5 4 9 5 6 9 3 10 3 8 5 12 8 11 9 8 6 6 8 6 9;p4 8 4 10 2 14 2 12 4;e3 8 8 6 6;e2 2 8 7 6;r6 4 9 2 1;r2 10 9 2 1']
      ]],
    ['甜品橱窗', '甜', ['#fae6dc','#eabfd4','#f28a97','#bd5c82','#8dd6b4','#755676','#fff3ce','#db9d68'],
      [
        ['草莓蛋糕', 'r7 3 8 10 6;r2 3 8 10 2;r6 3 11 10 1;p3 6 7 6 5 8 4 10 5 10 7;r4 8 3 1 2'],
        ['奶油甜甜圈', 'e7 2 3 12 11;e2 2 3 12 9;e0 6 6 4 4;r6 4 5 2 1;r4 10 5 2 1;r3 5 10 2 1;r6 9 10 2 1'],
        ['蓝莓马卡龙', 'e5 3 8 10 6;e3 3 3 10 7;r6 3 8 10 2;r2 5 5 4 1;r2 7 12 4 1'],
        ['巧克力冰筒', 'p7 4 8 12 8 8 15;r6 6 10 4 1;e5 3 2 10 8;e2 5 2 6 4;r5 4 7 8 2;r6 6 4 2 1'],
        ['焦糖布丁', 'p7 3 12 5 5 11 5 13 12 11 13 5 13;e5 5 4 6 3;r3 6 6 4 2;e6 1 12 14 3;r2 7 3 3 2'],
        ['蜜糖华夫饼', 'r7 3 3 10 10;r5 4 5 8 1;r5 4 8 8 1;r5 4 11 8 1;r5 6 4 1 8;r5 9 4 1 8;r6 7 5 4 3;r2 9 6 2 4'],
        ['薄荷纸杯蛋糕', 'p7 4 9 12 9 11 14 5 14;r5 6 11 1 2;r5 9 11 1 2;p4 3 9 5 6 7 5 7 3 9 4 10 6 12 7 13 9;r6 6 7 4 1'],
        ['果酱吐司', 'p7 3 5 5 3 11 3 13 5 12 7 12 13 4 13 4 7;r6 5 5 6 7;e3 5 6 6 5;r2 7 7 2 1'],
        ['汽水冰棒', 'r7 7 10 2 5;p4 4 4 6 2 10 2 12 4 12 11 4 11;r6 5 5 6 2;r2 4 8 8 3;r6 5 3 2 1'],
        ['奶油热可可', 'r5 10 7 4 4;r0 11 8 2 2;p3 3 7 11 7 10 13 4 13;e6 2 12 12 2;e7 3 6 8 3;r6 4 5 3 1;r6 7 3 1 2']
      ]],
    ['潮汐图鉴', '潮', ['#abdcdf','#72c4d1','#f78b78','#ec6d63','#52bda2','#28789f','#fff2bc','#ecc267'],
      [
        ['小丑鱼', 'p2 2 8 5 5 10 5 12 7 14 5 14 11 12 9 10 11 5 11;r6 6 5 2 6;r6 10 6 1 4;r5 4 7 1 1'],
        ['鲸鱼', 'e5 2 6 11 7;p5 10 8 14 5 15 6 15 8 12 10;r6 3 10 8 2;r6 4 8 1 1;p6 6 5 5 2 6 2 7 4 8 2 10 2 8 5'],
        ['寄居蟹', 'e3 4 7 8 5;e7 5 4 6 6;r6 7 5 2 2;p2 4 9 2 6 1 8 2 11 5 11;p2 11 9 13 6 15 7 14 11 11 11;r3 5 11 1 2;r3 10 11 1 2'],
        ['小海龟', 'e4 3 5 10 7;e7 5 6 6 5;e4 11 6 4 4;r5 13 7 1 1;p5 4 10 6 11 5 14 3 13;p5 9 10 11 10 13 13 11 14;r4 7 7 2 2'],
        ['粉色水母', 'e2 3 3 10 7;r3 3 8 10 2;p3 5 9 6 9 7 12 6 14 5 14 6 12;p3 8 9 9 9 10 13 9 15 8 15 9 12;r6 5 5 4 1'],
        ['橘色海星', 'p2 7 2 9 6 14 6 10 9 12 14 8 11 4 14 5 9 2 6 6 6;r7 7 6 2 3;r6 8 7 1 1'],
        ['扇贝', 'p2 2 6 4 3 7 2 10 2 13 4 14 7 10 12 10 14 6 14 6 12;p6 4 5 5 4 8 11 7 11;p7 7 3 8 3 9 11 8 11;p6 11 4 12 5 10 11 9 11'],
        ['蓝海马', 'p5 8 2 11 2 12 4 14 5 13 7 10 6 9 7 10 11 8 14 5 14 3 12 4 10 6 10 6 11 5 12 7 12 8 11 6 7 6 4;r6 9 4 1 1;r4 7 7 2 3'],
        ['珊瑚礁', 'p3 7 14 7 10 4 9 3 5 5 5 6 8 7 8 7 3 9 3 9 7 11 6 12 3 14 3 13 7 10 9 9 14;r4 2 12 2 2;r4 12 11 2 3;r7 2 14 12 1'],
        ['灯塔海湾', 'r5 0 11 16 5;p6 5 12 6 5 10 5 11 12;r3 6 7 4 2;r3 5 10 6 2;p3 5 5 8 2 11 5;r7 7 5 2 2;r6 1 13 4 1;r6 11 12 4 1']
      ]],
    ['林间手记', '林', ['#d8e4ad','#b8cd87','#e79854','#ac6c53','#77a55d','#3d775e','#f7eac4','#e9bc62'],
      [
        ['红顶蘑菇', 'r6 6 8 4 6;p3 2 8 4 4 7 3 10 3 13 5 14 8;r2 2 8 12 1;r6 6 5 2 1;r6 10 6 2 1;r4 2 13 12 1'],
        ['松果', 'p3 5 5 8 3 11 5 13 8 11 12 8 14 5 12 3 8;r2 5 7 6 1;r2 4 9 8 1;r7 6 11 4 1;p5 6 4 7 2 11 1 10 3 8 4'],
        ['橡树', 'r3 7 8 2 6;e5 2 3 12 8;e4 3 2 8 6;e4 8 5 6 4;r7 7 4 2 2;r4 3 14 10 1'],
        ['红狐狸', 'p2 2 3 6 5 10 5 14 3 13 10 8 14 3 10;p6 3 8 8 11 13 8 12 11 8 14 4 11;r5 5 8 1 1;r5 10 8 1 1;r5 7 11 2 1'],
        ['小木屋', 'r7 4 7 8 7;p3 2 7 8 2 14 7;r3 7 9 2 5;r6 5 9 1 2;r6 10 9 1 2;r4 2 14 12 1'],
        ['猫头鹰', 'p3 3 4 6 6 10 6 13 4 13 11 11 14 5 14 3 11;e6 4 6 4 4;e6 8 6 4 4;r5 5 7 2 2;r5 9 7 2 2;p7 7 9 9 9 8 11'],
        ['山间层峦', 'p4 0 13 5 5 9 12 12 7 16 13 16 16 0 16;p5 3 14 10 3 16 12 16 16 3 16;p6 8 6 10 3 12 6 11 7 10 6 9 7;e7 2 2 3 3'],
        ['松鼠', 'e3 8 3 6 9;e2 7 4 5 7;e2 4 7 6 7;e2 2 5 6 5;r2 3 4 1 2;r5 3 7 1 1;r6 4 10 3 2;r3 2 11 2 2'],
        ['落叶', 'p2 3 4 7 5 8 2 10 5 13 4 12 8 14 9 11 12 9 11 8 14 7 11 4 12 2 9 4 8;r3 7 9 2 5;p7 5 6 8 8 11 6 9 9 7 9'],
        ['林间火光', 'r5 0 13 16 3;r3 3 12 10 2;p2 4 12 4 8 6 9 8 3 10 7 11 5 13 10 11 12;p7 6 12 8 8 10 10 10 12;r6 8 10 1 2']
      ]],
    ['晴空邮票', '云', ['#b9e0e9','#90c9e2','#f28c86','#a97fb4','#7ec8bc','#4d83b4','#fff5d6','#efc96c'],
      [
        ['热气球', 'e2 3 2 10 10;e7 6 2 4 10;r5 6 11 1 2;r5 9 11 1 2;r3 6 13 4 2;r6 3 5 2 2'],
        ['剪尾风筝', 'p3 8 2 13 7 8 12 3 7;p2 8 2 8 7 3 7;p7 8 2 13 7 8 7;p4 8 7 13 7 8 12;r5 7 11 1 4;r6 5 13 4 1'],
        ['纸飞机', 'p6 2 6 14 3 11 13 8 9 5 12 5 8;p5 5 8 12 5 8 9 5 12;r4 2 12 2 1;r4 1 14 2 1'],
        ['云上彩虹', 'e2 1 2 14 12;e7 2 3 12 10;e4 3 4 10 8;e0 4 5 8 7;r0 0 8 16 6;e6 1 7 7 5;e6 8 8 7 5'],
        ['飞行信封', 'r6 5 5 9 7;p2 5 5 14 5 10 9 9 9;r3 2 7 2 1;r3 1 9 3 1;r7 2 11 2 1;r5 11 9 2 2'],
        ['小雨伞', 'p5 2 8 3 5 6 3 10 3 13 5 14 8;p4 5 8 6 4 8 3 10 5 11 8;r3 8 8 1 6;r3 6 13 3 1;r6 3 9 1 2;r6 12 10 1 2'],
        ['风车', 'r5 7 6 2 9;p3 8 7 4 6 2 3 6 3;p2 8 7 9 3 12 2 12 6;p7 8 7 12 8 14 11 10 11;p4 8 7 7 11 4 13 4 9;r6 7 6 2 2'],
        ['迁徙飞鸟', 'p5 2 5 6 6 8 9 10 6 14 5 12 8 9 11 7 11 4 8;p6 1 12 4 11 7 12 6 13 1 13;p6 10 3 12 2 15 3 14 4 10 4'],
        ['气象风向标', 'r5 7 2 2 13;p2 3 4 11 4 13 6 11 8 3 8 5 6;r6 8 5 3 2;r4 5 14 6 1;r6 3 10 2 1;r6 11 11 3 1'],
        ['落日飞船', 'e7 4 2 8 8;r2 0 8 16 3;e3 2 7 12 5;e5 4 9 8 4;r6 5 9 2 1;r6 9 9 2 1;r3 7 13 2 1']
      ]],
    ['花房四季', '花', ['#e4eaca','#bdcf9a','#ee8598','#ba6594','#85ba79','#4e8662','#fff1ca','#eac06a'],
      [
        ['郁金香', 'r5 7 7 2 7;p4 7 13 3 10 2 8 6 9 8 12;p4 8 13 10 9 14 8 12 12;p2 4 3 7 5 8 3 10 5 12 3 12 7 10 9 6 9 4 7'],
        ['盆栽仙人掌', 'p7 4 10 12 10 11 14 5 14;r3 3 10 10 2;e5 6 2 4 9;p4 7 8 4 8 3 6 3 4 5 4 5 6 7 6;p4 9 8 9 6 11 6 11 4 13 4 13 7 12 8;r2 7 2 2 1'],
        ['雏菊', 'r5 7 7 2 8;p4 8 12 11 10 14 10 12 13 8 13;e6 5 2 6 9;e6 3 4 10 5;e7 6 4 4 4'],
        ['紫藤', 'p5 1 3 5 2 12 3 15 1 15 3 12 5 5 4 1 5;e3 3 4 4 7;e3 9 4 4 9;e2 4 5 2 4;e2 10 6 2 4;r4 7 4 2 2'],
        ['向日葵', 'r5 7 7 2 8;p4 8 12 11 9 14 9 12 12 8 13;e7 2 2 12 9;e3 5 4 6 5;r6 6 5 2 1'],
        ['荷塘', 'r4 0 10 16 6;e5 2 10 12 4;p2 4 7 7 9 8 4 10 8 13 6 12 10 9 12 6 11;p6 6 9 8 7 10 9 8 11;r6 1 14 3 1;r6 12 13 3 1'],
        ['园艺喷壶', 'r3 6 5 6 5;r0 7 6 4 2;p5 3 8 12 8 13 12 11 14 4 14;p4 4 10 1 7 1 5 3 5 6 9;r6 6 10 4 1'],
        ['花束礼袋', 'p7 3 6 13 6 10 14 6 14;r5 7 5 2 6;e2 2 3 5 5;e3 9 2 5 5;e6 6 4 4 4;r2 6 10 4 2'],
        ['蝴蝶兰', 'r5 7 5 2 10;e3 2 3 6 5;e3 8 3 6 5;e2 4 6 4 4;e2 8 6 4 4;e6 6 4 4 3;p4 8 13 11 10 14 10 12 13'],
        ['温室', 'p5 2 7 6 3 11 3 14 7 14 14 2 14;p6 3 7 7 4 10 4 13 7 13 13 3 13;r5 7 4 1 10;r5 3 7 10 1;r4 4 10 3 3;r4 9 9 3 4;r2 10 9 2 1']
      ]],
    ['街角散步', '街', ['#ecddc7','#d2b8a0','#ef8467','#bb625c','#82ad9c','#456e76','#fff0c7','#e8aa58'],
      [
        ['面包店', 'r6 3 6 10 8;r3 2 4 12 3;r2 2 7 12 2;r6 4 7 2 2;r6 9 7 2 2;r5 9 10 3 4;r4 4 10 4 3;r7 5 11 2 1'],
        ['电车', 'r5 3 5 10 8;r7 2 7 12 5;r6 4 7 3 3;r6 9 7 3 3;r3 2 11 12 2;r5 4 13 2 1;r5 10 13 2 1;r5 6 3 4 1'],
        ['旧邮筒', 'p3 4 6 6 3 10 3 12 6 12 13 4 13;r2 4 6 8 2;r6 6 7 4 1;r5 6 13 4 2;r7 6 10 4 1'],
        ['雨夜窗户', 'r5 3 2 10 12;r6 4 3 8 10;r5 7 3 2 10;r5 4 7 8 1;p3 4 11 6 9 7 10 7 13 4 13;r2 10 9 1 3;r4 13 5 1 3'],
        ['街角钟楼', 'p5 5 5 8 2 11 5 11 14 5 14;r7 6 6 4 4;r6 7 6 2 3;r3 8 7 1 2;r6 7 11 2 3;r3 3 14 10 1'],
        ['小桥流水', 'r4 0 9 16 7;p3 1 9 4 6 7 5 9 5 12 6 15 9 15 11 12 11 10 8 6 8 4 11 1 11;r6 2 12 4 1;r6 9 13 5 1'],
        ['路灯长椅', 'r5 4 4 1 10;p5 2 5 3 2 6 2 7 5;r7 3 4 3 2;r3 7 10 7 2;r3 7 8 7 1;r5 8 12 1 2;r5 12 12 1 2'],
        ['街边花摊', 'r7 3 10 10 3;r5 4 13 2 2;r5 10 13 2 2;r5 4 5 1 5;r5 11 5 1 5;p2 2 6 4 3 12 3 14 6;r6 6 3 2 3;r6 10 3 2 3;r3 6 8 4 3;r4 7 7 2 2'],
        ['复古相机', 'r5 2 6 12 7;r3 2 8 12 4;r5 5 4 5 2;e6 5 6 6 6;e4 6 7 4 4;r7 3 7 2 1;r6 7 8 1 1'],
        ['剧场招牌', 'r5 7 11 2 4;r3 2 4 12 8;r7 3 5 10 6;r6 4 6 8 4;p2 7 6 10 8 7 10;r6 7 2 2 1;r6 12 2 1 1']
      ]],
    ['银河来信', '星', ['#536391','#45537c','#ef8c9a','#a38cd1','#84c9bd','#637bbc','#fff2c5','#e8b56e'],
      [
        ['火箭升空', 'p6 5 10 5 6 8 2 11 6 11 10 9 12 7 12;e5 7 5 3 3;p2 5 8 3 11 6 11 7 10;p2 11 8 13 11 10 11 9 10;p7 7 12 9 12 8 15'],
        ['土星光环', 'e7 3 3 10 10;r2 4 6 8 2;p6 1 10 4 7 5 8 3 10 5 10 12 7 13 5 15 6 14 8 7 12 2 12'],
        ['月面脚印', 'e6 2 2 12 12;e7 3 6 3 3;e7 9 3 3 3;e7 9 10 4 3;p5 6 4 8 5 8 9 6 8;r5 7 10 2 2'],
        ['卫星天线', 'r5 2 6 4 5;r5 10 6 4 5;r4 3 7 1 4;r4 12 7 1 4;r6 6 7 4 4;p7 6 5 10 5 8 7;r2 7 7 1 1;r6 13 3 1 1;r6 2 12 1 1'],
        ['飞碟访客', 'e4 5 4 6 6;e3 1 7 14 5;r5 3 10 10 2;r6 3 8 2 1;r6 7 9 2 1;r6 11 8 2 1;p7 7 12 9 12 11 15 5 15'],
        ['流星', 'p7 2 3 13 7 14 9 9 12 6 9;p2 1 5 10 8 9 10;p6 11 6 12 8 14 8 13 10 14 12 11 11 9 12 9 10 7 9 10 8'],
        ['太空头盔', 'p6 3 6 5 3 11 3 13 6 13 11 11 13 5 13 3 11;e5 4 5 8 6;r4 5 7 4 1;r2 12 8 2 3;r7 6 13 4 1'],
        ['星际探测车', 'r6 4 8 8 4;r7 6 6 4 3;r3 3 11 3 3;r3 7 11 3 3;r3 11 11 3 3;r4 9 4 1 3;p5 8 4 12 3 11 5;r2 6 9 3 1'],
        ['轨道空间站', 'r5 1 4 5 3;r5 10 4 5 3;r5 1 10 5 3;r5 10 10 5 3;r4 3 4 1 9;r4 12 4 1 9;r6 6 3 4 11;r7 4 7 8 3;r2 7 6 2 4'],
        ['星云漩涡', 'p5 1 8 4 4 9 3 14 6 15 9 12 13 6 14 2 11;p3 2 9 5 5 10 4 14 7 14 9 10 8 8 9 9 11 12 11 8 13 4 12;p2 4 9 7 6 11 6 11 7 8 7 6 9 7 11 5 11;r6 7 8 2 2']
      ]],
    ['小小伙伴', '伴', ['#f2ddba','#e5bf99','#e18d78','#a66a67','#8db39e','#5c7783','#fff0d5','#d6a35a'],
      [
        ['橘猫', 'p7 3 3 6 5 10 5 13 3 13 11 11 13 5 13 3 11;r2 4 5 2 2;r2 10 5 2 2;r5 5 8 1 1;r5 10 8 1 1;e6 6 9 4 3;r3 7 9 2 1'],
        ['垂耳小狗', 'e7 3 4 10 10;p3 2 5 5 4 6 7 5 10 2 10;p3 10 4 14 5 14 10 11 10 10 7;r5 6 7 1 1;r5 9 7 1 1;e6 5 9 6 4;r5 7 9 2 1'],
        ['兔兔', 'e6 4 6 8 8;r6 4 2 3 7;r6 9 1 3 8;r2 5 3 1 4;r2 10 2 1 4;r5 6 9 1 1;r5 9 9 1 1;r2 7 11 2 1'],
        ['小仓鼠', 'e3 2 4 4 4;e3 10 4 4 4;e7 3 5 10 9;e6 4 9 8 5;r5 5 8 1 1;r5 10 8 1 1;r2 7 10 2 1;r3 7 12 2 1'],
        ['黄鸭', 'e7 2 8 11 5;e7 7 3 6 7;r2 11 6 3 2;r5 10 5 1 1;e6 4 9 4 2;r4 2 13 12 1'],
        ['金鱼缸', 'p4 2 5 14 5 14 9 12 13 10 14 6 14 4 13 2 9;r6 2 4 12 2;p2 4 9 7 7 10 8 12 6 12 11 10 10 7 11;r5 5 8 1 1;r6 6 12 3 1'],
        ['小企鹅', 'e5 3 2 10 12;e6 5 5 6 8;p5 4 6 2 8 3 11 5 9;p5 12 6 14 8 13 11 11 9;r5 6 6 1 1;r5 9 6 1 1;r7 7 7 2 1;r7 5 13 6 1'],
        ['小羊', 'e6 3 4 10 8;e6 2 5 5 5;e6 9 5 5 5;e3 5 6 6 6;r3 5 11 2 3;r3 9 11 2 3;r6 6 8 1 1;r6 9 8 1 1;r2 7 10 2 1'],
        ['鹦鹉', 'e4 4 4 8 8;e2 6 2 6 6;p4 7 9 10 9 9 14 6 15;r7 11 5 3 2;r5 10 4 1 1;e6 5 7 3 4;r3 3 12 10 1'],
        ['柴犬邮差', 'p7 3 3 6 5 10 5 13 3 13 10 11 13 5 13 3 10;p6 3 9 6 8 8 10 10 8 13 9 11 13 5 13;r5 5 7 1 1;r5 10 7 1 1;r5 7 10 2 1;r4 5 13 6 2;r2 7 13 2 2']
      ]],
    ['节庆巡游', '庆', ['#d8bdcc','#c09abb','#ed756c','#a85484','#73b8a2','#645b93','#fff0ca','#efb952'],
      [
        ['新年灯笼', 'e2 3 4 10 8;r3 6 4 1 8;r3 9 4 1 8;r7 5 3 6 2;r7 5 11 6 2;r6 7 13 2 2'],
        ['月下团圆', 'e6 3 2 10 10;p5 1 12 5 10 7 11 9 9 15 12 15 15 1 15;e7 6 11 4 3;r2 7 11 2 1'],
        ['端午龙舟', 'r4 0 12 16 4;p3 2 9 13 9 15 5 16 6 15 10 12 13 5 13;p7 2 9 1 6 3 5 6 6 5 8 4 9;r6 3 6 1 1;r2 6 7 2 2;r2 9 7 2 2;r6 1 14 4 1'],
        ['孔明灯', 'p7 4 3 6 2 10 2 12 3 12 9 10 11 6 11 4 9;r2 7 2 2 8;r6 5 4 1 4;r5 6 10 4 1;r2 7 11 2 2;r6 3 13 1 1;r6 12 12 1 1'],
        ['蝴蝶面具', 'p3 2 4 7 6 8 7 9 6 14 4 13 10 11 12 8 10 5 12 3 10;p6 3 6 7 7 6 9 4 8;p6 13 6 9 7 10 9 12 8;r7 7 9 2 1'],
        ['冬日礼物', 'r2 3 7 10 7;r3 2 6 12 3;r7 7 6 2 8;p7 8 6 4 5 4 3 6 3 8 5 10 3 12 3 12 5;p6 5 3 6 3 8 5 7 5;r6 10 4 1 1'],
        ['烟花之夜', 'r5 0 0 16 16;p2 7 2 9 2 9 5 12 4 13 6 10 7 13 9 12 11 9 9 9 13 7 13 7 9 4 11 3 9 6 7 3 6 4 4 7 5;r7 7 6 2 2;r6 2 3 1 1;r6 13 3 1 1;r6 13 12 1 1;r4 4 13 1 1'],
        ['节日糖葫芦', 'r6 7 2 2 13;e2 5 2 6 4;e3 5 6 6 4;e2 5 10 6 4;r7 6 3 2 1;r7 6 7 2 1;r7 6 11 2 1'],
        ['花车游行', 'r4 2 9 12 4;r6 3 10 10 1;r5 4 12 2 2;r5 10 12 2 2;e2 3 5 5 5;e7 8 4 5 6;r3 7 3 2 6;r6 5 6 1 1;r6 10 5 1 1'],
        ['百关礼炮', 'p3 2 13 5 5 11 11 3 15;p2 3 12 5 7 9 11 5 13;p6 5 5 6 4 12 10 11 11;p7 8 5 10 1 12 2 10 5;p4 12 6 15 4 16 6 13 8;r6 12 2 1 1;r2 13 10 2 1;r7 6 2 1 2']
      ]]
  ]

  const chapters = galleries.map(([name, icon, palette, paintings], index) => ({
    number: index + 1, name, icon, palette, paintings: paintings.map(([title]) => title)
  }))
  const cache = new Map()

  function randomFor(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 4294967296
    }
  }

  function inPolygon(x, y, points) {
    let inside = false
    for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
      const [ax, ay] = [points[i], points[i + 1]]
      const [bx, by] = [points[j], points[j + 1]]
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside
    }
    return inside
  }

  function paint(recipe, size, number, variant) {
    const shapes = recipe.split(';').map(command => {
      const [kind, color] = command
      const values = command.slice(2).trim().split(' ').map(Number)
      const [left, top, width, height] = values
      return {
        color: Number(color),
        contains(x, y) {
          if (kind === 'p') return inPolygon(x, y, values)
          const u = (x - left) / width
          const v = (y - top) / height
          return kind === 'r' ? u >= 0 && u < 1 && v >= 0 && v < 1 :
            (u - .5) ** 2 + (v - .5) ** 2 <= .25
        }
      }
    })
    return Array.from({ length: size * size }, (_, index) => {
      const x = (index % size + .5) * 16 / size
      const y = (Math.floor(index / size) + .5) * 16 / size
      let color = Number(y >= (number % 3 === 0 ? 11 : 12))
      const artX = variant % 2 ? 16 - x : x
      for (const shape of shapes) if (shape.contains(artX, y)) color = shape.color
      return color
    })
  }

  function carveRoute(level) {
    const board = Engine.makeBoard(level)
    const route = []
    const random = randomFor(level.seed)
    while (board.left) {
      const directions = level.number <= 3 ? ['h'] : ['h', 'v']
      const runs = Engine.strips(board, directions)
      let best
      let bestValue = -Infinity
      for (const run of runs) {
        const opened = run.cells.reduce((total, cell) => total + (board.top[cell] >= 0 ? 1 : 0), 0)
        const value = run.cells.length * 3 + opened * .12 + random() +
          (run.color === route.at(-1)?.color && run.dir === route.at(-1)?.dir ? .85 : 0)
        if (value > bestValue) {
          best = run
          bestValue = value
        }
      }
      const { index, dir, side, color, cells } = best
      route.push({ index, dir, side, color, count: cells.length, cells })
      Engine.lift(board, cells)
    }
    return route
  }

  function addIce(level, route) {
    const earlier = new Int16Array(level.top.length).fill(-1)
    route.forEach((cut, step) => {
      for (const cell of cut.cells) if (earlier[cell] < 0) earlier[cell] = step
    })
    const random = randomFor(level.seed * 23)
    const candidates = []
    for (let cell = 0; cell < earlier.length; cell++) {
      const adjacent = [[1, 0], [-1, 0], [0, 1], [0, -1]]
        .map(([dx, dy]) => Engine.neighbor(level.size, cell, dx, dy))
      if (adjacent.some(other => other >= 0 && earlier[other] < earlier[cell])) {
        const art = level.top[cell] > 1 ? .5 : 0
        candidates.push({ cell, score: random() + art })
      }
    }
    candidates.sort((a, b) => b.score - a.score)
    for (const { cell } of candidates.slice(0, 7 + Math.floor((level.number - 46) / 7))) {
      level.ice[cell] = 1
    }
  }

  function deal(level) {
    const random = randomFor(level.seed * 3)
    const queues = [[], [], []]
    let group = new Map()
    let batch = 0
    let used = 0
    let id = 0

    function flush() {
      const cards = Array.from(group.values()).reverse()
      for (let index = 0; index < cards.length; index++) {
        const lane = (batch + index) % queues.length
        const card = cards[index]
        queues[lane].push(Object.freeze({
          id: ++id, color: card.color, quota: card.quota,
          blind: level.number >= 21 && queues[lane].length > 0 && random() < .45
        }))
      }
      batch++
      group = new Map()
      used = 0
    }

    // 从答案的条带累计配额，按批倒序发牌，令相同颜色的远近配额互相穿插。
    for (const cut of level.route) {
      const key = cut.color + cut.dir
      if (used >= 10 || (group.size >= (level.number <= 5 ? 3 : 4) && !group.has(key))) flush()
      if (!group.has(key)) group.set(key, { color: cut.color, quota: 0 })
      group.get(key).quota += cut.count
      used++
    }
    if (group.size) flush()
    return queues.map(Object.freeze)
  }

  function build(number, variant = 0) {
    const chapter = Math.floor((number - 1) / 10)
    const [, , palette, pictures] = galleries[chapter]
    const [title, recipe] = pictures[(number - 1) % 10]
    const size = number <= 20 ? 14 : number <= 45 ? 15 : 16
    const seed = number * 127 + variant * 997
    const top = paint(recipe, size, number, variant)
    const lower = Array(top.length).fill(-1)
    const ice = Array(top.length).fill(0)
    const underColor = [1, 6, 7, 4][seed % 4]
    if (number >= 4) {
      const width = number < 21 ? 5 : number < 46 ? 7 : 8
      const left = Math.floor((size - width) / 2) + (seed % 3 - 1)
      const start = 4 + seed % 3
      for (let y = start; y < start + width - 1; y++) {
        for (let x = left; x < left + width; x++) lower[y * size + x] = underColor
      }
    }
    const level = { number, chapter, title, size, palette, seed, top, lower, ice }
    const route = carveRoute(level)
    if (number >= 46) addIce(level, route)
    level.route = route.map(({ index, dir, side, color, count }) => ({ index, dir, side, color, count }))
    level.queues = deal(level)
    for (const array of [top, lower, ice, level.route, level.queues]) Object.freeze(array)
    return Object.freeze(level)
  }

  function get(number) {
    if (!Number.isInteger(number) || number < 1 || number > 100) return null
    if (!cache.has(number)) cache.set(number, build(number))
    return cache.get(number)
  }

  function daily(date = new Date()) {
    const key = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0')].join('-')
    const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000)
    return { key, level: build(46 + day % 55, day) }
  }

  return { chapters, get, daily }
})
