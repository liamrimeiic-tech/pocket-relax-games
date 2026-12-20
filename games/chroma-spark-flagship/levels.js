(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else if (typeof define === 'function' && define.amd) define(['./engine'], factory);
  else root.SparkLevels = factory(root.SparkEngine);
}(typeof globalThis === 'object' ? globalThis : this, function (Engine) {
  'use strict';

  const CHAPTERS = [
    { name: '初燃纸雕', motif: '花叶', colors: [3, 0, 1, 5, 2, 4], names: ['琥珀叶脉', '双生花苞', '向阳小扇', '栗色桐叶', '金边四瓣', '秋灯折花', '朱砂海棠', '薄暮银杏', '暮红花信', '纸苑长春'] },
    { name: '风过翅影', motif: '蝶翅', colors: [3, 2, 0, 1, 5, 4], names: ['蓝翼初展', '石榴凤蝶', '雨后蛾影', '褐羽蝶结', '软风蝶裙', '紫窗扑翼', '银粉双翅', '薄翅绒灯', '夜游粉蝶', '万花蝶谱'] },
    { name: '灯市藏色', motif: '花灯', colors: [0, 1, 3, 5, 2, 4], names: ['青穗小灯', '十字宫灯', '折骨莲灯', '夜市葫芦', '蝉翼纱灯', '云纹走马灯', '重檐珠灯', '鸳鸯双笼', '朱檐流苏', '上元百灯'] },
    { name: '山腹回声', motif: '山嶂', colors: [2, 4, 3, 5, 1, 0], names: ['雾绕双峰', '青岭天池', '松石幽谷', '雪井藏春', '三叠山门', '月下石径', '绝壁寻灯', '横云栈道', '群峰回响', '千岩一线'] },
    { name: '潮痕深处', motif: '潮贝', colors: [2, 3, 1, 0, 5, 4], names: ['浅滩月贝', '螺旋白沫', '逆流潮窗', '雾海贝脊', '鲛绡回纹', '荧潮之耳', '涡心明珠', '礁洞鸣钟', '鲸落微光', '回浪长歌'] },
    { name: '金星埋骨', motif: '古器', colors: [3, 1, 0, 5, 2, 4], names: ['裂纹铜镜', '照夜轮盘', '兽首环璧', '青铜漏壶', '双耳纹鼎', '星镶骨匣', '雪纹镜背', '失火罗盘', '积年金匣', '万烛归一'] },
    { name: '飞羽焰冠', motif: '羽鸟', colors: [0, 3, 1, 5, 2, 4], names: ['雨燕折翼', '金雉踏风', '暮羽回头', '长尾翎焰', '朱鹭俯水', '白鹤摘星', '苍鹰绕月', '凤翅叠金', '百翎回旋', '云上火冠'] },
    { name: '暗海珊瑚', motif: '海枝', colors: [2, 0, 4, 5, 3, 1], names: ['珊瑚碎光', '岚潮枝扇', '白礁红焰', '海葵张伞', '深海紫树', '盐枝侧影', '鲸歌珊庭', '镜海分叉', '冷潮繁枝', '无光花海'] },
    { name: '星盘纵深', motif: '星体', colors: [3, 2, 1, 5, 0, 4], names: ['苍紫行星', '辰光环流', '月食回廊', '南星暗面', '偏轨彗尾', '两极辉光', '四芒星图', '星尘反照', '紫晕星门', '天海同辉'] },
    { name: '终焰天工', motif: '殿阁', colors: [0, 3, 1, 5, 2, 4], names: ['地脉拱门', '叠檐灯楼', '金廊残照', '回字中庭', '绝顶望台', '雁塔星图', '云窟烛宫', '日升长殿', '百间火阙', '焰心天工'] }
  ];

  const cache = new Map();
  let dailyCache;
  const ellipse = (x, y, w, h) => Math.hypot(x / w, y / h);
  const diamond = (x, y, w, h) => Math.abs(x / w) + Math.abs(y / h);
  const box = (x, y, w, h) => Math.max(Math.abs(x / w), Math.abs(y / h));

  function silhouette(chapter, variant, x, y) {
    const side = variant % 2 ? -1 : 1;
    const swing = (variant % 5 - 2) * 0.055;
    const lift = (variant % 3 - 1) * 0.06;
    switch (chapter) {
      case 0: {
        const petals = 2 + variant % 4;
        const angle = Math.atan2(y, x) + variant * 0.27;
        const scallop = 0.93 + 0.1 * Math.cos(petals * angle);
        return (0.36 * diamond(x + swing * y, y, 0.96, 0.94) + 0.64 * ellipse(x + swing * y, y, 0.85, 0.84)) / scallop;
      }
      case 1: {
        const wing = Math.abs(x + swing * y);
        return Math.min(
          ellipse(wing - 0.43, y + 0.27 + wing * (0.45 + swing), 0.47, 0.47),
          ellipse(wing - 0.36, y - 0.22 - wing * 0.37, 0.39, 0.36 + lift),
          ellipse(x, y, 0.28, 0.7)
        );
      }
      case 2: {
        const body = ellipse(x, y + lift, 0.77 + swing, 0.73);
        const lid = diamond(x, y + 0.65, 0.48 + swing, 0.22);
        const tassel = box(x + (variant % 3 - 1) * 0.08, y - 0.70, 0.15 + Math.abs(swing), 0.22);
        return Math.min(body * 0.83 + box(x, y + lift, 0.8, 0.77) * 0.17, lid, tassel);
      }
      case 3:
        return Math.min(
          diamond(x + 0.32 * side, y + 0.21, 0.58, 0.77),
          diamond(x - (0.34 + swing) * side, y + lift, 0.65, 0.72),
          ellipse(x, y - 0.34, 0.89, 0.49),
          diamond(x, y, 0.56, 0.62)
        );
      case 4: {
        const fan = (x * side + swing) + 0.18 * y;
        const angle = Math.atan2(y + 0.29, fan);
        const scallop = 0.98 + 0.07 * Math.cos(angle * (6 + variant % 3));
        return Math.min(ellipse(fan, y + 0.15, 0.86, 0.72) / scallop, diamond(fan - 0.20, y - 0.39, 0.47, 0.47));
      }
      case 5: {
        const face = (variant % 3 === 0 ? diamond : ellipse)(x + swing * y, y, 0.74, 0.80);
        const ears = diamond(Math.abs(x) - 0.66, y - lift, 0.28, 0.33);
        const stand = box(x, y - 0.73, 0.41 + swing, 0.14);
        return Math.min(face, ears, stand);
      }
      case 6: {
        const sweep = x * side;
        const feather = (vx, vy, width) => ellipse(sweep - vx, y - vy - 0.53 * (sweep - vx), width, 0.21);
        return Math.min(ellipse(sweep + 0.12, y - 0.13, 0.60, 0.49),
          diamond(sweep + 0.56, y + 0.19, 0.43, 0.29), feather(0.27, -0.48 + lift, 0.61),
          feather(0.33 + swing, -0.17, 0.57), feather(0.37, 0.14, 0.51),
          ellipse(sweep, y + 0.08, 0.43, 0.55));
      }
      case 7: {
        const branch = Math.abs(x + swing * y);
        return Math.min(ellipse(x, y - 0.27, 0.69, 0.56),
          ellipse(branch - 0.39, y + 0.10 + branch * 0.62, 0.46, 0.23 + lift),
          ellipse(branch - 0.22, y + 0.29 + branch * 0.55, 0.31, 0.22),
          ellipse(x + swing, y + 0.27, 0.23, 0.60), diamond(x, y, 0.49, 0.51));
      }
      case 8: {
        const angle = Math.atan2(y, x) + variant * 0.45;
        const core = ellipse(x, y, 0.72, 0.73) / (0.95 + 0.15 * Math.cos(4 * angle));
        const halo = ellipse(x, y + x * side * (0.32 + swing), 0.94, 0.31 + lift);
        return Math.min(core, halo);
      }
      default: {
        const tower = box(x, y - 0.04, 0.61 + swing, 0.65);
        const roof = diamond(x, y + 0.45 + lift, 0.92, 0.43);
        const wings = box(Math.abs(x) - 0.61, y - 0.22, 0.30, 0.47);
        const step = box(x, y - 0.72, 0.82, 0.12);
        return Math.min(tower, roof, wings, step);
      }
    }
  }

  function sculpture(number, chapterIndex, variant, seed) {
    const chapter = CHAPTERS[chapterIndex];
    const [rim, wall, core, cut, vein, fleck] = chapter.colors;
    const size = number <= 20 ? 14 : number <= 45 ? 15 : 16;
    const cells = Array(size * size).fill(-1);
    const half = Math.floor(size / 2);
    const part = (variant * 3 + chapterIndex) % 8;
    const angle = (part - 3.5) * (chapterIndex === 9 ? 0.04 : 0.085);
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    for (let row = 0; row < size; row += 1) {
      for (let col = 0; col < size; col += 1) {
        const x = (2 * col + 1 - size) / size;
        const y = (2 * row + 1 - size) / size;
        const u = x * cosine - y * sine;
        const v = x * sine + y * cosine;
        const score = silhouette(chapterIndex, variant, u, v);
        if (score > 0.99) continue;
        const well = ellipse(u - (variant % 3 - 1) * 0.055, v - 0.025, variant % 3 ? 0.20 : 0.25, 0.17);
        const eye = ellipse(u + (variant % 2 ? -0.3 : 0.3), v + 0.18, 0.125, 0.11);
        if (well < 0.78 || (number > 35 && score < 0.65 && eye < 0.77)) continue;
        const ring = score + Math.cos(u * 8 - v * 6 + variant) * 0.035;
        let color = ring > 0.76 ? rim : ring > 0.53 ? wall : ring > 0.31 ? core : cut;
        if (well < 1.31) color = cut;
        if (ring > 0.40 && ring < 0.76 && variant > 0 && (row + 2 * col + variant) % (9 + variant % 4) === 0) color = fleck;
        cells[row * size + col] = color;
      }
    }

    // 把一条分叉脉络缝过色带，从轮廓露头，在内腔附近收针。
    const rotation = (chapterIndex + variant) % 4;
    function point(row, col) {
      if (rotation === 1) return col * size + size - 1 - row;
      if (rotation === 2) return (size - 1 - row) * size + size - 1 - col;
      if (rotation === 3) return (size - 1 - col) * size + row;
      return row * size + col;
    }
    const row = half - 2 + (variant % 3 - 1);
    const elbow = half - 3 + (variant % 2);
    const stitch = [];
    function sew(r, c) {
      const id = point(r, c);
      if (cells[id] < 0) return;
      cells[id] = vein;
      if (!stitch.includes(id)) stitch.push(id);
    }
    for (let col = 0; col <= elbow; col += 1) sew(row, col);
    for (let r = row; r <= half + 2; r += 1) sew(r, elbow);
    for (let col = elbow; col <= half + 2; col += 1) sew(half + 2, col);
    for (let r = row - 1; r <= row + 1; r += 1) sew(r, elbow - 1);
    for (let col = elbow; col <= half; col += 1) sew(row, col);

    const fuses = [];
    if (number >= 46) {
      const board = Engine.makeBoard(size, cells);
      const { edge } = Engine.exterior(board);
      const inside = cells.flatMap((color, id) => color >= 0 && !edge[id] ? [id] : []);
      const first = stitch.find(id => !edge[id]);
      if (first !== undefined) {
        fuses.push(first);
        const linkCount = number >= 76 ? 3 : number >= 55 || number === 46 ? 2 : 1;
        // 把后续金星沿同色内脉串起，让免费火锋能再接点下一颗。
        while (fuses.length < linkCount) {
          const current = fuses[fuses.length - 1];
          const next = board.neighbors[current].find(id => cells[id] === vein && !edge[id] && !fuses.includes(id));
          if (next === undefined) break;
          fuses.push(next);
        }
      }
      const rng = Engine.random(seed ^ 0xcafe51);
      const desired = Math.min(6, 2 + Math.floor((number - 46) / 12));
      while (inside.length && fuses.length < desired) {
        const id = inside.splice(Math.floor(rng() * inside.length), 1)[0];
        if (fuses.every(other => Math.abs(other % size - id % size) + Math.abs(Math.floor(other / size) - Math.floor(id / size)) >= 2)) fuses.push(id);
      }
    }
    return { size, cells, fuses, vein };
  }

  function carve(level, number, seed) {
    const board = Engine.makeBoard(level.size, level.cells, level.fuses);
    const rng = Engine.random(seed ^ 0x17f00d);
    const batches = [];
    let previous = Engine.PALETTE.map(() => -1);
    while (board.live) {
      const entries = Engine.entrances(board);
      const candidates = entries.flatMap((entry, color) => {
        if (entry < 0) return [];
        const quota = batches.length < 2 ? Engine.BATCH : 5 + Math.floor(rng() * 4);
        const plan = Engine.planBurn(board, color, quota, { entry });
        const depth = Math.max(...plan.steps.map(step => step.depth));
        const opensColor = batches.length && previous[color] < 0;
        const priority = !batches.length && color === level.vein ? 40 : 0;
        const score = priority + (opensColor ? 9 : 0) + plan.paid * 0.7 + depth * 0.5 + rng() * 4;
        return [{ plan, score }];
      });
      candidates.sort((a, b) => b.score - a.score);
      const { plan } = candidates[0];
      batches.push({ plan, entries });
      Engine.applyPlan(board, plan);
      previous = entries;
    }

    // 从空画回填烧掉的纸片。火种只认领付费格，引信格从对应颜色的账上扣掉。
    const restored = Array(level.cells.length).fill(-1);
    const cards = [];
    for (let index = batches.length - 1; index >= 0; index -= 1) {
      const { plan, entries } = batches[index];
      let quota = 0;
      for (const step of plan.steps) {
        restored[step.id] = step.color;
        if (step.kind === '火种') quota += 1;
      }
      if (restored[plan.entry] !== plan.color) throw new Error('反向回填的入口颜色不一致');
      cards.unshift({ id: index + 1, color: plan.color, quota, entries });
    }
    if (restored.some((color, id) => color !== level.cells[id])) throw new Error('反向配卡遗漏了纸片');

    const lanes = [[], [], []];
    const replay = [];
    let parked = 0;
    for (let index = 0; index < cards.length;) {
      const first = cards[index];
      const waiting = [];
      const limit = number < 4 || (index === 0 && number < 21) ? 0 : number < 12 ? 1 : number < 46 ? 2 : 3;
      while (waiting.length < limit && index + 1 + waiting.length < cards.length) {
        const next = cards[index + 1 + waiting.length];
        if (first.entries[next.color] >= 0) break;
        waiting.push(next);
      }
      const min = Math.min(...lanes.map(lane => lane.length));
      const shortest = lanes.map((lane, id) => lane.length === min ? id : -1).filter(id => id >= 0);
      const laneNumber = shortest[Math.floor(rng() * shortest.length)];
      const lane = lanes[laneNumber];
      for (const { id, color, quota } of [...waiting, first]) {
        const blind = number >= 21 && lane.length > 0 && (lane.length === 1 || rng() < (number >= 46 ? 0.43 : 0.30));
        lane.push({ id, color, quota, blind });
        replay.push(laneNumber);
      }
      parked += waiting.length;
      index += waiting.length + 1;
    }
    return { lanes, replay, parked };
  }

  function build(number, chapterIndex, variant, seed, daily = '') {
    const shape = sculpture(number, chapterIndex, variant, seed);
    const { lanes, replay, parked } = carve(shape, number, seed);
    const chapter = CHAPTERS[chapterIndex];
    const level = {
      number, chapter: chapterIndex, name: daily ? `${chapter.names[variant]} · 日课` : chapter.names[variant],
      size: shape.size, cells: shape.cells, fuses: shape.fuses, lanes, replay, parked, daily
    };
    const game = Engine.createGame(level);
    for (const lane of level.replay) {
      if (!Engine.seat(game, lane).ok) throw new Error(`关卡 ${number} 的四槽回放中断`);
    }
    if (Engine.status(game) !== 'cleared' || game.lanes.some(lane => lane.length) || game.lamps.some(Boolean)) {
      throw new Error(`关卡 ${number} 没能用四槽完整闭合`);
    }
    return level;
  }

  function getLevel(number) {
    if (!Number.isInteger(number) || number < 1 || number > 100) throw new RangeError('关卡号须在 1 到 100 之间');
    if (!cache.has(number)) {
      cache.set(number, build(number, Math.floor((number - 1) / 10), (number - 1) % 10, Math.imul(number, 0x9e3779b1)));
    }
    return cache.get(number);
  }

  function dateKey(date = new Date()) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  }

  function getDaily(key = dateKey()) {
    if (dailyCache?.daily === key) return dailyCache;
    const seed = [...key].reduce((sum, digit) => (Math.imul(sum, 31) + digit.charCodeAt(0)) >>> 0, 0x7fe235);
    const rng = Engine.random(seed);
    const chapter = 5 + Math.floor(rng() * 5);
    const variant = Math.floor(rng() * 10);
    dailyCache = build(chapter * 10 + variant + 1, chapter, variant, seed, key);
    return dailyCache;
  }

  return { CHAPTERS, getLevel, getDaily, dateKey };
}));
