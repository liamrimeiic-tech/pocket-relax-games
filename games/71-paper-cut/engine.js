(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PaperCutEngine = factory();
}(typeof window === 'object' ? window : globalThis, function () {
  'use strict';

  const EPSILON = 1e-9;
  const FOLDS = [4, 6, 8, 12];
  const TAU = Math.PI * 2;

  function turn(a, b, p) {
    return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  }

  function area(polygon) {
    return polygon.reduce((sum, a, index) => {
      const b = polygon[(index + 1) % polygon.length];
      return sum + a.x * b.y - a.y * b.x;
    }, 0) / 2;
  }

  function paperWedge(folds) {
    const angle = Math.PI / folds;
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    return [{ x: 0, y: 0 }, { x, y: -y }, { x, y }];
  }

  function fromStencil(folds, points) {
    const [, , edge] = paperWedge(folds);
    return points.map(([width, depth]) => ({ x: edge.x * depth, y: edge.y * depth * width }));
  }

  function foldSteps(folds) {
    if (!FOLDS.includes(folds)) throw new RangeError('折数须为四、六、八或十二折');
    const steps = [folds];
    while (steps.at(-1) > 1) {
      const current = steps.at(-1);
      steps.push(current % 2 === 0 ? current / 2 : 1);
    }
    return steps;
  }

  // 相邻扇区翻面，折线两边于是共用同一份镂空图形。
  function transformSector(point, index, folds, visible = folds) {
    const position = index % (visible * 2);
    const stack = position < visible ? position : visible * 2 - 1 - position;
    const angle = (stack - (visible - 1) / 2) * TAU / folds;
    const y = stack % 2 === 0 ? point.y : -point.y;
    return {
      x: point.x * Math.cos(angle) - y * Math.sin(angle),
      y: point.x * Math.sin(angle) + y * Math.cos(angle)
    };
  }

  function inside(polygon, point) {
    return polygon.every((a, index) => turn(a, polygon[(index + 1) % polygon.length], point) >= -EPSILON);
  }

  function convexParts(points) {
    const polygon = area(points) < 0 ? points.slice().reverse() : points.slice();
    if (polygon.length < 3 || area(polygon) <= EPSILON) return [];
    if (polygon.every((b, index) => turn(polygon.at(index - 1), b, polygon[(index + 1) % polygon.length]) >= -EPSILON)) return [polygon];

    // 把凹纹样拆成凸片，保证裁切到纸边时仍能处理彼此分离的孔。
    const ears = [];
    while (polygon.length > 3) {
      const ear = polygon.findIndex((point, index) => {
        const previous = polygon.at(index - 1);
        const next = polygon[(index + 1) % polygon.length];
        if (turn(previous, point, next) <= EPSILON) return false;
        return polygon.every(vertex => vertex === previous || vertex === point || vertex === next || !inside([previous, point, next], vertex));
      });
      if (ear === -1) throw new Error('纹样多边形无法拆分');
      ears.push([polygon.at(ear - 1), polygon[ear], polygon[(ear + 1) % polygon.length]]);
      polygon.splice(ear, 1);
    }
    ears.push(polygon);
    return ears;
  }

  function halfPlane(polygon, a, b, side) {
    const result = [];
    for (let index = 0; index < polygon.length; index += 1) {
      const start = polygon.at(index - 1);
      const end = polygon[index];
      const startDistance = side * turn(a, b, start);
      const endDistance = side * turn(a, b, end);
      if ((startDistance < 0) !== (endDistance < 0)) {
        const ratio = startDistance / (startDistance - endDistance);
        result.push({ x: start.x + (end.x - start.x) * ratio, y: start.y + (end.y - start.y) * ratio });
      }
      if (endDistance >= 0) result.push(end);
    }
    return Math.abs(area(result)) > EPSILON ? result : [];
  }

  function intersect(polygon, clip) {
    return clip.reduce((remaining, a, index) => halfPlane(remaining, a, clip[(index + 1) % clip.length], 1), polygon);
  }

  function bounds(polygon) {
    const xs = polygon.map(point => point.x);
    const ys = polygon.map(point => point.y);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }

  function separate(a, b) {
    return a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];
  }

  function subtract(paper, blade) {
    const bladeBounds = bounds(blade);
    return paper.flatMap(polygon => {
      if (separate(bounds(polygon), bladeBounds) || !intersect(polygon, blade).length) return [polygon];
      const outside = [];
      let core = polygon;
      for (let index = 0; index < blade.length && core.length; index += 1) {
        const a = blade[index];
        const b = blade[(index + 1) % blade.length];
        if (Math.hypot(b.x - a.x, b.y - a.y) < EPSILON) continue;
        const piece = halfPlane(core, a, b, -1);
        if (piece.length) outside.push(piece);
        core = halfPlane(core, a, b, 1);
      }
      return outside;
    });
  }

  function distanceToSegment(point, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length)) : 0;
    return Math.hypot(point.x - a.x - dx * t, point.y - a.y - dy * t);
  }

  // 返回剪尖首次进入凸片的位置，长线段也能按经过的先后顺序落剪。
  function entryTime(polygon, a, b) {
    let enter = 0;
    let exit = 1;
    for (let index = 0; index < polygon.length; index += 1) {
      const c = polygon[index];
      const d = polygon[(index + 1) % polygon.length];
      const start = turn(c, d, a);
      const end = turn(c, d, b);
      if (start < -EPSILON && end < -EPSILON) return Infinity;
      if (start < -EPSILON) enter = Math.max(enter, start / (start - end));
      else if (end < -EPSILON) exit = Math.min(exit, start / (start - end));
      if (enter - exit > EPSILON) return Infinity;
    }
    return enter;
  }

  // 两条不相交线段的最近点中，至少有一个是端点。
  function strokeDistance(piece, from, to) {
    let distance = Infinity;
    for (let index = 0; index < piece.length; index += 1) {
      const a = piece[index];
      const b = piece[(index + 1) % piece.length];
      distance = Math.min(distance, distanceToSegment(a, from, to),
        distanceToSegment(from, a, b), distanceToSegment(to, a, b));
    }
    return distance;
  }

  // 保留转角和首尾，把偏差小于容许值的短段合成一刀，减少长划时的碎片。
  function simplifyStroke(points, tolerance) {
    if (points.length < 3 || !(tolerance > 0)) return points;
    const result = [points[0]];
    const stack = [[0, points.length - 1]];
    while (stack.length) {
      const [start, end] = stack.pop();
      let farthest = tolerance;
      let corner = -1;
      for (let i = start + 1; i < end; i += 1) {
        const distance = distanceToSegment(points[i], points[start], points[end]);
        if (distance > farthest) { farthest = distance; corner = i; }
      }
      if (corner < 0) result.push(points[end]);
      else stack.push([corner, end], [start, corner]);
    }
    return result;
  }

  function capsule(a, b, radius) {
    if (Math.hypot(b.x - a.x, b.y - a.y) < EPSILON) {
      return Array.from({ length: 12 }, (_, index) => {
        const angle = index * TAU / 12;
        return { x: a.x + radius * Math.cos(angle), y: a.y + radius * Math.sin(angle) };
      });
    }
    const heading = Math.atan2(b.y - a.y, b.x - a.x);
    const outline = [];
    for (const [point, start] of [[b, heading - Math.PI / 2], [a, heading + Math.PI / 2]]) {
      for (let index = 0; index <= 6; index += 1) {
        const angle = start + index * Math.PI / 6;
        outline.push({ x: point.x + radius * Math.cos(angle), y: point.y + radius * Math.sin(angle) });
      }
    }
    return outline;
  }

  class Workshop {
    constructor(level, folds = level.folds) {
      this.steps = foldSteps(folds);
      this.level = level;
      this.folds = folds;
      this.wedge = paperWedge(folds);
      this.guides = level.cuts.map(guide => {
        const outline = fromStencil(folds, guide.points);
        const pieces = this.clip(convexParts(outline));
        return { ...guide, outline, pieces };
      });
      this.phase = 'fold';
      this.foldIndex = 0;
      this.paper = [this.wedge];
      this.history = [];
      this.finishedGuides = new Set();
    }

    get visible() { return this.steps[this.foldIndex]; }
    get remainingArea() { return this.paper.reduce((total, face) => total + area(face), 0); }
    get canUnfold() {
      if (this.phase !== 'cut' || !this.history.length || !this.paper.length) return false;
      return this.level.id === 'free' || this.finishedGuides.size === this.guides.length;
    }

    fold() {
      if (this.phase !== 'fold') return false;
      this.foldIndex += 1;
      if (this.visible === 1) this.phase = 'cut';
      return true;
    }

    clip(polygons) {
      return polygons.map(polygon => intersect(polygon, this.wedge)).filter(polygon => polygon.length);
    }

    applyCut(pieces, location, guide = null) {
      if (this.phase !== 'cut' || !pieces.length) return null;
      const before = this.paper;
      const beforeArea = this.remainingArea;
      this.paper = pieces.reduce(subtract, before);
      const afterArea = this.remainingArea;
      const removed = beforeArea - afterArea;
      if (removed <= EPSILON) {
        this.paper = before;
        return null;
      }
      const change = { before, pieces, location, guide, removed };
      this.history.push(change);
      if (guide) this.finishedGuides.add(guide);
      return change;
    }

    cutGuide(id, location) {
      if (this.phase !== 'cut' || this.finishedGuides.has(id)) return null;
      const guide = this.guides.find(item => item.id === id);
      if (!guide) return null;
      const first = guide.pieces[0];
      const center = first.reduce((sum, point) => ({ x: sum.x + point.x / first.length, y: sum.y + point.y / first.length }), { x: 0, y: 0 });
      return this.applyCut(guide.pieces, location || center, id);
    }

    cutAlong(from, to, tolerance = 0) {
      if (this.phase !== 'cut' || this.level.id === 'free') return [];
      if (![from.x, from.y, to.x, to.y].every(Number.isFinite)) return [];
      const pending = this.guides.filter(guide => !this.finishedGuides.has(guide.id));
      const hits = pending.map(guide => ({
        guide, t: Math.min(...guide.pieces.map(piece => entryTime(piece, from, to)))
      })).filter(hit => Number.isFinite(hit.t)).sort((a, b) => a.t - b.t);
      if (!hits.length && tolerance > 0 && Number.isFinite(tolerance)) {
        let nearest = Infinity;
        for (const guide of pending) {
          const distance = Math.min(...guide.pieces.map(piece => strokeDistance(piece, from, to)));
          if (distance <= tolerance + EPSILON && distance < nearest) {
            hits[0] = { guide, t: 1 };
            nearest = distance;
          }
        }
      }
      return hits.map(({ guide, t }) => this.cutGuide(guide.id, {
        x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t
      })).filter(Boolean);
    }

    cutStroke(points, radius = .035, tolerance = 0) {
      if (this.phase !== 'cut' || this.level.id !== 'free' || !points.length || radius <= 0) return null;
      if (!Number.isFinite(radius) || points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
      const track = points.length === 1 ? [points[0], points[0]] : simplifyStroke(points, tolerance);
      const blade = track.slice(1).map((point, index) => capsule(track[index], point, radius));
      return this.applyCut(this.clip(blade), track.at(-1));
    }

    undo() {
      if (this.phase !== 'cut' || !this.history.length) return null;
      const change = this.history.pop();
      this.paper = change.before;
      if (change.guide) this.finishedGuides.delete(change.guide);
      return change;
    }

    unfold() {
      if (!this.canUnfold) return false;
      this.phase = 'unfold';
      return true;
    }

    mount() {
      if (this.phase !== 'unfold') return false;
      this.phase = 'mounted';
      return true;
    }

    hasPaper(point) {
      return this.paper.some(polygon => inside(polygon, point));
    }

    expandedPolygons() {
      return Array.from({ length: this.folds }, (_, index) => this.paper.map(polygon => (
        polygon.map(point => transformSector(point, index, this.folds))
      )));
    }
  }

  return { Workshop, FOLDS, area, foldSteps, paperWedge, transformSector };
}));
