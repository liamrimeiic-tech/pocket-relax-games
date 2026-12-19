(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./engine'), require('./levels'), require('./audio'), require('./renderer'));
  } else if (typeof define === 'function' && define.amd) {
    define(['./engine', './levels', './audio', './renderer'], factory);
  } else {
    root.PipetteApp = factory(root.PipetteEngine, root.PipetteLevels, root.PipetteAudio, root.PipetteRenderer);
    root.PipetteApp.mount(root.document);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (engine, levels, sound, graphics) {
  'use strict';

  const SAVE_KEY = 'pipette-flagship-progress-v1';
  const DIGITS = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  const TOOLS = { super: '超级虹吸', targeted: '定向吸清', shuffle: '队列重排' };
  const pad = number => String(number).padStart(2, '0');
  const isLevel = id => Number.isInteger(id) && id >= 1 && id <= levels.COUNT;
  const starText = rating => rating === 3 ? '★★★' : '★★☆';

  function mount(doc) {
    const view = doc.defaultView;
    const byId = id => doc.getElementById(id);
    const board = byId('board');
    const queues = byId('queues');
    const slotRoot = byId('slots');
    const legend = byId('legend');
    const modal = byId('modal');
    const body = byId('modal-body');
    const skin = byId('skin');
    const toolButtons = [...doc.querySelectorAll('[data-tool]')];
    const speedButtons = [...doc.querySelectorAll('[data-speed]')];
    const motion = view.matchMedia('(prefers-reduced-motion: reduce)');
    const save = readSave();
    const audio = sound.create(save.sound);
    const renderer = graphics.create(board, byId('effects'), audio);
    const hand = make('span', 'guide-hand', '☝︎');
    hand.setAttribute('aria-hidden', 'true');
    let level, state, daily = levels.dailyInfo(), mode = 'story', dailyRun;
    let selected = null, hovered = null, tool = null, aim = -1;
    let run = 0, busy = false, playing = false, demoToken = 0, demoUsed = false;
    let pendingColumn = null, notice = '', outcome = '';
    let cards = [], slots = [], swatches = [], plans = [];
    let guideColumn = -1;
    let edges, fastForward = false;
    const reduced = () => motion.matches || save.reduced;

    function readSave() {
      let record;
      try { record = JSON.parse(view.localStorage.getItem(SAVE_KEY)); } catch { record = null; }
      const collected = [...new Set(Array.isArray(record?.collected) ? record.collected.filter(isLevel) : [])];
      return {
        version: 1,
        level: isLevel(record?.level) ? record.level : 1,
        collected,
        stars: Object.fromEntries(collected.map(id => [id, record?.stars?.[id] === 3 ? 3 : 2])),
        skin: [...skin.options].some(option => option.value === record?.skin) ? record.skin : skin.value,
        guideSeen: record?.guideSeen === true || collected.includes(1),
        daily: record?.daily && typeof record.daily === 'object' && !Array.isArray(record.daily) ? record.daily : {},
        sound: record?.sound !== false,
        reduced: record?.reduced === true,
        speed: record?.speed === 2 ? 2 : 1
      };
    }

    function writeSave() {
      try { view.localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch {
        // 浏览器禁用本地存储时，当前窗口仍可继续游玩。
      }
    }

    function make(tag, name, text) {
      const el = doc.createElement(tag);
      if (name) el.className = name;
      if (text !== undefined) el.textContent = text;
      return el;
    }

    function colorize(el, color) {
      const palette = engine.COLORS[color];
      el.style.setProperty('--glaze', palette.hex);
      el.style.setProperty('--glaze-light', palette.light);
      el.style.setProperty('--glaze-deep', palette.dark);
    }

    function renderSettings() {
      byId('sound').setAttribute('aria-pressed', String(save.sound));
      byId('motion').setAttribute('aria-pressed', String(reduced()));
      byId('motion').disabled = motion.matches;
      byId('motion').title = motion.matches ? '系统已开启减少动态效果' : '切换弱动态';
      doc.documentElement.dataset.motion = reduced() ? 'reduced' : 'full';
      for (const button of speedButtons) button.setAttribute('aria-pressed', String(Number(button.dataset.speed) === save.speed));
    }

    function renderSkin() {
      skin.value = save.skin;
      doc.documentElement.dataset.skin = save.skin;
      renderer.setSkin(save.skin);
    }

    function renderNavigation() {
      daily = levels.dailyInfo();
      byId('daily-date').textContent = save.daily[daily.key] ? '已完成' : daily.key.slice(5).replace('-', '·');
      byId('collection-count').textContent = save.collected.length + ' / ' + levels.COUNT;
      byId('chapter-label').textContent = mode === 'daily' ? '每日挑战 · ' + dailyRun.key.slice(5).replace('-', '·') :
        '第' + DIGITS[level.chapter.id - 1] + '章 · ' + level.chapter.name;
      byId('stage-label').textContent = level.stage.name;
      byId('level-title').textContent = level.title;
      byId('level-number').textContent = '第 ' + pad(level.id) + ' 关';
      byId('previous').hidden = mode === 'daily';
      byId('next').hidden = mode === 'daily';
      byId('return-story').hidden = mode !== 'daily';
      byId('previous').disabled = level.id === 1;
      byId('next').disabled = level.id === levels.COUNT;
      byId('gold-key').hidden = !level.gold.some(Boolean);
    }

    function renderLegend() {
      swatches = level.palette.map(color => {
        const palette = engine.COLORS[color];
        const item = make('span', 'color-swatch');
        item.style.setProperty('--swatch', palette.hex);
        const counter = make('b');
        item.append(make('i'), make('span', '', palette.name), counter);
        return { item, counter, color };
      });
      legend.replaceChildren(...swatches.map(swatch => swatch.item), byId('gold-key'));
    }

    function renderStats() {
      const cleared = state.initial - state.remaining;
      const bar = byId('board-progress');
      bar.max = state.initial || 1;
      bar.value = cleared;
      byId('progress-count').textContent = cleared + ' / ' + state.initial;
      for (const { item, counter, color } of swatches) {
        counter.textContent = state.counts[color];
        item.classList.toggle('empty', !state.counts[color]);
      }
      byId('queue-total').textContent = '剩余 ' + state.queues.flat().length + ' 张';
    }

    function renderSlots() {
      slots = Array.from({ length: 5 }, (_, i) => {
        const locked = i >= state.slots.length;
        const card = state.slots[i];
        const slot = make(card ? 'div' : 'button', 'slot' + (locked ? ' locked' : card ? ' occupied' : ''));
        let mouth;
        if (locked) {
          slot.type = 'button';
          slot.dataset.unlock = '';
          slot.disabled = busy || !state.remaining;
          slot.setAttribute('aria-label', '第 5 槽，模拟激励解锁');
          slot.append(make('span', 'plus', '+'));
        } else {
          if (!card) {
            slot.type = 'button';
            slot.disabled = true;
            slot.dataset.slot = i;
          }
          mouth = make('div', 'glass');
          mouth.setAttribute('aria-hidden', 'true');
          const vessel = make('div', 'glass-body');
          if (card) {
            colorize(slot, card.color);
            slot.style.setProperty('--fill', (card.capacity - card.remaining) / card.capacity);
            vessel.append(make('div', 'liquid'));
          }
          mouth.append(vessel);
          slot.append(mouth);
        }
        const label = make('div');
        const counter = make('small', '', card ? (card.capacity - card.remaining) + ' / ' + card.capacity :
          locked ? '激励解锁' : '空闲');
        label.append(make('strong', '', card ? engine.COLORS[card.color].name : i + 1 + ' 号槽'), counter);
        slot.append(label);
        return { slot, mouth, counter };
      });
      slotRoot.replaceChildren(...slots.map(entry => entry.slot));
      byId('rack-count').textContent = '已用 ' + state.slots.filter(Boolean).length + ' / ' + state.slots.length;
    }

    function previewPlans() {
      edges = engine.edgeMask(state.board, state.grid);
      plans = state.queues.map(queue => {
        const card = queue[0];
        return card ? engine.planBatch(state.board, state.gold, state.grid, card.color, card.capacity, { edges }) : null;
      });
    }

    function makeCard(card, depth, column) {
      if (!card) return make('div', 'card front empty', '队列已空');
      const front = depth === 0;
      const element = make(front ? 'button' : 'div', 'card ' + (front ? 'front' : 'back') + (card.blind ? ' blind' : ''));
      const content = make('div');
      if (card.blind) {
        element.append(make('span', 'blind-mark', '?'));
        content.append(make('strong', 'card-name', '盲盒滴管'));
      } else {
        colorize(element, card.color);
        element.append(make('span', 'mini-vial'));
        content.append(make('strong', 'card-name', engine.COLORS[card.color].name));
        content.append(make('small', '', '容量 ' + card.capacity));
      }
      if (front) {
        const paid = plans[column]?.paid || 0;
        const badge = make('span', 'availability' + (paid ? '' : ' wait'));
        badge.textContent = paid ? '可吸 ' + paid : '待露出';
        content.append(badge);
        element.type = 'button';
        element.dataset.column = column;
        cards[column] = element;
      }
      element.append(content);
      return element;
    }

    function renderQueues(resetScroll = false) {
      previewPlans();
      guideColumn = mode === 'story' && level.id === 1 && !save.guideSeen && !state.moves ?
        plans.findIndex(plan => plan?.paid > 0) : -1;
      const scroll = [...queues.querySelectorAll('.queue-tail')].map(el => el.scrollTop);
      const focused = doc.activeElement?.dataset.column;
      cards = [];
      const columns = state.queues.map((queue, column) => {
        const group = make('div', 'queue-column');
        const heading = make('div', 'queue-headline');
        heading.append(make('span', '', DIGITS[column] + '列'), make('kbd', '', column + 1));
        group.append(heading, makeCard(engine.visibleCard(state, column), 0, column));
        const tail = make('div', 'queue-tail');
        for (let depth = 1; depth < queue.length; depth++) tail.append(makeCard(engine.visibleCard(state, column, depth), depth, column));
        group.append(tail);
        return group;
      });
      queues.replaceChildren(...columns);
      if (!resetScroll) queues.querySelectorAll('.queue-tail').forEach((el, i) => { el.scrollTop = scroll[i] || 0; });
      if (focused !== undefined) cards[focused]?.focus({ preventScroll: true });
    }

    function actionPlan(index) {
      if (!tool || index < 0 || !state.board[index]) return null;
      return engine.planTool(state, tool, tool === 'super' ? state.board[index] : index);
    }

    function canTake(column) {
      return state.remaining && state.queues[column]?.length && state.slots.includes(null);
    }

    function renderInteraction() {
      const column = selected ?? hovered;
      const plan = tool ? actionPlan(aim) : plans[column];
      const preview = busy ? null : plan;
      const guide = !busy && !tool && !playing && selected === null ? cards[guideColumn] ?? null : null;
      if (hand.parentElement !== guide) {
        hand.parentElement?.classList.remove('guided');
        hand.remove();
        if (guide) {
          guide.classList.add('guided');
          guide.append(hand);
        }
      }
      renderer.setPreview(preview, !busy && tool ? aim : undefined, tool ? edges : null);
      const target = selected === null ? null : state.queues[selected][0];
      const focusColor = preview?.color ?? state.queues[column]?.[0]?.color;
      for (const { item, color } of swatches) item.classList.toggle('pick-color', focusColor === color);
      const destination = state.slots.indexOf(null);
      for (const [i, { slot, counter }] of slots.entries()) {
        if (slot.dataset.slot === undefined) continue;
        const ready = !!target && !busy && !playing && destination === i;
        slot.disabled = !ready;
        slot.classList.toggle('destination', ready);
        counter.textContent = ready ? '点此放入' : '空闲';
        if (ready) colorize(slot, target.color);
      }
      for (const [i, card] of cards.entries()) {
        if (!card) continue;
        card.classList.toggle('selected', !tool && column === i);
        card.parentElement.classList.toggle('current', !tool && column === i);
        card.setAttribute('aria-pressed', String(!tool && selected === i));
        card.setAttribute('aria-disabled', String(!playing && (busy || !canTake(i))));
      }
      byId('take').disabled = selected === null || !canTake(selected) || (busy && !playing);
      byId('take-label').textContent = selected === null ? '选一张队首滴管' :
        '将' + engine.COLORS[target.color].name + '放入 ' + (destination + 1) + ' 号槽';
      const unlock = slotRoot.querySelector('[data-unlock]');
      if (unlock) unlock.disabled = busy || !state.remaining;
      for (const button of toolButtons) {
        const name = button.dataset.tool;
        button.disabled = busy || !state.remaining || !state.uses[name] ||
          (name === 'shuffle' && !engine.planTool(state, name));
        button.setAttribute('aria-pressed', String(tool === name));
        button.querySelector('i').textContent = '×' + state.uses[name];
      }
      byId('demo').disabled = !playing && (busy || !state.remaining);
      byId('demo').setAttribute('aria-pressed', String(playing));
      byId('demo-icon').textContent = playing ? '■' : '▶';
      byId('demo-label').textContent = playing ? '停止演示' : '自动演示';
      board.classList.toggle('aiming', !!tool);
      byId('aim-bar').hidden = !tool;
      byId('confirm-aim').disabled = !tool || !preview;
      byId('confirm-aim').textContent = tool && preview ?
        '确认吸清 · ' + engine.COLORS[preview.color].name + ' ' + preview.events.length + ' 格' :
        tool === 'super' ? '超级虹吸 · 点选颜色' : '定向吸清 · 点选描边瓷格';
      byId('board-size').textContent = tool ? TOOLS[tool] : level.width + ' × ' + level.height + ' 瓷格';
      byId('queue-tip').textContent = !state.remaining ? '已收净' : playing ? '点队首接管' : busy ? '虹吸中' :
        tool ? '在画板上选格' : destination < 0 ? '槽位已满' : target ? '再点这支放入' :
        guide ? '先点手指标记看路线' : '点队首看路线';
      let hint = '点队首看路线，再点同一支或点亮起的槽位放入。键盘按 1、2、3 可直接放入。';
      if (busy) hint = playing ? '虹吸演示中，点队首或停止演示即可手动接管。' : '正在虹吸，彩墨沿软管回流。';
      else if (tool) hint = tool === 'super' ? '点画板上的颜色，清除这种颜色的全部外缘格。' :
        '点一块外缘瓷格，从该格开始定向虹吸。';
      else if (outcome === 'stalled') hint = '当前无法继续投放。可使用急救道具、解锁扩展槽或重来。';
      else if (guide && selected === null && column === null) hint = '点手指标记的队首查看路线，再点一次就能放入滴管。';
      else if (preview && column !== null) {
        const free = preview.events.length - preview.paid;
        hint = '这一段吸取 ' + preview.paid + ' 格' + (free ? '，金釉额外带走 ' + free + ' 格。' : '。');
      } else if (column !== null && cards[column]) hint = '这种颜色暂未露出外缘，放入后会在槽内等待。';
      byId('status').textContent = notice || hint;
    }

    function renderModel(resetScroll = false) {
      renderStats();
      renderSlots();
      renderQueues(resetScroll);
      renderInteraction();
    }

    function stopDemo(finishAnimation = false) {
      demoToken++;
      playing = false;
      if (finishAnimation) renderer.finish();
    }

    function load(id, nextMode = 'story', info = daily) {
      run++;
      stopDemo();
      renderer.cancel();
      if (modal.open) modal.close();
      level = levels.getLevel(id);
      state = engine.createState(level);
      mode = nextMode;
      dailyRun = mode === 'daily' ? info : null;
      selected = hovered = tool = pendingColumn = null;
      aim = -1;
      busy = demoUsed = fastForward = false;
      notice = outcome = '';
      if (mode === 'story') {
        save.level = id;
        writeSave();
      }
      renderer.setLevel(level);
      renderNavigation();
      renderLegend();
      renderModel(true);
    }

    function show(title, ...content) {
      byId('modal-title').textContent = title;
      body.replaceChildren(...content);
      if (!modal.open) modal.showModal();
      byId('close-modal').focus({ preventScroll: true });
    }

    function paragraph(text) { return make('p', 'modal-copy', text); }

    function stars(rating, label) {
      const mark = make('span', 'rating-stars', starText(rating));
      mark.setAttribute('role', 'img');
      mark.setAttribute('aria-label', label + ' ' + rating + ' 星');
      return mark;
    }

    function totalStars() {
      const total = Object.values(save.stars).reduce((sum, rating) => sum + rating, 0);
      return '★ ' + total + ' / ' + levels.COUNT * 3;
    }

    function actions(...entries) {
      const row = make('div', 'modal-actions');
      for (const [text, callback] of entries) {
        const button = make('button', row.childElementCount ? 'text-button' : 'primary', text);
        button.addEventListener('click', callback);
        row.append(button);
      }
      return row;
    }

    const replay = () => load(level.id, mode, dailyRun);

    function showHelp() {
      if (playing) { stopDemo(true); renderInteraction(); }
      const list = make('ol', 'instructions modal-copy');
      for (const text of [
        '点队首看路线，再点同一支、亮起的槽位或放入按钮即可投放。键盘按 1、2、3 可直接放入。',
        '素白瓷底连通画板外部时，旁边的彩格会露出。滴管从最大同色外缘连通片起步，沿相邻格移动，优先直行，每段最多吸 6 格。',
        '滴管收满后自动腾出槽位。暂时吸不到的滴管会留在槽里，等其他颜色清开外缘后继续工作。该色清完时，滴管也会离槽。',
        '问号盲盒到队首时揭晓。金釉格会震裂相邻彩格，优先带走同色，额外带走的格子不扣滴管容量。',
        '超级虹吸清除指定颜色当前露出的外缘，定向吸清从指定外缘格起步，队列重排回收槽中剩余容量并重置三列。',
        '触屏点画板可预览道具范围，再点同一格或画板上方的确认按钮生效。点取消可保留道具。',
        '收净主线画作即可收入展厅。四槽无道具通关得三星，领取第五槽或使用道具得两星。每日挑战每天一关。自动演示可随时接管，已由演示投放过的本局仅供练习。'
      ]) list.append(make('li', '', text));
      show('玩法说明', list, actions(['回到画室', () => modal.close()]));
    }

    function showChapter(chapter) {
      const list = make('div', 'gallery-list');
      for (let id = (chapter.id - 1) * 10 + 1; id <= chapter.id * 10; id++) {
        const rating = save.stars[id];
        const item = make('button', 'gallery-item');
        const art = make('canvas');
        art.setAttribute('aria-hidden', 'true');
        graphics.miniature(art, levels.getLevel(id), !rating, save.skin);
        item.append(art, make('strong', '', levels.levelTitle(id)),
          rating ? stars(rating, '最高') : make('small', '', '第 ' + pad(id) + ' 关'));
        item.addEventListener('click', () => load(id));
        list.append(item);
      }
      show(chapter.name, paragraph(chapter.description), list, actions(['返回展厅', showGallery]));
    }

    function showGallery() {
      if (playing) { stopDemo(true); renderInteraction(); }
      const list = make('div', 'chapters');
      for (const chapter of levels.CHAPTERS) {
        const count = save.collected.filter(id => Math.ceil(id / 10) === chapter.id).length;
        const button = make('button', 'chapter-button');
        button.style.setProperty('--chapter-color', engine.COLORS[chapter.color].hex);
        const name = make('span');
        name.append(make('strong', '', chapter.name), make('small', '', count + ' / 10 件'));
        button.append(make('span', 'chapter-chip', DIGITS[chapter.id - 1]), name);
        button.addEventListener('click', () => showChapter(chapter));
        list.append(button);
      }
      const summary = make('div', 'gallery-summary');
      summary.append(paragraph('已收藏 ' + save.collected.length + ' / ' + levels.COUNT + ' 件'), make('strong', 'star-total', totalStars()));
      show('瓷艺藏品展厅', summary, list);
    }

    function showDaily() {
      if (playing) { stopDemo(true); renderInteraction(); }
      renderNavigation();
      const info = daily;
      show('今日挑战', paragraph(info.key + ' · ' + levels.levelTitle(info.id)),
        paragraph(save.daily[info.key] ? '今日挑战已完成，可以再挑战一次。' : '收净今日画作，即可点亮今天的挑战记录。'),
        mode === 'daily' && dailyRun.key === info.key ?
          actions(['继续今日挑战', () => modal.close()], ['返回主线', () => load(save.level)]) :
          actions(['开始今日挑战', () => load(info.id, 'daily', info)]));
    }

    function showUnlock() {
      show('解锁第 5 个滴管槽', paragraph('完成一次离线模拟激励，本局即可多使用一个滴管槽。'),
        actions(['领取扩展槽', () => {
          modal.close();
          if (engine.unlockSlot(state)) {
            outcome = '';
            notice = '第 5 个滴管槽已开放。';
            renderModel();
          }
        }], ['稍后再说', () => modal.close()]));
    }

    function checkResult() {
      if (!state.remaining) {
        if (outcome === 'won') return;
        outcome = 'won';
        stopDemo();
        const unassisted = state.slots.length === 4 && Object.values(state.uses).every(uses => uses === 1);
        const rating = unassisted ? 3 : 2;
        let description = '已完成演示练习。本局成绩未计入收藏或每日挑战。';
        if (!demoUsed && mode === 'daily') {
          save.daily[dailyRun.key] = level.id;
          description = '今日挑战已完成。';
        } else if (!demoUsed) {
          if (!save.stars[level.id]) save.collected.push(level.id);
          save.stars[level.id] = Math.max(save.stars[level.id] || 0, rating);
          description = '这件画作已收入瓷艺藏品展厅。';
        }
        writeSave();
        renderNavigation();
        notice = '全部瓷格已收净。';
        renderInteraction();
        const glaze = make('div', 'result-glaze');
        const art = make('canvas', 'result-art');
        glaze.append(art);
        art.setAttribute('aria-hidden', 'true');
        graphics.miniature(art, level, false, save.skin);
        const records = [];
        if (!demoUsed) {
          const grade = make('div', 'result-rating');
          grade.append(stars(rating, '本局'), make('span', '', unassisted ? '四槽无道具通关' : '辅助通关'));
          records.push(grade);
        }
        if (mode === 'story' && save.stars[level.id]) {
          const best = make('div', 'result-record');
          best.append(make('span', '', '本关最高'), stars(save.stars[level.id], '最高'), make('strong', 'star-total', totalStars()));
          records.push(best);
        }
        const nextAction = mode === 'daily' ? ['返回主线', () => load(save.level)] :
          level.id < levels.COUNT ? ['下一关', () => load(level.id + 1)] : ['查看藏品', showGallery];
        show('净釉完成', glaze, ...records,
          paragraph('《' + level.title + '》共收净 ' + state.initial + ' 格，用了 ' + state.moves + ' 支滴管。'),
          paragraph(description), actions(nextAction, ['再玩一次', replay]));
      } else if ((!state.slots.includes(null) || state.queues.every(queue => !queue.length)) && outcome !== 'stalled') {
        outcome = 'stalled';
        stopDemo();
        notice = '';
        renderInteraction();
        const entries = [['返回使用道具', () => modal.close()], ['重来本关', replay]];
        if (state.slots.length === 4 && state.queues.some(queue => queue.length)) entries.splice(1, 0, ['解锁扩展槽', showUnlock]);
        show('虹吸暂时停住了', paragraph('画板还有 ' + state.remaining + ' 格颜色。可以用道具打开新的外缘，或重新安排滴管。'), actions(...entries));
      }
    }

    function finishTurn() {
      fastForward = false;
      busy = false;
      renderModel();
      const column = pendingColumn;
      pendingColumn = null;
      if (column !== null && canTake(column)) {
        void place(column);
        return;
      }
      checkResult();
    }

    async function settle(epoch) {
      let combo = 0;
      for (let work = engine.nextWork(state); work; work = engine.nextWork(state)) {
        const card = state.slots[work.slot];
        const { slot, mouth, counter } = slots[work.slot];
        slot.classList.add('working');
        const startFill = card.capacity - card.remaining;
        if (work.events.length && !fastForward) {
          combo += work.events.length;
          for (const { item, color } of swatches) item.classList.toggle('pick-color', color === work.color);
          byId('rack-count').textContent = (work.slot + 1) + ' 号槽 · ' + engine.COLORS[work.color].name;
          await renderer.animate(work.events, {
            mouth, paid: work.paid, full: card.remaining === work.paid, color: work.color,
            reduced: reduced() || pendingColumn !== null, speed: () => save.speed, combo,
            onClear: count => {
              byId('queue-tip').textContent = (work.slot + 1) + ' 号槽 · ' + count + (count >= 3 ? ' 连击' : ' 格');
            },
            onFill: count => {
              slot.style.setProperty('--fill', (startFill + count) / card.capacity);
              counter.textContent = startFill + count + ' / ' + card.capacity;
            }
          });
        }
        if (epoch !== run) return;
        engine.applyWork(state, work);
        renderStats();
        renderSlots();
      }
      if (epoch === run) finishTurn();
    }

    async function place(column, automatic = false) {
      if (busy || !canTake(column)) return;
      const epoch = run;
      const wasBlind = state.queues[column][1]?.blind;
      if (!engine.seatCard(state, column)) return;
      if (mode === 'story' && level.id === 1 && !save.guideSeen) {
        save.guideSeen = true;
        writeSave();
      }
      if (automatic) demoUsed = true;
      selected = hovered = tool = null;
      aim = -1;
      busy = true;
      outcome = '';
      notice = wasBlind ? '盲盒揭晓 · ' + engine.COLORS[state.queues[column][0].color].name + '来到队首。' : '';
      renderModel();
      await settle(epoch);
    }

    function manual(column) {
      const takingOver = playing;
      if (playing) stopDemo(true);
      if (busy) {
        if (takingOver) pendingColumn = column;
        renderInteraction();
        return;
      }
      if (canTake(column)) void place(column);
      else renderInteraction();
    }

    async function useTool(plan) {
      if (!plan || busy) return;
      const epoch = run;
      stopDemo();
      selected = hovered = tool = null;
      aim = -1;
      outcome = '';
      notice = '';
      busy = true;
      renderInteraction();
      if (plan.events.length) await renderer.animate(plan.events, { reduced: reduced(), speed: () => save.speed });
      if (epoch !== run) return;
      engine.applyTool(state, plan);
      notice = TOOLS[plan.tool] + (plan.events.length ? ' · 清除 ' + plan.events.length + ' 格。' : ' · 三列滴管已重新排列。');
      renderModel(plan.tool === 'shuffle');
      await settle(epoch);
    }

    function chooseTool(name) {
      if (busy || !state.remaining || !state.uses[name]) return;
      if (playing) stopDemo();
      if (name === 'shuffle') {
        void useTool(engine.planTool(state, name));
        return;
      }
      tool = tool === name ? null : name;
      selected = hovered = null;
      aim = -1;
      notice = '';
      renderInteraction();
      if (tool && view.matchMedia('(max-width: 760px)').matches) {
        board.scrollIntoView({ block: 'center', behavior: reduced() ? 'instant' : 'smooth' });
      }
    }

    function chooseCell(index) {
      if (!tool || busy) return;
      const plan = actionPlan(index);
      if (!plan) {
        aim = index;
        notice = '这一格无法发动' + TOOLS[tool] + '。请选择有色的外缘。';
        renderInteraction();
        return;
      }
      void useTool(plan);
    }

    const delay = ms => new Promise(resolve => view.setTimeout(resolve, ms));

    async function demo() {
      if (playing) {
        stopDemo(true);
        selected = hovered = null;
        notice = '演示已暂停，可以手动投放滴管。';
        renderInteraction();
        return;
      }
      if (busy || !state.remaining) return;
      const token = ++demoToken;
      playing = true;
      tool = null;
      aim = -1;
      notice = '正在寻找通关路线…';
      renderInteraction();
      await delay(25);
      if (token !== demoToken) return;
      const fresh = !state.moves && state.slots.length === 4 && Object.values(state.uses).every(value => value === 1);
      const solution = engine.breadthFirst(state, { width: 48, exact: fresh }) ||
        engine.breadthFirst(state, { width: 192, exact: fresh }) ||
        engine.breadthFirst(state, { width: 512, exact: fresh });
      if (!solution) {
        stopDemo();
        notice = '';
        renderInteraction();
        show('当前局面未找到演示路线', paragraph('可以保留当前局面继续游玩，也可以从本关开头演示。'),
          actions(['重开并演示', () => { replay(); void demo(); }], ['继续当前局面', () => modal.close()]));
        return;
      }
      for (const column of solution.moves) {
        selected = column;
        hovered = null;
        notice = '演示准备放入第 ' + (column + 1) + ' 列滴管。';
        renderInteraction();
        await delay((reduced() ? 140 : 360) / save.speed);
        if (token !== demoToken) return;
        await place(column, true);
        if (token !== demoToken) return;
      }
      stopDemo();
      selected = null;
      renderInteraction();
    }

    function selectColumn(column) {
      if (playing) { manual(column); return; }
      if (busy || !canTake(column)) return;
      if (selected === column) { manual(column); return; }
      selected = column;
      tool = null;
      aim = -1;
      notice = '';
      renderInteraction();
    }

    // 让浏览器处理滚动和原生点击，只拦截滑动、长按或多指操作留下的点击。
    let touch = null;
    const hitTarget = event => event.target.closest('button, #board');
    doc.addEventListener('contextmenu', event => {
      if (touch && hitTarget(event)) event.preventDefault();
    });
    doc.addEventListener('pointerdown', event => {
      if (!event.isPrimary) {
        if (touch) touch.cancelled = true;
        return;
      }
      touch = event.pointerType === 'mouse' ? null : {
        id: event.pointerId, target: hitTarget(event), x: event.clientX, y: event.clientY, start: event.timeStamp
      };
    }, { capture: true, passive: true });
    function trackTouch(event) {
      if (!touch || touch.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > 10 ||
          event.timeStamp - touch.start > 650) touch.cancelled = true;
    }
    doc.addEventListener('pointermove', trackTouch, { passive: true, capture: true });
    doc.addEventListener('pointerup', trackTouch, { passive: true, capture: true });
    doc.addEventListener('pointercancel', () => {
      if (touch) touch.cancelled = true;
      hovered = null;
      aim = -1;
      if (!busy) renderInteraction();
    }, true);
    doc.addEventListener('click', event => {
      if (!touch || !event.detail || !hitTarget(event)) return;
      if (touch.cancelled || hitTarget(event) !== touch.target) {
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);
    queues.addEventListener('click', event => {
      const card = event.target.closest('[data-column]');
      if (card) selectColumn(Number(card.dataset.column));
    });
    queues.addEventListener('pointerover', event => {
      const card = event.target.closest('[data-column]');
      if (card && event.pointerType === 'mouse' && !busy && !tool && !playing && !card.contains(event.relatedTarget)) {
        hovered = Number(card.dataset.column);
        notice = '';
        renderInteraction();
      }
    });
    queues.addEventListener('pointerout', event => {
      const card = event.target.closest('[data-column]');
      if (hovered !== null && card && !card.contains(event.relatedTarget)) {
        hovered = null;
        renderInteraction();
      }
    });
    board.addEventListener('pointermove', event => {
      if (!tool || busy || event.pointerType !== 'mouse') return;
      const index = renderer.cellAt(event.clientX, event.clientY);
      if (index === aim) return;
      aim = index;
      notice = '';
      renderInteraction();
    });
    board.addEventListener('pointerleave', () => {
      if (!tool || busy || touch) return;
      aim = -1;
      renderInteraction();
    });
    board.addEventListener('click', event => {
      if (!tool || busy) return;
      const index = renderer.cellAt(event.clientX, event.clientY, touch ? edges : null);
      if (touch && index !== aim && actionPlan(index)) {
        aim = index;
        notice = '再点同一格或按确认吸清，点取消可保留道具。';
        renderInteraction();
      } else chooseCell(index);
    });
    byId('confirm-aim').addEventListener('click', () => chooseCell(aim));
    byId('cancel-aim').addEventListener('click', () => chooseTool(tool));
    board.addEventListener('keydown', event => {
      if (!tool || busy) return;
      const { width, height } = level;
      const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (steps[event.key]) {
        event.preventDefault();
        if (aim < 0) {
          aim = edges.indexOf(1);
        } else {
          const [dx, dy] = steps[event.key];
          const x = Math.max(0, Math.min(width - 1, aim % width + dx));
          const y = Math.max(0, Math.min(height - 1, Math.floor(aim / width) + dy));
          aim = y * width + x;
        }
        notice = '';
        renderInteraction();
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        chooseCell(aim);
      }
    });
    slotRoot.addEventListener('click', event => {
      if (selected !== null && event.target.closest('.destination')) {
        manual(selected);
        return;
      }
      if (!event.target.closest('[data-unlock]') || busy) return;
      if (playing) { stopDemo(); renderInteraction(); }
      showUnlock();
    });
    for (const button of toolButtons) button.addEventListener('click', () => chooseTool(button.dataset.tool));
    for (const button of speedButtons) button.addEventListener('click', () => {
      save.speed = Number(button.dataset.speed);
      renderSettings();
      writeSave();
    });
    byId('take').addEventListener('click', () => manual(selected));
    byId('demo').addEventListener('click', demo);
    byId('daily').addEventListener('click', showDaily);
    byId('gallery').addEventListener('click', showGallery);
    byId('help').addEventListener('click', showHelp);
    byId('close-modal').addEventListener('click', () => modal.close());
    byId('previous').addEventListener('click', () => load(level.id - 1));
    byId('next').addEventListener('click', () => load(level.id + 1));
    byId('return-story').addEventListener('click', () => load(save.level));
    byId('restart').addEventListener('click', replay);
    skin.addEventListener('change', () => {
      save.skin = skin.value;
      renderSkin();
      writeSave();
    });
    byId('sound').addEventListener('click', () => {
      save.sound = !save.sound;
      audio.setEnabled(save.sound);
      renderSettings();
      writeSave();
    });
    byId('motion').addEventListener('click', () => {
      save.reduced = !save.reduced;
      if (save.reduced) renderer.finish();
      renderSettings();
      writeSave();
    });
    motion.addEventListener('change', () => {
      renderSettings();
      if (reduced()) renderer.finish();
    });
    doc.addEventListener('pointerdown', audio.unlock, { capture: true, passive: true });
    doc.addEventListener('touchend', audio.unlock, { capture: true, passive: true });
    doc.addEventListener('keydown', event => {
      if (modal.open || event.target === skin || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      audio.unlock();
      if (/^[123]$/.test(event.key)) {
        event.preventDefault();
        manual(Number(event.key) - 1);
      } else if (event.key === 'Escape') {
        selected = hovered = tool = null;
        aim = -1;
        notice = '';
        if (playing) stopDemo(true);
        renderInteraction();
      }
    });
    function interrupt() {
      if (touch) touch.cancelled = true;
      selected = hovered = pendingColumn = tool = null;
      aim = -1;
      notice = '';
      stopDemo();
      // 后台可能停发动画帧，已投放的滴管仍要结算完本轮。
      fastForward = busy;
      renderer.finish();
      renderInteraction();
    }
    view.addEventListener('blur', interrupt);
    doc.addEventListener('visibilitychange', () => {
      if (doc.hidden) interrupt();
      else renderNavigation();
    });
    renderSettings();
    renderSkin();
    load(save.level);
  }

  return { mount };
}));
