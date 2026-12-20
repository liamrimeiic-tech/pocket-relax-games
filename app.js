(function () {
  'use strict';

  // 生成 1..count 的数字关卡 ID 列表。
  const numbered = count => Array.from({ length: count }, (_, index) => index + 1);
  // 素手陶轮 20 款名瓷器型 ID。
  const potteryIds = [
    'plum', 'yuhuchun', 'lotus', 'tea', 'gourd',
    'eared', 'general', 'ring', 'mallet', 'incense',
    'stem', 'washer', 'moon', 'zun', 'six',
    'garlic', 'brush', 'olive', 'bowl', 'pear'
  ];

  const games = [
    {
      id: 'peel-roll-flagship',
      cover: 'peel',
      group: 'flagship',
      badge: '百关旗舰 · 100 关',
      name: '彩漆铲卷',
      description: '单指推铲卷起多层彩漆皮，搭配十主题画廊与三星评级，越推越解压。',
      key: 'peel-flagship-progress-v1',
      total: 100,
      count: save => {
        if (!save.completed || typeof save.completed !== 'object' || Array.isArray(save.completed)) return 0;
        let done = 0;
        for (const [level, cuts] of Object.entries(save.completed)) {
          const n = Number(level);
          if (String(n) === level && Number.isInteger(n) && n >= 1 && n <= 100 && Number.isInteger(cuts) && cuts > 0) {
            done += 1;
          }
        }
        return done;
      }
    },
    {
      id: 'chroma-pipette-flagship',
      cover: 'pipette',
      group: 'flagship',
      badge: '百关旗舰 · 100 关',
      name: '彩墨滴管',
      description: '虹吸调取釉瓷彩墨填满目标图纹，手感清脆顺滑，百幅釉画逐一收入藏廊。',
      key: 'pipette-flagship-progress-v1',
      total: 100,
      count: save => {
        if (!Array.isArray(save.collected)) return 0;
        const valid = new Set();
        for (const item of save.collected) {
          if (Number.isInteger(item) && item >= 1 && item <= 100) valid.add(item);
        }
        return valid.size;
      }
    },
    {
      id: '01-bubble-film',
      cover: 'bubble',
      group: 'newwave',
      badge: '物理手感 · 20 关',
      name: '贴膜去气泡',
      description: '用软刮板推动气泡向边缘融合并“噗啪”排出，再用热风抚平细小残泡。',
      key: 'film-light-workshop.v1',
      total: 20,
      levels: numbered(20),
      field: 'completed'
    },
    {
      id: '10-pottery-wheel',
      cover: 'pottery',
      group: 'newwave',
      badge: '触感新赛道 · 20 关',
      freeMode: '含自由拉坯',
      name: '素手陶轮',
      description: '在飞转陶轮上推拉收腰塑出二十款名瓷器型，再淋上名釉入窑成器。',
      key: 'sushou-pottery-wheel-v1',
      total: 20,
      count: save => {
        if (!Array.isArray(save.shelf)) return 0;
        const allowed = new Set(potteryIds);
        const valid = new Set();
        for (const piece of save.shelf) {
          if (piece && typeof piece.levelId === 'string' && allowed.has(piece.levelId)) valid.add(piece.levelId);
        }
        return valid.size;
      }
    },
    {
      id: '46-color-pour',
      cover: 'pour',
      group: 'newwave',
      badge: '舒缓解谜 · 60 关',
      name: '瓶子倒颜色',
      description: '经典倒液分色玩法，六十关循序渐进，清脆水声与玻璃反光手感饱满。',
      key: 'color-pour-save-v1',
      total: 60,
      levels: numbered(60).map(n => 'pour-' + String(n).padStart(2, '0')),
      field: 'completed'
    },
    {
      id: '60-kinetic-sand',
      cover: 'sand',
      group: 'newwave',
      badge: '切块解压 · 20 关',
      name: '动力沙切块',
      description: '挥刀顺滑切开多层彩沙砖，聆听颗粒窸窣散落声，修出工整几何切面。',
      key: 'kinetic-sand-save-v1',
      total: 20,
      levels: numbered(20).map(n => 'ksand-' + String(n).padStart(2, '0')),
      field: 'completed'
    },
    {
      id: '71-paper-cut',
      cover: 'papercut',
      group: 'newwave',
      badge: '非遗手作 · 20 关',
      freeMode: '含自由剪纸',
      name: '非遗剪纸窗花',
      description: '折角叠好大红宣纸沿镂空参考线剪裁，徐徐展平欣赏对称透光窗花。',
      key: 'paper-cut-save-v1',
      total: 20,
      levels: numbered(20).map(n => 'cut-' + String(n).padStart(2, '0')),
      field: 'completed'
    },
    {
      id: '81-sand-pendulum',
      cover: 'pendulum',
      group: 'newwave',
      badge: '谐振物理 · 20 关',
      freeMode: '含自由沙盘',
      name: '沙摆绘纹',
      description: '调好双股悬索谐振比，拉偏铜漏斗起摆倾泻细腻彩沙，绘出利萨如轨迹。',
      key: 'sand-pendulum-save-v1',
      total: 20,
      levels: numbered(20).map(n => 'pendul-' + String(n).padStart(2, '0')),
      field: 'completed'
    },
    {
      id: 'chroma-spark-flagship',
      cover: 'spark',
      group: 'flagship',
      badge: '百关旗舰 · 100 关',
      name: '焰心导火',
      description: '投入火种顺着外缘脉络烧穿嵌套纸雕色带，盲盒与引信连锁火花四溅。',
      key: 'spark-flagship-progress-v1',
      total: 100,
      count: save => {
        if (!Array.isArray(save.done)) return 0;
        const valid = new Set();
        for (const item of save.done) {
          if (Number.isInteger(item) && item >= 1 && item <= 100) valid.add(item);
        }
        return valid.size;
      }
    },
    {
      id: 'mag-snap-flagship',
      cover: 'magnet',
      group: 'flagship',
      badge: '百关旗舰 · 100 关',
      name: '彩磁引力',
      description: '投放电磁核隔空吸取外缘同色铁片，双极共振连锁清空百幅实验盘面。',
      key: 'magnet-flagship-progress-v1',
      total: 100,
      count: save => {
        if (!Array.isArray(save.cleared)) return 0;
        const valid = new Set();
        for (const item of save.cleared) {
          if (Number.isInteger(item) && item >= 1 && item <= 100) valid.add(item);
        }
        return valid.size;
      }
    },
    {
      id: '42-coffee-latte',
      cover: 'latte',
      group: 'newwave',
      badge: '治愈手作 · 20 关',
      freeMode: '含自由吧台',
      name: '咖啡拉花',
      description: '沿着温热油脂轻倒奶泡，挥动拉花针勾出郁金香与心形，端出二十杯拿铁。',
      key: 'coffee-latte-save-v1',
      total: 20,
      levels: numbered(20).map(n => 'latte-' + String(n).padStart(2, '0')),
      field: 'completed'
    },
    {
      id: '78-cloud-sculpt',
      cover: 'cloud',
      group: 'newwave',
      badge: '治愈空间 · 20 关',
      freeMode: '含自由捏云天',
      name: '晴空捏云彩',
      description: '柔风推聚软绵白云团捏出小羊鲸鱼剪影，在四色晴空中微笑着飘过远山。',
      key: 'cloud-sculpt-save-v1',
      total: 20,
      levels: numbered(20).map(n => 'cloud-' + String(n).padStart(2, '0')),
      field: 'completed'
    },
    {
      id: '82-fruit-peel',
      cover: 'fruitpeel',
      group: 'newwave',
      badge: '物理手感 · 20 关',
      name: '果皮一刀削',
      description: '压刀沿水果旋削不断裂螺旋长果皮，断皮可平滑续削，露出水光果肉入盘。',
      key: 'fruit-peel-save-v1',
      total: 20,
      levels: numbered(20).map(n => 'peel-' + String(n).padStart(2, '0')),
      field: 'completed'
    },
    {
      id: '84-matcha-whisk',
      cover: 'matcha',
      group: 'newwave',
      badge: '宋风茶席 · 20 关',
      freeMode: '含自由点茶',
      name: '茶筅点茶打沫',
      description: '筛粉注汤后执竹茶筅高频 W 字击拂蟹眼青沫，收筅聚出月牙浮丘奉茶。',
      key: 'matcha-whisk-save-v1',
      total: 20,
      levels: numbered(20).map(n => 'matcha-' + String(n).padStart(2, '0')),
      field: 'completed'
    },
    {
      id: '85-tile-clean',
      cover: 'tile',
      group: 'newwave',
      badge: '高压解压 · 20 关',
      name: '高压洗砖去苔',
      description: '切换宽扇水幕与强力旋喷冲刷厚苔泥垢，找回残斑收尾显露彩釉花砖。',
      key: 'tile-clean-save-v1',
      total: 20,
      levels: numbered(20).map(n => 'tile-' + String(n).padStart(2, '0')),
      field: 'completed'
    },
    {
      id: '86-origami-star',
      cover: 'star',
      group: 'newwave',
      badge: '折纸手作 · 20 关',
      freeMode: '含自由折星瓶',
      name: '折纸幸运星',
      description: '五角打结顺边缠折彩纸条，指腹轻捏鼓成饱满立体星投入玻璃星瓶封塞。',
      key: 'origami-star-save-v1',
      total: 20,
      levels: numbered(20).map(n => 'ostar-' + String(n).padStart(2, '0')),
      field: 'completed'
    }
  ].map(game => ({ ...game, entry: './games/' + game.id + '/index.html' }));

  const totalLevels = games.reduce((sum, game) => sum + game.total, 0);

  function countProgress(game, storage) {
    try {
      const raw = storage && typeof storage.getItem === 'function' ? storage.getItem(game.key) : null;
      if (!raw) return 0;
      const save = JSON.parse(raw);
      if (!save || typeof save !== 'object' || Array.isArray(save)) return 0;
      if (typeof game.count === 'function') return Math.min(game.total, Math.max(0, game.count(save)));
      const list = save[game.field];
      if (!Array.isArray(list)) return 0;
      const doneSet = new Set(list);
      return game.levels.filter(id => doneSet.has(id)).length;
    } catch {
      return 0;
    }
  }

  function readProgress(storage) {
    const counts = Object.fromEntries(games.map(game => [game.id, countProgress(game, storage)]));
    const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
    return { counts, total };
  }

  function mount(doc, view) {
    const byId = id => doc.getElementById(id);
    const grid = byId('game-grid');
    const tpl = byId('card-tpl');
    const filterButtons = [...doc.querySelectorAll('[data-filter]')];
    const totalProgressEl = byId('total-progress');
    const totalMeterEl = byId('total-meter');
    const offlineStatusEl = byId('offline-status');
    const themeBtn = byId('theme-toggle');
    const THEME_KEY = 'pocket-relax-theme-v1';

    totalMeterEl.max = totalLevels;

    const cards = games.map(game => {
      const card = tpl.content.firstElementChild.cloneNode(true);
      card.dataset.group = game.group;
      card.dataset.game = game.id;
      const link = card.querySelector('.card-link');
      link.href = game.entry;
      link.setAttribute('aria-label', '打开《' + game.name + '》');
      card.querySelector('use').setAttribute('href', '#cover-' + game.cover);
      card.querySelector('.card-badge').textContent = game.badge;
      const freeEl = card.querySelector('.card-free');
      if (game.freeMode) {
        freeEl.textContent = game.freeMode;
        freeEl.hidden = false;
      }
      card.querySelector('.card-title').textContent = game.name;
      card.querySelector('.card-desc').textContent = game.description;
      const meter = card.querySelector('progress');
      meter.max = game.total;
      meter.setAttribute('aria-label', game.name + '通关进度');
      return { game, card, countEl: card.querySelector('.card-count'), meter };
    });

    grid.append(...cards.map(item => item.card));

    function refreshProgress() {
      let storage = null;
      try { storage = view.localStorage; } catch { storage = null; }
      const { counts, total } = readProgress(storage);
      totalProgressEl.textContent = total + ' / ' + totalLevels + ' 关';
      totalMeterEl.value = total;
      for (const { game, countEl, meter } of cards) {
        const done = counts[game.id];
        countEl.textContent = done + ' / ' + game.total + ' 关';
        meter.value = done;
      }
    }

    function applyFilter(selectedBtn) {
      const group = selectedBtn.dataset.filter;
      for (const btn of filterButtons) btn.setAttribute('aria-pressed', String(btn === selectedBtn));
      for (const { game, card } of cards) {
        card.hidden = !(group === 'all' || game.group === group);
      }
    }

    for (const btn of filterButtons) {
      btn.addEventListener('click', () => applyFilter(btn));
    }

    function applyTheme(theme) {
      doc.documentElement.dataset.theme = theme;
      const isDark = theme === 'dark';
      themeBtn.textContent = isDark ? '浅色' : '深色';
      themeBtn.setAttribute('aria-label', isDark ? '切换到浅色模式' : '切换到深色模式');
      const meta = doc.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', isDark ? '#15161c' : '#f5f3ee');
    }

    let initialTheme = 'dark';
    try {
      const savedTheme = view.localStorage.getItem(THEME_KEY);
      if (savedTheme === 'light' || savedTheme === 'dark') {
        initialTheme = savedTheme;
      } else if (view.matchMedia && view.matchMedia('(prefers-color-scheme: light)').matches) {
        initialTheme = 'light';
      }
    } catch {
      // 忽略本地存储读取异常。
    }
    applyTheme(initialTheme);

    themeBtn.addEventListener('click', () => {
      const next = doc.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try { view.localStorage.setItem(THEME_KEY, next); } catch { /* 忽略写入异常 */ }
    });

    view.addEventListener('pageshow', refreshProgress);
    view.addEventListener('focus', refreshProgress);
    refreshProgress();

    // 注册离线 Service Worker，使手机首次加载后支持断网游玩。
    if ('serviceWorker' in view.navigator) {
      view.navigator.serviceWorker.register('./sw.js', { scope: './' })
        .then(() => {
          offlineStatusEl.textContent = '已启用离线缓存 · 首次打开后断网也可玩';
        })
        .catch(() => {
          offlineStatusEl.textContent = '当前环境暂不支持离线缓存，但仍可在线畅玩';
        });
    } else {
      offlineStatusEl.textContent = '当前浏览器不支持离线缓存，进度仍保存在本地';
    }
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { games, totalLevels, countProgress, readProgress };
  } else {
    mount(document, window);
  }
}());
