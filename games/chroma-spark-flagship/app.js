(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./engine.js'), require('./levels.js'), require('./audio.js'), require('./renderer.js'));
  } else if (typeof define === 'function' && define.amd) {
    define(['./engine', './levels', './audio', './renderer'], factory);
  } else {
    root.SparkApp = factory(root.SparkEngine, root.SparkLevels, root.SparkAudio, root.SparkRenderer);
    root.SparkApp.mount(root.document, root);
  }
}(typeof globalThis === 'object' ? globalThis : this, function (Engine, Levels, Audio, Renderer) {
  'use strict';

  const STORAGE = 'spark-flagship-progress-v1';
  const skins = ['indigo', 'lacquer', 'celadon'];
  const lanes = ['左列', '中列', '右列'];
  const chinese = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  const normalCanvasName = '可蔓燃的纸雕画作';
  const numberLabel = number => String(number).padStart(2, '0');
  const starLabel = stars => stars === 3 ? '★★★' : '★★☆';
  const gradeLabel = stars => stars === 3 ? '四槽无道具通关' : '辅助通关';

  function readProgress(root) {
    let saved;
    try { saved = JSON.parse(root.localStorage.getItem(STORAGE)); } catch { saved = null; }
    const done = [...new Set(Array.isArray(saved?.done) ? saved.done.filter(n => Number.isInteger(n) && n >= 1 && n <= 100) : [])];
    const stars = {};
    for (const number of done) {
      const rating = saved?.stars?.[number];
      if (rating === 2 || rating === 3) stars[number] = rating;
    }
    return {
      done, stars,
      daily: saved?.daily && typeof saved.daily === 'object' && !Array.isArray(saved.daily) ? saved.daily : {},
      current: Number.isInteger(saved?.current) && saved.current >= 1 && saved.current <= 100 ? saved.current : 1,
      muted: saved?.muted === true,
      speed: saved?.speed === 2 ? 2 : 1,
      skin: skins.includes(saved?.skin) ? saved.skin : skins[0]
    };
  }

  function mount(document, root) {
    const byId = id => document.getElementById(id);
    const progress = readProgress(root);
    const canvas = byId('paper');
    const renderer = Renderer.create(canvas);
    const audio = Audio.create();
    const gallery = byId('gallery');
    const reward = byId('reward');
    const victory = byId('victory');
    const tools = [...byId('tools').querySelectorAll('[data-tool]')];
    let game;
    let sizeAtStart;
    let busy = false;
    let run = 0;
    let auto = false;
    let timer;
    let suspended;
    let selected = '';
    let target = -1;
    let heldPeek;
    let inactive = document.hidden;
    let message = '';
    let tone = '';

    function save() {
      try {
        root.localStorage.setItem(STORAGE, JSON.stringify(progress));
        return true;
      } catch { return false; }
    }

    function unlocked() {
      let next = 1;
      while (next < 100 && progress.done.includes(next)) next += 1;
      return next;
    }

    function allowed(number) {
      return number === unlocked() || progress.done.includes(number);
    }

    function element(tag, className, content) {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (content !== undefined) node.textContent = content;
      return node;
    }

    function button(className, content) {
      const node = element('button', className, content);
      node.type = 'button';
      return node;
    }

    function display(text, color = '') {
      byId('message').textContent = text;
      byId('readout').dataset.tone = color;
    }

    function say(text, color = '') {
      message = text;
      tone = color;
      display(text, color);
    }

    function refreshDaily() {
      const complete = Boolean(progress.daily[Levels.dateKey()]);
      byId('daily-open').title = complete ? '今日挑战已完成' : '进入今日挑战';
      byId('daily-open').setAttribute('aria-label', byId('daily-open').title);
    }

    function showSettings() {
      audio.setMuted(progress.muted || inactive);
      const sound = byId('sound');
      sound.setAttribute('aria-pressed', String(!progress.muted));
      sound.title = progress.muted ? '开启音效' : '静音';
      sound.setAttribute('aria-label', sound.title);
      for (const speed of [1, 2]) byId(`speed-${speed}`).setAttribute('aria-pressed', String(progress.speed === speed));
      const toggle = byId('auto');
      toggle.setAttribute('aria-pressed', String(auto));
      toggle.replaceChildren(element('span', '', auto ? 'Ⅱ' : '▶'), document.createTextNode(auto ? ' 暂停演示' : ' 自动演示'));
      toggle.firstChild.setAttribute('aria-hidden', 'true');
    }

    function applySkin() {
      document.documentElement.dataset.skin = progress.skin;
      byId('skin').value = progress.skin;
      renderer.setSkin(progress.skin);
    }

    function renderChapter() {
      const { level } = game;
      const index = level.daily ? Math.floor((progress.current - 1) / 10) : level.chapter;
      const chapter = Levels.CHAPTERS[index];
      const grid = byId('chapter-grid');
      const buttons = [];
      byId('chapter-counter').textContent = `第${chinese[index]}章 · 共十章`;
      byId('chapter-name').textContent = chapter.name;
      for (let offset = 1; offset <= 10; offset += 1) {
        const number = index * 10 + offset;
        const done = progress.done.includes(number);
        const current = !level.daily && level.number === number;
        const tile = button(`level-dot${done ? ' done' : ''}${current ? ' current' : ''}${allowed(number) ? ' open' : ''}`, numberLabel(number));
        tile.disabled = !allowed(number);
        tile.dataset.level = number;
        tile.title = `第 ${number} 关 · ${chapter.names[offset - 1]}${tile.disabled ? ' · 未解锁' : ''}`;
        tile.setAttribute('aria-label', tile.title);
        if (current) tile.setAttribute('aria-current', 'step');
        buttons.push(tile);
      }
      grid.replaceChildren(...buttons);
      byId('work-count').textContent = `${progress.done.length} / 100`;
      byId('campaign-meter').setAttribute('aria-valuenow', progress.done.length);
      byId('campaign-meter').firstElementChild.style.width = `${progress.done.length}%`;
    }

    function renderHeading() {
      const { level } = game;
      const key = level.daily;
      byId('level-title').textContent = level.name.replace(/ · 日课$/, '');
      byId('breadcrumb').replaceChildren(
        element('b', '', key ? '今日挑战' : `第 ${numberLabel(level.number)} 关`),
        element('i'),
        element('span', '', key || `第${chinese[level.chapter]}章 · ${Levels.CHAPTERS[level.chapter].name}`)
      );
      byId('breadcrumb').children[1].setAttribute('aria-hidden', 'true');
      byId('campaign-back').hidden = !key;
      byId('daily-open').hidden = Boolean(key);
      byId('dimensions').textContent = `${level.size} × ${level.size}`;
      byId('mode-label').textContent = key && progress.daily[key] ? '今日已完成' : '纸雕画布';
      byId('fuse-key').hidden = !level.fuses.length;
      if (level.fuses.length) {
        byId('note-title').textContent = '引信增幅';
        byId('note-copy').textContent = '火锋碰到画里的金星时，最多赠送两格火，也能接着点亮下一颗星。';
      } else if (level.number >= 21) {
        byId('note-title').textContent = '盲盒显色';
        byId('note-copy').textContent = '带问号的火种到了队首才显色。给自己留一座空灯台，方便处理新牌。';
      } else {
        byId('note-title').textContent = '外缘起火';
        byId('note-copy').textContent = '同色纸片四向相连。火从外缘分叉入内，可以一举穿透包着内腔的色带。';
      }
    }

    function cardTint(node, color) {
      const palette = Engine.PALETTE[color];
      node.style.setProperty('--card-ink', palette.ink);
      node.style.setProperty('--card-light', palette.light);
      node.style.setProperty('--card-line', palette.ink + '80');
      node.style.setProperty('--card-fill', palette.shade + '5c');
    }

    function renderControls(result) {
      const lampRoot = byId('lamps');
      const queueRoot = byId('queues');
      const focus = document.activeElement?.dataset.focus;
      const { board, level } = game;
      const used = game.lamps.filter(Boolean).length;
      const cleared = board.live === 0;
      const total = sizeAtStart - board.live;
      const available = Engine.openLamp(game) >= 0;
      byId('burn-readout').textContent = total;
      byId('burn-total').textContent = `/ ${sizeAtStart}`;
      byId('burn-meter').setAttribute('aria-valuemax', sizeAtStart);
      byId('burn-meter').setAttribute('aria-valuenow', total);
      byId('burn-meter').firstElementChild.style.width = `${total / sizeAtStart * 100}%`;
      byId('lamp-readout').textContent = `已占 ${used} / ${Engine.FREE_LAMPS + Number(game.extra)}`;
      byId('queue-readout').textContent = `剩余 ${game.lanes.reduce((sum, lane) => sum + lane.length, 0)} 枚`;

      lampRoot.replaceChildren(...game.lamps.map((card, index) => {
        const label = `第${chinese[index]}座灯台`;
        const extra = index === Engine.FREE_LAMPS;
        let lamp;
        if (extra && !game.extra) {
          lamp = button('lamp locked');
          lamp.append(element('b', '', '+'), element('span', '', '扩展'));
          lamp.title = '模拟激励解锁第五座灯台';
          lamp.disabled = cleared || auto;
        } else if (card) {
          lamp = button('lamp occupied');
          cardTint(lamp, card.color);
          lamp.append(element('i', 'seed-flame'), element('span', '', `${Engine.PALETTE[card.color].name} ${card.quota}`));
          lamp.title = `${label} · ${Engine.PALETTE[card.color].name}，剩余 ${card.quota} 格`;
          lamp.disabled = selected !== 'through' || auto;
        } else {
          lamp = button(`lamp empty${extra ? ' extra' : ''}`);
          lamp.append(element('span'));
          lamp.title = `${label} · 空位`;
          lamp.disabled = true;
        }
        if (result?.lamp === index) lamp.classList.add('arrived');
        lamp.setAttribute('aria-label', lamp.title);
        lamp.dataset.lamp = index;
        lamp.dataset.focus = `lamp-${index}`;
        return lamp;
      }));

      queueRoot.replaceChildren(...game.lanes.map((lane, index) => {
        const wrap = element('section', 'lane');
        const first = level.number === 1 && !level.daily;
        const opening = first ? !game.history.some(step => step.kind !== 'extra') : !game.history.length;
        const recommended = !auto && !selected && !level.daily && level.number <= 3 && opening && level.replay[0] === index;
        if (recommended) wrap.classList.add('recommended');
        const head = Engine.visibleCard(lane[0]);
        const title = element('div', 'lane-title');
        const peek = button('lane-peek', '预览');
        peek.dataset.peek = index;
        peek.setAttribute('aria-pressed', 'false');
        peek.setAttribute('aria-label', `预览${lanes[index]}火锋`);
        peek.disabled = auto || cleared || !head || selected === 'suction';
        title.append(element('span', '', lanes[index]), peek, element('b', '', lane.length));
        const item = button('seed-button');
        item.dataset.lane = index;
        item.dataset.focus = `lane-${index}`;
        item.disabled = auto || cleared || !head || !available || selected === 'suction';
        if (head) {
          const name = Engine.PALETTE[head.color].name;
          cardTint(item, head.color);
          item.append(element('i', 'seed-flame'), element('span', 'seed-name', name), element('b', 'seed-count', head.quota));
          if (first && recommended && !item.disabled) {
            const hand = element('span', 'first-step-hand', '☟');
            hand.setAttribute('aria-hidden', 'true');
            item.append(hand);
          }
          item.setAttribute('aria-label', `${lanes[index]}队首，${name}，${head.quota} 格${recommended ? '，推荐起手' : ''}`);
          if (result?.reveals.includes(head.id)) item.classList.add('revealed');
        } else {
          item.append(element('span', 'seed-empty', '空列'));
          item.setAttribute('aria-label', `${lanes[index]}已空`);
        }
        const tail = element('div', 'queue-tail');
        for (const next of lane.slice(1, 5)) {
          const back = Engine.visibleCard(next);
          const chip = element('span', `tail-card${back.hidden ? ' blind' : ''}`, back.hidden ? '?' : back.quota);
          chip.title = back.hidden ? '盲盒火种 · 到达队首后显色' : `${Engine.PALETTE[back.color].name} · ${back.quota} 格`;
          chip.setAttribute('aria-label', chip.title);
          if (!back.hidden) cardTint(chip, back.color);
          tail.append(chip);
        }
        if (lane.length > 5) tail.append(element('span', 'tail-more', `+${lane.length - 5}`));
        wrap.append(title, item, tail);
        return wrap;
      }));

      for (const tool of tools) {
        const name = tool.dataset.tool;
        tool.disabled = cleared || auto || !game.tools[name];
        tool.setAttribute('aria-pressed', String(selected === name));
        tool.querySelector('.quantity').textContent = game.tools[name];
      }
      if (focus) document.querySelector(`[data-focus="${focus}"]:not(:disabled)`)?.focus({ preventScroll: true });
    }

    function releasePeek() {
      if (!heldPeek) return;
      heldPeek.setAttribute('aria-pressed', 'false');
      heldPeek.textContent = '预览';
      heldPeek = undefined;
    }

    function targetMode(mode) {
      releasePeek();
      selected = mode;
      target = -1;
      const choosing = mode === 'suction';
      canvas.tabIndex = choosing ? 0 : -1;
      if (!choosing && document.activeElement === canvas) canvas.blur();
      canvas.setAttribute('aria-label', choosing ? '用方向键选定纸片，回车吸清，退出键取消' : normalCanvasName);
      byId('stage').classList.toggle('selecting', choosing);
      renderer.show(null);
    }

    function levelIntro() {
      const { level } = game;
      if (!level.daily && level.number <= 3) {
        const lane = level.replay[0];
        const name = Engine.PALETTE[level.lanes[lane][0].color].name;
        const cue = `点${lanes[lane]}「${name}」，烧光所有纸片就能过关。`;
        return root.matchMedia('(hover: none), (pointer: coarse), (max-width: 650px)').matches
          ? `${cue}\n点「预览」只看路线，不消耗火种。`
          : `${cue} 悬停或按制表键可预览火路。`;
      }
      if (level.number === 21) return '盲盒火种首次登场。问号牌到队首时会自动显色。';
      if (level.number === 46) return '金色引信首次登场。烧到星格时，会额外赠送至多两格火。';
      return '将队首火种放上灯台。暂时找不到同色入口的火种会留在灯台上。';
    }

    function startLevel(level, persist = true) {
      stopAuto(false);
      run += 1;
      busy = false;
      byId('stage').removeAttribute('aria-busy');
      game = Engine.createGame(level);
      sizeAtStart = game.board.live;
      renderer.setScene(level, game.board);
      targetMode('');
      if (!level.daily && persist) {
        progress.current = level.number;
        save();
      }
      renderHeading();
      renderChapter();
      renderControls();
      refreshDaily();
      say(levelIntro());
    }

    function whatHappened(result, kind, oldAir) {
      const pieces = result.batches.flatMap(batch => batch.steps);
      const free = pieces.filter(step => step.kind === '引信').length;
      const fuse = pieces.filter(step => step.fuse).length;
      const after = pieces.length ? Engine.exterior(game.board).air : oldAir;
      const opened = game.level.cells.some((color, id) => color < 0 && !oldAir[id] && after[id]);
      if (result.status === 'cleared') return ['纸雕烧透了，余烬正在落下。', 'gold'];
      if (result.status === 'stalled') return ['火路卡住了。可以用急救道具、扩展灯台，或重新开始。', 'warning'];
      const reveal = result.reveals.length ? ' 盲盒已显色。' : '';
      if (fuse) return [`${fuse > 1 ? '引信连爆，' : ''}点亮 ${fuse} 颗引信，免费烧掉 ${free} 格。${opened ? ' 内腔打开了。' : ''}${reveal}`, 'gold'];
      if (pieces.length) return [`${opened ? '火锋打开了内腔。' : ''}这次${kind === 'suction' ? '吸清' : '燃过'} ${pieces.length} 格。${reveal}`, opened ? 'gold' : ''];
      if (kind === 'shuffle') return [`火种队列已重排。${reveal}`, ''];
      if (kind === 'extra') return ['第五座灯台已经点亮。', 'gold'];
      return [`这枚火种先在灯台等候，露出同色入口后会自动起火。${reveal}`, ''];
    }

    async function runAction(action, kind) {
      if (busy) return false;
      const runAtStart = run;
      const wasAuto = auto;
      const oldAir = Engine.exterior(game.board).air;
      const result = action();
      if (!result.ok) {
        say(result.reason, 'warning');
        return false;
      }
      busy = true;
      byId('stage').setAttribute('aria-busy', 'true');
      targetMode('');
      const [nextMessage, nextTone] = whatHappened(result, kind, oldAir);
      const pieces = result.batches.flatMap(batch => batch.steps);
      const speed = progress.speed;
      if (pieces.length) audio.play('燃烧', pieces.length, speed);
      if (result.reveals.length) audio.play('显色', 0, speed);
      if (!pieces.length && !result.reveals.length) audio.play('入座');
      say(nextMessage, nextTone);
      renderControls(result);
      const chord = reduced => audio.play('烛光', reduced ? 2 : 4, speed);
      await renderer.animate(result.batches, speed, chord, wasAuto || result.status === 'cleared');
      if (runAtStart !== run) return false;
      busy = false;
      byId('stage').removeAttribute('aria-busy');
      if (result.status === 'cleared') finish(wasAuto);
      return true;
    }

    function chooseLane(index) {
      if (auto || busy || selected === 'suction') return;
      if (selected === 'through') void runAction(() => Engine.useTool(game, 'through', { kind: 'lane', index }), 'through');
      else void runAction(() => Engine.seat(game, index), 'seat');
    }

    function previewLine(index, source = 'lane') {
      if (busy || auto || selected === 'suction') return;
      releasePeek();
      const card = source === 'lamp' ? game.lamps[index] : game.lanes[index]?.[0];
      if (!card) return;
      const plan = selected === 'through'
        ? Engine.planBurn(game.board, card.color, card.quota, { through: true })
        : Engine.previewLane(game, index);
      renderer.show(plan);
      if (!plan?.steps.length) {
        display('同色还未露出外缘。这枚火种会暂留灯台。');
        return;
      }
      const paid = plan.steps.filter(step => step.kind === '火种');
      const depth = Math.max(...paid.map(step => step.depth)) + 1;
      const quota = `${Engine.PALETTE[plan.color].name}火锋 ${depth} 层 · 消耗 ${plan.paid} / ${plan.quota} 格`;
      display(`${quota}${plan.free ? ` · 引信赠送 ${plan.free} 格` : ''}${plan.cuts.length ? ' · 到虚线处停火' : ''}`, plan.free ? 'gold' : '');
    }

    function clearPreview() {
      if (busy || selected === 'suction') return;
      releasePeek();
      renderer.show(null);
      display(message, tone);
    }

    function inspectPaper(index) {
      if (selected !== 'suction' || busy || target === index) return;
      target = index;
      const plan = Engine.planSuction(game.board, index);
      renderer.show(plan, index);
      if (plan.entry < 0) display(message, tone);
      else display(`${Engine.PALETTE[plan.color].name} · 可吸走 ${plan.steps.length - plan.free} 格${plan.free ? `，引信赠送 ${plan.free} 格` : ''}`);
    }

    function cancelTarget() {
      targetMode('');
      say('已取消选择，继续挑一枚火种。');
      renderControls();
    }

    function chooseTool(name) {
      if (auto || busy) return;
      if (name === 'shuffle') {
        void runAction(() => Engine.useTool(game, name), name);
      } else if (selected === name) {
        cancelTarget();
      } else {
        targetMode(name);
        renderControls();
        if (name === 'through') {
          say('选择一枚灯台或队首火种，直接从任意切面点燃它的同色纸片。');
          if (root.matchMedia('(max-width: 800px)').matches) (byId('lamps').querySelector('.occupied') || byId('queues').querySelector('[data-lane]:enabled'))?.focus();
        } else {
          say('在画布上选一枚纸片，优先吸清它附近的同色格。');
          canvas.focus();
          inspectPaper(game.board.cells.findIndex(color => color >= 0));
        }
      }
    }

    function stopAuto(restore = true) {
      root.clearTimeout(timer);
      auto = false;
      if (restore && suspended) {
        run += 1;
        busy = false;
        byId('stage').removeAttribute('aria-busy');
        ({ game, message, tone } = suspended);
        renderer.setScene(game.level, game.board);
        targetMode('');
        display(message, tone);
      }
      suspended = undefined;
      showSettings();
    }

    function demoStep() {
      if (!auto) return;
      const active = game;
      const next = game.level.replay[game.history.length];
      if (next === undefined) return;
      runAction(() => Engine.seat(game, next), 'seat').then(success => {
        if (!auto || active !== game) return;
        if (success) timer = root.setTimeout(demoStep, 120 / progress.speed);
        else {
          stopAuto();
          renderControls();
        }
      });
    }

    function toggleAuto() {
      if (auto) {
        stopAuto();
        renderControls();
        return;
      }
      if (busy) return;
      if (selected) cancelTarget();
      const { level, history } = game;
      const aligned = game.board.live > 0 && history.every((step, index) => step.kind === 'seat' && step.lane === level.replay[index]);
      suspended = { game, message, tone };
      game = aligned ? root.structuredClone(game) : Engine.createGame(level);
      renderer.setScene(level, game.board);
      targetMode('');
      auto = true;
      showSettings();
      renderControls();
      say(aligned ? '自动演示已开始。' : '自动演示从完整纸雕起步，暂停可返回你的原局。');
      timer = root.setTimeout(demoStep, 200 / progress.speed);
    }

    function finish(wasAuto) {
      const { level } = game;
      const original = suspended;
      stopAuto(false);
      suspended = original;
      const turns = game.history.filter(step => step.kind === 'seat').length;
      const usedAid = game.history.some(step => step.kind !== 'seat');
      const stars = usedAid ? 2 : 3;
      let stored = true;
      if (!wasAuto) {
        if (level.daily) progress.daily[level.daily] = { turns, usedAid };
        else {
          if (!progress.done.includes(level.number)) progress.done.push(level.number);
          progress.stars[level.number] = Math.max(progress.stars[level.number] || 2, stars);
        }
        stored = save();
      }
      renderHeading();
      renderChapter();
      renderControls();
      refreshDaily();
      audio.play('通关', 0, progress.speed);
      say(wasAuto ? '演示完成。重新刻这关，可以亲手收录这幅纸雕。' : '火锋烧透了整幅纸雕。', 'gold');
      byId('victory-eyebrow').textContent = wasAuto ? '演示完成' : level.daily ? '今日挑战完成' : `第 ${numberLabel(level.number)} 关通关`;
      byId('victory-title').textContent = level.name;
      byId('victory-rating').hidden = wasAuto || Boolean(level.daily);
      byId('victory-stars').textContent = starLabel(stars);
      byId('victory-stars').setAttribute('aria-label', `${stars} 星`);
      byId('victory-grade').textContent = gradeLabel(stars);
      byId('victory-copy').textContent = wasAuto ? '四座灯台完成了这幅纸雕。亲手通关后可收录作品。'
        : `${level.daily ? `已记录今日日课。 ${gradeLabel(stars)}。` : '纸雕已收录到展厅。'}${stored ? '' : ' 当前浏览器无法保存到下次游玩。'}`;
      byId('victory-next').textContent = wasAuto ? original ? '返回原局' : '亲手试一遍' : level.daily ? '返回百关' : level.number === 100 ? '打开图鉴' : '点燃下一关 →';
      byId('victory-next').dataset.demo = String(wasAuto);
      if (gallery.open && !wasAuto && !level.daily) {
        const tab = byId('gallery-tabs').querySelector('[aria-pressed="true"]');
        showGallery(Number(tab.dataset.chapter), false);
      }
      if (!gallery.open && !reward.open) victory.showModal();
    }

    function showGallery(chapter, refreshTabs = true) {
      byId('gallery-count').textContent = `已收录 ${progress.done.length} / 100 幅 · ${Levels.CHAPTERS[chapter].name}`;
      const totalStars = progress.done.reduce((sum, number) => sum + (progress.stars[number] || 2), 0);
      byId('gallery-stars').textContent = `★ ${totalStars} / 300`;
      const tabs = byId('gallery-tabs');
      if (refreshTabs || !tabs.children.length) {
        tabs.replaceChildren(...Levels.CHAPTERS.map((info, index) => {
          const tab = button('gallery-tab', `第${chinese[index]}章`);
          tab.dataset.chapter = index;
          tab.title = info.name;
          return tab;
        }));
      }
      [...tabs.children].forEach((tab, index) => tab.setAttribute('aria-pressed', String(chapter === index)));
      const cards = Array.from({ length: 10 }, (_, offset) => {
        const number = chapter * 10 + offset + 1;
        const collected = progress.done.includes(number);
        const open = allowed(number);
        const level = Levels.getLevel(number);
        const card = button(`work-card${collected ? ' collected' : ''}`);
        card.disabled = !open;
        card.dataset.level = number;
        const image = element('canvas');
        image.width = image.height = 120;
        image.setAttribute('aria-hidden', 'true');
        Renderer.thumb(image, level, !open);
        card.append(image, element('strong', '', level.name), element('small', '', `第${numberLabel(number)}关 · ${collected ? '已收录' : open ? '可游玩' : '未解锁'}`));
        if (collected) {
          const recorded = progress.stars[number];
          const rating = element('span', 'work-rating', starLabel(recorded || 2));
          rating.setAttribute('aria-label', `${recorded || 2} 星`);
          card.append(rating, element('span', 'work-grade', recorded ? gradeLabel(recorded) : '旧档 · 通关方式未记录'));
        }
        return card;
      });
      byId('gallery-works').replaceChildren(...cards);
    }

    function openGallery() {
      if (auto) {
        stopAuto();
        renderControls();
      }
      const index = game.level.daily ? Math.floor((progress.current - 1) / 10) : game.level.chapter;
      showGallery(index);
      gallery.showModal();
    }

    function returnCampaign() {
      startLevel(Levels.getLevel(allowed(progress.current) ? progress.current : unlocked()));
    }

    function delegate(id, type, selector, callback) {
      byId(id).addEventListener(type, event => {
        const node = event.target.closest(selector);
        if (node) callback(node, event);
      });
    }

    function cancelGesture() {
      if (selected === 'suction') inspectPaper(-1);
      else clearPreview();
    }

    function leaveGame() {
      inactive = true;
      audio.setMuted(true);
      if (auto) {
        stopAuto();
        renderControls();
      } else {
        if (selected) cancelTarget();
        else clearPreview();
        // 规则已经结算。跳过余下帧，让原来的回合继续处理通关与存档。
        renderer.setScene(game.level, game.board);
      }
    }

    function resumeGame() {
      inactive = document.hidden;
      audio.setMuted(inactive || progress.muted);
    }

    document.addEventListener('visibilitychange', () => document.hidden ? leaveGame() : resumeGame());
    root.addEventListener('blur', leaveGame);
    root.addEventListener('focus', resumeGame);
    document.addEventListener('pointercancel', cancelGesture, true);
    document.addEventListener('contextmenu', event => {
      if (!event.target.closest('select')) event.preventDefault();
    });
    document.addEventListener('pointerdown', event => {
      audio.wake();
      if (heldPeek && !heldPeek.contains(event.target)) clearPreview();
    }, true);
    // 部分触屏浏览器到抬手触发点击时才允许播放。
    document.addEventListener('click', audio.wake, true);
    document.addEventListener('keydown', audio.wake, true);

    byId('skin').addEventListener('change', event => {
      progress.skin = event.currentTarget.value;
      applySkin();
      save();
    });
    byId('sound').addEventListener('click', () => {
      progress.muted = !progress.muted;
      showSettings();
      if (!progress.muted) { audio.wake(); audio.play('入座'); }
      save();
    });
    for (const speed of [1, 2]) byId(`speed-${speed}`).addEventListener('click', () => {
      progress.speed = speed;
      showSettings();
      save();
    });
    byId('auto').addEventListener('click', toggleAuto);
    byId('reset').addEventListener('click', () => startLevel(game.level));
    byId('campaign-back').addEventListener('click', returnCampaign);
    byId('daily-open').addEventListener('click', () => {
      const daily = Levels.getDaily();
      if (game.level.daily !== daily.daily) startLevel(daily, false);
    });
    byId('gallery-open').addEventListener('click', openGallery);
    byId('journey-gallery').addEventListener('click', openGallery);
    byId('gallery-close').addEventListener('click', () => gallery.close());
    delegate('gallery-tabs', 'click', '[data-chapter]', node => showGallery(Number(node.dataset.chapter), false));
    delegate('gallery-works', 'click', '[data-level]', node => {
      gallery.close();
      startLevel(Levels.getLevel(Number(node.dataset.level)));
    });
    delegate('chapter-grid', 'click', '[data-level]', node => {
      const number = Number(node.dataset.level);
      if (game.level.daily || number !== game.level.number) startLevel(Levels.getLevel(number));
    });

    delegate('tools', 'click', '[data-tool]', node => chooseTool(node.dataset.tool));
    delegate('queues', 'click', '[data-peek]', node => {
      if (busy || auto || node.disabled) return;
      if (heldPeek === node) return clearPreview();
      previewLine(Number(node.dataset.peek));
      heldPeek = node;
      node.setAttribute('aria-pressed', 'true');
      node.textContent = '收起';
    });
    delegate('queues', 'click', '[data-lane]', node => chooseLane(Number(node.dataset.lane)));
    delegate('queues', 'pointerover', '[data-lane]', (node, event) => {
      if (event.pointerType !== 'touch' && !node.contains(event.relatedTarget)) previewLine(Number(node.dataset.lane));
    });
    delegate('queues', 'pointerout', '[data-lane]', (node, event) => {
      if (event.pointerType !== 'touch' && !node.contains(event.relatedTarget)) clearPreview();
    });
    delegate('queues', 'focusin', '[data-lane]', node => previewLine(Number(node.dataset.lane)));
    delegate('queues', 'focusout', '[data-lane]', clearPreview);

    delegate('lamps', 'click', '[data-lamp]', node => {
      if (busy || auto) return;
      const index = Number(node.dataset.lamp);
      if (index === Engine.FREE_LAMPS && !game.extra) reward.showModal();
      else if (selected === 'through') void runAction(() => Engine.useTool(game, 'through', { kind: 'lamp', index }), 'through');
    });
    delegate('lamps', 'pointerover', '[data-lamp]', (node, event) => {
      if (event.pointerType !== 'touch' && selected === 'through' && !node.contains(event.relatedTarget)) previewLine(Number(node.dataset.lamp), 'lamp');
    });
    delegate('lamps', 'pointerout', '[data-lamp]', (node, event) => {
      if (event.pointerType !== 'touch' && !node.contains(event.relatedTarget)) clearPreview();
    });
    delegate('lamps', 'focusin', '[data-lamp]', node => {
      if (selected === 'through') previewLine(Number(node.dataset.lamp), 'lamp');
    });
    delegate('lamps', 'focusout', '[data-lamp]', clearPreview);
    byId('reward-close').addEventListener('click', () => reward.close());
    byId('reward-accept').addEventListener('click', () => {
      reward.close();
      void runAction(() => Engine.unlockExtra(game), 'extra');
    });

    canvas.addEventListener('pointerdown', event => inspectPaper(renderer.pick(event)));
    canvas.addEventListener('pointermove', event => inspectPaper(renderer.pick(event)));
    canvas.addEventListener('pointerleave', () => inspectPaper(-1));
    canvas.addEventListener('click', event => {
      if (selected === 'suction') void runAction(() => Engine.useTool(game, 'suction', renderer.pick(event)), 'suction');
    });
    canvas.addEventListener('keydown', event => {
      if (selected !== 'suction') return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        void runAction(() => Engine.useTool(game, 'suction', target), 'suction');
        return;
      }
      const size = game.board.size;
      const id = target < 0 ? game.board.cells.findIndex(color => color >= 0) : target;
      const deltas = { ArrowUp: -size, ArrowDown: size, ArrowLeft: id % size ? -1 : 0, ArrowRight: id % size < size - 1 ? 1 : 0 };
      if (Object.hasOwn(deltas, event.key)) {
        event.preventDefault();
        inspectPaper(Math.max(0, Math.min(size * size - 1, id + deltas[event.key])));
      }
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && selected && !reward.open && !gallery.open) cancelTarget();
    });

    byId('victory-close').addEventListener('click', () => victory.close());
    victory.addEventListener('close', () => {
      if (suspended && !auto) {
        stopAuto();
        renderControls();
      }
    });
    byId('victory-retry').addEventListener('click', () => {
      victory.close();
      startLevel(game.level);
    });
    byId('victory-next').addEventListener('click', event => {
      const { level } = game;
      victory.close();
      if (event.currentTarget.dataset.demo === 'true') {
        if (suspended) { stopAuto(); renderControls(); }
        else startLevel(level);
      }
      else if (level.daily) returnCampaign();
      else if (level.number === 100) { showGallery(level.chapter); gallery.showModal(); }
      else startLevel(Levels.getLevel(level.number + 1));
    });

    applySkin();
    showSettings();
    returnCampaign();
  }

  return { mount, STORAGE, readProgress };
}));
