(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./engine'), require('./levels'), require('./audio'), require('./renderer'))
  } else {
    root.PeelApp = factory(root.PeelEngine, root.PeelLevels, root.PeelAudio, root.PeelRenderer)
    root.PeelApp.start(root.document)
  }
})(typeof globalThis === 'object' ? globalThis : this, function (Engine, Levels, Audio, Renderer) {
  'use strict'

  const KEY = 'peel-flagship-progress-v1'
  const LARGE_CUT = 8
  const THEMES = { wood: '#f3f0e6', sakura: '#211729', mint: '#e7f3ed' }
  const RATINGS = { 2: ['★★☆', '借五槽或道具通关'], 3: ['★★★', '纯四槽无道具通关'] }
  const PAINT_NAMES = [
    ['浅麦','金杏','蜜桃','莓红','叶绿','松绿','奶白','柑橘'],
    ['淡粉','绒粉','桃粉','浆果','薄荷','蓝莓','奶油','麦芽'],
    ['浅潮','海蓝','珊瑚','橘红','海绿','深蓝','贝白','金沙'],
    ['浅苔','麦绿','橘棕','木棕','草绿','松绿','米白','暖黄'],
    ['浅天蓝','天蓝','杏红','藤紫','湖绿','靛蓝','云白','日金'],
    ['浅芽绿','豆绿','花粉','兰紫','叶绿','松绿','乳白','穗黄'],
    ['浅沙','砂褐','砖橘','枣红','苔绿','石蓝','米白','杏黄'],
    ['深蓝','夜蓝','星粉','星紫','碧绿','亮蓝','月白','琥珀'],
    ['浅麦','杏驼','杏粉','栗褐','豆绿','灰蓝','奶白','金棕'],
    ['浅藕','藕紫','绯红','莓紫','青绿','黛紫','灯白','灯金']
  ]

  function readSave(storage) {
    try {
      const saved = JSON.parse(storage?.getItem(KEY))
      return saved && typeof saved === 'object' ? saved : {}
    } catch {
      return {}
    }
  }

  function baseProgress(saved) {
    return {
      completed: Object.fromEntries(Object.entries(saved.completed ?? {}).filter(([number, cuts]) =>
        Number.isInteger(Number(number)) && Number(number) >= 1 && Number(number) <= 100 &&
        Number.isInteger(cuts) && cuts > 0)),
      daily: Object.fromEntries(Object.entries(saved.daily ?? {}).filter(([date, cuts]) =>
        /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isInteger(cuts) && cuts > 0)),
      lastLevel: Number.isInteger(saved.lastLevel) && saved.lastLevel >= 1 && saved.lastLevel <= 100
        ? saved.lastLevel : 1,
      sound: saved.sound !== false,
      speed: saved.speed === 2 ? 2 : 1
    }
  }

  function readProgress(storage) {
    return baseProgress(readSave(storage))
  }

  // 用屏幕像素容纳指尖抖动，短彩条也能靠一次小幅推铲完成。
  function strokeProgress(dx, dy, dir, length) {
    const along = dir === 'h' ? dx : dy
    const across = dir === 'h' ? dy : dx
    const distance = Math.abs(along)
    const push = distance >= 10 && distance >= Math.abs(across)
    return {
      push, tap: Math.hypot(dx, dy) < 10, reverse: along < 0,
      fraction: push ? Math.min(.96, distance / Math.max(36, length)) : 0
    }
  }

  function start(doc) {
    const view = doc.defaultView
    const el = id => doc.getElementById(id)
    const board = el('board')
    const boardShell = el('board-shell')
    const drawing = Renderer.create(board)
    let storage
    try { storage = view.localStorage } catch { storage = null }
    const saved = readSave(storage)
    const progress = baseProgress(saved)
    progress.stars = Object.fromEntries(Object.entries(saved.stars ?? {}).filter(([number, stars]) =>
      String(Number(number)) === number && progress.completed[number] && (stars === 2 || stars === 3)))
    progress.theme = typeof saved.theme === 'string' && Object.hasOwn(THEMES, saved.theme) ? saved.theme : 'wood'
    progress.introSeen = saved.introSeen === true || Boolean(progress.completed[1])
    const audio = Audio.create(progress.sound)
    const reduced = view.matchMedia('(prefers-reduced-motion: reduce)')
    const solved = new WeakMap()
    const displayedHeads = new WeakMap()
    let daily = Levels.daily()
    let level
    let state
    let dateKey
    let selection
    let direction = 'h'
    let pointer
    let drag
    let line
    let busy = false
    let demo
    let epoch = 0
    let toastTimer
    let expandedQueue = false
    let galleryChapter = 0
    let combo = 0
    let lastColor = -1

    const slots = Array.from({ length: 5 }, (_, index) => {
      const slot = doc.createElement('button')
      slot.type = 'button'
      slot.addEventListener('click', () => selectSlot(index))
      el('slots').append(slot)
      return slot
    })

    function save() {
      try {
        storage.setItem(KEY, JSON.stringify(progress))
        return true
      } catch {
        return false
      }
    }

    function toast(message) {
      const notice = el('toast')
      notice.textContent = message
      notice.hidden = false
      view.clearTimeout(toastTimer)
      toastTimer = view.setTimeout(() => { notice.hidden = true }, 2750)
    }

    function applyTheme() {
      doc.documentElement.dataset.theme = progress.theme
      doc.querySelector('meta[name="theme-color"]').content = THEMES[progress.theme]
      el('theme').value = progress.theme
      drawing.setTheme(progress.theme)
    }

    function solution(artwork) {
      if (!solved.has(artwork)) {
        const plan = Engine.solve(artwork)
        if (plan) {
          // 沿现有解法分配连刮，避免提前吃掉留给另一张工具的露边。
          const chains = new Map()
          const heads = artwork.queues.map(() => 0)
          let cut = 0
          plan.actions.forEach((move, step) => {
            if (move.type === 'peel') { cut++; return }
            const card = artwork.queues[move.lane][heads[move.lane]++]
            const pair = plan.actions.slice(step + 1, step + 3)
            if (pair.length === 2 && pair.every((next, offset) =>
              next.type === 'peel' && next.slot === move.slot && artwork.route[cut + offset].count >= LARGE_CUT)) {
              chains.set(card.id, { cut, dir: move.dir, pair })
            }
          })
          solved.set(artwork, { ...plan, chains })
        } else {
          solved.set(artwork, null)
        }
      }
      return solved.get(artwork)
    }

    function introMove() {
      if (dateKey || level.number !== 1 || progress.introSeen || demo || busy || state.used.reorder) return null
      return solution(level)?.actions[0]
    }

    function starTotal() {
      return Object.values(progress.stars).reduce((total, stars) => total + stars, 0)
    }

    function runRating() {
      return state.extra || Object.values(state.used).some(Boolean) ? 2 : 3
    }

    function selectInitial() {
      const first = solution(level)?.actions[0]
      selection = first ? { type: 'queue', index: first.lane } : null
      direction = first?.dir ?? 'h'
      pointer = null
    }

    function newLevel(artwork, key = null, persist = true) {
      if (!artwork) return
      releaseDrag()
      toggleChapters(false)
      epoch++
      drawing.cancel()
      boardShell.classList.remove('frenzy')
      const reward = el('reward-dialog')
      if (reward.open) reward.close('cancel')
      demo = null
      busy = false
      level = artwork
      dateKey = key
      state = Engine.create(level)
      combo = 0
      lastColor = -1
      expandedQueue = false
      selectInitial()
      if (!key && persist) {
        progress.lastLevel = level.number
        save()
      }
      goStudio()
      updateLevel()
      render()
    }

    function updateLevel() {
      const chapter = Levels.chapters[level.chapter]
      el('level-tag').textContent = dateKey ? '每日挑战' : '第 ' + String(level.number).padStart(2, '0') + ' 关'
      el('chapter-title').textContent = chapter.name
      el('level-title').textContent = level.title
      el('board-size').textContent = level.size + ' × ' + level.size +
        (level.lower.some(color => color >= 0) ? ' · 双层漆' : '')
      el('note-icon').textContent = level.number >= 46 ? '✳' : level.number >= 21 ? '?' : '✦'
      el('chapter-note').textContent = level.number >= 46
        ? '冰霜挡住刮刀。刮去它上、下、左、右任意一格漆，冰霜就会融化。'
        : level.number >= 21 ? '带问号的盲盒推进到队首时，才会翻开漆色与配额。'
          : '沿同一侧的露边连刮同色漆。漆卷填满配额后，工作槽就会空出来。'
      renderChapters()
    }

    function renderChapters() {
      el('collection-count').textContent = Object.keys(progress.completed).length + ' / 100'
      el('star-count').textContent = '★ ' + starTotal() + ' / 300'
      const date = daily.key.slice(5).replace('-', '月') + '日'
      el('daily-date').textContent = date + (progress.daily[daily.key] ? ' · 已完成' : '')
      el('daily').classList.toggle('current', Boolean(dateKey))
      const list = el('chapter-list')
      const scroll = list.scrollLeft
      list.replaceChildren()
      for (const chapter of Levels.chapters) {
        const first = (chapter.number - 1) * 10 + 1
        const open = chapter.number - 1 === level.chapter
        const finished = chapter.paintings.filter((_, index) => progress.completed[first + index]).length
        const button = doc.createElement('button')
        button.type = 'button'
        button.className = 'chapter-button' + (open ? ' current' : '')
        button.innerHTML = '<span class="chapter-icon"></span><span></span><span class="chapter-meter"></span>'
        button.style.setProperty('--chapter-color', chapter.number === 8 ? chapter.palette[3] : chapter.palette[0])
        button.children[0].textContent = chapter.icon
        button.children[1].textContent = chapter.name
        button.children[2].textContent = finished + '/10'
        button.addEventListener('click', () => {
          if (open && !dateKey) return
          const available = chapter.paintings.findIndex((_, index) => !progress.completed[first + index])
          newLevel(Levels.get(first + Math.max(available, 0)))
        })
        list.append(button)
      }
      list.scrollLeft = scroll
      const activeChapter = list.querySelector('.current').getBoundingClientRect()
      const listBox = list.getBoundingClientRect()
      if (activeChapter.right > listBox.right) list.scrollLeft += activeChapter.right - listBox.right
      else if (activeChapter.left < listBox.left) list.scrollLeft -= listBox.left - activeChapter.left

      const picker = el('level-picker')
      picker.replaceChildren()
      const first = level.chapter * 10 + 1
      for (let number = first; number < first + 10; number++) {
        const button = doc.createElement('button')
        const current = !dateKey && number === level.number
        const cuts = progress.completed[number]
        const rating = RATINGS[progress.stars[number]]
        button.type = 'button'
        button.className = (cuts ? 'done' : '') + (current ? ' current' : '')
        button.textContent = String(number).padStart(2, '0')
        const label = '第 ' + number + ' 关' + (cuts
          ? '，' + (rating?.[1] ?? '已收藏，星级待补评') + '，最少 ' + cuts + ' 刀' : '')
        button.setAttribute('aria-label', label)
        if (cuts) {
          const record = doc.createElement('small')
          if (rating) record.className = 'rating-stars'
          record.textContent = rating?.[0] ?? '待评'
          record.setAttribute('aria-hidden', 'true')
          button.append(record)
          button.title = label
        }
        if (current) button.setAttribute('aria-current', 'step')
        button.addEventListener('click', () => {
          if (current) toggleChapters(false)
          else newLevel(Levels.get(number))
        })
        picker.append(button)
      }
    }

    function paintSlots() {
      const free = state.slots.slice(0, Engine.FREE_SLOTS + Number(state.extra)).filter(slot => !slot).length
      el('slot-count').textContent = free + ' 个空闲'
      slots.forEach((button, index) => {
        const locked = index === Engine.FREE_SLOTS && !state.extra
        const occupied = state.slots[index]
        const picked = selection?.type === 'slot' && selection.index === index
        button.disabled = Boolean(demo || busy || state.left === 0)
        button.className = 'slot ' + (locked ? 'locked' : occupied ? 'occupied' : 'open') +
          (picked ? ' selected' : '')
        if (locked) {
          button.innerHTML = '<span class="slot-symbol" aria-hidden="true">▸</span><span>解锁扩展槽</span>'
          button.setAttribute('aria-label', '模拟激励解锁第 5 个工作槽')
        } else if (occupied) {
          const arrow = occupied.dir === 'h' ? '↔' : '↕'
          button.innerHTML = '<span class="slot-roll" aria-hidden="true"></span><span class="slot-data"></span>'
          button.style.setProperty('--chip', level.palette[occupied.color])
          button.children[1].textContent = arrow + ' ' + (occupied.quota - occupied.remaining) + '/' + occupied.quota
          button.setAttribute('aria-label', '槽 ' + (index + 1) + '，' +
            PAINT_NAMES[level.chapter][occupied.color] + '，' +
            (occupied.dir === 'h' ? '横刮' : '竖刮') + '，还差 ' + occupied.remaining + ' 格')
        } else {
          button.innerHTML = '<span class="slot-symbol" aria-hidden="true">＋</span><span>空槽 ' + (index + 1) + '</span>'
          button.setAttribute('aria-label', '空槽 ' + (index + 1))
        }
        button.setAttribute('aria-pressed', String(picked))
      })
    }

    function paintQueues() {
      const root = el('queues')
      root.replaceChildren()
      const viewed = displayedHeads.get(state) ?? new Set()
      const initial = !displayedHeads.has(state)
      const intro = introMove()
      displayedHeads.set(state, viewed)
      const total = state.queues.reduce((count, lane) => count + lane.length, 0)
      const toggle = el('queue-count')
      toggle.textContent = total + ' 张待选' + (state.queues.some(lane => lane.length > 3)
        ? (expandedQueue ? ' · 收起 ↑' : ' · 展开 ↓') : '')
      toggle.disabled = state.queues.every(lane => lane.length <= 3)
      toggle.setAttribute('aria-expanded', String(expandedQueue))
      state.queues.forEach((lane, laneIndex) => {
        const column = doc.createElement('div')
        column.className = 'queue-lane'
        const label = doc.createElement('div')
        label.className = 'queue-lane-label'
        label.textContent = '队列 ' + (laneIndex + 1)
        column.append(label)
        if (!lane.length) {
          const empty = doc.createElement('div')
          empty.className = 'queue-card blank'
          empty.textContent = '队列已空'
          column.append(empty)
        }
        const length = expandedQueue ? lane.length : 3
        lane.slice(0, length).forEach((card, index) => {
          const hidden = Engine.isHidden(state, card)
          const picked = selection?.type === 'queue' && selection.index === laneIndex && index === 0
          const row = doc.createElement(index === 0 ? 'button' : 'div')
          row.className = 'queue-card ' + (index === 0 ? 'head' : 'dim') + (picked ? ' selected' : '')
          row.innerHTML = '<span class="card-chip" aria-hidden="true"></span><span class="card-kind"></span><span class="queue-detail"></span>'
          if (hidden) {
            row.children[0].classList.add('blind')
            row.children[0].textContent = '?'
          } else {
            row.style.setProperty('--chip', level.palette[card.color])
          }
          row.children[1].textContent = hidden ? '盲盒' : PAINT_NAMES[level.chapter][card.color]
          row.children[2].textContent = hidden ? '' : card.quota + ' 格'
          if (index === 0) {
            const guided = intro?.lane === laneIndex
            if (!initial && card.blind && !viewed.has(card.id)) row.classList.add('revealing')
            viewed.add(card.id)
            row.type = 'button'
            row.disabled = Boolean(demo || busy)
            row.setAttribute('aria-pressed', String(picked))
            row.setAttribute('aria-label', '队列 ' + (laneIndex + 1) + ' 队首，' +
              PAINT_NAMES[level.chapter][card.color] + '，' + card.quota + ' 格' +
              (guided ? '，点击直接放入空槽' : ''))
            if (guided) {
              row.classList.add('guided')
              row.insertAdjacentHTML('beforeend', '<span class="coach-hand" aria-hidden="true">👆</span>')
            }
            row.addEventListener('click', () => selectQueue(laneIndex))
          }
          column.append(row)
        })
        if (lane.length > length) {
          const more = doc.createElement('div')
          more.className = 'queue-more'
          more.textContent = '还有 ' + (lane.length - length) + ' 张'
          column.append(more)
        }
        root.append(column)
      })
    }

    function selectedTool() {
      if (!selection) return null
      if (selection.type === 'slot') return state.slots[selection.index]
      const card = state.queues[selection.index][0]
      return card ? { ...card, dir: direction } : null
    }

    function atPoint(tool, point) {
      if (!tool || !point || point.index < 0) return null
      const preferred = (tool.dir === 'h' ? point.y : point.x) < .5 ? -1 : 1
      for (const side of [preferred, -preferred]) {
        const cells = Engine.preview(state, tool, point.index, side)
        if (cells.length) return { cells, index: point.index, side, dir: tool.dir }
      }
      return null
    }

    function bestLine(tool, runs = null) {
      if (!tool) return null
      let best = null
      for (const run of runs ?? Engine.strips(state, [tool.dir])) {
        if (run.color !== tool.color || run.dir !== tool.dir) continue
        const limit = tool.remaining ?? tool.quota
        if (!best || Math.min(limit, run.cells.length) > best.cells.length) {
          best = { ...run, cells: run.cells.slice(0, limit) }
        }
      }
      return best
    }

    function paintLine() {
      if (!demo) {
        const tool = selectedTool()
        line = !busy && tool ? (pointer ? atPoint(tool, pointer) : bestLine(tool)) : null
      }
      drawing.show(state, level, line)
      paintCutter()
    }

    function paintCutter() {
      const activeTool = selectedTool()
      const inSlot = selection?.type === 'slot' && activeTool
      const shownDirection = inSlot ? activeTool.dir : direction
      const action = el('action')
      const idle = !busy && !demo && state.left > 0
      const free = state.slots.slice(0, Engine.FREE_SLOTS + Number(state.extra)).includes(null)
      const axis = shownDirection === 'h' ? '左右' : '上下'
      let hint = '按住高亮彩条' + axis + '推铲，松手卷起'
      if (demo) hint = '自动演示中'
      else if (busy) hint = '正在收卷'
      else if (!state.left) hint = '画板已刮净'
      else if (!activeTool) hint = '选择下方的队首工具'
      else if (!inSlot && !free) hint = '槽已满，请选工作槽或用道具'
      else if (!line) hint = inSlot ? '找同色露边，或换一个工作槽' : '换个方向，或选别的队首工具'
      else if (!inSlot && !introMove()) hint = '按住彩条' + axis + '推铲，自动入槽'
      el('board-hint').textContent = hint
      el('dir-h').setAttribute('aria-pressed', String(shownDirection === 'h'))
      el('dir-v').setAttribute('aria-pressed', String(shownDirection === 'v'))
      el('dir-h').disabled = el('dir-v').disabled = Boolean(!idle || inSlot)
      let instruction = '从下方三列中选择一张队首工具。'
      if (demo) instruction = '演示正在使用四个免费槽，按顺序刮净画板。'
      else if (state.left === 0) instruction = '画板已经刮净。'
      else if (busy) instruction = '漆卷正在回槽。'
      else if (introMove()) instruction = '按住高亮彩条沿箭头推铲，松手卷起。也可点手指所指的工具自动连刮。'
      else if (!line && !free && !state.slots.some(tool => bestLine(tool))) {
        instruction = '工作槽已满，当前方向都刮不到。可用急救工具腾出工作槽，或重开本关。'
      }
      else if (activeTool) {
        if (inSlot) instruction = line
          ? '沿刀线推铲或轻点，可卷起 ' + line.cells.length + ' 格。'
          : '请找同色露边。切换别的工作槽可以使用另一把刮刀。'
        else instruction = (line ? '刀线预览 ' + line.cells.length + ' 格。' : '这个位置还没有可刮的露边。') +
          (free ? '沿线推铲可直接入槽并刮一刀。' : '先刮满一个工作槽以腾出位置。')
      }
      el('instruction').textContent = instruction
      action.textContent = inSlot ? '刮这一刀' : '放入空槽'
      action.disabled = Boolean(!idle || !activeTool || (inSlot ? !line : !free))
    }

    function paintTools() {
      const aidAvailability = {
        suction: selection?.type === 'slot' && state.slots[selection.index] &&
          state.top.some((_, index) => !state.ice[index] &&
            Engine.colorAt(state, index) === state.slots[selection.index].color),
        reorder: state.queues.reduce((sum, lane) => sum + lane.length, 0) > 1,
        hammer: state.ice.some(Boolean)
      }
      for (const [key, available] of Object.entries(aidAvailability)) {
        const button = el(key)
        button.disabled = Boolean(demo || busy || !state.left || state.used[key] || !available)
        button.lastElementChild.textContent = state.used[key] ? '已用' : available ? '可用' :
          key === 'suction' ? '选工作槽' : key === 'hammer' ? '无冰' : '待选不足'
      }
      el('demo').setAttribute('aria-pressed', String(Boolean(demo)))
      el('demo').textContent = demo ? '■ 结束演示' : '▶ 自动演示'
      el('demo').disabled = busy && !demo
      el('speed-1').setAttribute('aria-pressed', String(progress.speed === 1))
      el('speed-2').setAttribute('aria-pressed', String(progress.speed === 2))
      el('sound').setAttribute('aria-pressed', String(progress.sound))
      el('sound-text').textContent = progress.sound ? '音效开' : '音效关'
    }

    function render() {
      paintSlots()
      paintQueues()
      paintLine()
      paintTools()
      const total = level.top.length + level.lower.filter(color => color >= 0).length
      const cleared = total - state.left
      el('progress-fill').style.width = (cleared * 100 / total) + '%'
      el('progress-text').textContent = cleared + ' / ' + total + ' 格'
      const won = !busy && state.left === 0
      el('board-overlay').hidden = !won
      if (won) {
        const rating = !demo && !dateKey ? RATINGS[runRating()] : null
        el('complete-rating').hidden = !rating
        if (rating) {
          el('complete-rating').classList.toggle('perfect', runRating() === 3)
          el('complete-stars').replaceChildren(...Array.from(rating[0], symbol => {
            const star = doc.createElement('span')
            star.textContent = symbol
            return star
          }))
          el('complete-rating-detail').textContent = rating[1]
        }
        el('complete-title').textContent = demo ? '演示完成' : dateKey ? '今日挑战完成' : '画作已点亮'
        el('complete-caption').textContent = demo ? '用四个工作槽卷完了每一格漆。' :
          dateKey ? '今天的挑战已记下。' : '「' + level.title + '」已收入像素画廊。'
        el('continue').textContent = demo ? '返回本局' : dateKey ? '返回章节' :
          level.number === 100 ? '打开画廊' : '下一关 →'
      }
    }

    function selectable() {
      return !demo && !busy && state.left > 0
    }

    function selectQueue(index) {
      if (!selectable() || !state.queues[index][0]) return
      selection = { type: 'queue', index }
      pointer = null
      const intro = introMove()
      if (intro?.lane === index) {
        direction = intro.dir
        place()
        return
      }
      render()
    }

    function selectSlot(index) {
      if (!selectable()) return
      if (index === Engine.FREE_SLOTS && !state.extra) {
        el('reward-dialog').showModal()
        return
      }
      if (!state.slots[index]) {
        if (selection?.type === 'queue') place(index)
        else toast('先选一张队首工具，再放进空槽。')
        return
      }
      selection = { type: 'slot', index }
      pointer = null
      render()
    }

    async function place(index = state.slots.findIndex((slot, i) => !slot && i < Engine.FREE_SLOTS + Number(state.extra)), stroke = null) {
      if (selection?.type !== 'queue') return
      const tool = Engine.seat(state, selection.index, index, direction)
      if (!tool) {
        toast('当前没有可用的工作槽。')
        return
      }
      if (!dateKey && level.number === 1 && !progress.introSeen) {
        progress.introSeen = true
        save()
      }
      audio.seat()
      selection = { type: 'slot', index }
      pointer = null
      if (stroke) {
        paintSlots()
        paintQueues()
        tryPeel(stroke.line, stroke)
        return
      }
      render()
      const chain = solution(level)?.chains.get(tool.id)
      if (chain?.cut !== state.cuts || chain.dir !== tool.dir) return
      const probe = {
        ...state, top: state.top.slice(), lower: state.lower.slice(), ice: state.ice.slice(),
        slots: state.slots.slice()
      }
      probe.slots[index] = { ...tool }
      if (!chain.pair.every((move, offset) =>
        Engine.peel(probe, index, move.index, move.side)?.cells.length === level.route[state.cuts + offset].count)) return
      const ticket = epoch
      for (const [offset, move] of chain.pair.entries()) {
        const result = Engine.peel(state, index, move.index, move.side)
        if (offset === 1 && !reduced.matches && !el('studio').hidden) {
          if (boardShell.classList.contains('frenzy')) {
            boardShell.classList.remove('frenzy')
            void boardShell.offsetWidth
          }
          boardShell.classList.add('frenzy')
          audio.frenzy()
        }
        if (!await depictCut(result, ticket)) return
      }
    }

    function adjustDirection(dir) {
      if (!selectable() || selection?.type === 'slot') return
      direction = dir
      paintLine()
    }

    function nextSelection() {
      const runs = Engine.strips(state)
      const usable = state.slots.findIndex(tool => bestLine(tool, runs))
      if (usable >= 0) {
        selection = { type: 'slot', index: usable }
        return
      }
      const heads = state.queues.map(lane => lane[0])
      const playable = heads.findIndex(card => card && runs.some(run => run.color === card.color))
      const index = playable >= 0 ? playable : heads.findIndex(Boolean)
      selection = index >= 0 ? { type: 'queue', index } : null
      if (playable >= 0) {
        const card = heads[playable]
        const h = bestLine({ ...card, dir: 'h' }, runs)?.cells.length ?? 0
        const v = bestLine({ ...card, dir: 'v' }, runs)?.cells.length ?? 0
        direction = v > h ? 'v' : 'h'
      }
    }

    async function depictCut(result, ticket, suction = false, stroke = null) {
      const activeSlot = slots[result.slot]
      if (lastColor === result.color) combo++
      else combo = 0
      lastColor = result.color
      busy = true
      line = null
      const work = drawing.cut(result, activeSlot, progress.speed, suction, stroke)
      // 入槽牌留到漆卷落地后再移除，回飞过程中槽位仍能被看见。
      slots.forEach(button => { button.disabled = true })
      el('queues').querySelectorAll('button').forEach(button => { button.disabled = true })
      paintCutter()
      paintTools()
      audio.cut(result.cells.length, combo)
      if (result.thawed.length) audio.ice()
      if (!await work || ticket !== epoch) return false
      busy = false
      audio.land(result.full)
      if (!demo && result.full && state.left) nextSelection()
      pointer = null
      if (!state.left) finish()
      render()
      activeSlot.classList.add('swelling')
      return true
    }

    function finish() {
      audio.win()
      if (demo) return
      const group = dateKey ? progress.daily : progress.completed
      const key = dateKey ?? level.number
      group[key] = Math.min(group[key] ?? Infinity, state.cuts)
      if (!dateKey) progress.stars[key] = Math.max(progress.stars[key] ?? 0, runRating())
      if (!save()) toast('浏览器限制了本地存档，收藏暂时保留在本页。')
      renderChapters()
      if (!el('gallery').hidden) renderGallery()
    }

    function tryPeel(candidate, stroke = null) {
      if (!selectable() || selection?.type !== 'slot' || !candidate) return
      const result = Engine.peel(state, selection.index, candidate.index, candidate.side)
      if (result) depictCut(result, epoch, false, stroke)
    }

    function action() {
      if (!selectable()) return
      if (selection?.type === 'queue') place()
      else tryPeel(line)
    }

    function boardPoint(event) {
      const box = board.getBoundingClientRect()
      const x = (event.clientX - box.left) / box.width * state.size
      const y = (event.clientY - box.top) / box.height * state.size
      const col = Math.floor(x)
      const row = Math.floor(y)
      const outside = col < 0 || row < 0 || col >= state.size || row >= state.size
      return { index: outside ? -1 : row * state.size + col, x: x - col, y: y - row }
    }

    function stopDemo() {
      if (!demo) return
      const saved = demo.saved
      demo = null
      epoch++
      drawing.cancel()
      ;({ state, selection, direction, pointer, combo, lastColor } = saved)
      busy = false
      render()
    }

    async function playDemo() {
      if (demo) { stopDemo(); return }
      if (busy) return
      const plan = solution(level)?.actions
      if (!plan) { toast('当前画作没有可用的演示。'); return }
      const ticket = ++epoch
      demo = { saved: { state, selection, direction, pointer, combo, lastColor } }
      state = Engine.create(level)
      combo = 0
      lastColor = -1
      line = null
      pointer = null
      render()
      const pause = amount => new Promise(resolve =>
        view.setTimeout(resolve, (reduced.matches ? Math.min(amount, 50) : amount) / progress.speed))
      for (const move of plan) {
        if (ticket !== epoch) return
        if (move.type === 'seat') {
          selection = { type: 'queue', index: move.lane }
          direction = move.dir
          line = bestLine(selectedTool())
          render()
          await pause(150)
          if (ticket !== epoch) return
          Engine.seat(state, move.lane, move.slot, move.dir)
          audio.seat()
          selection = { type: 'slot', index: move.slot }
        } else {
          selection = { type: 'slot', index: move.slot }
          const tool = state.slots[move.slot]
          const cells = Engine.preview(state, tool, move.index, move.side)
          line = { cells, dir: tool.dir, side: move.side }
          render()
          await pause(95)
          if (ticket !== epoch) return
          const result = Engine.peel(state, move.slot, move.index, move.side)
          if (!result || !await depictCut(result, ticket)) return
        }
      }
    }

    function toggleChapters(open) {
      el('chapters').classList.toggle('open', open)
      el('choose-level').setAttribute('aria-expanded', String(open))
      if (open) renderChapters()
    }

    function goStudio() {
      el('studio').hidden = false
      el('gallery').hidden = true
      el('studio-nav').classList.add('current')
      el('gallery-nav').classList.remove('current')
    }

    function renderGallery() {
      const collected = Object.keys(progress.completed).length
      el('gallery-summary').textContent = '已收藏 ' + collected + ' / 100 幅画 · ★ ' + starTotal() + ' / 300'
      const filters = el('gallery-chapters')
      filters.replaceChildren()
      Levels.chapters.forEach((chapter, index) => {
        const button = doc.createElement('button')
        button.type = 'button'
        button.className = index === galleryChapter ? 'current' : ''
        button.textContent = chapter.name
        button.setAttribute('aria-pressed', String(index === galleryChapter))
        button.addEventListener('click', () => {
          galleryChapter = index
          renderGallery()
          el('gallery-chapters').children[index].focus()
        })
        filters.append(button)
      })
      const paintings = el('gallery-paintings')
      paintings.replaceChildren()
      for (let number = galleryChapter * 10 + 1; number <= galleryChapter * 10 + 10; number++) {
        const art = Levels.get(number)
        const unlocked = Boolean(progress.completed[number])
        const rating = RATINGS[progress.stars[number]]
        const card = doc.createElement('button')
        card.type = 'button'
        card.className = 'painting'
        card.innerHTML = '<canvas></canvas><span class="painting-label"><span></span><small></small></span>'
        card.firstElementChild.setAttribute('aria-hidden', 'true')
        card.lastElementChild.firstElementChild.textContent = art.title
        const record = card.lastElementChild.lastElementChild
        record.textContent = rating?.[0] ?? (unlocked ? '星级待补评' : '待点亮')
        if (rating) {
          record.className = 'rating-stars'
          record.setAttribute('aria-hidden', 'true')
          card.setAttribute('aria-label', art.title + '，' + rating[1])
          card.title = rating[1]
        }
        Renderer.thumbnail(card.firstElementChild, art, unlocked)
        card.addEventListener('click', () => newLevel(art))
        paintings.append(card)
      }
    }

    function goGallery() {
      cancelDrag()
      stopDemo()
      boardShell.classList.remove('frenzy')
      galleryChapter = level.chapter
      el('studio').hidden = true
      el('gallery').hidden = false
      el('studio-nav').classList.remove('current')
      el('gallery-nav').classList.add('current')
      renderGallery()
      view.scrollTo(0, 0)
    }

    for (const type of ['pointerdown', 'touchstart', 'click', 'keydown']) {
      doc.addEventListener(type, audio.wake, { capture: true, passive: true })
    }
    el('choose-level').addEventListener('click', () => toggleChapters(!el('chapters').classList.contains('open')))
    el('studio-nav').addEventListener('click', goStudio)
    el('gallery-back').addEventListener('click', goStudio)
    el('gallery-nav').addEventListener('click', goGallery)
    doc.querySelector('.brand').addEventListener('click', event => { event.preventDefault(); goStudio() })
    el('queue-count').addEventListener('click', () => { expandedQueue = !expandedQueue; paintQueues() })
    el('daily').addEventListener('click', () => {
      daily = Levels.daily()
      if (dateKey !== daily.key) newLevel(daily.level, daily.key)
      else toggleChapters(false)
    })
    el('restart').addEventListener('click', () => newLevel(level, dateKey))
    el('continue').addEventListener('click', () => {
      if (demo) stopDemo()
      else if (dateKey) newLevel(Levels.get(progress.lastLevel))
      else if (level.number < 100) newLevel(Levels.get(level.number + 1))
      else goGallery()
    })
    el('theme').addEventListener('change', event => {
      progress.theme = event.target.value
      applyTheme()
      save()
    })
    el('sound').addEventListener('click', () => {
      progress.sound = !progress.sound
      audio.enable(progress.sound)
      save()
      paintTools()
    })
    for (const speed of [1, 2]) {
      el('speed-' + speed).addEventListener('click', () => {
        progress.speed = speed
        save()
        paintTools()
      })
    }
    el('dir-h').addEventListener('click', () => adjustDirection('h'))
    el('dir-v').addEventListener('click', () => adjustDirection('v'))
    el('action').addEventListener('click', action)
    el('demo').addEventListener('click', playDemo)

    boardShell.addEventListener('animationend', event => {
      if (event.animationName === 'frenzy-sheen') boardShell.classList.remove('frenzy')
    })
    reduced.addEventListener('change', () => {
      if (reduced.matches) boardShell.classList.remove('frenzy')
    })

    el('reward-dialog').addEventListener('close', event => {
      if (event.target.returnValue === 'unlock' && selectable() && Engine.unlock(state)) {
        render()
        toast('第 5 个工作槽已解锁。')
      }
    })
    el('reorder').addEventListener('click', () => {
      if (!selectable() || !Engine.reorder(state)) return
      pointer = null
      render()
      toast('队列已重排。')
    })
    el('suction').addEventListener('click', () => {
      if (!selectable() || selection?.type !== 'slot') return
      const result = Engine.suction(state, selection.index)
      if (result) depictCut(result, epoch, true)
    })
    el('hammer').addEventListener('click', async () => {
      if (!selectable()) return
      const cells = Engine.hammer(state)
      if (!cells.length) return
      busy = true
      const ticket = epoch
      const work = drawing.breakIce(cells, progress.speed)
      audio.ice()
      render()
      if (!await work || ticket !== epoch) return
      busy = false
      render()
      toast('敲碎了 ' + cells.length + ' 格冰霜。')
    })

    // 小格子比指腹窄。只在没碰到可刮露边时，向高亮条补足触摸范围。
    function nearHighlight(point, cellWidth) {
      if (!line || point.index < 0 || state.ice[point.index]) return false
      const x = point.index % state.size + point.x
      const y = Math.floor(point.index / state.size) + point.y
      const reach = Math.max(0, 22 / cellWidth - .5)
      return line.cells.some(cell => {
        const dx = Math.abs(x - cell % state.size - .5)
        const dy = Math.abs(y - Math.floor(cell / state.size) - .5)
        return Math.hypot(Math.max(0, dx - .5), Math.max(0, dy - .5)) <= reach
      })
    }

    function releaseDrag() {
      if (!drag) return
      const id = drag.id
      drag = null
      if (board.hasPointerCapture(id)) board.releasePointerCapture(id)
    }

    function cancelDrag() {
      if (!drag) return
      releaseDrag()
      pointer = null
      paintLine()
    }

    function trackDrag(event) {
      const { x, y, length, line: target } = drag
      const progress = strokeProgress(event.clientX - x, event.clientY - y, target?.dir, length)
      if (!progress.tap) drag.moved = true
      return progress
    }

    doc.addEventListener('pointerdown', event => {
      if (drag && event.pointerId !== drag.id) cancelDrag()
    }, true)
    board.addEventListener('pointerdown', event => {
      if (!selectable() || drag || !event.isPrimary || event.button !== 0) return
      const point = boardPoint(event)
      const tool = selectedTool()
      const cellWidth = board.getBoundingClientRect().width / state.size
      const direct = atPoint(tool, point)
      const target = direct ?? (event.pointerType === 'touch' && nearHighlight(point, cellWidth) ? line : null)
      const canSeat = selection?.type === 'slot' ||
        state.slots.slice(0, Engine.FREE_SLOTS + Number(state.extra)).includes(null)
      board.setPointerCapture(event.pointerId)
      drag = {
        id: event.pointerId, x: event.clientX, y: event.clientY, point,
        line: target, direct, length: (target?.cells.length ?? 0) * cellWidth, canSeat
      }
      if (target && canSeat) {
        drawing.press(target)
        drag.hint = (target.dir === 'h' ? '左右' : '上下') +
          '推铲，松手卷起 ' + target.cells.length + ' 格'
        el('board-hint').textContent = drag.hint
      }
    })
    board.addEventListener('pointermove', event => {
      if (drag) {
        if (drag.id !== event.pointerId) return
        const progress = trackDrag(event)
        if (drag.line && drag.canSeat) {
          const hint = drag.moved && !progress.push ? '松手取消，沿箭头推可继续' : drag.hint
          if (el('board-hint').textContent !== hint) el('board-hint').textContent = hint
          drawing.push(progress)
        }
        return
      }
      if (!selectable() || event.pointerType === 'touch') return
      const point = boardPoint(event)
      if (point.index === pointer?.index && (point.x < .5) === (pointer.x < .5) &&
          (point.y < .5) === (pointer.y < .5)) return
      pointer = point
      paintLine()
    })
    board.addEventListener('pointerleave', () => {
      if (drag || !selectable()) return
      pointer = null
      paintLine()
    })
    board.addEventListener('pointerup', event => {
      if (drag?.id !== event.pointerId) return
      const progress = trackDrag(event)
      const { line: target, direct, point, moved, canSeat } = drag
      releaseDrag()
      if (!selectable()) return
      if (target && canSeat && progress.push) {
        const stroke = { ...progress, line: target }
        if (selection.type === 'queue') place(undefined, stroke)
        else tryPeel(target, stroke)
      } else if (!moved && direct && selection.type === 'slot') {
        tryPeel(direct)
      } else {
        pointer = !moved && direct ? point : null
        paintLine()
        if (!canSeat) toast('先刮满一个工作槽，或使用急救工具。')
        else if (!target && state.ice[point.index]) toast('先刮去相邻的一格漆，让冰霜融化。')
        else if (!target) toast('请从同色的露边开始推铲。')
      }
    })
    for (const type of ['pointercancel', 'lostpointercapture']) {
      board.addEventListener(type, event => { if (drag?.id === event.pointerId) cancelDrag() })
    }
    board.addEventListener('contextmenu', event => event.preventDefault())
    view.addEventListener('blur', cancelDrag)
    view.addEventListener('pagehide', cancelDrag)
    doc.addEventListener('visibilitychange', () => { if (doc.hidden) cancelDrag() })
    doc.addEventListener('keydown', cancelDrag, true)
    // 指针松开已处理这一刀，只保留辅助技术触发的无坐标点击。
    board.addEventListener('click', event => { if (event.detail === 0 && !event.pointerType) action() })
    board.addEventListener('keydown', event => {
      if (!selectable()) return
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        action()
      }
      const motion = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
      if (!motion) return
      event.preventDefault()
      const index = pointer?.index ?? line?.cells[0] ?? 0
      const next = Engine.neighbor(state.size, index, motion[0], motion[1])
      if (next >= 0) pointer = { index: next, x: .25, y: .25 }
      paintLine()
    })
    doc.addEventListener('keydown', event => {
      if (el('studio').hidden || el('reward-dialog').open || event.ctrlKey || event.metaKey || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 'h' || key === 'v') adjustDirection(key)
    })
    applyTheme()
    newLevel(Levels.get(progress.lastLevel), null, false)
  }

  return { KEY, readProgress, strokeProgress, start }
})
