(function (root, factory) {
  const engine = factory();
  if (typeof module === 'object' && module.exports) module.exports = engine;
  else root.PotteryEngine = engine;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const SEGMENTS = 28;
  const PASS_SCORE = 88;
  const MAX_PULL = 0.085;
  const PHASE = Object.freeze({ SHAPE: 'shape', GLAZE: 'glaze', FIRED: 'fired' });
  const GLAZE_IDS = Object.freeze(['celadon', 'tenmoku', 'sky', 'red', 'crackle']);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function limits(index) {
    const height = clamp(index / (SEGMENTS - 1), 0, 1);
    const foot = Math.max(0, 1 - height / 0.22);
    return { min: 0.24 + foot * 0.055, max: 0.99 - foot * 0.41 };
  }

  // 半径从足底向口沿排列。曲线在给定的控制点之间连续过渡。
  function profileFrom(points) {
    return Array.from({ length: SEGMENTS }, (_, index) => {
      const position = index / (SEGMENTS - 1) * (points.length - 1);
      const i = Math.min(Math.floor(position), points.length - 2);
      const t = position - i;
      const a = points[i];
      const b = points[i + 1];
      const slopeA = (b - points[Math.max(0, i - 1)]) * 0.5;
      const slopeB = (points[Math.min(points.length - 1, i + 2)] - a) * 0.5;
      const value = a + t * (slopeA + t * (3 * (b - a) - 2 * slopeA - slopeB + t * (2 * (a - b) + slopeA + slopeB)));
      const { min, max } = limits(index);
      return clamp(value, Math.max(min, Math.min(a, b)), Math.min(max, Math.max(a, b)));
    });
  }

  function defaultProfile() {
    return profileFrom([0.47, 0.55, 0.59, 0.61, 0.62, 0.62, 0.60, 0.56, 0.52]);
  }

  function validProfile(profile) {
    return Array.isArray(profile) && profile.length === SEGMENTS && Array.from(profile).every((r, i) => {
      const { min, max } = limits(i);
      return Number.isFinite(r) && r >= min && r <= max;
    });
  }

  // 力道由触点向上下衰减。限制相邻半径的落差，避免拉出尖刺。
  function deform(profile, height, amount) {
    if (!Number.isFinite(height) || !Number.isFinite(amount) || !amount) return profile.slice();
    const center = clamp(height, 0, 1) * (SEGMENTS - 1);
    const force = clamp(amount, -MAX_PULL, MAX_PULL);
    // 腹部用指腹推匀，靠近圈足和口沿时收窄作用范围，留住邻近的转折。
    const edge = Math.min(center, SEGMENTS - 1 - center);
    const width = 1.35 + 0.8 * clamp(edge / 7, 0, 1);
    const next = profile.map((radius, index) => {
      const offset = (index - center) / width;
      const { min, max } = limits(index);
      return clamp(radius + force * Math.exp(-0.5 * offset * offset), min, max);
    });
    const maxStep = 0.125;
    for (let i = 1; i < SEGMENTS; i++) next[i] = Math.min(next[i], next[i - 1] + maxStep);
    for (let i = SEGMENTS - 2; i >= 0; i--) next[i] = Math.min(next[i], next[i + 1] + maxStep);
    return next;
  }

  // 沿拖动路径的中点取样，每步最多跨半段。整笔力度由横向位移决定。
  function stroke(profile, from, to, amount) {
    if (![from, to, amount].every(Number.isFinite) || !amount) return profile;
    const start = clamp(from, 0, 1);
    const span = clamp(to, 0, 1) - start;
    const force = clamp(amount, -1, 1);
    const steps = Math.ceil(Math.max(Math.abs(span) * (SEGMENTS - 1) * 2, Math.abs(force) / MAX_PULL));
    let next = profile;
    for (let i = 0; i < steps; i++) {
      next = deform(next, start + span * (i + 0.5) / steps, force / steps);
    }
    return next;
  }

  function similarity(profile, target) {
    if (!target) return null;
    const mse = profile.reduce((sum, radius, index) => sum + (radius - target[index]) ** 2, 0) / SEGMENTS;
    return Math.round(100 * clamp(1 - Math.sqrt(mse) / 0.57, 0, 1));
  }

  function createSession(level = null) {
    return {
      levelId: level ? level.id : null,
      profile: defaultProfile(),
      phase: PHASE.SHAPE,
      glazeId: level ? level.glazeId : GLAZE_IDS[0],
      poured: false,
    };
  }

  function transition(session, action, level = null) {
    switch (action.type) {
      case 'pull':
        if (session.phase !== PHASE.SHAPE) return session;
        return { ...session, profile: action.fromHeight === undefined
          ? deform(session.profile, action.height, action.amount)
          : stroke(session.profile, action.fromHeight, action.height, action.amount) };
      case 'stop':
        if (session.phase !== PHASE.SHAPE || session.levelId !== (level ? level.id : null)) return session;
        if (level && similarity(session.profile, level.profile) < PASS_SCORE) return session;
        return { ...session, phase: PHASE.GLAZE };
      case 'choose':
        if (session.phase !== PHASE.GLAZE || !GLAZE_IDS.includes(action.glazeId) || session.glazeId === action.glazeId) return session;
        return { ...session, glazeId: action.glazeId, poured: false };
      case 'pour':
        if (session.phase !== PHASE.GLAZE || session.poured) return session;
        return { ...session, poured: true };
      case 'fire':
        if (session.phase !== PHASE.GLAZE || !session.poured) return session;
        return { ...session, phase: PHASE.FIRED };
      default:
        return session;
    }
  }

  function makePiece(session, level, id, date) {
    if (session.phase !== PHASE.FIRED || session.levelId !== (level ? level.id : null)) return null;
    return {
      id, date, levelId: session.levelId, title: level ? level.title : '自在手作',
      profile: session.profile.slice(), glazeId: session.glazeId,
      score: similarity(session.profile, level ? level.profile : null),
    };
  }

  return { SEGMENTS, PASS_SCORE, MAX_PULL, PHASE, GLAZE_IDS, clamp, limits, profileFrom,
    defaultProfile, validProfile, deform, similarity, createSession, transition, makePiece };
});
