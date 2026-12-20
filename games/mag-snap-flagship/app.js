(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(root, require('./engine'), require('./levels'), require('./audio'), require('./renderer'));
  } else {
    root.MagnetApp = factory(root, root.MagnetEngine, root.MagnetLevels, root.MagnetAudio, root.MagnetRenderer);
    root.MagnetApp.start(root.document);
  }
})(typeof globalThis === 'object' ? globalThis : this, function (root, engine, levels, audioApi, graphics) {
  'use strict';

  const storageKey = 'magnet-flagship-progress-v1';
  const skins = { polar: '#101b2c', copper: '#19312d', obsidian: '#22192f' };
  const toolNames = { storm: '磁暴脉冲', clear: '定向吸清', shuffle: '队列重排' };
  const statusText = '选择一枚电磁核，预览外缘同色铁片。';
  const stageId = number => String(number).padStart(3, '0');
  const validStage = number => Number.isInteger(number) && number >= 1 && number <= 100;
  const starLabel = stars => stars === 3 ? '★★★' : '★★☆';
  const runStars = state => state.extra || Object.values(state.tools).includes(false) ? 2 : 3;

  function readProgress() {
    let data;
    try { data = JSON.parse(root.localStorage.getItem(storageKey)); } catch { /* 存储不可用时仍可游玩。 */ }
    const cleared = new Set(Array.isArray(data?.cleared) ? data.cleared.filter(validStage) : []);
    const stars = {};
    for (const number of cleared) {
      const rating = data?.stars?.[number];
      if (rating === 2 || rating === 3) stars[number] = rating;
    }
    return {
      cleared, stars,
      daily: new Set(Array.isArray(data?.daily) ? data.daily.filter(key => /^\d{4}-\d{2}-\d{2}$/.test(key)) : []),
      current: validStage(data?.current) ? data.current : 1,
      muted: data?.muted === true,
      speed: data?.speed === 2 ? 2 : 1,
      skin: typeof data?.skin === 'string' && Object.hasOwn(skins, data.skin) ? data.skin : 'polar',
      introSeen: data?.introSeen === true || cleared.has(1),
    };
  }

  function start(document) {
    const get = id => document.getElementById(id);
    const { COLORS } = engine;
    const progress = readProgress();
    const skin = get('skin');
    const audio = audioApi.create(progress.muted);
    const tools = [...get('tools').querySelectorAll('[data-tool]')];
    const speeds = [...document.querySelectorAll('[data-speed]')];
    const dialogs = [...document.querySelectorAll('dialog')];
    const reduced = root.matchMedia('(prefers-reduced-motion: reduce)');
    const renderer = graphics.create({
      board: get('board'), effects: get('effects'), audio,
      anchor: wave => wave.slot < 0 ? tools.find(button => button.dataset.tool === run.tool) : get('slots').children[wave.slot],
    });
    let run, mainRun, unlockAnimation;
    let chapter = 0;
    let storageUnavailable = false;

    function save() {
      const { cleared, stars, daily, current, muted, speed, skin, introSeen } = progress;
      try {
        root.localStorage.setItem(storageKey, JSON.stringify({ cleared: [...cleared], stars, daily: [...daily], current, muted, speed, skin, introSeen }));
      } catch { storageUnavailable = true; }
    }

    function totalStarsLabel() {
      let total = 0;
      for (const number of progress.cleared) total += progress.stars[number] ?? 2;
      return `★ ${total} / 300`;
    }

    function showStars(element, stars, label = `${stars} 星`) {
      element.textContent = starLabel(stars);
      element.setAttribute('role', 'img');
      element.setAttribute('aria-label', label);
    }

    function report(text, warning = false) {
      get('status').textContent = text;
      get('status').classList.toggle('warn', warning);
    }

    function colorize(element, color) {
      for (const key of ['ink', 'light', 'dark']) {
        if (color) element.style.setProperty('--' + key, COLORS[color][key]);
        else element.style.removeProperty('--' + key);
      }
    }

    function syncOptions() {
      const sound = get('sound');
      sound.setAttribute('aria-pressed', String(!progress.muted));
      sound.querySelector('span').textContent = progress.muted ? '×' : '♪';
      sound.title = progress.muted ? '开启音效' : '静音';
      sound.setAttribute('aria-label', sound.title);
      get('workbench').style.setProperty('--motion-speed', String(progress.speed));
      for (const button of speeds) button.setAttribute('aria-pressed', String(Number(button.dataset.speed) === progress.speed));
      renderer.setSpeed(progress.speed);
    }

    function syncSkin() {
      skin.value = progress.skin;
      document.documentElement.dataset.skin = progress.skin;
      document.querySelector('meta[name="theme-color"]').content = skins[progress.skin];
      renderer.refreshPalette();
    }

    function syncProgress() {
      get('gallery-count').textContent = progress.cleared.size + ' / 100';
      const today = levels.dateKey();
      get('daily-label').textContent = run.state.level.daily === today ? '返回主线'
        : progress.daily.has(today) ? '今日已完成' : '每日挑战';
    }

    function makeSlot(index, locked) {
      const slot = document.createElement(locked ? 'button' : 'div');
      slot.className = locked ? 'slot locked' : 'slot';
      if (locked) {
        slot.type = 'button';
        slot.setAttribute('aria-label', '解锁第五槽');
        slot.innerHTML = '<span class="lock-icon" aria-hidden="true">◇</span><span>第五槽</span>';
        slot.addEventListener('click', openUnlock);
      } else {
        slot.setAttribute('role', 'group');
        slot.innerHTML = '<span class="slot-stack" aria-hidden="true"><i></i><i></i><i></i></span><b></b><span></span>';
      }
      get('slots').children[index]?.replaceWith(slot);
      if (!slot.parentNode) get('slots').append(slot);
      return slot;
    }

    function renderSlots() {
      const dock = get('slots');
      run.slots.forEach((id, index) => {
        const locked = index === 4 && !run.state.extra;
        let slot = dock.children[index];
        if (!slot || slot.classList.contains('locked') !== locked) slot = makeSlot(index, locked);
        if (locked) {
          slot.disabled = run.busy || Boolean(run.demo) || engine.status(run.state) === 'won';
          return;
        }
        const card = run.state.level.cards[id];
        const left = card ? run.quota[id] : 0;
        slot.classList.toggle('filled', Boolean(card));
        colorize(slot, card?.color);
        const title = card ? COLORS[card.color].name : '空槽';
        const label = card ? (left ? '余 ' + left + ' 片' : '已收满') : ' ' + (index + 1) + ' 号';
        slot.querySelector('b').textContent = title;
        slot.lastElementChild.textContent = label;
        slot.setAttribute('aria-label', (index + 1) + ' 号槽，' + title + (card ? '，' + label : ''));
      });
      get('slot-count').textContent = run.slots.filter(id => id >= 0).length + ' / ' +
        (run.state.extra ? 5 : 4) + ' 占用';
    }

    function updateCounters() {
      const { level } = run.state;
      const counts = new Uint16Array(COLORS.length);
      let left = 0;
      for (const color of run.cells) {
        if (!color) continue;
        counts[color]++;
        left++;
      }
      get('tile-count').textContent = (level.total - left) + ' / ' + level.total;
      get('progress').max = level.total;
      get('progress').value = level.total - left;
      get('board').setAttribute('aria-label', level.name + '搪瓷铁片盘，剩余 ' + left + ' 片');
      for (const item of get('legend').children) {
        const count = counts[item.dataset.color];
        item.lastElementChild.textContent = count;
        item.classList.toggle('depleted', !count);
      }
    }

    function makeLegend(level) {
      const legend = get('legend');
      legend.replaceChildren();
      COLORS.forEach((color, index) => {
        if (!color || !level.pixels.includes(index)) return;
        const item = document.createElement('span');
        item.dataset.color = index;
        colorize(item, index);
        item.innerHTML = '<b aria-hidden="true"></b><span></span><span></span>';
        item.firstElementChild.textContent = color.glyph;
        item.children[1].textContent = color.name;
        legend.append(item);
      });
    }

    function cardBack(view) {
      const card = document.createElement('div');
      card.className = 'card-back';
      if (!view) {
        card.classList.add('placeholder');
        card.textContent = '·';
      } else {
        card.classList.toggle('blind', view.blind);
        colorize(card, view.color);
        card.innerHTML = '<span></span><b></b>';
        card.firstElementChild.textContent = view.blind ? '？ 盲盒' : COLORS[view.color].glyph + ' ' + COLORS[view.color].name;
        card.lastElementChild.textContent = view.quota;
      }
      return card;
    }

    function showPreview(column) {
      if (run.busy || run.demo || engine.status(run.state) === 'won') return;
      const selected = column === null ? null : engine.preview(run.state, column);
      renderer.setPreview(selected);
      get('queues').querySelectorAll('.queue').forEach((queue, index) => {
        queue.querySelector('.card-front').classList.toggle('active', Boolean(selected) && index === column);
        queue.querySelector('.preview-button').setAttribute('aria-pressed', String(run.pinned === index));
      });
      const summary = selected ? '入选 ' + selected.picked.length + ' 片' +
        (selected.bonus.length ? '，共振 +' + selected.bonus.length : '') +
        '，暂留 ' + selected.held.length + ' 片' : '';
      get('radar-text').textContent = summary || statusText;
      queueHint(summary);
    }

    function renderQueues(state, reveals = []) {
      const queues = get('queues');
      const focused = document.activeElement;
      const focusColumn = focused?.closest('.queue')?.dataset.column;
      const focusClass = focused?.classList.contains('preview-button') ? '.preview-button' : '.card-front';
      queues.replaceChildren();
      state.queues.forEach((ids, column) => {
        const view = engine.cardView(state, column);
        const queue = document.createElement('div');
        queue.className = 'queue';
        queue.dataset.column = column;
        queue.innerHTML = '<div class="queue-label"><b></b><span></span></div>';
        queue.querySelector('b').textContent = (column + 1) + ' 号列';
        queue.querySelector('span').textContent = ids.length + ' 枚';
        const front = document.createElement('button');
        front.type = 'button';
        front.className = 'card-front';
        if (view) {
          const { glyph, name } = COLORS[view.color];
          colorize(front, view.color);
          front.innerHTML = '<span class="card-mark" aria-hidden="true"></span><span class="card-meta"><b></b><span></span></span>';
          front.querySelector('.card-mark').textContent = glyph;
          front.querySelector('b').textContent = view.quota;
          front.querySelector('.card-meta span').textContent = name;
          front.setAttribute('aria-label', '派发 ' + (column + 1) + ' 号列' + name + '电磁核，配额 ' + view.quota + ' 片');
        } else {
          front.classList.add('empty-card');
          front.textContent = '队列已空';
          front.disabled = true;
        }
        front.classList.toggle('reveal', reveals.includes(column));
        front.addEventListener('click', () => dispatch(column));
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'preview-button';
        button.textContent = '预览本批';
        button.setAttribute('aria-label', '预览 ' + (column + 1) + ' 号列本批目标');
        button.setAttribute('aria-pressed', 'false');
        button.disabled = !view;
        button.addEventListener('click', () => {
          if (run.busy || run.demo) return;
          run.pinned = run.pinned === column ? null : column;
          showPreview(run.pinned);
        });
        queue.append(front, button, cardBack(engine.cardView(state, column, 1)), cardBack(engine.cardView(state, column, 2)));
        if (view) {
          queue.addEventListener('pointerenter', event => {
            if (event.pointerType === 'mouse') showPreview(column);
          });
          queue.addEventListener('pointerleave', event => {
            if (event.pointerType === 'mouse') showPreview(run.pinned);
          });
        }
        queues.append(queue);
      });
      if (focusColumn !== undefined) queues.children[focusColumn]?.querySelector(focusClass).focus({ preventScroll: true });
    }

    function updateFirstStep(fronts, available) {
      const { state } = run;
      let target;
      if (available && !progress.introSeen && !state.level.daily && state.level.number === 1) {
        let best = 0;
        fronts.forEach((front, column) => {
          const count = engine.preview(state, column)?.picked.length ?? 0;
          if (count > best) {
            best = count;
            target = front;
          }
        });
      }
      for (const front of fronts) {
        const hand = front.querySelector('.first-step');
        if (front === target && !hand) {
          const cue = document.createElement('span');
          cue.className = 'first-step';
          cue.setAttribute('aria-hidden', 'true');
          cue.textContent = '☝︎';
          front.append(cue);
          front.setAttribute('aria-describedby', 'queue-intro');
        } else if (front !== target && hand) {
          hand.remove();
          front.removeAttribute('aria-describedby');
        }
      }
      return Boolean(target);
    }

    function queueHint(summary = '') {
      const status = engine.status(run.state);
      const available = !summary && !run.busy && !run.demo && status === 'playing';
      const guided = updateFirstStep(get('queues').querySelectorAll('.card-front'), available);
      const intro = get('queue-intro');
      intro.classList.toggle('guided', guided);
      intro.textContent = summary || (status === 'blocked' ? '槽位已堵，可用道具或解锁第五槽。'
        : guided ? '点亮框里的电磁核，吸走第一批铁片。' : '点队首入槽，点「预览本批」查看目标。');
    }

    function updateControls() {
      const status = engine.status(run.state);
      const locked = run.busy || Boolean(run.demo);
      const fronts = get('queues').querySelectorAll('.card-front');
      for (const front of fronts) {
        front.setAttribute('aria-disabled', String(front.disabled || locked || status !== 'playing'));
      }
      for (const button of get('queues').querySelectorAll('.preview-button')) {
        button.setAttribute('aria-disabled', String(button.disabled || locked || status === 'won'));
      }
      for (const button of tools) {
        const type = button.dataset.tool;
        const available = run.state.tools[type];
        button.disabled = !available || locked || status === 'won';
        get('charge-' + type).textContent = available ? '1 次' : '已使用';
      }
      get('demo').textContent = run.demo ? '■ 停止演示' : '▶ 自动演示';
      get('demo').setAttribute('aria-pressed', String(Boolean(run.demo)));
      get('demo').disabled = !run.demo && (run.busy || status !== 'playing');
      get('next-stage').hidden = Boolean(run.state.level.daily) || status !== 'won' || run.state.level.number === 100;
      get('daily').disabled = run.busy;
      const reserve = get('slots').children[4];
      if (reserve?.classList.contains('locked')) reserve.disabled = locked || status === 'won';
      queueHint();
    }

    function canPlay(number) {
      return number === 1 || progress.cleared.has(number) || progress.cleared.has(number - 1);
    }

    function load(level, state = engine.create(level)) {
      renderer.cancel();
      clearPress();
      for (const dialog of dialogs) if (dialog.open) dialog.close();
      run = {
        state, cells: state.board.slice(), slots: state.slots.slice(), quota: state.remaining.slice(),
        busy: false, pinned: null, demo: null, tool: null, pendingResult: false,
      };
      if (!level.daily) {
        progress.current = level.number;
        mainRun = null;
        save();
      }
      get('stage-number').textContent = level.daily ? '每日挑战 · ' + level.daily : '第 ' + stageId(level.number) + ' 关';
      get('chapter-name').textContent = level.theme;
      get('stage-name').textContent = level.name;
      get('dimension').textContent = level.size + ' × ' + level.size;
      get('mechanic').textContent = level.mechanic;
      get('radar-text').textContent = statusText;
      renderer.setBoard(level, state.board);
      get('slots').replaceChildren();
      renderSlots();
      makeLegend(level);
      updateCounters();
      renderQueues(state);
      syncProgress();
      updateControls();
      const blocked = engine.status(state) === 'blocked';
      report(blocked ? '槽位已堵，可继续使用急救道具或解锁第五槽。'
        : storageUnavailable ? '此浏览器无法保存本地进度，本次游玩仍可继续。' : '', blocked || storageUnavailable);
    }

    function kick(element, name = 'kick') {
      element.classList.remove(name);
      void element.offsetWidth;
      element.classList.add(name);
    }

    async function apply(result, tool = null) {
      const current = run;
      const { state, waves, seat, reveals } = result;
      current.busy = true;
      current.pendingState = state;
      current.pinned = null;
      current.tool = tool;
      renderer.setPreview(null);
      if (seat) {
        if (!state.level.daily && state.level.number === 1 && !progress.introSeen) {
          progress.introSeen = true;
          save();
        }
        current.slots[seat.slot] = seat.id;
        renderSlots();
        kick(get('slots').children[seat.slot]);
        audio.play('seat');
      }
      if (tool) {
        audio.play(tool);
        kick(tools.find(button => button.dataset.tool === tool));
      }
      renderQueues(state, reveals);
      if (reveals.length) audio.play('reveal');
      renderSlots();
      updateControls();
      get('radar-text').textContent = reveals.length ? '盲盒已推至队首，颜色揭晓。' : statusText;
      report(current.demo ? '演示中，按可通关的顺序派发电磁核。' : tool ? toolNames[tool] + '已启动。'
        : '电磁核已入槽，正在扫描外缘。');

      let canVibrate = !current.demo;
      for (const wave of waves) {
        const { slot, id, picked, bonus, remaining } = wave;
        const slotElement = slot >= 0 ? get('slots').children[slot] : null;
        if (slotElement) {
          current.quota[id] = remaining + picked.length;
          renderSlots();
          slotElement.classList.add('charging');
        }
        const finished = await renderer.animate(wave, () => {
          if (canVibrate && !progress.muted && !reduced.matches && !document.hidden) {
            canVibrate = false;
            try { root.navigator.vibrate?.(bonus.length ? 12 : 7); } catch { /* 无振动权限仍可游玩。 */ }
          }
          for (const i of picked) current.cells[i] = 0;
          for (const { index } of bonus) current.cells[index] = 0;
          updateCounters();
          if (slotElement) {
            current.quota[id] = remaining;
            slotElement.classList.remove('charging');
            renderSlots();
            kick(slotElement);
          } else {
            // 道具先扣掉同色配额，再按后续吸取记录更新其余槽位。
            current.slots.forEach((card, index) => {
              if (card < 0 || state.level.cards[card].color !== wave.color) return;
              const nextWave = waves.find(item => item.id === card);
              const left = nextWave ? nextWave.remaining + nextWave.picked.length : state.remaining[card];
              current.quota[card] = left;
              if (!left) {
                current.slots[index] = -1;
                audio.play('release');
              }
            });
            renderSlots();
          }
        });
        if (!finished || run !== current) return false;
        if (slotElement && remaining === 0) {
          current.slots[slot] = -1;
          renderSlots();
        }
      }

      completeMove(state, tool, waves.length > 0);
      return true;
    }

    function completeMove(state, tool, absorbed) {
      const current = run;
      current.pendingState = null;
      current.state = state;
      current.cells = state.board.slice();
      current.slots = state.slots.slice();
      current.quota = state.remaining.slice();
      current.busy = false;
      current.tool = null;
      updateCounters();
      renderSlots();
      updateControls();
      const status = engine.status(state);
      if (status !== 'playing') finish(status);
      else if (current.demo) report('演示中，按可通关的顺序派发电磁核。');
      else if (tool) report(toolNames[tool] + '已使用。');
      else report(absorbed ? '吸取完毕，选择下一枚电磁核。' : '这枚电磁核暂时吸不到同色片，留在槽内等待盘面打开。');
    }

    function dispatch(column) {
      if (run.busy || run.demo || engine.status(run.state) !== 'playing') return;
      audio.activate();
      const result = engine.play(run.state, column);
      if (result) void apply(result);
    }

    function useTool(type, color) {
      if (run.busy || run.demo) return;
      audio.activate();
      const result = engine.useTool(run.state, type, color);
      if (result) void apply(result, type);
      else report(type === 'shuffle' ? '队列至少有两枚电磁核时才能重排。' : '当前没有可吸取的目标。', true);
    }

    function openClear() {
      const { quotas } = engine.ledger(run.state);
      const choices = get('color-choices');
      choices.replaceChildren();
      COLORS.forEach((color, id) => {
        if (!color || !quotas[id]) return;
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = color.glyph + ' ' + color.name;
        colorize(button, id);
        button.addEventListener('click', () => {
          get('clear-dialog').close();
          useTool('clear', id);
        });
        choices.append(button);
      });
      get('clear-dialog').showModal();
    }

    function openUnlock() {
      if (run.busy || run.demo || run.state.extra || engine.status(run.state) === 'won') return;
      get('unlock-progress').hidden = true;
      get('activate-extra').disabled = false;
      get('unlock-dialog').showModal();
    }

    function unlock() {
      audio.activate();
      const current = run;
      const dialog = get('unlock-dialog');
      const meter = get('unlock-progress');
      const bar = meter.querySelector('progress');
      const token = {};
      unlockAnimation = token;
      get('activate-extra').disabled = true;
      meter.hidden = false;
      bar.value = 0;
      const startTime = root.performance.now();
      const duration = reduced.matches ? 350 : 950;
      function advance(now) {
        if (run !== current || !dialog.open || unlockAnimation !== token) return;
        bar.value = Math.min(100, (now - startTime) / duration * 100);
        if (bar.value < 100) {
          root.requestAnimationFrame(advance);
          return;
        }
        const result = engine.unlock(current.state);
        dialog.close();
        if (!result) return;
        current.state = result.state;
        renderSlots();
        kick(get('slots').children[4], 'unlocked');
        audio.play('unlock');
        updateControls();
        report('备用接口已启用，本局可使用五个槽位。');
      }
      root.requestAnimationFrame(advance);
    }

    function galleryPage() {
      const chapters = get('chapters');
      const exhibits = get('exhibits');
      const item = levels.CHAPTERS[chapter];
      get('gallery-summary').textContent = '已收录 ' + progress.cleared.size + ' / 100 件。点击已开放的藏品进入对应关卡。';
      get('gallery-stars').textContent = totalStarsLabel();
      get('gallery-theme').textContent = item.name;
      get('gallery-description').textContent = item.description;
      chapters.replaceChildren();
      exhibits.replaceChildren();
      levels.CHAPTERS.forEach(({ name }, index) => {
        const button = document.createElement('button');
        const count = [...progress.cleared].filter(number => Math.floor((number - 1) / 10) === index).length;
        button.type = 'button';
        button.setAttribute('aria-pressed', String(chapter === index));
        button.append(name, Object.assign(document.createElement('small'), { textContent: count + '/10' }));
        button.addEventListener('click', () => {
          chapter = index;
          galleryPage();
          chapters.children[index].focus();
        });
        chapters.append(button);
      });
      for (let number = chapter * 10 + 1; number <= (chapter + 1) * 10; number++) {
        const level = levels.get(number);
        const collected = progress.cleared.has(number);
        const entry = document.createElement('button');
        entry.type = 'button';
        entry.className = 'exhibit';
        entry.classList.toggle('collected', collected);
        entry.disabled = !canPlay(number);
        entry.innerHTML = '<canvas aria-hidden="true"></canvas><b></b><small></small>';
        graphics.artwork(entry.firstElementChild, level, 144, !collected);
        entry.querySelector('b').textContent = stageId(number) + ' ' + level.name;
        const record = entry.querySelector('small');
        if (collected) {
          const stars = progress.stars[number];
          record.className = 'rating-stars';
          showStars(record, stars ?? 2, stars ? `最高 ${stars} 星` : '旧档按两星计入');
          if (!stars) record.title = '旧档按两星计入';
        } else record.textContent = entry.disabled ? '未开放' : '可挑战';
        entry.addEventListener('click', () => {
          if (!run.state.level.daily && run.state.level.number === number) get('gallery-dialog').close();
          else load(level);
        });
        exhibits.append(entry);
      }
    }

    function openGallery() {
      chapter = run.state.level.chapter;
      galleryPage();
      get('gallery-dialog').showModal();
    }

    function daily() {
      if (run.busy) return;
      const today = levels.dateKey();
      if (run.state.level.daily === today) {
        const saved = mainRun;
        load(saved?.level || levels.get(progress.current), saved);
      } else {
        if (!run.state.level.daily) mainRun = run.state;
        load(levels.daily(today));
      }
    }

    function next() {
      const { level } = run.state;
      if (level.daily) daily();
      else if (level.number < 100 && canPlay(level.number + 1)) load(levels.get(level.number + 1));
      else if (level.number === 100) {
        get('result-dialog').close();
        openGallery();
      }
    }

    function presentResult() {
      if (dialogs.some(dialog => dialog.open)) {
        run.pendingResult = true;
        return;
      }
      run.pendingResult = false;
      const { level } = run.state;
      const won = engine.status(run.state) === 'won';
      get('result-kicker').textContent = won ? (level.daily ? '每日挑战' : '藏品档案') : '急救时刻';
      get('result-title').textContent = won ? '恭喜通关！' : '电磁核槽堵住了';
      get('result-piece').hidden = !won;
      get('result-dialog').classList.toggle('won', won);
      if (won) graphics.artwork(get('result-art'), level, 270);
      get('result-rating').hidden = !won || Boolean(level.daily);
      if (won && !level.daily) {
        const stars = runStars(run.state);
        showStars(get('result-stars'), stars, `本局 ${stars} 星`);
        get('result-grade').textContent = stars === 3 ? '四槽无道具通关' : '辅助通关';
        get('result-best').textContent = `最高 ${starLabel(progress.stars[level.number])}`;
        get('result-total').textContent = totalStarsLabel();
      }
      get('result-summary').textContent = won
        ? (level.daily ? '已完成 ' + level.daily + ' 的每日挑战。' : '《' + level.name + '》已收录进电磁藏品展厅。') +
          (storageUnavailable ? ' 此浏览器无法保存本地进度。' : '')
        : '还有铁片留在盘上。可继续使用急救道具、解锁第五槽，或重开本关。';
      get('result-retry').textContent = won ? '再玩一次' : '重开本关';
      get('result-next').textContent = !won ? '返回救援' : level.daily ? '返回主线'
        : level.number === 100 ? '打开藏品展厅' : '下一关 →';
      get('result-dialog').showModal();
    }

    function finish(status) {
      run.demo = null;
      updateControls();
      if (status === 'won') {
        const { level } = run.state;
        if (level.daily) progress.daily.add(level.daily);
        else {
          progress.cleared.add(level.number);
          progress.stars[level.number] = Math.max(progress.stars[level.number] ?? 0, runStars(run.state));
        }
        save();
        syncProgress();
        if (get('gallery-dialog').open) galleryPage();
        audio.play('win');
        report(level.daily ? '今日挑战完成！' : '收录完成！');
      } else {
        audio.play('blocked');
        report('槽位已堵，试试急救道具或第五槽。', true);
      }
      presentResult();
    }

    async function demo() {
      const current = run;
      if (current.demo) {
        current.demo = null;
        updateControls();
        report('自动演示已停止。');
        return;
      }
      if (current.busy || engine.status(current.state) !== 'playing') return;
      audio.activate();
      const { path } = engine.solve(current.state);
      if (!path) {
        report('当前盘面找不到通关路线，可使用急救道具或重开后再演示。', true);
        return;
      }
      const token = {};
      current.demo = token;
      current.pinned = null;
      updateControls();
      for (const column of path) {
        if (run !== current || current.demo !== token) break;
        const result = engine.play(current.state, column);
        if (!result || !await apply(result)) break;
        if (current.demo === token) await new Promise(resolve => root.setTimeout(resolve, 100 / progress.speed));
      }
      if (run === current && current.demo === token) {
        current.demo = null;
        updateControls();
      }
    }

    let pressed = null;
    let cancelled = false;
    function clearPress() {
      pressed?.classList.remove('pressed');
      pressed = null;
    }

    function cancelTouch() {
      cancelled = true;
      clearPress();
      run.pinned = null;
      showPreview(null);
    }

    function interrupt() {
      cancelTouch();
      audio.pause();
      if (unlockAnimation) {
        unlockAnimation = null;
        get('unlock-progress').hidden = true;
        get('activate-extra').disabled = false;
      }
      const wasDemo = Boolean(run.demo);
      run.demo = null;
      // 引擎已经算完这一步。跳过剩余画面，不能把半批铁片留在盘上。
      if (run.pendingState) {
        renderer.cancel();
        renderer.setBoard(run.pendingState.level, run.pendingState.board);
        for (const slot of get('slots').children) slot.classList.remove('charging', 'kick');
        completeMove(run.pendingState, run.tool, true);
      }
      if (wasDemo && engine.status(run.state) === 'playing') {
        updateControls();
        report('演示已停止，可继续派发。');
      }
    }

    document.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      cancelled = Boolean(event.target.closest('[aria-disabled="true"]'));
      clearPress();
      audio.activate();
      pressed = event.target.closest('button:enabled:not([aria-disabled="true"])');
      pressed?.classList.add('pressed');
    }, true);
    document.addEventListener('pointerup', event => {
      if (!event.isPrimary) return;
      clearPress();
      if (!cancelled) audio.activate();
    }, true);
    document.addEventListener('pointercancel', event => {
      if (event.isPrimary) cancelTouch();
    }, true);
    document.addEventListener('click', event => {
      if (event.detail && (cancelled || event.target.closest('[aria-disabled="true"]'))) {
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);
    document.addEventListener('contextmenu', event => {
      if (!event.target.closest('select')) event.preventDefault();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) interrupt();
    });
    root.addEventListener('blur', interrupt);
    get('daily').addEventListener('click', daily);
    get('gallery').addEventListener('click', openGallery);
    skin.addEventListener('change', () => {
      if (!Object.hasOwn(skins, skin.value)) return;
      progress.skin = skin.value;
      syncSkin();
      save();
    });
    get('sound').addEventListener('click', () => {
      progress.muted = !progress.muted;
      audio.setMuted(progress.muted);
      audio.activate();
      syncOptions();
      save();
    });
    get('help').addEventListener('click', () => get('help-dialog').showModal());
    get('restart').addEventListener('click', () => load(run.state.level));
    get('next-stage').addEventListener('click', next);
    get('demo').addEventListener('click', demo);
    get('activate-extra').addEventListener('click', unlock);
    get('result-retry').addEventListener('click', () => load(run.state.level));
    get('result-next').addEventListener('click', () => {
      if (engine.status(run.state) === 'won') next();
      else get('result-dialog').close();
    });
    tools.forEach(button => button.addEventListener('click', () => {
      const type = button.dataset.tool;
      if (type === 'clear') openClear();
      else useTool(type);
    }));
    speeds.forEach(button => button.addEventListener('click', () => {
      progress.speed = Number(button.dataset.speed);
      syncOptions();
      save();
    }));
    dialogs.forEach(dialog => {
      dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
      dialog.addEventListener('close', () => {
        if (dialog.id === 'unlock-dialog') unlockAnimation = null;
        if (run.pendingResult) presentResult();
      });
    });
    document.addEventListener('keydown', event => {
      if (event.target === skin || event.repeat || event.altKey || event.ctrlKey || event.metaKey || dialogs.some(dialog => dialog.open)) return;
      if (['1', '2', '3'].includes(event.key)) dispatch(Number(event.key) - 1);
    });
    syncOptions();
    syncSkin();
    load(levels.get(canPlay(progress.current) ? progress.current : 1));
  }

  return { start };
});
