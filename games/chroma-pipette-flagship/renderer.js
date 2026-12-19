(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine'));
  else if (typeof define === 'function' && define.amd) define(['./engine'], factory);
  else root.PipetteRenderer = factory(root.PipetteEngine);
}(typeof globalThis !== 'undefined' ? globalThis : this, function (engine) {
  'use strict';

  const { COLORS } = engine;
  const TAU = 2 * Math.PI;
  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  const SKINS = {
    paper: {
      grout: '#d9cbb2', base: { hex: '#fbf5e8', light: '#fffdf3', dark: '#e6dbc6' },
      cleared: { hex: '#fffaf1', light: '#fffffb', dark: '#e9dfcb' },
      shine: '#fff9de54', grain: '#b48b5224',
      glass: ['#33564c62', '#f7ffefd6', '#9ccec261'],
      gold: { edge: '#8a5425', ring: '#c5842b', dust: '#e4b859', light: '#ffe5a1', glint: '#fff2b3' }
    },
    celadon: {
      grout: '#71988c', base: { hex: '#b8d8c8', light: '#e8f4dc', dark: '#8eb7a6' },
      cleared: { hex: '#d9ebe1', light: '#f6fbee', dark: '#a4c8b6' },
      shine: '#e1ffec77', grain: '#4c80644a',
      glass: ['#194d506f', '#e0fff5e8', '#68d5c48a'],
      gold: { edge: '#745622', ring: '#b18a39', dust: '#dec27b', light: '#ffebb6', glint: '#fff9d8' }
    },
    ebony: {
      grout: '#272425', base: { hex: '#423932', light: '#756356', dark: '#2f2928' },
      cleared: { hex: '#54483d', light: '#957a5f', dark: '#393028' },
      shine: '#ffe2a37a', grain: '#ffd39169',
      glass: ['#6e401a98', '#fff1c8e8', '#ffc46891'],
      gold: { edge: '#6f3616', ring: '#ee9d3d', dust: '#ffc366', light: '#ffda84', glint: '#fff0bd' }
    }
  };

  function dot(ctx, x, y, radius, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
  }

  function star(ctx, x, y, radius, fill) {
    ctx.beginPath();
    ctx.moveTo(x, y - radius);
    ctx.quadraticCurveTo(x + 1, y - 1, x + radius, y);
    ctx.quadraticCurveTo(x + 1, y + 1, x, y + radius);
    ctx.quadraticCurveTo(x - 1, y + 1, x - radius, y);
    ctx.quadraticCurveTo(x - 1, y - 1, x, y - radius);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function miniature(canvas, level, concealed = false, skin = 'paper') {
    const unit = 5;
    canvas.width = level.width * unit;
    canvas.height = level.height * unit;
    const ctx = canvas.getContext('2d');
    const surface = SKINS[skin];
    level.tiles.forEach((color, i) => {
      const glaze = concealed ? surface.grout : COLORS[color]?.hex;
      ctx.fillStyle = color ? glaze : surface.base.hex;
      ctx.fillRect(i % level.width * unit, Math.floor(i / level.width) * unit, unit, unit);
    });
  }

  function hitCell(rect, grid, board, x, y, edges) {
    const dx = x - rect.left, dy = y - rect.top;
    if (!(dx >= 0 && dy >= 0 && dx < rect.width && dy < rect.height)) return -1;
    const w = rect.width / grid.width, h = rect.height / grid.height;
    const col = Math.floor(dx / w), row = Math.floor(dy / h);
    const direct = row * grid.width + col;
    // 只在白瓷上吸附，绝不跨过已经点中的颜色。两个外缘等近时留给玩家重选。
    if (!edges || board[direct]) return direct;
    let best = Infinity, second = Infinity, nearest = direct;
    for (let j = Math.max(0, row - 1); j <= Math.min(grid.height - 1, row + 1); j++) {
      for (let i = Math.max(0, col - 1); i <= Math.min(grid.width - 1, col + 1); i++) {
        const index = j * grid.width + i;
        if (!edges[index] || !board[index]) continue;
        const distance = Math.hypot(dx - (i + .5) * w, dy - (j + .5) * h);
        if (distance < best) {
          second = best;
          best = distance;
          nearest = index;
        } else second = Math.min(second, distance);
      }
    }
    const unit = Math.min(w, h);
    return best <= unit / 2 + Math.min(8, unit * .42) && second - best > 1 ? nearest : direct;
  }

  function create(board, effects, audio) {
    const doc = board.ownerDocument;
    const view = doc.defaultView;
    const layer = doc.createElement('canvas');
    const tiles = layer.getContext('2d');
    const painter = board.getContext('2d');
    const fx = effects.getContext('2d');
    let level, visible, preview, cursor, edges, animation, frame;
    let skin = 'paper', surface = SKINS.paper;
    let width = 0, height = 0, pixels = 1, viewportWidth = 0, viewportHeight = 0, fxPixels = 1;
    let cellWidth = 0, cellHeight = 0;

    function point(index) {
      return { x: (index % level.width + .5) * cellWidth, y: (Math.floor(index / level.width) + .5) * cellHeight };
    }

    function tile(ctx, index, color, cleared = false, glaze = false) {
      const { x, y } = point(index);
      const gap = clamp(cellWidth * .07, .8, 1.65);
      const left = x - cellWidth / 2 + gap / 2;
      const top = y - cellHeight / 2 + gap / 2;
      const w = cellWidth - gap, h = cellHeight - gap;
      const palette = COLORS[color] || (cleared ? surface.cleared : surface.base);
      const fill = ctx.createLinearGradient(left, top, left + w * .28, top + h);
      fill.addColorStop(0, palette.light);
      fill.addColorStop(.34, palette.hex);
      fill.addColorStop(1, !color && skin === 'ebony' ? palette.dark : palette.hex);
      ctx.beginPath();
      ctx.roundRect(left, top, w, h, clamp(w * .19, 1.5, 4));
      ctx.fillStyle = palette.dark;
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(left + .25, top + .3, w - .5, h - (color ? 1.45 : .85), clamp(w * .17, 1.5, 4));
      ctx.fillStyle = fill;
      ctx.fill();
      if (color) {
        ctx.fillStyle = surface.shine;
        ctx.beginPath();
        ctx.roundRect(left + w * .17, top + h * .13, w * .43, Math.max(1, h * .074), 2);
        ctx.fill();
      } else if (w >= 9) {
        grain(ctx, index, left, top, w, h);
      }
      if (glaze && color) {
        star(ctx, x + w * .12, y - h * .07, w * .29, surface.gold.edge);
        star(ctx, x + w * .11, y - h * .09, w * .25, surface.gold.light);
        dot(ctx, x - w * .2, y + h * .17, w * .066, surface.gold.glint);
      }
    }

    function grain(ctx, index, left, top, w, h) {
      const offset = (index * 13 % 17) / 17;
      ctx.lineWidth = .55;
      ctx.strokeStyle = surface.grain;
      ctx.beginPath();
      if (skin === 'celadon') {
        const split = left + w * (.34 + offset * .23);
        ctx.moveTo(left + w * .15, top + h * .24);
        ctx.lineTo(split, top + h * .49);
        ctx.lineTo(left + w * .75, top + h * .37);
        ctx.moveTo(split, top + h * .49);
        ctx.lineTo(left + w * .52, top + h * .77);
      } else {
        const start = left + w * (.12 + offset * .28);
        ctx.moveTo(start, top + h * .27);
        ctx.lineTo(start + w * (skin === 'paper' ? .26 : .38), top + h * .23);
      }
      ctx.stroke();
      if (skin === 'ebony' && index % 4 === 0) dot(ctx, left + w * .68, top + h * .63, .8, surface.grain);
    }

    function repaintTiles() {
      if (!level || width < 1) return;
      tiles.fillStyle = surface.grout;
      tiles.fillRect(0, 0, width, height);
      visible.forEach((color, i) => tile(tiles, i, color, !color && !!level.tiles[i], level.gold[i]));
    }

    function paintBoard() {
      if (!level || width < 1) return;
      painter.drawImage(layer, 0, 0, width, height);
      if (animation) {
        for (const fade of animation.fades) {
          painter.globalAlpha = fade.alpha;
          tile(painter, fade.event.index, 0, true);
          if (!animation.reduced) {
            const { x, y } = point(fade.event.index);
            const r = cellWidth * (.14 + .48 * fade.alpha);
            const bloom = painter.createRadialGradient(x, y, 0, x, y, r);
            bloom.addColorStop(0, '#fffef1');
            bloom.addColorStop(.67, COLORS[fade.event.color].light);
            bloom.addColorStop(1, '#ffffff00');
            painter.globalAlpha = Math.sin(Math.PI * fade.alpha) * .88;
            dot(painter, x, y, r, bloom);
            star(painter, x - r * .35, y - r * .4, r * .54, '#fffff3');
          }
        }
        painter.globalAlpha = 1;
      }
      if (edges && !preview) {
        edges.forEach((edge, i) => {
          if (!edge) return;
          const { x, y } = point(i);
          painter.beginPath();
          painter.roundRect(x - cellWidth * .42, y - cellHeight * .42, cellWidth * .84, cellHeight * .84, 3);
          painter.lineWidth = 3;
          painter.strokeStyle = '#154035bb';
          painter.stroke();
          painter.lineWidth = 1.5;
          painter.strokeStyle = '#fffde1';
          painter.stroke();
        });
      }
      if (preview?.events.length) {
        const area = new Set(preview.events.map(event => event.index));
        const shift = cellWidth * .04;
        painter.fillStyle = '#162f2b75';
        visible.forEach((color, i) => {
          if (area.has(i)) return;
          const { x, y } = point(i);
          painter.beginPath();
          painter.roundRect(x - cellWidth / 2 + shift, y - cellHeight / 2 + shift,
            cellWidth - 2 * shift, cellHeight - 2 * shift, 3);
          painter.fill();
        });
        const color = COLORS[preview.color];
        const route = new Path2D();
        for (const event of preview.events) {
          if (event.from < 0) continue;
          const start = point(event.from);
          const end = point(event.index);
          route.moveTo(start.x, start.y);
          route.lineTo(end.x, end.y);
        }
        painter.lineCap = 'round';
        painter.strokeStyle = '#1a4c49b8';
        painter.lineWidth = clamp(cellWidth * .32, 4, 9);
        painter.stroke(route);
        painter.strokeStyle = '#fffdf1';
        painter.lineWidth = clamp(cellWidth * .22, 3, 6);
        painter.stroke(route);
        painter.strokeStyle = color?.light || '#b7d5c9';
        painter.lineWidth = clamp(cellWidth * .1, 1.5, 3);
        painter.stroke(route);
        preview.events.forEach((event, i) => {
          const p = point(event.index);
          const endpoint = i === 0 || i === preview.events.length - 1 || event.from < 0;
          const radius = cellWidth * (endpoint ? .24 : .105);
          dot(painter, p.x, p.y, radius + 1.2, event.free ? surface.gold.edge : '#285754');
          dot(painter, p.x, p.y, radius, event.free ? surface.gold.light : '#fffbed');
          if (endpoint) dot(painter, p.x + radius * .15, p.y + radius * .1, radius * .48, color?.hex || '#51806e');
        });
      }
      if (Number.isInteger(cursor) && cursor >= 0) {
        const p = point(cursor);
        const size = cellWidth - 3;
        painter.lineWidth = 3;
        painter.strokeStyle = '#fffaf1';
        painter.strokeRect(p.x - size / 2, p.y - size / 2, size, size);
        painter.lineWidth = 1;
        painter.strokeStyle = '#1c5445';
        painter.strokeRect(p.x - size / 2, p.y - size / 2, size, size);
      }
    }

    function resizeBoard() {
      if (!level) return;
      const rect = board.getBoundingClientRect();
      const ratio = Math.min(2.5, view.devicePixelRatio || 1);
      if (rect.width === width && rect.height === height && ratio === pixels) return;
      width = rect.width;
      height = rect.height;
      pixels = ratio;
      cellWidth = width / level.width;
      cellHeight = height / level.height;
      board.width = layer.width = Math.max(1, Math.round(width * pixels));
      board.height = layer.height = Math.max(1, Math.round(height * pixels));
      painter.setTransform(pixels, 0, 0, pixels, 0, 0);
      tiles.setTransform(pixels, 0, 0, pixels, 0, 0);
      repaintTiles();
      paintBoard();
    }

    function resizeEffects() {
      const ratio = Math.min(2.5, view.devicePixelRatio || 1);
      const rect = effects.getBoundingClientRect();
      if (viewportWidth === rect.width && viewportHeight === rect.height && ratio === fxPixels) return;
      viewportWidth = rect.width;
      viewportHeight = rect.height;
      fxPixels = ratio;
      effects.width = Math.max(1, Math.round(viewportWidth * fxPixels));
      effects.height = Math.max(1, Math.round(viewportHeight * fxPixels));
      fx.setTransform(fxPixels, 0, 0, fxPixels, 0, 0);
    }

    function clearEffects() {
      fx.clearRect(0, 0, viewportWidth, viewportHeight);
    }

    function curve(start, end) {
      const bend = clamp(Math.abs(start.y - end.y) * .48, 28, 160);
      return [start, { x: start.x, y: start.y + bend }, { x: end.x + (end.x - start.x) * .19, y: end.y - bend }, end];
    }

    function onCurve(points, t) {
      const a = 1 - t;
      const weights = [a ** 3, 3 * a * a * t, 3 * a * t * t, t ** 3];
      return points.reduce((sum, p, i) => ({ x: sum.x + p.x * weights[i], y: sum.y + p.y * weights[i] }), { x: 0, y: 0 });
    }

    function glassLine(points, color) {
      const [start, a, b, end] = points;
      fx.beginPath();
      fx.moveTo(start.x, start.y);
      fx.bezierCurveTo(a.x, a.y, b.x, b.y, end.x, end.y);
      fx.lineCap = 'round';
      const [edge, shine, body] = surface.glass;
      for (const [width, fill] of [[10, edge], [8, shine], [5, body], [2, '#ffffffa0']]) {
        fx.strokeStyle = fill;
        fx.lineWidth = width;
        fx.stroke();
      }
      dot(fx, start.x, start.y, 4.4, surface.gold.glint);
      dot(fx, start.x, start.y, 2.8, COLORS[color].hex);
    }

    function particleBurst(event, time, gilded = false) {
      const count = gilded ? 18 : event.gold ? 9 : 6;
      return Array.from({ length: count }, (_, i) => {
        const angle = i / count * TAU + Math.random() * .66;
        const force = gilded ? 24 + Math.random() * 55 : 12 + Math.random() * 25;
        return { event, time, gilded, powder: gilded && i % 3 !== 0,
          dx: Math.cos(angle) * force, dy: Math.sin(angle) * force, size: 1.8 + Math.random() * 3 };
      });
    }

    function goldRing(p, radius, color, lineWidth) {
      fx.strokeStyle = color;
      fx.lineWidth = lineWidth;
      fx.beginPath();
      fx.arc(p.x, p.y, radius, 0, TAU);
      fx.stroke();
    }

    function drawEffects(job) {
      resizeEffects();
      clearEffects();
      const rect = board.getBoundingClientRect();
      const map = index => {
        const p = point(index);
        return { x: rect.left + p.x, y: rect.top + p.y };
      };
      const { gold } = surface;
      const accent = job.accent;
      if (accent && job.time >= accent.time) {
        const p = map(accent.index);
        if (job.reduced) {
          fx.globalAlpha = .9 * (1 - clamp((job.time - accent.time) / 130));
          goldRing(p, cellWidth * .54, gold.edge, 4);
          goldRing(p, cellWidth * .54, gold.light, 2);
        } else {
          const t = clamp((job.time - accent.time) / 420);
          const radius = cellWidth * (.35 + t * 3.1);
          fx.globalAlpha = (1 - t) ** 1.5;
          goldRing(p, radius, gold.ring, 4);
          goldRing(p, radius, gold.glint, 1.5);
          goldRing(p, radius * .73, gold.light, 2);
        }
        fx.globalAlpha = 1;
      }
      if (job.reduced) return;
      const mouth = job.options.mouth?.getBoundingClientRect();
      const end = mouth && { x: mouth.left + mouth.width / 2, y: mouth.top + 2 };
      if (end) {
        const latest = job.beads.at(-1);
        const former = job.beads.at(-2);
        const head = map(latest?.event.index ?? job.events[0].index);
        if (former && job.time - latest.time < 65) {
          const prior = map(former.event.index);
          const t = clamp((job.time - latest.time) / 65);
          head.x = prior.x + (head.x - prior.x) * t;
          head.y = prior.y + (head.y - prior.y) * t;
        }
        fx.globalAlpha = clamp((job.end - job.time) / 145);
        glassLine(curve(head, end), job.options.color);
        for (const bead of job.beads) {
          const t = clamp((job.time - bead.time) / job.travel);
          if (t >= 1) continue;
          const p = onCurve(curve(head, end), t);
          const palette = COLORS[bead.event.color];
          dot(fx, p.x, p.y, 3.7, palette.dark);
          dot(fx, p.x, p.y - .35, 3, palette.hex);
          dot(fx, p.x - .9, p.y - 1.2, 1.25, '#fff8e2');
        }
        fx.globalAlpha = 1;
      }
      for (const pulse of job.pulses) {
        const t = clamp((job.time - pulse.time) / 410);
        if (t >= 1) continue;
        const p = map(pulse.event.index);
        fx.globalAlpha = (1 - t) * .9;
        const radius = 4 + t * cellWidth * 2.8;
        goldRing(p, radius, gold.ring, 2);
        goldRing(p, radius * .84, gold.light, 2);
      }
      for (const shard of job.shards) {
        const t = clamp((job.time - shard.time) / 360);
        if (t >= 1) continue;
        const p = map(shard.event.index);
        fx.globalAlpha = (1 - t) * .91;
        const x = p.x + shard.dx * t, y = p.y + shard.dy * t + 24 * t * t;
        if (shard.powder) {
          dot(fx, x, y, shard.size * .42, gold.glint);
          continue;
        }
        fx.fillStyle = shard.gilded || shard.event.free || shard.event.gold ? gold.dust : COLORS[shard.event.color].light;
        fx.save();
        fx.translate(x, y);
        fx.rotate(t * 3 + shard.dx);
        fx.beginPath();
        fx.moveTo(-shard.size, 1);
        fx.lineTo(shard.size, -shard.size / 2);
        fx.lineTo(shard.size * .3, shard.size);
        fx.closePath();
        fx.fill();
        fx.restore();
      }
      for (const label of job.labels) {
        const t = (job.time - label.time) / label.duration;
        if (t < 0 || t >= 1) continue;
        const p = label.full && end ? end : map(label.index);
        fx.globalAlpha = Math.min(1, (1 - t) * 2.7);
        fx.font = 'bold 17px "Microsoft YaHei", sans-serif';
        fx.textAlign = 'center';
        fx.textBaseline = 'middle';
        fx.strokeStyle = '#fffaec';
        fx.lineWidth = 3;
        const x = clamp(p.x, 48, viewportWidth - 48);
        const y = Math.max(16, p.y - 11 - 23 * t);
        fx.strokeText(label.text, x, y);
        fx.fillStyle = label.full ? '#866020' : '#1c5848';
        fx.fillText(label.text, x, y);
      }
      fx.globalAlpha = 1;
    }

    function update(job) {
      let dirty = false;
      const arrival = job.time - job.travel;
      while (job.arrived < job.beads.length && job.beads[job.arrived].time <= arrival) {
        job.arrived++;
        job.options.onFill?.(job.arrived);
      }
      if (job.options.full && job.arrived === job.options.paid && !job.fullPlayed) {
        job.fullPlayed = true;
        audio.play('full');
      }
      const before = job.started;
      while (job.started < job.events.length && job.time >= job.started * job.step) {
        const event = job.events[job.started];
        const time = job.started * job.step;
        audio.play('tile', job.started);
        if (job.started === job.accent?.trigger) {
          audio.play('glaze', job.reduced ? 1 : 0);
          if (!job.reduced) job.shards.push(...particleBurst({ index: job.accent.index }, time, true));
        } else if (event.gold && !job.accent) audio.play('gold');
        if (!event.free && job.options.mouth) job.beads.push({ event, time });
        if (!job.reduced) {
          job.shards.push(...particleBurst(event, time));
          if (event.gold && !job.accent) job.pulses.push({ event, time });
        }
        job.fades.push({ event, time, alpha: 0 });
        job.started++;
      }
      if (job.started !== before) job.options.onClear?.(job.options.combo - job.events.length + job.started);
      job.fades = job.fades.filter(fade => {
        dirty = true;
        fade.alpha = clamp((job.time - fade.time) / job.fadeTime);
        if (fade.alpha < 1) return true;
        visible[fade.event.index] = 0;
        tile(tiles, fade.event.index, 0, true);
        return false;
      });
      if (dirty) paintBoard();
    }

    function complete(result) {
      if (!animation) return;
      const job = animation;
      animation = null;
      view.cancelAnimationFrame(frame);
      clearEffects();
      if (result === 'complete') {
        for (const event of job.events) {
          if (!visible[event.index]) continue;
          visible[event.index] = 0;
          tile(tiles, event.index, 0, true);
        }
        if (job.options.mouth) job.options.onFill?.(job.options.paid);
      }
      paintBoard();
      job.resolve(result);
    }

    function tick(now) {
      const job = animation;
      if (!job) return;
      const elapsed = job.last ? clamp(now - job.last, 0, 120) : 16;
      job.last = now;
      job.time += elapsed * job.options.speed();
      update(job);
      if (job.time >= job.end) {
        complete('complete');
        return;
      }
      if (!job.reduced || job.accent) drawEffects(job);
      frame = view.requestAnimationFrame(tick);
    }

    function animate(events, options) {
      if (!events.length) return Promise.resolve('complete');
      const reduced = options.reduced;
      const step = reduced ? 24 : events.length > 13 ? 36 : 79;
      const travel = reduced ? 30 : 205;
      const fadeTime = reduced ? 35 : 185;
      const finalTile = (events.length - 1) * step;
      const free = events.findIndex(event => event.free);
      const trigger = events.length >= 8 && (free < 0 || free > 7) ? 7 : free;
      const event = events[trigger];
      const accent = event && { trigger, time: trigger * step, index: event.free ? event.from : event.index };
      const end = reduced ? Math.max(finalTile + 80, accent ? accent.time + 130 : 0) : finalTile + 420;
      const combo = options.combo || events.length;
      const text = combo >= 3 ? combo + ' 连击' : '净釉 ' + events.length + ' 格';
      const labels = [{ index: events.at(-1).index, text, time: finalTile + 24, duration: 390 }];
      if (options.full) labels.push({ full: true, text: '收满！', time: finalTile + travel - 35, duration: 245 });
      preview = null;
      cursor = null;
      paintBoard();
      audio.play('sip');
      return new Promise(resolve => {
        animation = {
          events, options, reduced, step, travel, fadeTime, end, labels, accent, resolve,
          time: 0, last: 0, started: 0, arrived: 0, fullPlayed: false, fades: [], beads: [], pulses: [], shards: []
        };
        frame = view.requestAnimationFrame(tick);
      });
    }

    function setLevel(data) {
      complete('cancelled');
      level = data;
      edges = null;
      visible = data.tiles.slice();
      preview = null;
      cursor = null;
      width = 0;
      board.style.setProperty('--board-ratio', data.width + ' / ' + data.height);
      resizeBoard();
    }

    function setSkin(name) {
      skin = name;
      surface = SKINS[name];
      repaintTiles();
      paintBoard();
    }

    function setPreview(plan, index, exposed) {
      preview = plan;
      cursor = index;
      edges = exposed;
      paintBoard();
    }

    function cellAt(clientX, clientY, exposed) {
      return hitCell(board.getBoundingClientRect(), level, visible, clientX, clientY, exposed);
    }

    new view.ResizeObserver(resizeBoard).observe(board);
    return {
      setLevel, setSkin, setPreview, cellAt, animate,
      cancel: () => complete('cancelled'), finish: () => complete('complete')
    };
  }

  return { create, miniature, hitCell };
}));
