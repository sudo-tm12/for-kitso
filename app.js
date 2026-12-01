/* ------------------------------------------------------------------
   For Kitso — six scenes drawn by the same trail of sparks.
   The bouquet doesn't sit there: it draws in, then unwinds itself
   and the trail redraws into the next thing.

   Scroll is driven off a fixed pixel track measured once, so a phone
   browser hiding its address bar can't resize the page mid-scroll.
------------------------------------------------------------------ */
const NS = 'http://www.w3.org/2000/svg';
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3));
const inOut = t => (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

let _s = 20250915;
const rnd = () => { _s = (_s * 16807) % 2147483647; return (_s - 1) / 2147483646; };
const rr = (a, b) => a + (b - a) * rnd();
const P = (x, y) => `${x.toFixed(1)} ${y.toFixed(1)}`;

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const LOW = (navigator.hardwareConcurrency || 8) <= 4;

const VB = { w: 620, h: 720 };
const CX = 310, CY = 330;

/* =============================== art =============================== */
function polyPath(pts, close) {
  let d = `M ${P(pts[0][0], pts[0][1])}`;
  for (let i = 1; i < pts.length; i++) d += ` L ${P(pts[i][0], pts[i][1])}`;
  return close ? d + ' Z' : d;
}

/* ---- scene 1 + 6: the bouquet ---- */
const KNOT = { x: 310, y: 660 };
const BLOOMS = [
  { x: 310, y: 180, r: 84, rot: 0.3, lobes: 8, big: true },
  { x: 196, y: 238, r: 62, rot: 1.1, lobes: 7 },
  { x: 424, y: 242, r: 64, rot: 2.3, lobes: 7 },
  { x: 150, y: 364, r: 48, rot: 0.8, lobes: 6 },
  { x: 470, y: 370, r: 50, rot: 1.9, lobes: 6 },
  { x: 312, y: 344, r: 42, rot: 2.8, lobes: 6 }
];
const LEAVES = [
  { t: .30, len: 94, ang: -2.55, f: 0 }, { t: .34, len: 86, ang: -0.62, f: 1 },
  { t: .48, len: 106, ang: -2.75, f: 0 }, { t: .52, len: 98, ang: -0.42, f: 1 },
  { t: .66, len: 84, ang: -2.35, f: 0 }, { t: .70, len: 90, ang: -0.80, f: 1 },
  { t: .80, len: 72, ang: -2.90, f: 0 }, { t: .84, len: 68, ang: -0.28, f: 1 }
];

function bloomOutline(cx, cy, R, rot, lobes) {
  const pts = [];
  for (let i = 0; i < lobes; i++) {
    const a = rot + (i / lobes) * TAU, r = R * rr(.93, 1.05);
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * .92, a]);
  }
  let d = `M ${P(pts[0][0], pts[0][1])}`;
  for (let i = 0; i < lobes; i++) {
    const a = pts[i], b = pts[(i + 1) % lobes], mid = a[2] + (TAU / lobes) * .5, bu = R * rr(1.12, 1.26);
    d += ` C ${P(cx + Math.cos(mid - .22) * bu, cy + Math.sin(mid - .22) * bu * .92)}` +
         ` ${P(cx + Math.cos(mid + .22) * bu, cy + Math.sin(mid + .22) * bu * .92)} ${P(b[0], b[1])}`;
  }
  return d + ' Z';
}
function bloomHeart(cx, cy, R, rot) {
  let d = '';
  for (let k = 0; k < 4; k++) {
    const r = R * (.70 - k * .145);
    const ox = cx + Math.cos(rot + k * 1.9) * R * .035 * k, oy = cy + Math.sin(rot + k * 1.9) * R * .03 * k;
    const a0 = rot + k * 1.55 + .4, a1 = a0 + 3.5, am = (a0 + a1) / 2;
    d += ` M ${P(ox + Math.cos(a0) * r, oy + Math.sin(a0) * r * .9)} Q ${P(ox + Math.cos(am) * r * 1.22, oy + Math.sin(am) * r * 1.08)} ${P(ox + Math.cos(a1) * r, oy + Math.sin(a1) * r * .9)}`;
  }
  for (let k = 0; k < 3; k++) {
    const a0 = rot + k * (TAU / 3) + .25, a1 = a0 + 1.5, am = (a0 + a1) / 2, r = R * .9;
    d += ` M ${P(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r * .92)} Q ${P(cx + Math.cos(am) * R * .52, cy + Math.sin(am) * R * .48)} ${P(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r * .92)}`;
  }
  return d.trim();
}
function sepals(cx, cy, R, rot) {
  let d = '';
  for (let i = 0; i < 3; i++) {
    const a = rot + Math.PI * .5 + (i - 1) * .55;
    d += ` M ${P(cx + Math.cos(a) * R * .8, cy + Math.sin(a) * R * .78)} Q ${P(cx + Math.cos(a + .3) * R * 1.2, cy + Math.sin(a + .3) * R * 1.15)} ${P(cx + Math.cos(a) * R * 1.5, cy + Math.sin(a) * R * 1.45)}`;
  }
  return d.trim();
}
function leafPaths(x, y, len, ang, flip) {
  const dx = Math.cos(ang), dy = Math.sin(ang), px = -dy, py = dx, w = len * .34 * (flip ? -1 : 1);
  const tx = x + dx * len, ty = y + dy * len;
  const outline = `M ${P(x, y)} C ${P(x + dx * len * .22 + px * w, y + dy * len * .22 + py * w)} ${P(x + dx * len * .72 + px * w * .85, y + dy * len * .72 + py * w * .85)} ${P(tx, ty)} C ${P(x + dx * len * .72 - px * w * .75, y + dy * len * .72 - py * w * .75)} ${P(x + dx * len * .22 - px * w * .9, y + dy * len * .22 - py * w * .9)} ${P(x, y)} Z`;
  let inner = `M ${P(x, y)} Q ${P(x + dx * len * .55 + px * w * .12, y + dy * len * .55 + py * w * .12)} ${P(tx, ty)}`;
  for (let i = 1; i <= 2; i++) {
    const t = i / 3.2, bx = x + dx * len * t, by = y + dy * len * t, k = .62 - t * .3;
    inner += ` M ${P(bx, by)} L ${P(bx + dx * len * .17 + px * w * k, by + dy * len * .17 + py * w * k)} M ${P(bx, by)} L ${P(bx + dx * len * .17 - px * w * k, by + dy * len * .17 - py * w * k)}`;
  }
  return { outline, inner };
}

function bouquetStrokes() {
  _s = 20250915;
  const out = [];
  BLOOMS.forEach((b, i) => {
    const sway = (b.x - KNOT.x) * .55;
    out.push({ kind: 'green', w: b.big ? 3.4 : 2.8,
      d: `M ${P(KNOT.x + (i - 2.5) * 3, KNOT.y + 30)} C ${P(KNOT.x + sway * .25, KNOT.y - 150)} ${P(b.x - sway * .22, b.y + 230)} ${P(b.x, b.y + b.r * 1.35)}` });
  });
  LEAVES.forEach(L => {
    const sx = lerp(KNOT.x + 4, 312, 1 - L.t) + Math.sin(L.t * 9) * 16;
    const sy = lerp(KNOT.y + 10, 300, L.t);
    const lf = leafPaths(sx, sy, L.len, L.ang, L.f);
    out.push({ kind: 'green', w: 2.6, d: lf.outline, fill: 'url(#leafFill)' });
    out.push({ kind: 'green', w: 1.4, d: lf.inner, faint: true });
  });
  BLOOMS.forEach(b => {
    out.push({ kind: 'green', w: 2.2, d: sepals(b.x, b.y, b.r, b.rot) });
    out.push({ kind: 'red', w: b.big ? 3.2 : 2.6, d: bloomOutline(b.x, b.y, b.r, b.rot, b.lobes), fill: 'url(#petalFill)' });
    out.push({ kind: 'red', w: 2.1, d: bloomHeart(b.x, b.y, b.r, b.rot) });
  });
  return out;
}

/* ---- scene 2: a heart ---- */
function heartStrokes() {
  const mk = s => {
    const pts = [];
    for (let i = 0; i <= 150; i++) {
      const t = (i / 150) * TAU;
      const x = 16 * Math.pow(Math.sin(t), 3);
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      pts.push([CX + x * s, CY - y * s]);
    }
    return polyPath(pts, true);
  };
  const out = [{ kind: 'red', w: 3.4, d: mk(11.5), fill: 'url(#petalFill)' },
               { kind: 'red', w: 1.8, d: mk(9.4), faint: true }];
  let ticks = '';
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + .3, r0 = 200 + rr(0, 26), r1 = r0 + rr(14, 30);
    ticks += ` M ${P(CX + Math.cos(a) * r0, CY + Math.sin(a) * r0 * .9)} L ${P(CX + Math.cos(a) * r1, CY + Math.sin(a) * r1 * .9)}`;
  }
  out.push({ kind: 'red', w: 1.6, d: ticks.trim(), faint: true });
  return out;
}

/* ---- scene 3: the infinity in her name for you ---- */
function infinityStrokes() {
  const mk = (a, yk) => {
    const pts = [];
    for (let i = 0; i <= 200; i++) {
      const t = (i / 200) * TAU, dn = 1 + Math.sin(t) * Math.sin(t);
      pts.push([CX + (a * Math.cos(t)) / dn, CY + (a * Math.sin(t) * Math.cos(t)) / dn * yk]);
    }
    return polyPath(pts, true);
  };
  return [
    { kind: 'red', w: 3.2, d: mk(238, 1.5) },
    { kind: 'red', w: 1.6, d: mk(214, 1.42), faint: true },
    { kind: 'green', w: 2.0, d: mk(262, 1.58), faint: true }
  ];
}

/* ---- scene 4: a star that keeps watch ---- */
function starStrokes() {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i / 10) * TAU, r = i % 2 ? 76 : 188;
    pts.push([CX + Math.cos(a) * r, CY + Math.sin(a) * r]);
  }
  let rays = '';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + .26, r0 = 215, r1 = r0 + (i % 3 === 0 ? 62 : 30);
    rays += ` M ${P(CX + Math.cos(a) * r0, CY + Math.sin(a) * r0)} L ${P(CX + Math.cos(a) * r1, CY + Math.sin(a) * r1)}`;
  }
  const inner = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i / 10) * TAU, r = i % 2 ? 40 : 100;
    inner.push([CX + Math.cos(a) * r, CY + Math.sin(a) * r]);
  }
  return [
    { kind: 'gold', w: 3.0, d: polyPath(pts, true) },
    { kind: 'gold', w: 1.5, d: polyPath(inner, true), faint: true },
    { kind: 'gold', w: 1.6, d: rays.trim(), faint: true }
  ];
}

/* ---- scene 5: her name, hand-drawn so it needs no webfont ---- */
function nameStrokes() {
  return [
    /* K — stem, then arm and leg as separate strokes so it can't read as an R */
    { kind: 'red', w: 3.0, d: 'M 128 400 C 120 350 128 290 150 262 C 164 243 180 252 172 276 C 162 306 140 340 128 362' },
    { kind: 'red', w: 3.0, d: 'M 132 350 C 168 342 198 322 220 296 C 230 285 242 290 235 304' },
    { kind: 'red', w: 3.0, d: 'M 148 348 C 168 362 184 378 204 394 C 212 401 224 400 230 391' },
    /* i */
    { kind: 'red', w: 3.0, d: 'M 258 330 C 262 358 266 382 272 394 C 276 403 286 403 294 391' },
    { kind: 'red', w: 2.6, d: 'M 256 298 C 261 294 267 298 264 304 C 261 310 253 307 256 298 Z' },
    /* t */
    { kind: 'red', w: 3.0, d: 'M 318 268 C 322 324 327 370 333 390 C 337 402 349 404 359 391' },
    { kind: 'red', w: 2.4, d: 'M 298 326 C 318 320 340 318 360 320' },
    /* s */
    { kind: 'red', w: 3.0, d: 'M 414 338 C 404 327 386 330 384 344 C 382 362 408 366 410 384 C 412 400 392 404 382 391' },
    /* o — closed bowl, then a flick that leaves upward so it reads o, not a */
    { kind: 'red', w: 3.0, d: 'M 470 346 C 452 334 434 352 438 374 C 442 395 466 400 475 382 C 483 366 478 350 464 342' },
    { kind: 'red', w: 2.6, d: 'M 474 352 C 490 347 504 341 514 331' },
    /* flourish */
    { kind: 'red', w: 2.0, d: 'M 118 428 C 190 452 340 452 462 422 C 486 416 502 422 496 434', faint: true }
  ];
}

/* ---- T + K: drawn apart, then they come together into one monogram.
   When they meet, K's stem lands exactly on T's and the two become one. ---- */
const MONO = { x: 310, top: 236, bot: 446, arm: 352 };
function letterT() {
  const { x, top, bot } = MONO;
  return [
    { kind: 'red', w: 4.2, d: `M ${P(x, top)} L ${P(x, bot)}` },
    { kind: 'red', w: 4.2, d: `M ${P(x - 78, top)} L ${P(x + 78, top)}` }
  ];
}
function letterK() {
  const { x, top, bot, arm } = MONO;
  return [
    { kind: 'gold', w: 4.2, d: `M ${P(x, top + 34)} L ${P(x, bot)}` },
    { kind: 'gold', w: 4.2, d: `M ${P(x, arm)} L ${P(x + 86, top + 22)}` },
    { kind: 'gold', w: 4.2, d: `M ${P(x, arm)} L ${P(x + 92, bot)}` }
  ];
}
function monoRing() {
  const { x } = MONO, cy = 341, r = 168;
  let d = `M ${P(x, cy - r)}`;
  for (let i = 1; i <= 64; i++) {
    const a = -Math.PI / 2 + (i / 64) * TAU;
    d += ` L ${P(x + Math.cos(a) * r, cy + Math.sin(a) * r)}`;
  }
  return [{ kind: 'cream', w: 1.8, d, light: true }];
}

/* ---- the last scene: her book, lit by her own hand ----
   Kitso means knowledge. Tshedza means light. The book stays dim until
   she holds the screen: the light comes from her, and the pages answer. */
function bookStrokes() {
  const SP = 310, TOP = 352, BOT = 470, EDGE = 196;
  const page = s => {
    const x = SP + EDGE * s;
    return `M ${P(SP, TOP)} C ${P(SP + 70 * s, TOP - 20)} ${P(x - 60 * s, TOP - 48)} ${P(x, TOP - 54)}` +
           ` L ${P(x, BOT - 42)} C ${P(x - 60 * s, BOT - 34)} ${P(SP + 70 * s, BOT - 12)} ${P(SP, BOT)} Z`;
  };
  const lines = s => {
    let d = '';
    for (let i = 0; i < 4; i++) {
      const y = TOP - 10 + i * 24;
      const x0 = SP + 26 * s, x1 = SP + (170 - i * 9) * s;
      d += ` M ${P(x0, y)} Q ${P((x0 + x1) / 2, y - 7)} ${P(x1, y - 2 + i * 2)}`;
    }
    return d.trim();
  };
  const out = [
    { kind: 'gold', w: 3.0, d: page(-1) },
    { kind: 'gold', w: 3.0, d: page(1) },
    { kind: 'gold', w: 2.4, d: `M ${P(SP, TOP)} L ${P(SP, BOT)}` },
    { kind: 'cream', w: 1.5, d: lines(-1), faint: true },
    { kind: 'cream', w: 1.5, d: lines(1), faint: true }
  ];
  /* the light she brings — these only appear while she holds */
  let rays = '';
  for (let i = 0; i < 11; i++) {
    const a = -Math.PI / 2 + (i - 5) * 0.20;
    const r0 = 96, r1 = r0 + (i % 2 ? 150 : 96) + (5 - Math.abs(i - 5)) * 26;
    rays += ` M ${P(SP + Math.cos(a) * r0, TOP - 24 + Math.sin(a) * r0 * .5)}` +
            ` L ${P(SP + Math.cos(a) * r1, TOP - 24 + Math.sin(a) * r1 * .62)}`;
  }
  out.push({ kind: 'cream', w: 2.0, d: rays.trim(), light: true });
  return out;
}

/* ============================== build ============================== */
const svg = document.getElementById('art');
svg.setAttribute('viewBox', `0 0 ${VB.w} ${VB.h}`);
svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

const defs = document.createElementNS(NS, 'defs');
defs.innerHTML = `
  <radialGradient id="petalFill" cx="42%" cy="34%" r="72%">
    <stop offset="0%" stop-color="#ff6f86" stop-opacity=".9"/>
    <stop offset="45%" stop-color="#d4123b" stop-opacity=".86"/>
    <stop offset="100%" stop-color="#6b0219" stop-opacity=".9"/>
  </radialGradient>
  <radialGradient id="leafFill" cx="40%" cy="30%" r="80%">
    <stop offset="0%" stop-color="#4ade80" stop-opacity=".42"/>
    <stop offset="100%" stop-color="#14532d" stop-opacity=".78"/>
  </radialGradient>`;
svg.appendChild(defs);

/* scale a scene so its drawing fills the frame — a heart and a bouquet
   shouldn't sit at wildly different sizes inside the same box */
const FRAME_PAD = 42;
const sceneGroups = [];
function fitToFrame(g, bottomAlign) {
  const bb = g.getBBox();
  if (!bb.width || !bb.height) return;
  const k = Math.min((VB.w - FRAME_PAD * 2) / bb.width, (VB.h - FRAME_PAD * 2) / bb.height);
  const tx = VB.w / 2 - (bb.x + bb.width / 2) * k;
  /* in portrait the words sit directly underneath, so every drawing hangs from
     the same baseline — otherwise a wide shape leaves a hole under it */
  const ty = bottomAlign
    ? (VB.h - FRAME_PAD) - (bb.y + bb.height) * k
    : VB.h / 2 - (bb.y + bb.height / 2) * k;
  g.setAttribute('transform', `translate(${tx.toFixed(1)} ${ty.toFixed(1)}) scale(${k.toFixed(4)})`);
}
function fitAll() { sceneGroups.forEach(g => fitToFrame(g, !LANDSCAPE)); }

const PALETTE = {
  red:   { halo: '#ff0f3d', core: '#ff8098' },
  green: { halo: '#10a344', core: '#8dffae' },
  gold:  { halo: '#c98a2e', core: '#ffe2ae' },
  cream: { halo: '#e8c08a', core: '#fff6e4' }
};

function makeScene(specs, parent, noFit) {
  const g = document.createElementNS(NS, 'g');
  if (!parent) g.setAttribute('opacity', '0');
  (parent || svg).appendChild(g);
  const gFill = document.createElementNS(NS, 'g');
  const gHalo = document.createElementNS(NS, 'g');
  const gMid  = document.createElementNS(NS, 'g');
  const gCore = document.createElementNS(NS, 'g');
  [gFill, gHalo, gMid, gCore].forEach(x => g.appendChild(x));

  const strokes = [];
  specs.forEach(spec => {
    const pal = PALETTE[spec.kind];
    let fillEl = null;
    if (spec.fill) {
      fillEl = document.createElementNS(NS, 'path');
      fillEl.setAttribute('d', spec.d);
      fillEl.setAttribute('fill', spec.fill);
      fillEl.setAttribute('opacity', '0');
      gFill.appendChild(fillEl);
    }
    const mk = (parent, w, colour, op) => {
      const el = document.createElementNS(NS, 'path');
      el.setAttribute('d', spec.d);
      el.setAttribute('fill', 'none');
      el.setAttribute('stroke', colour);
      el.setAttribute('stroke-width', w);
      el.setAttribute('stroke-linecap', 'round');
      el.setAttribute('stroke-linejoin', 'round');
      el.setAttribute('opacity', op);
      parent.appendChild(el);
      return el;
    };
    if (spec.light) { /* these only exist once she brings the light */ }
    const halo = mk(gHalo, spec.w * 4.2, pal.halo, .22);
    const mid  = LOW ? null : mk(gMid, spec.w * 2.2, pal.halo, .4);
    const core = mk(gCore, spec.w, pal.core, spec.faint ? .5 : 1);
    const len = core.getTotalLength();
    const layers = mid ? [halo, mid, core] : [halo, core];
    if (spec.light) layers.forEach(el => { el.dataset.light = '1'; });
    layers.forEach(el => { el.setAttribute('stroke-dasharray', len); el.setAttribute('stroke-dashoffset', len); });
    strokes.push({ layers, core, len, fillEl, last: -1, fillFull: false, lightOnly: !!spec.light });
  });

  const drawn = strokes.filter(s => !s.lightOnly);
  const lit = strokes.filter(s => s.lightOnly);
  const total = drawn.reduce((a, s) => a + Math.sqrt(s.len), 0);
  let acc = 0;
  drawn.forEach(s => { s.start = acc / total; acc += Math.sqrt(s.len); s.end = acc / total; s.span = (s.end - s.start) || 1e-4; });
  if (!noFit) sceneGroups.push(g);
  return { g, strokes: drawn, lit, core: gCore, halo: gHalo };
}

function makeMonogram() {
  const wrap = document.createElementNS(NS, 'g');
  wrap.setAttribute('opacity', '0');
  svg.appendChild(wrap);
  const T = makeScene(letterT(), wrap, true);
  const K = makeScene(letterK(), wrap, true);
  const R = makeScene(monoRing(), wrap, true);
  return { g: wrap, strokes: T.strokes.concat(K.strokes), lit: R.lit,
           core: R.core, halo: R.halo, T: T.g, K: K.g, ring: R, mono: true };
}

const SCENES = [
  { art: makeScene(bouquetStrokes()) },
  { art: makeScene(heartStrokes()) },
  { art: makeScene(infinityStrokes()) },
  { art: makeScene(starStrokes()) },
  { art: makeScene(nameStrokes()) },
  { art: makeMonogram() },
  { art: makeScene(bookStrokes()) }
];
const N = SCENES.length;
const beats = [...document.querySelectorAll('.beat')];
let LANDSCAPE = matchMedia('(min-width:900px) and (orientation:landscape)').matches;

/* ============================= sparks ============================== */
const cv = document.getElementById('sparks');
const ctx = cv.getContext('2d');
let CW = 0, CH = 0;
const MAX_PARTS = LOW ? 150 : 320;
const parts = [], hearts = [];

function sprite(h, s, l) {
  const c = document.createElement('canvas');
  c.width = c.height = 48;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(24, 24, 0, 24, 24, 24);
  grd.addColorStop(0, `hsla(${h},${s}%,${l}%,1)`);
  grd.addColorStop(.3, `hsla(${h},${s}%,${l}%,.5)`);
  grd.addColorStop(1, `hsla(${h},${s}%,${l}%,0)`);
  g.fillStyle = grd; g.fillRect(0, 0, 48, 48);
  return c;
}
const SPR = [sprite(345, 100, 70), sprite(40, 100, 78), sprite(0, 0, 100)];
const heartSpr = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.translate(32, 36); g.scale(2.2, 2.2);
  g.beginPath(); g.moveTo(0, 5);
  g.bezierCurveTo(-9, -4, -5, -13, 0, -8);
  g.bezierCurveTo(5, -13, 9, -4, 0, 5);
  g.closePath(); g.fillStyle = 'hsla(345,100%,66%,1)'; g.fill();
  return c;
})();

function spark(x, y, spread, rise, size, life) {
  if (parts.length >= MAX_PARTS) return;
  parts.push({ x, y, vx: rr(-spread, spread), vy: rr(-rise, rise * .4),
    life, max: life, size, spr: SPR[rnd() < .22 ? 1 : (rnd() < .14 ? 2 : 0)] });
}
function heart(x, y) {
  if (hearts.length >= 24) return;
  hearts.push({ x, y, vy: rr(-14, -30), life: rr(5, 9), max: 9, size: rr(10, 22) });
}

/* ========================== scroll + sizing ======================== */
const bar = document.querySelector('.progress i');
const SCENE_VH = 1.0;                 /* one screen per scene: the scene plays itself, scroll only moves on */
let vh = 0, scenePx = 1, totalPx = 1, rect = null, rectDirty = true;

function viewportHeight() {
  /* a backgrounded or in-app browser tab can report 0 here; never trust it alone */
  return (window.visualViewport && visualViewport.height) || window.innerHeight ||
         document.documentElement.clientHeight || (screen && screen.height) || 800;
}

function measure() {
  vh = Math.max(360, Math.round(viewportHeight()));
  scenePx = Math.round(vh * SCENE_VH);
  document.documentElement.style.setProperty('--vh', vh + 'px');
  document.documentElement.style.setProperty('--scene', scenePx + 'px');
  /* the track needs one screen MORE than the scenes, because the scrollable
     distance is height minus a viewport — without it the final scene only
     exists at the very last pixel and is effectively unreachable */
  totalPx = Math.max(1, scenePx * N);
  const tr = document.getElementById('track');
  if (tr) tr.style.height = (scenePx * N + vh) + 'px';
  const dpr = Math.min(devicePixelRatio || 1, LOW ? 1.5 : 2);
  CW = innerWidth; CH = vh;
  cv.width = Math.round(CW * dpr); cv.height = Math.round(CH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  LANDSCAPE = matchMedia('(min-width:900px) and (orientation:landscape)').matches;
  fitAll();
  rectDirty = true;
}

/* only re-measure on a real size change — a phone hiding its address bar
   changes innerHeight by a few percent and must NOT relayout the page */
let lastW = 0, lastH = 0;
function maybeMeasure() {
  const w = innerWidth || document.documentElement.clientWidth;
  const h = viewportHeight();
  if (w !== lastW || Math.abs(h - lastH) > h * 0.2) { lastW = w; lastH = h; measure(); }
}
addEventListener('resize', maybeMeasure);
addEventListener('orientationchange', () => setTimeout(measure, 250));
addEventListener('pageshow', maybeMeasure);
document.addEventListener('visibilitychange', () => { if (!document.hidden) maybeMeasure(); });
if (window.visualViewport) visualViewport.addEventListener('resize', maybeMeasure);

let target = 0;
function readScroll() { target = clamp(scrollY / totalPx, 0, 1); rectDirty = true; }
addEventListener('scroll', readScroll, { passive: true });

/* ============================== loop =============================== */
let shown = -1, last = performance.now(), smooth = 0, lastVar = -1, play = 0, textIn = 0;
let light = 0, holding = false, holdX = 0, holdY = 0, everLit = false, lastHeal = 0;
const LIGHT_SCENE = 6;

/* His reply to her book, in his words — from The Parts You Left Out.
   One tap turns one line, and the book brightens as she reads. */
const MIRROR = [
  { t: 'You wrote a full account of the weather and left out the mountain.' },
  { t: 'Who had twenty-one certifications before she turned twenty-one, and mentioned it to me like it was small.' },
  { t: 'Who fought her way through university and earned a sponsorship, because she decided nobody was coming to save her.' },
  { t: 'Who claps loudest for the people who go quiet when she wins.' },
  { t: 'Who sends me scripture at seven in the morning, like she is covering me before the day can get to me.' },
  { t: 'Who says God is good on the days it costs her something to say it.' },
  { t: 'Who is learning to love her own smile \u2014 a smile I have loved for far longer than she has.' },
  { t: 'And who is still, after every single thing on your list, the softest person I have ever met.' },
  { t: 'You keep calling it healing. From out here it looks like strength that hasn\u2019t taken credit yet.', cls: 'quote' },
  { t: 'Yours, Your Husband', cls: 'sign' }
];
let mirrorAt = 0;
const mirrorEl = document.getElementById('mirror');
const dotsEl = document.getElementById('dots');
if (dotsEl) MIRROR.forEach((_, i) => { const d = document.createElement('i'); if (!i) d.className = 'on'; dotsEl.appendChild(d); });

function turnLine() {
  if (mirrorAt >= MIRROR.length - 1) return;
  mirrorAt++;
  const m = MIRROR[mirrorAt];
  mirrorEl.classList.add('out');
  setTimeout(() => {
    mirrorEl.textContent = m.t;
    mirrorEl.className = 'mirror ' + (m.cls || '');
  }, 420);
  [...dotsEl.children].forEach((d, i) => d.classList.toggle('on', i <= mirrorAt));
  if (mirrorAt >= MIRROR.length - 1) document.body.classList.add('done');
}
const DRAW_SECONDS = 2.6;   /* how long a scene takes to draw itself in */
const root = document.documentElement;

function artRect() {
  if (rectDirty || !rect) { rect = svg.getBoundingClientRect(); rectDirty = false; }
  return rect;
}
const _pt = svg.createSVGPoint();
function toScreen(x, y, g) {
  _pt.x = x; _pt.y = y;
  const p = _pt.matrixTransform(g.getScreenCTM());
  return [p.x, p.y];
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, .05); last = now;

  /* if the page has somehow ended up with nothing to scroll, rebuild it */
  if (now - lastHeal > 900 && document.documentElement.scrollHeight <= vh + 4) {
    lastHeal = now; lastH = viewportHeight(); measure();
  }
  smooth += (target - smooth) * Math.min(1, dt * 18);

  const sy = scrollY;
  const idx = clamp(Math.floor(sy / scenePx), 0, N - 1);
  const localRaw = clamp((sy - idx * scenePx) / scenePx, 0, 1);

  /* Scroll picks the scene; the scene plays itself. Scrubbing the draw off
     scroll position meant she could land on a half-drawn heart and have it
     sit there until she scrolled again. */
  const isLast = idx === N - 1;

  if (shown !== idx) {
    SCENES.forEach((s, i) => s.art.g.setAttribute('opacity', i === idx ? 1 : 0));
    beats.forEach((b, i) => { if (i !== idx) { b.style.opacity = '0'; b.style.visibility = 'hidden'; } });
    beats[idx].style.visibility = 'visible';
    const sc = SCENES[idx].art;
    if (sc.strokes) sc.strokes.forEach(s => { s.last = -1; s.fillFull = false; });
    play = 0;                                   /* the new scene draws from nothing */
    textIn = 0;
    shown = idx;
  }

  if (play < 1) play = Math.min(1, play + dt / DRAW_SECONDS);
  let t = REDUCED ? 1 : ease(play);
  let unwinding = false;

  /* leaving a scene unwinds it, and that part stays tied to her finger */
  if (!isLast && localRaw > .84) {
    const out = 1 - ease((localRaw - .84) / .16);
    if (out < t) { t = out; unwinding = true; }
  }
  /* the words arrive on their own when she reaches a scene, and leave with
     her finger when she scrolls on */
  if (textIn < 1) textIn = Math.min(1, textIn + dt / .45);
  const tIn = REDUCED ? 1 : ease(textIn);
  const tOut = 1 - clamp((localRaw - .90) / .10, 0, 1);
  const op = Math.min(tIn, tOut);
  const slide = (1 - tIn) * 16 - (1 - tOut) * 16;
  beats[idx].style.opacity = op.toFixed(3);
  beats[idx].style.transform = (LANDSCAPE ? 'translateY(-50%) ' : '') + `translate3d(0,${slide.toFixed(1)}px,0)`;

  const scene = SCENES[idx].art;
  let tipX = 0, tipY = 0, drawing = false;

  {
    for (let i = 0; i < scene.strokes.length; i++) {
      const s = scene.strokes[i];
      const local = clamp((t - s.start) / s.span, 0, 1);
      const fillPending = s.fillEl && ((local >= 1) !== s.fillFull);
      if (local === s.last && !fillPending) continue;
      if (local !== s.last) {
        s.last = local;
        const off = (s.len * (1 - local)).toFixed(1);
        for (let L = 0; L < s.layers.length; L++) s.layers[L].setAttribute('stroke-dashoffset', off);
      }
      if (s.fillEl) {
        const o = local >= 1 ? clamp((t - s.end) * 5, 0, .76) : 0;
        s.fillEl.setAttribute('opacity', o.toFixed(2));
        s.fillFull = local >= 1;
      }
      if (local > 0 && local < 1) {
        const pt = s.core.getPointAtLength(s.len * local);
        tipX = pt.x; tipY = pt.y; drawing = true;
      }
    }
  }

  /* the two letters travel in and lock together */
  if (scene.mono) {
    const m = clamp((t - .46) / .54, 0, 1);
    const e = inOut(m), away = (1 - e) * 185;
    scene.T.setAttribute('transform', `translate(${(-away).toFixed(1)} 0) rotate(${(-(1 - e) * 7).toFixed(2)} 310 341)`);
    scene.K.setAttribute('transform', `translate(${away.toFixed(1)} 0) rotate(${((1 - e) * 7).toFixed(2)} 310 341)`);
    const ringT = clamp((m - .72) / .28, 0, 1);
    if (scene.ring) scene.ring.lit.forEach(s => {
      const off = (s.len * (1 - ringT)).toFixed(1);
      for (let k = 0; k < s.layers.length; k++) s.layers[k].setAttribute('stroke-dashoffset', off);
    });
    if (m > .93 && !scene._clap && !REDUCED) {
      scene._clap = true;
      const [cx2, cy2] = toScreen(310, 341, scene.g);
      for (let i = 0; i < 70; i++) spark(cx2, cy2, 160, 180, rr(8, 24), rr(.8, 1.9));
    }
    if (m < .4) scene._clap = false;
  }

  if (drawing && !REDUCED) {
    const [px, py] = toScreen(tipX, tipY, scene.g);
    const n = unwinding ? 4 : 3;
    for (let i = 0; i < n; i++) spark(px, py, 26, 34, rr(6, 16), rr(.6, 1.3));
    if (rnd() < .09) spark(px, py, 60, 70, 22, 1.7);
  }

  /* her hand is the light: hold and the pages brighten and throw rays */
  if (idx === LIGHT_SCENE) {
    const want = .18 + .82 * (mirrorAt / (MIRROR.length - 1));
    light += (want - light) * Math.min(1, dt * 2.2);

    const L = ease(light);
    scene.core.setAttribute('opacity', (.26 + L * .74).toFixed(3));
    scene.halo.setAttribute('opacity', (.12 + L * .88).toFixed(3));
    if (scene.lit) scene.lit.forEach(s => {
      const off = (s.len * (1 - L)).toFixed(1);
      for (let k = 0; k < s.layers.length; k++) s.layers[k].setAttribute('stroke-dashoffset', off);
    });
    root.style.setProperty('--light', L.toFixed(2));
  } else if (light !== 0) {
    light = everLit ? .62 : 0;
  }

  if (t > .9 && !REDUCED && rnd() < .03) heart(rr(0, CW), CH + 20);

  if (lastVar < 0 || Math.abs(t - lastVar) > .03) { root.style.setProperty('--draw', t.toFixed(2)); lastVar = t; }
  bar.style.transform = `scaleX(${smooth.toFixed(3)})`;

  if (parts.length || hearts.length) {
    ctx.clearRect(0, 0, CW, CH);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i];
      q.life -= dt;
      if (q.life <= 0) { parts.splice(i, 1); continue; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 26 * dt;
      const a = q.life / q.max, s = q.size * (.4 + a * .6);
      ctx.globalAlpha = a;
      ctx.drawImage(q.spr, q.x - s / 2, q.y - s / 2, s, s);
    }
    ctx.globalCompositeOperation = 'source-over';
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i];
      h.life -= dt;
      if (h.life <= 0) { hearts.splice(i, 1); continue; }
      h.y += h.vy * dt; h.x += Math.sin(h.y * .02) * 12 * dt;
      ctx.globalAlpha = (h.life / h.max) * .6;
      ctx.drawImage(heartSpr, h.x - h.size / 2, h.y - h.size / 2, h.size, h.size);
    }
    ctx.globalAlpha = 1;
  }
}

addEventListener('pointerdown', e => {
  holding = true; holdX = e.clientX; holdY = e.clientY;
  if (shown === LIGHT_SCENE) {
    turnLine();
    for (let i = 0; i < 26; i++) spark(e.clientX, e.clientY, 90, 110, rr(7, 18), rr(.6, 1.3));
  }
  if (shown !== LIGHT_SCENE) {
    for (let i = 0; i < 40; i++) spark(e.clientX, e.clientY, 150, 160, rr(8, 22), rr(.7, 1.6));
    for (let i = 0; i < 4; i++) heart(e.clientX + rr(-30, 30), e.clientY);
  }
}, { passive: true });
addEventListener('pointermove', e => { if (holding) { holdX = e.clientX; holdY = e.clientY; } }, { passive: true });
['pointerup', 'pointercancel', 'pointerleave'].forEach(ev =>
  addEventListener(ev, () => { holding = false; }, { passive: true }));

lastW = innerWidth; lastH = innerHeight;
measure();
readScroll();
requestAnimationFrame(frame);
