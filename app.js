/* ------------------------------------------------------------------
   For Kitso — seven scenes, each drawn by the same trail of sparks.

   One screen per scene. A swipe (or the wheel, or the arrow keys) moves
   exactly one scene; the page never scrolls, so it always rests on a
   whole scene and a phone's address bar can never resize it.

   The drawings are painted on canvas. Finished strokes are kept in
   cached layers, so a frame only ever strokes the line being drawn,
   and nothing is painted at all once a scene has settled.
------------------------------------------------------------------ */
(function () {
'use strict';

const root = document.documentElement;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const inOut = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const sine = t => .5 - .5 * Math.cos(Math.PI * clamp(t, 0, 1));

/* seeded, so the drawings are identical on every visit */
let _s = 20250915;
const rnd = () => { _s = (_s * 16807) % 2147483647; return (_s - 1) / 2147483646; };
const rr = (a, b) => a + (b - a) * rnd();
const fr = (a, b) => a + (b - a) * Math.random();
const P = (x, y) => x.toFixed(1) + ' ' + y.toFixed(1);

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* if anything fails before the first scene is up, fall back to the plain letter */
let booted = false;
addEventListener('error', () => { if (!booted) root.className = ''; });

/* ============================ quality ==============================
   Start sharp; if frames run long while a scene is drawing, step down. */
const TIERS = [
  { dpr: 2.5, sparkDpr: 1.5, parts: 280 },
  { dpr: 2,   sparkDpr: 1.25, parts: 170 },
  { dpr: 1.5, sparkDpr: 1,   parts: 90 }
];
let tier = 0;
if ((navigator.deviceMemory && navigator.deviceMemory <= 3) ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4)) tier = 1;
const Q = () => TIERS[tier];

/* ============================ geometry ============================= */
function mkSub(pts, closed) {
  const n = pts.length / 2, cum = new Float32Array(n);
  let L = 0;
  for (let i = 1; i < n; i++) {
    L += Math.hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]);
    cum[i] = L;
  }
  return { pts: Float32Array.from(pts), cum, len: L, closed: !!closed, n };
}

/* path data (absolute M L C Q Z) -> flattened sub-paths with running length */
function flatten(d) {
  const tok = d.match(/[MLCQZ]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || [];
  const subs = [];
  let cur = null, closed = false, x = 0, y = 0, sx = 0, sy = 0, i = 0, cmd = '';
  const num = () => +tok[i++];
  const end = () => { if (cur && cur.length >= 4) subs.push(mkSub(cur, closed)); cur = null; closed = false; };
  while (i < tok.length) {
    if (/[MLCQZ]/i.test(tok[i])) cmd = tok[i++].toUpperCase();
    else if (cmd === 'Z' || !cmd) { i++; continue; }
    if (cmd === 'M') { end(); x = sx = num(); y = sy = num(); cur = [x, y]; cmd = 'L'; }
    else if (cmd === 'L') { x = num(); y = num(); cur.push(x, y); }
    else if (cmd === 'Q') {
      const x1 = num(), y1 = num(), x2 = num(), y2 = num();
      const n = Math.max(4, Math.ceil((Math.hypot(x1 - x, y1 - y) + Math.hypot(x2 - x1, y2 - y1)) / 2.4));
      for (let k = 1; k <= n; k++) {
        const t = k / n, m = 1 - t;
        cur.push(m * m * x + 2 * m * t * x1 + t * t * x2, m * m * y + 2 * m * t * y1 + t * t * y2);
      }
      x = x2; y = y2;
    } else if (cmd === 'C') {
      const x1 = num(), y1 = num(), x2 = num(), y2 = num(), x3 = num(), y3 = num();
      const n = Math.max(4, Math.ceil((Math.hypot(x1 - x, y1 - y) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x3 - x2, y3 - y2)) / 2.4));
      for (let k = 1; k <= n; k++) {
        const t = k / n, m = 1 - t;
        cur.push(m * m * m * x + 3 * m * m * t * x1 + 3 * m * t * t * x2 + t * t * t * x3,
                 m * m * m * y + 3 * m * m * t * y1 + 3 * m * t * t * y2 + t * t * t * y3);
      }
      x = x3; y = y3;
    } else if (cmd === 'Z') { if (cur) { cur.push(sx, sy); closed = true; } x = sx; y = sy; }
  }
  end();
  return subs;
}

const PALETTE = {
  red:   { halo: '#ff0f3d', core: '#ff8098' },
  green: { halo: '#10a344', core: '#8dffae' },
  gold:  { halo: '#c98a2e', core: '#ffe2ae' },
  cream: { halo: '#e8c08a', core: '#fff6e4' }
};
/* the glow is three soft strokes under the bright core: [width x, alpha] */
const GLOW = [[7.6, .04], [6, .055], [4.6, .085], [3.4, .13], [2.4, .2], [1.6, .26]];
const GLOW_PAD = 13;

function mkStroke(spec) {
  const subs = spec.subs || flatten(spec.d);
  let len = 0;
  subs.forEach(s => { len += s.len; });
  const st = { subs, len: len || 1e-3, w: spec.w, pal: PALETTE[spec.kind], faint: !!spec.faint, fill: spec.fill || null };
  if (st.fill) st.fb = boundsOf([st], 0);
  return st;
}
function boundsOf(strokes, pad) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  strokes.forEach(st => st.subs.forEach(s => {
    for (let i = 0; i < s.n; i++) {
      const x = s.pts[2 * i], y = s.pts[2 * i + 1];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }));
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
}
/* give each stroke its share of the drawing time (longer lines take longer) */
function sequence(strokes) {
  const total = strokes.reduce((a, s) => a + Math.sqrt(s.len), 0);
  let acc = 0;
  strokes.forEach(s => { s.start = acc / total; acc += Math.sqrt(s.len); s.end = acc / total; s.span = (s.end - s.start) || 1e-4; });
}

/* lay down the first `frac` of a stroke as the current path; returns the pen tip */
function trace(c, st, frac) {
  let L = st.len * frac, tip = null;
  c.beginPath();
  for (let j = 0; j < st.subs.length && L > 0; j++) {
    const s = st.subs[j], p = s.pts;
    c.moveTo(p[0], p[1]);
    if (L >= s.len) {
      for (let k = 1; k < s.n; k++) c.lineTo(p[2 * k], p[2 * k + 1]);
      if (s.closed) c.closePath();
      L -= s.len;
    } else {
      let k = 1;
      while (k < s.n - 1 && s.cum[k] <= L) { c.lineTo(p[2 * k], p[2 * k + 1]); k++; }
      const a = s.cum[k - 1], b = s.cum[k], f = b > a ? clamp((L - a) / (b - a), 0, 1) : 1;
      const x = lerp(p[2 * k - 2], p[2 * k], f), y = lerp(p[2 * k - 1], p[2 * k + 1], f);
      c.lineTo(x, y);
      tip = [x, y];
      L = 0;
    }
  }
  return tip;
}
/* the box around the stretch of a stroke between two points of its length, glow included */
function spanBounds(st, f0, f1) {
  const L0 = st.len * f0, L1 = st.len * f1;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, base = 0;
  for (let j = 0; j < st.subs.length; j++) {
    const s = st.subs[j];
    if (base + s.len >= L0 && base <= L1) {
      for (let k = 0; k < s.n; k++) {
        const here = base + s.cum[k];
        const next = k < s.n - 1 ? base + s.cum[k + 1] : here, prev = k > 0 ? base + s.cum[k - 1] : here;
        if (next < L0 || prev > L1) continue;
        const x = s.pts[2 * k], y = s.pts[2 * k + 1];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    base += s.len;
  }
  if (x1 < x0) return null;
  const pad = st.w * 4 + 2;
  return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
}
function paintGlow(c, st, a) {
  c.strokeStyle = st.pal.halo;
  for (let i = 0; i < GLOW.length; i++) {
    if (tier === 2 && i % 2 === 0) continue;
    c.lineWidth = st.w * GLOW[i][0];
    c.globalAlpha = GLOW[i][1] * a;
    c.stroke();
  }
}
function paintCore(c, st, a) {
  c.strokeStyle = st.pal.core;
  c.lineWidth = st.w;
  c.globalAlpha = (st.faint ? .5 : 1) * a;
  c.stroke();
}
function paintFill(c, st, a) {
  const b = st.fb, R = Math.max(b.w, b.h);
  let g;
  if (st.fill === 'leaf') {
    g = c.createRadialGradient(b.x + b.w * .4, b.y + b.h * .3, 0, b.x + b.w * .4, b.y + b.h * .3, R * .8);
    g.addColorStop(0, 'rgba(74,222,128,.42)');
    g.addColorStop(1, 'rgba(20,83,45,.78)');
  } else {
    g = c.createRadialGradient(b.x + b.w * .42, b.y + b.h * .34, 0, b.x + b.w * .42, b.y + b.h * .34, R * .72);
    g.addColorStop(0, 'rgba(255,111,134,.9)');
    g.addColorStop(.45, 'rgba(212,18,59,.86)');
    g.addColorStop(1, 'rgba(107,2,25,.9)');
  }
  const s = st.subs[0], p = s.pts;
  c.beginPath();
  c.moveTo(p[0], p[1]);
  for (let k = 1; k < s.n; k++) c.lineTo(p[2 * k], p[2 * k + 1]);
  c.closePath();
  c.fillStyle = g;
  c.globalAlpha = .76 * a;
  c.fill();
}

/* fit a drawing's bounds into its canvas; `bias` shares out the spare height */
function fitView(cv, bb, bias) {
  const cw = cv.clientWidth || 1, ch = cv.clientHeight || 1;
  const dpr = Math.min(window.devicePixelRatio || 1, Q().dpr);
  const pw = Math.max(1, Math.round(cw * dpr)), ph = Math.max(1, Math.round(ch * dpr));
  if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
  const pad = 14;
  const k = Math.max(.01, Math.min((cw - pad * 2) / bb.w, (ch - pad * 2) / bb.h));
  return { cw, ch, dpr, pw, ph, k,
           tx: (cw - bb.w * k) / 2 - bb.x * k,
           ty: pad + (ch - pad * 2 - bb.h * k) * bias - bb.y * k };
}
function useView(c, v) {
  c.setTransform(v.k * v.dpr, 0, 0, v.k * v.dpr, v.tx * v.dpr, v.ty * v.dpr);
  c.lineCap = 'round'; c.lineJoin = 'round';
}
function wipe(c, v) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.clearRect(0, 0, v.pw, v.ph); }
function samplePoints(strokes, n) {
  const out = [];
  const total = strokes.reduce((a, s) => a + s.len, 0);
  for (let i = 0; i < n; i++) {
    let L = Math.random() * total, st = strokes[0];
    for (let j = 0; j < strokes.length; j++) { st = strokes[j]; if (L <= st.len) break; L -= st.len; }
    const s = st.subs[(Math.random() * st.subs.length) | 0], k = (Math.random() * s.n) | 0;
    out.push([s.pts[2 * k], s.pts[2 * k + 1]]);
  }
  return out;
}

/* =============================== art =============================== */
const CX = 310, CY = 330;
function polyPath(pts, close) {
  let d = 'M ' + P(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) d += ' L ' + P(pts[i][0], pts[i][1]);
  return close ? d + ' Z' : d;
}

/* ---- scene 1: the bouquet ---- */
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
  let d = 'M ' + P(pts[0][0], pts[0][1]);
  for (let i = 0; i < lobes; i++) {
    const a = pts[i], b = pts[(i + 1) % lobes], mid = a[2] + (TAU / lobes) * .5, bu = R * rr(1.12, 1.26);
    d += ' C ' + P(cx + Math.cos(mid - .22) * bu, cy + Math.sin(mid - .22) * bu * .92) +
         ' ' + P(cx + Math.cos(mid + .22) * bu, cy + Math.sin(mid + .22) * bu * .92) + ' ' + P(b[0], b[1]);
  }
  return d + ' Z';
}
function bloomHeart(cx, cy, R, rot) {
  let d = '';
  for (let k = 0; k < 4; k++) {
    const r = R * (.70 - k * .145);
    const ox = cx + Math.cos(rot + k * 1.9) * R * .035 * k, oy = cy + Math.sin(rot + k * 1.9) * R * .03 * k;
    const a0 = rot + k * 1.55 + .4, a1 = a0 + 3.5, am = (a0 + a1) / 2;
    d += ' M ' + P(ox + Math.cos(a0) * r, oy + Math.sin(a0) * r * .9) + ' Q ' + P(ox + Math.cos(am) * r * 1.22, oy + Math.sin(am) * r * 1.08) + ' ' + P(ox + Math.cos(a1) * r, oy + Math.sin(a1) * r * .9);
  }
  for (let k = 0; k < 3; k++) {
    const a0 = rot + k * (TAU / 3) + .25, a1 = a0 + 1.5, am = (a0 + a1) / 2, r = R * .9;
    d += ' M ' + P(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r * .92) + ' Q ' + P(cx + Math.cos(am) * R * .52, cy + Math.sin(am) * R * .48) + ' ' + P(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r * .92);
  }
  return d.trim();
}
function sepals(cx, cy, R, rot) {
  let d = '';
  for (let i = 0; i < 3; i++) {
    const a = rot + Math.PI * .5 + (i - 1) * .55;
    d += ' M ' + P(cx + Math.cos(a) * R * .8, cy + Math.sin(a) * R * .78) + ' Q ' + P(cx + Math.cos(a + .3) * R * 1.2, cy + Math.sin(a + .3) * R * 1.15) + ' ' + P(cx + Math.cos(a) * R * 1.5, cy + Math.sin(a) * R * 1.45);
  }
  return d.trim();
}
function leafPaths(x, y, len, ang, flip) {
  const dx = Math.cos(ang), dy = Math.sin(ang), px = -dy, py = dx, w = len * .34 * (flip ? -1 : 1);
  const tx = x + dx * len, ty = y + dy * len;
  const outline = 'M ' + P(x, y) + ' C ' + P(x + dx * len * .22 + px * w, y + dy * len * .22 + py * w) + ' ' + P(x + dx * len * .72 + px * w * .85, y + dy * len * .72 + py * w * .85) + ' ' + P(tx, ty) +
    ' C ' + P(x + dx * len * .72 - px * w * .75, y + dy * len * .72 - py * w * .75) + ' ' + P(x + dx * len * .22 - px * w * .9, y + dy * len * .22 - py * w * .9) + ' ' + P(x, y) + ' Z';
  let inner = 'M ' + P(x, y) + ' Q ' + P(x + dx * len * .55 + px * w * .12, y + dy * len * .55 + py * w * .12) + ' ' + P(tx, ty);
  for (let i = 1; i <= 2; i++) {
    const t = i / 3.2, bx = x + dx * len * t, by = y + dy * len * t, k = .62 - t * .3;
    inner += ' M ' + P(bx, by) + ' L ' + P(bx + dx * len * .17 + px * w * k, by + dy * len * .17 + py * w * k) + ' M ' + P(bx, by) + ' L ' + P(bx + dx * len * .17 - px * w * k, by + dy * len * .17 - py * w * k);
  }
  return { outline, inner };
}
function bouquetStrokes() {
  _s = 20250915;
  const out = [];
  BLOOMS.forEach((b, i) => {
    const sway = (b.x - KNOT.x) * .55;
    out.push({ kind: 'green', w: b.big ? 3.4 : 2.8,
      d: 'M ' + P(KNOT.x + (i - 2.5) * 3, KNOT.y + 30) + ' C ' + P(KNOT.x + sway * .25, KNOT.y - 150) + ' ' + P(b.x - sway * .22, b.y + 230) + ' ' + P(b.x, b.y + b.r * 1.35) });
  });
  LEAVES.forEach(L => {
    const sx = lerp(KNOT.x + 4, 312, 1 - L.t) + Math.sin(L.t * 9) * 16;
    const sy = lerp(KNOT.y + 10, 300, L.t);
    const lf = leafPaths(sx, sy, L.len, L.ang, L.f);
    out.push({ kind: 'green', w: 2.6, d: lf.outline, fill: 'leaf' });
    out.push({ kind: 'green', w: 1.4, d: lf.inner, faint: true });
  });
  BLOOMS.forEach(b => {
    out.push({ kind: 'green', w: 2.2, d: sepals(b.x, b.y, b.r, b.rot) });
    out.push({ kind: 'red', w: b.big ? 3.2 : 2.6, d: bloomOutline(b.x, b.y, b.r, b.rot, b.lobes), fill: 'petal' });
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
  const out = [{ kind: 'red', w: 3.4, d: mk(11.5), fill: 'petal' },
               { kind: 'red', w: 1.8, d: mk(9.4), faint: true }];
  let ticks = '';
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + .3, r0 = 200 + rr(0, 26), r1 = r0 + rr(14, 30);
    ticks += ' M ' + P(CX + Math.cos(a) * r0, CY + Math.sin(a) * r0 * .9) + ' L ' + P(CX + Math.cos(a) * r1, CY + Math.sin(a) * r1 * .9);
  }
  out.push({ kind: 'red', w: 1.6, d: ticks.trim(), faint: true });
  return out;
}

/* ---- scene 3: infinity ---- */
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
    rays += ' M ' + P(CX + Math.cos(a) * r0, CY + Math.sin(a) * r0) + ' L ' + P(CX + Math.cos(a) * r1, CY + Math.sin(a) * r1);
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
    { kind: 'red', w: 3.0, d: 'M 128 400 C 120 350 128 290 150 262 C 164 243 180 252 172 276 C 162 306 140 340 128 362' },
    { kind: 'red', w: 3.0, d: 'M 132 350 C 168 342 198 322 220 296 C 230 285 242 290 235 304' },
    { kind: 'red', w: 3.0, d: 'M 148 348 C 168 362 184 378 204 394 C 212 401 224 400 230 391' },
    { kind: 'red', w: 3.0, d: 'M 258 330 C 262 358 266 382 272 394 C 276 403 286 403 294 391' },
    { kind: 'red', w: 2.6, d: 'M 256 298 C 261 294 267 298 264 304 C 261 310 253 307 256 298 Z' },
    { kind: 'red', w: 3.0, d: 'M 318 268 C 322 324 327 370 333 390 C 337 402 349 404 359 391' },
    { kind: 'red', w: 2.4, d: 'M 298 326 C 318 320 340 318 360 320' },
    { kind: 'red', w: 3.0, d: 'M 414 338 C 404 327 386 330 384 344 C 382 362 408 366 410 384 C 412 400 392 404 382 391' },
    { kind: 'red', w: 3.0, d: 'M 470 346 C 452 334 434 352 438 374 C 442 395 466 400 475 382 C 483 366 478 350 464 342' },
    { kind: 'red', w: 2.6, d: 'M 474 352 C 490 347 504 341 514 331' },
    { kind: 'red', w: 2.0, d: 'M 118 428 C 190 452 340 452 462 422 C 486 416 502 422 496 434', faint: true }
  ];
}

/* ------------------------------------------------------------------
   A drawing that draws itself, one stroke after another.
------------------------------------------------------------------ */
function Drawing(specs, dur) {
  this.strokes = specs.map(mkStroke);
  sequence(this.strokes);
  this.bb = boundsOf(this.strokes, GLOW_PAD);
  this.dur = dur;
  this.animating = false;
  this.started = false;
  this.tip = null;
  this.L = null;
}
Drawing.prototype.mount = function (cv, bias) {
  this.cv = cv; this.ctx = cv.getContext('2d');
  this.v = fitView(cv, this.bb, bias);
};
Drawing.prototype._layers = function () {
  const v = this.v, mk = () => {
    const cv = document.createElement('canvas');
    cv.width = v.pw; cv.height = v.ph;
    const c = cv.getContext('2d');
    useView(c, v);
    return { cv, c };
  };
  this.L = { fill: mk(), glow: mk(), core: mk() };
};
Drawing.prototype._drop = function () {
  if (!this.L) return;
  ['fill', 'glow', 'core'].forEach(k => { this.L[k].cv.width = this.L[k].cv.height = 0; });
  this.L = null;
};
Drawing.prototype._commit = function (s) {
  trace(this.L.glow.c, s, 1); paintGlow(this.L.glow.c, s, 1);
  trace(this.L.core.c, s, 1); paintCore(this.L.core.c, s, 1);
};
Drawing.prototype._grow = function (b) {
  if (!b) return;
  const o = this._box;
  if (!o) this._box = b;
  else { if (b[0] < o[0]) o[0] = b[0]; if (b[1] < o[1]) o[1] = b[1]; if (b[2] > o[2]) o[2] = b[2]; if (b[3] > o[3]) o[3] = b[3]; }
};
/* put the layers and the lines in progress back together inside one rectangle (device pixels) */
Drawing.prototype._paint = function (live, fading, x, y, w, h) {
  const c = this.ctx, v = this.v, L = this.L;
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  c.clearRect(x, y, w, h);
  c.drawImage(L.fill.cv, x, y, w, h, x, y, w, h);
  useView(c, v);
  for (let i = 0; i < fading.length; i++) paintFill(c, fading[i], fading[i].fa);
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
  c.drawImage(L.glow.cv, x, y, w, h, x, y, w, h);
  useView(c, v);
  for (let i = 0; i < live.length; i++) { live[i].tipNow = trace(c, live[i], live[i].local); paintGlow(c, live[i], 1); }
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
  c.drawImage(L.core.cv, x, y, w, h, x, y, w, h);
  useView(c, v);
  for (let i = 0; i < live.length; i++) { trace(c, live[i], live[i].local); paintCore(c, live[i], 1); }
  c.restore();
};
Drawing.prototype.begin = function () {
  this.started = true;
  if (REDUCED) { this.animating = false; this.paintAll(); return; }
  this.play = 0; this.tip = null; this.animating = true; this.full = false; this._box = null;
  this.strokes.forEach(s => { s.done = false; s.fa = 0; s.fdone = !s.fill; s.local = 0; s.tipNow = null; });
  this._layers();
  wipe(this.ctx, this.v);
};
Drawing.prototype.step = function (dt) {
  if (!this.animating) return false;
  const c = this.ctx, v = this.v, L = this.L;
  this.play = Math.min(1, this.play + dt / this.dur);
  const t = sine(this.play);
  const live = [], fading = [];
  let pending = this.play < 1;
  this.tip = null;
  this._box = null;
  for (let i = 0; i < this.strokes.length; i++) {
    const s = this.strokes[i];
    const local = clamp((t - s.start) / s.span, 0, 1);
    if (local >= 1) {
      if (!s.done) { s.done = true; this._commit(s); this._grow(spanBounds(s, s.local || 0, 1)); }
      if (!s.fdone) {
        s.fa = Math.min(1, s.fa + dt / .55);
        this._grow([s.fb.x, s.fb.y, s.fb.x + s.fb.w, s.fb.y + s.fb.h]);
        if (s.fa >= 1) { s.fdone = true; paintFill(L.fill.c, s, 1); }
        else { fading.push(s); pending = true; }
      }
    } else if (local > 0) {
      this._grow(spanBounds(s, s.local || 0, local));
      s.local = local; live.push(s);
    }
  }
  /* repaint only the patch that changed: the stretch the pen just covered,
     and any petal that is still fading in */
  const box = this.full ? null : this._box;
  if (box) {
    const s = v.k * v.dpr;
    let x = Math.floor(box[0] * s + v.tx * v.dpr) - 2, y = Math.floor(box[1] * s + v.ty * v.dpr) - 2;
    let x1 = Math.ceil(box[2] * s + v.tx * v.dpr) + 2, y1 = Math.ceil(box[3] * s + v.ty * v.dpr) + 2;
    x = Math.max(0, x); y = Math.max(0, y); x1 = Math.min(v.pw, x1); y1 = Math.min(v.ph, y1);
    if (x1 > x && y1 > y) this._paint(live, fading, x, y, x1 - x, y1 - y);
  } else if (this.full) {
    this._paint(live, fading, 0, 0, v.pw, v.ph);
    this.full = false;
  }
  for (let i = 0; i < live.length; i++) {
    const tip = live[i].tipNow;
    if (tip) this.tip = tip;
  }
  if (!pending) { this.animating = false; this.tip = null; this._drop(); }
  return this.animating;
};
Drawing.prototype.paintAll = function () {
  const c = this.ctx, v = this.v;
  wipe(c, v); useView(c, v);
  this.strokes.forEach(s => { if (s.fill) paintFill(c, s, 1); });
  this.strokes.forEach(s => { trace(c, s, 1); paintGlow(c, s, 1); });
  this.strokes.forEach(s => { trace(c, s, 1); paintCore(c, s, 1); });
};
/* after the canvas has been re-measured */
Drawing.prototype.refresh = function () {
  if (!this.started) return;
  if (!this.animating) { this.paintAll(); return; }
  this._drop(); this._layers(); this.full = true;
  this.strokes.forEach(s => {
    if (s.done) this._commit(s);
    if (s.done && s.fill && s.fdone) paintFill(this.L.fill.c, s, 1);
  });
};
Drawing.prototype.free = function () {
  this.animating = false; this.started = false; this.tip = null;
  this._drop();
  if (this.cv) this.cv.width = this.cv.height = 0;
};
Drawing.prototype.sample = function (n) { return samplePoints(this.strokes, n); };
Drawing.prototype.centre = function () { return [this.bb.x + this.bb.w / 2, this.bb.y + this.bb.h / 2]; };

/* ------------------------------------------------------------------
   T + K: drawn apart, then they travel in and lock into one monogram.
   When they meet, K's stem lands exactly on T's and the two become one.
------------------------------------------------------------------ */
const MONO = { x: 310, top: 236, bot: 446, arm: 352, cy: 341, r: 168 };
function Monogram() {
  const m = MONO;
  this.T = [
    { kind: 'red', w: 4.2, d: 'M ' + P(m.x, m.top) + ' L ' + P(m.x, m.bot) },
    { kind: 'red', w: 4.2, d: 'M ' + P(m.x - 78, m.top) + ' L ' + P(m.x + 78, m.top) }
  ].map(mkStroke);
  this.K = [
    { kind: 'gold', w: 4.2, d: 'M ' + P(m.x, m.top + 34) + ' L ' + P(m.x, m.bot) },
    { kind: 'gold', w: 4.2, d: 'M ' + P(m.x, m.arm) + ' L ' + P(m.x + 86, m.top + 22) },
    { kind: 'gold', w: 4.2, d: 'M ' + P(m.x, m.arm) + ' L ' + P(m.x + 92, m.bot) }
  ].map(mkStroke);
  const ring = [];
  for (let i = 0; i <= 96; i++) {
    const a = -Math.PI / 2 + (i / 96) * TAU;
    ring.push(m.x + Math.cos(a) * m.r, m.cy + Math.sin(a) * m.r);
  }
  this.R = mkStroke({ kind: 'cream', w: 1.8, subs: [mkSub(ring, true)] });
  this.letters = this.T.concat(this.K);
  sequence(this.letters);
  this.bb = { x: m.x - m.r - GLOW_PAD, y: m.cy - m.r - GLOW_PAD, w: (m.r + GLOW_PAD) * 2, h: (m.r + GLOW_PAD) * 2 };
  this.animating = false; this.started = false; this.tip = null; this.time = 9;
  this.onClap = null;
}
Monogram.prototype.mount = function (cv, bias) {
  this.cv = cv; this.ctx = cv.getContext('2d');
  this.v = fitView(cv, this.bb, bias);
  /* how far apart the letters start: as far as the screen allows */
  this.away = clamp(this.v.cw / (2 * this.v.k) - 100, 60, 185);
};
Monogram.prototype.begin = function () {
  this.started = true; this.clapped = false;
  if (REDUCED) { this.time = 9; this.animating = false; this.render(); return; }
  this.time = 0; this.animating = true;
  wipe(this.ctx, this.v);
};
Monogram.prototype.step = function (dt) {
  if (!this.animating) return false;
  this.time += dt;
  this.render();
  if (this.time > 2.2 && !this.clapped) { this.clapped = true; if (this.onClap) this.onClap(); }
  if (this.time >= 3.0) { this.animating = false; this.tip = null; }
  return this.animating;
};
Monogram.prototype.render = function () {
  const c = this.ctx, v = this.v, m = MONO, t = this.time;
  const drawT = sine(t / 1.15);
  const e = inOut(clamp((t - 1.0) / 1.25, 0, 1));
  const away = (1 - e) * this.away, rot = (1 - e) * 7 * Math.PI / 180;
  const ringT = easeOut((t - 1.95) / .95);
  const groups = [[this.T, -away, -rot], [this.K, away, rot]];
  this.tip = null;
  wipe(c, v);
  for (let pass = 0; pass < 2; pass++) {
    groups.forEach(g => {
      useView(c, v);
      c.translate(g[1] + m.x, m.cy); c.rotate(g[2]); c.translate(-m.x, -m.cy);
      g[0].forEach(s => {
        const local = clamp((drawT - s.start) / s.span, 0, 1);
        if (local <= 0) return;
        const tip = trace(c, s, local);
        if (pass === 0) paintGlow(c, s, 1); else paintCore(c, s, 1);
        if (tip && pass === 0) {
          const dx = tip[0] - m.x, dy = tip[1] - m.cy, cs = Math.cos(g[2]), sn = Math.sin(g[2]);
          this.tip = [m.x + g[1] + dx * cs - dy * sn, m.cy + dx * sn + dy * cs];
        }
      });
    });
    if (ringT > 0) {
      useView(c, v);
      const tip = trace(c, this.R, ringT);
      if (pass === 0) paintGlow(c, this.R, 1); else paintCore(c, this.R, 1);
      if (tip && pass === 0) this.tip = tip;
    }
  }
};
Monogram.prototype.paintAll = function () { this.time = 9; this.render(); };
Monogram.prototype.refresh = function () { if (this.started) this.render(); };
Monogram.prototype.free = function () {
  this.animating = false; this.started = false; this.tip = null;
  if (this.cv) this.cv.width = this.cv.height = 0;
};
Monogram.prototype.sample = function (n) { return samplePoints(this.letters.concat([this.R]), n); };
Monogram.prototype.centre = function () { return [MONO.x, MONO.cy]; };

/* ------------------------------------------------------------------
   The last scene: her book.
   Kitso means knowledge. Tshedza means light. The pages start empty and
   dark; every line of his reply is written into them, and with every
   line the book gives off more light — until the last one signs it.
------------------------------------------------------------------ */
function Book(n) {
  const SP = 310, GT = 420, GB = 560, EX = 205;
  const bez = (a, b, c, d, t) => { const m = 1 - t; return m * m * m * a + 3 * m * m * t * b + 3 * m * t * t * c + t * t * t * d; };
  const top = (s, u) => [SP + s * bez(0, 60, 150, EX, u), bez(GT, GT - 40, GT - 62, GT - 46, u)];
  const bot = (s, u) => [SP + s * bez(0, 60, 150, EX, u), bez(GB, GB - 38, GB - 58, GB - 42, u)];
  const at = (s, u, f) => { const a = top(s, u), b = bot(s, u); return [lerp(a[0], b[0], f), lerp(a[1], b[1], f)]; };
  const curve = (fn, u0, u1, steps) => {
    const pts = [];
    for (let i = 0; i <= steps; i++) { const p = fn(lerp(u0, u1, i / steps)); pts.push(p[0], p[1]); }
    return pts;
  };
  const page = s => curve(u => top(s, u), 0, 1, 44).concat(curve(u => bot(s, u), 1, 0, 44));
  const under = (s, off, grow) => curve(u => { const b = bot(s, u); return [b[0] + s * grow * u, b[1] + off]; }, 0, 1, 36);
  const cover = s => under(s, 23, 15).concat([SP + s * (EX + 15), GT - 40]);

  _s = 19960412;
  this.n = n;
  this.O = [SP, GT - 8];
  this.pages = [mkSub(page(-1), true), mkSub(page(1), true)];
  this.pageX = [SP - EX, SP + EX, SP];
  this.outline = [
    { kind: 'gold', w: 2.6, subs: [mkSub([SP, GT, SP, GB + 20])] },
    { kind: 'gold', w: 3.0, subs: [this.pages[0]] },
    { kind: 'gold', w: 3.0, subs: [this.pages[1]] },
    { kind: 'gold', w: 1.4, faint: true, subs: [mkSub(under(-1, 7, 3)), mkSub(under(-1, 14, 6))] },
    { kind: 'gold', w: 1.4, faint: true, subs: [mkSub(under(1, 7, 3)), mkSub(under(1, 14, 6))] },
    { kind: 'gold', w: 2.6, subs: [mkSub(cover(-1))] },
    { kind: 'gold', w: 2.6, subs: [mkSub(cover(1))] },
    { kind: 'red', w: 2.0, fill: 'petal',
      d: 'M ' + P(SP - 7, GB + 22) + ' C ' + P(SP - 9, GB + 38) + ' ' + P(SP - 4, GB + 52) + ' ' + P(SP - 7, GB + 68) +
         ' L ' + P(SP + 1, GB + 60) + ' L ' + P(SP + 8, GB + 70) +
         ' C ' + P(SP + 10, GB + 52) + ' ' + P(SP + 5, GB + 38) + ' ' + P(SP + 7, GB + 22) + ' Z' }
  ].map(mkStroke);
  sequence(this.outline);

  /* one written line: a few words of handwriting that follow the curve of the page */
  const scribble = (s, f, uA, uB) => {
    const subs = [];
    let q = 0;
    while (q < .96) {
      const q1 = Math.min(1, q + rr(.14, .3));
      if (q1 - q < .07) break;
      const steps = Math.max(8, Math.round((q1 - q) * 112));
      const amp = rr(1.9, 2.8), wave = rr(1.0, 1.25), c0 = rr(0, TAU);
      let ph = rr(0, TAU);
      const pts = [];
      for (let k = 0; k <= steps; k++) {
        const e = k / steps, p = at(s, lerp(uA, uB, lerp(q, q1, e)), f);
        const env = Math.pow(Math.sin(Math.PI * e), .55);
        ph += wave;
        const asc = Math.pow(Math.max(0, Math.sin(ph * .31 + c0)), 4) * amp * 1.5;
        pts.push(p[0], p[1] + (Math.sin(ph) * amp - asc) * env);
      }
      subs.push(mkSub(pts));
      q = q1 + rr(.04, .065);
    }
    return subs;
  };
  const signature = (s, f) => {
    const pts = [];
    let ph = 0;
    for (let k = 0; k <= 96; k++) {
      const e = k / 96, p = at(s, lerp(.38, .84, e), f);
      const env = Math.pow(Math.sin(Math.PI * e), .5) * (k < 16 ? 1.9 : 1);
      ph += .6;
      pts.push(p[0] + Math.sin(ph) * 3.4 * env, p[1] + 2 - (1 - Math.cos(ph)) * 2.9 * env);
    }
    const swoosh = curve(u => { const p = at(s, u, f + .115); return [p[0], p[1] + Math.sin((u - .34) * 8.5) * 1.6]; }, .34, .9, 28);
    return [mkSub(pts), mkSub(swoosh)];
  };

  const rows = n / 2;
  this.lines = [];
  for (let i = 0; i < n; i++) {
    const s = i < rows ? -1 : 1, f = ((i % rows) + 1) / (rows + 1);
    /* writing always runs left to right on the screen */
    const uA = s < 0 ? .86 : .15, uB = s < 0 ? .15 : .86;
    const last = i === n - 1;
    this.lines.push({
      ghost: mkStroke({ kind: 'cream', w: 1.1, subs: [mkSub(curve(u => at(s, u, f), uA, uB, 30))] }),
      ink: mkStroke({ kind: i >= n - 2 ? 'gold' : 'cream', w: last ? 2.1 : 1.8, subs: last ? signature(s, f) : scribble(s, f, uA, uB) }),
      p: 0, a: 1
    });
  }

  /* the light that rises from the gutter */
  this.rays = [];
  for (let i = 0; i < 13; i++) {
    const a = -Math.PI / 2 + (i - 6) * .19;
    this.rays.push({ dx: Math.cos(a), dy: Math.sin(a) * .9, r0: 16, len: (i % 2 ? 96 : 150) + (6 - Math.abs(i - 6)) * 9 });
  }
  this.bb = { x: SP - EX - 28, y: this.O[1] - 222, w: (EX + 28) * 2, h: 222 + (GB + 78 - this.O[1]) };
  this.page = 0; this.light = 0; this.lightTo = 0; this.drawP = 1; this.ghost = 1; this.bloom = -1;
  this.animating = false; this.started = false; this.tip = null;
  this.onSigned = null;
}
Book.prototype.mount = function (cv, bias) {
  this.cv = cv; this.ctx = cv.getContext('2d');
  this.v = fitView(cv, this.bb, bias);
};
Book.prototype.target = function (p) { return .05 + .95 * (p / (this.n - 1)); };
Book.prototype.begin = function () {
  this.started = true;
  this.lightTo = this.target(this.page);
  this.lines.forEach((l, i) => { l.p = i < this.page ? 1 : 0; l.a = 1; });
  this.bloom = -1;
  if (REDUCED) { this._snap(); return; }
  this.drawP = 0; this.ghost = 0; this.light = 0; this.animating = true;
  wipe(this.ctx, this.v);
};
Book.prototype.setPage = function (p) {
  this.page = p;
  this.lightTo = this.target(p);
  if (!this.started) return;
  if (REDUCED) { this._snap(); return; }
  this.animating = true;
};
Book.prototype._snap = function () {
  this.drawP = 1; this.ghost = 1; this.light = this.lightTo;
  this.lines.forEach((l, i) => { l.p = i <= this.page ? 1 : 0; l.a = 1; });
  this.animating = false; this.tip = null;
  this.render();
};
Book.prototype.step = function (dt) {
  if (!this.animating) return false;
  let busy = false;
  this.tip = null;
  if (this.drawP < 1) { this.drawP = Math.min(1, this.drawP + dt / 1.5); busy = true; }
  if (this.drawP > .7 && this.ghost < 1) { this.ghost = Math.min(1, this.ghost + dt / .7); busy = true; }
  const dl = this.lightTo - this.light;
  if (Math.abs(dl) > .003) { this.light += dl * Math.min(1, dt * 2.6); busy = true; } else this.light = this.lightTo;
  for (let i = 0; i < this.n; i++) {
    const l = this.lines[i], want = i <= this.page;
    if (want) {
      if (l.a < 1) { l.a = Math.min(1, l.a + dt / .25); busy = true; }
      if (l.p < 1 && this.drawP >= 1) {
        l.p = Math.min(1, l.p + dt / (i === this.n - 1 ? 1.5 : .8));
        busy = true;
        if (l.p >= 1 && i === this.n - 1 && this.bloom < 0) { this.bloom = 0; if (this.onSigned) this.onSigned(); }
      } else if (l.p < 1) busy = true;
    } else if (l.p > 0) {
      l.a -= dt / .28;
      if (l.a <= 0) { l.p = 0; l.a = 1; }
      busy = true;
    }
  }
  if (this.bloom >= 0 && this.bloom < 1) { this.bloom = Math.min(1, this.bloom + dt / 2.2); busy = true; }
  this.render();
  this.animating = busy;
  if (!busy) this.tip = null;
  return busy;
};
Book.prototype.render = function () {
  const c = this.ctx, v = this.v, L = this.light, O = this.O;
  const fl = this.bloom >= 0 && this.bloom < 1 ? Math.sin(Math.PI * this.bloom) : 0;
  const drawT = sine(this.drawP);
  wipe(c, v); useView(c, v);

  /* the pool of light over the gutter */
  const pa = Math.pow(L, .85) * .34 + fl * .2;
  if (pa > .004) {
    const R = 120 + 90 * L + fl * 30;
    const g = c.createRadialGradient(O[0], O[1], 0, O[0], O[1], R);
    g.addColorStop(0, 'rgba(255,240,208,' + Math.min(.9, pa * 2.1).toFixed(3) + ')');
    g.addColorStop(.16, 'rgba(255,226,170,' + pa.toFixed(3) + ')');
    g.addColorStop(.5, 'rgba(240,170,90,' + (pa * .34).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(240,170,90,0)');
    c.fillStyle = g; c.globalAlpha = 1;
    c.fillRect(O[0] - R, O[1] - R, R * 2, R * 2);
  }
  /* rays: bright at the book, fading to nothing at the tip */
  const reach = easeOut(L * 1.2 - .06) * (1 + fl * .1);
  if (reach > .01) {
    const a = .45 + .55 * L;
    for (let i = 0; i < this.rays.length; i++) {
      const r = this.rays[i], len = r.len * reach;
      const x0 = O[0] + r.dx * r.r0, y0 = O[1] + r.dy * r.r0, x1 = O[0] + r.dx * (r.r0 + len), y1 = O[1] + r.dy * (r.r0 + len);
      const g = c.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, 'rgba(255,244,216,' + (a * .95).toFixed(3) + ')');
      g.addColorStop(.6, 'rgba(255,226,172,' + (a * .5).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255,216,150,0)');
      c.strokeStyle = g;
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1);
      c.globalAlpha = .09; c.lineWidth = 10; c.stroke();
      c.globalAlpha = 1; c.lineWidth = 2.4; c.stroke();
    }
  }
  /* the pages themselves take the light */
  const fa = (.03 + .2 * L + fl * .08) * drawT;
  for (let k = 0; k < 2; k++) {
    const s = this.pages[k], p = s.pts;
    const g = c.createLinearGradient(this.pageX[2], 0, this.pageX[k], 0);
    g.addColorStop(0, 'rgba(255,238,206,' + fa.toFixed(3) + ')');
    g.addColorStop(1, 'rgba(255,238,206,' + (fa * .3).toFixed(3) + ')');
    c.beginPath(); c.moveTo(p[0], p[1]);
    for (let j = 1; j < s.n; j++) c.lineTo(p[2 * j], p[2 * j + 1]);
    c.closePath();
    c.fillStyle = g; c.globalAlpha = 1; c.fill();
  }
  /* the book */
  const gl = .42 + .58 * L, co = .55 + .45 * L;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < this.outline.length; i++) {
      const s = this.outline[i], local = clamp((drawT - s.start) / s.span, 0, 1);
      if (local <= 0) continue;
      if (pass === 0 && s.fill && local >= 1) paintFill(c, s, clamp((drawT - s.end) * 8 + (this.drawP >= 1 ? 1 : 0), 0, 1) * co);
      const tip = trace(c, s, local);
      if (pass === 0) paintGlow(c, s, gl); else paintCore(c, s, co);
      if (tip && pass === 0) this.tip = tip;
    }
  }
  /* empty lines waiting, and the ones he has written */
  for (let i = 0; i < this.n; i++) {
    const l = this.lines[i], ga = this.ghost * .2 * (1 - l.p * l.a);
    if (ga > .004) { trace(c, l.ghost, 1); c.strokeStyle = l.ghost.pal.core; c.lineWidth = l.ghost.w; c.globalAlpha = ga; c.stroke(); }
  }
  for (let i = 0; i < this.n; i++) {
    const l = this.lines[i];
    if (l.p <= 0) continue;
    const tip = trace(c, l.ink, l.p);
    paintGlow(c, l.ink, l.a * .85);
    paintCore(c, l.ink, l.a);
    if (tip) this.tip = tip;
  }
};
Book.prototype.paintAll = function () { this._snap(); };
Book.prototype.refresh = function () { if (this.started) this.render(); };
Book.prototype.free = function () {
  this.animating = false; this.started = false; this.tip = null;
  if (this.cv) this.cv.width = this.cv.height = 0;
};
Book.prototype.sample = function (n) { return samplePoints(this.outline, n); };
Book.prototype.centre = function () { return [this.O[0], this.O[1] - 20]; };

/* ============================== stage ============================== */
const app = document.getElementById('app');
const glows = document.getElementById('glows');
const glowLight = document.getElementById('glowLight');
const rail = document.getElementById('rail');
const cue = document.getElementById('cue');
const cueLabel = document.getElementById('cueLabel');
const reply = document.getElementById('reply');
const ticks = document.getElementById('ticks');
const hint = document.getElementById('hint');
const again = document.getElementById('again');

const ART = {
  bouquet: () => new Drawing(bouquetStrokes(), 3.4),
  heart: () => new Drawing(heartStrokes(), 2.3),
  infinity: () => new Drawing(infinityStrokes(), 2.5),
  star: () => new Drawing(starStrokes(), 2.4),
  name: () => new Drawing(nameStrokes(), 2.9),
  mono: () => new Monogram(),
  book: () => new Book(reply.children.length)
};
const scenes = [].slice.call(document.querySelectorAll('.scene')).map((el, i) => ({
  el, i, kind: el.dataset.art, tone: el.dataset.tone,
  drag: el.querySelector('.drag'), art: el.querySelector('.art'),
  cv: el.querySelector('canvas'), words: el.querySelector('.words'),
  d: ART[el.dataset.art](), ox: 0, oy: 0
}));
const N = scenes.length, LAST = N - 1;
const book = scenes[LAST].d;
const lines = [].slice.call(reply.children);
const PAGES = lines.length;

let W = 0, H = 0, LAND = false;
let cur = -1, page = 0, busy = false, lineLock = 0, started = false;

/* ---- words: stagger order, and no single word left alone on a line ---- */
function bindTail(el) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
  let node, lastNode = null;
  while ((node = walker.nextNode())) if (/\S/.test(node.nodeValue)) lastNode = node;
  /* only ever the space before the very last word; never a space next to a tag */
  if (lastNode) lastNode.nodeValue = lastNode.nodeValue.replace(/\s+(\S+)(\s*)$/, ' $1$2');
}
scenes.forEach(sc => {
  [].slice.call(sc.words.children).forEach((c, i) => c.style.setProperty('--i', i));
  [].slice.call(sc.words.querySelectorAll('h1,h2,p:not(.eyebrow)')).forEach(bindTail);
});
lines.forEach(li => {
  const words = li.textContent.trim().split(/\s+/);
  if (words.length > 3 && !li.classList.contains('sign')) words.splice(-2, 2, words.slice(-2).join(' '));
  li.textContent = '';
  words.forEach((w, i) => {
    const s = document.createElement('span');
    s.className = 'w'; s.style.setProperty('--i', i); s.textContent = w;
    li.appendChild(s);
    if (i < words.length - 1) li.appendChild(document.createTextNode(' '));
  });
});
lines.forEach(() => ticks.appendChild(document.createElement('i')));
scenes.forEach((sc, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.setAttribute('aria-label', 'Scene ' + (i + 1) + ' of ' + N);
  b.addEventListener('click', () => { if (i !== cur) go(i, i > cur ? 1 : -1); });
  rail.appendChild(b);
});

/* ---- backdrop: grain and motes, made once ---- */
(function () {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'), img = g.createImageData(128, 128), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const w = Math.random() > .5;
    d[i] = d[i + 1] = d[i + 2] = w ? 255 : 0;
    d[i + 3] = Math.round((w ? 6 : 12) * Math.random());
  }
  g.putImageData(img, 0, 0);
  document.getElementById('grain').style.backgroundImage = 'url(' + c.toDataURL() + ')';
  if (REDUCED) return;
  const motes = document.getElementById('motes');
  for (let i = 0; i < 12; i++) {
    const m = document.createElement('i'), d2 = fr(11, 19);
    m.style.cssText = '--x:' + fr(4, 96).toFixed(1) + '%;--y:' + fr(38, 100).toFixed(1) + '%;--s:' + fr(3, 7).toFixed(1) +
      'px;--d:' + d2.toFixed(1) + 's;--w:-' + fr(0, d2).toFixed(1) + 's;--o:' + fr(.25, .6).toFixed(2) + ';--dx:' + fr(-30, 30).toFixed(0) + 'px';
    motes.appendChild(m);
  }
})();

/* ============================= sparks ============================== */
const sp = document.getElementById('sparks');
const sx = sp.getContext('2d');
const parts = [], hearts = [];
let sparkDpr = 1, sparksDirty = false, emitAcc = 0;

function sprite(h, s, l) {
  const c = document.createElement('canvas');
  c.width = c.height = 48;
  const g = c.getContext('2d'), grd = g.createRadialGradient(24, 24, 0, 24, 24, 24);
  grd.addColorStop(0, 'hsla(' + h + ',' + s + '%,' + l + '%,1)');
  grd.addColorStop(.3, 'hsla(' + h + ',' + s + '%,' + l + '%,.5)');
  grd.addColorStop(1, 'hsla(' + h + ',' + s + '%,' + l + '%,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 48, 48);
  return c;
}
const SPR = [sprite(345, 100, 70), sprite(40, 100, 78), sprite(0, 0, 100)];
const heartSpr = (function () {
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
function sizeSparks() {
  sparkDpr = Math.min(window.devicePixelRatio || 1, Q().sparkDpr);
  sp.width = Math.round(W * sparkDpr); sp.height = Math.round(H * sparkDpr);
}
/* tone: 0 rose, 1 gold, 2 white, -1 mixed */
function spark(x, y, vx, vy, size, life, tone) {
  if (REDUCED || parts.length >= Q().parts) return;
  const t = tone >= 0 ? tone : (Math.random() < .22 ? 1 : (Math.random() < .14 ? 2 : 0));
  parts.push({ x, y, vx, vy, life, max: life, size, spr: SPR[t] });
}
function burst(x, y, n, spread, tone) {
  for (let i = 0; i < n; i++) spark(x, y, fr(-spread, spread), fr(-spread * 1.1, spread * .45), fr(7, 20), fr(.6, 1.5), tone);
}
function heart(x, y) {
  if (REDUCED || hearts.length >= 24) return;
  const life = fr(2.4, 4.2);
  hearts.push({ x, y, vy: fr(-34, -70), life, max: life, size: fr(11, 22), sway: fr(0, TAU) });
}
function stepSparks(dt) {
  if (!parts.length && !hearts.length) {
    if (sparksDirty) { sx.setTransform(1, 0, 0, 1, 0, 0); sx.clearRect(0, 0, sp.width, sp.height); sparksDirty = false; }
    return false;
  }
  sx.setTransform(sparkDpr, 0, 0, sparkDpr, 0, 0);
  sx.clearRect(0, 0, W, H);
  sx.globalCompositeOperation = 'lighter';
  for (let i = parts.length - 1; i >= 0; i--) {
    const q = parts[i];
    q.life -= dt;
    if (q.life <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
    q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 26 * dt;
    const a = q.life / q.max, s = q.size * (.4 + a * .6);
    sx.globalAlpha = a;
    sx.drawImage(q.spr, q.x - s / 2, q.y - s / 2, s, s);
  }
  sx.globalCompositeOperation = 'source-over';
  for (let i = hearts.length - 1; i >= 0; i--) {
    const h = hearts[i];
    h.life -= dt;
    if (h.life <= 0) { hearts[i] = hearts[hearts.length - 1]; hearts.pop(); continue; }
    h.y += h.vy * dt; h.sway += dt * 2.2; h.x += Math.sin(h.sway) * 14 * dt;
    const a = h.life / h.max;
    sx.globalAlpha = Math.min(1, a * 2.2) * Math.min(1, (h.max - h.life) * 5) * .7;
    sx.drawImage(heartSpr, h.x - h.size / 2, h.y - h.size / 2, h.size, h.size);
  }
  sx.globalAlpha = 1;
  sparksDirty = true;
  return true;
}

/* ============================= layout ============================== */
function toScreen(sc, p) { const v = sc.d.v; return [sc.ox + p[0] * v.k + v.tx, sc.oy + p[1] * v.k + v.ty]; }

/* make sure the words always fit and the drawing always keeps a fair share */
function fitWords(sc) {
  const floor = LAND ? .6 : .74;
  let fit = 1;
  for (;;) {
    sc.el.style.setProperty('--fit', fit.toFixed(2));
    const ok = LAND ? sc.words.offsetHeight <= sc.art.offsetHeight
                    : sc.art.offsetHeight >= Math.max(150, H * .34);
    if (ok || fit <= floor) break;
    fit -= .04;
  }
}
function mountScene(sc) {
  sc.ox = sc.art.offsetLeft; sc.oy = sc.art.offsetTop;
  sc.d.mount(sc.cv, LAND ? .5 : .58);
}
function placeGlow(sc) {
  const p = toScreen(sc, sc.d.centre());
  glows.style.transform = 'translate3d(' + p[0].toFixed(1) + 'px,' + p[1].toFixed(1) + 'px,0)';
}
function layoutAll() {
  W = app.clientWidth; H = app.clientHeight;
  LAND = matchMedia('(orientation:landscape)').matches;
  sizeSparks();
  scenes.forEach(fitWords);
  if (cur >= 0) {
    const sc = scenes[cur];
    mountScene(sc); sc.d.refresh(); placeGlow(sc);
  }
}
let resizeTimer = 0;
function onResize() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (app.clientWidth !== W || app.clientHeight !== H) { layoutAll(); kick(); }
  }, 120);
}
addEventListener('resize', onResize);
addEventListener('orientationchange', onResize);
if (window.visualViewport) visualViewport.addEventListener('resize', onResize);

/* ============================== loop ===============================
   Runs only while something is moving, then stops completely. */
let raf = 0, lastT = 0, slow = 0, lastDrop = 0, pendingDrag = null;
const prof = { draw: 0, sparks: 0, frames: 0 };
function kick() { if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); } }
function frame(now) {
  raf = 0;
  const dt = Math.min((now - lastT) / 1000, .05), rawDt = now - lastT;
  lastT = now;
  let alive = false;

  if (pendingDrag) {
    const d = pendingDrag;
    pendingDrag = null;
    d.el.style.transform = 'translate3d(' + d.x.toFixed(1) + 'px,' + d.y.toFixed(1) + 'px,0)';
    d.el.style.opacity = d.o.toFixed(3);
  }

  const sc = scenes[cur];
  const p0 = performance.now();
  if (sc && sc.d.animating) {
    const drawing = sc.d.step(dt);
    prof.draw += performance.now() - p0;
    alive = true;
    if (sc.d.tip) {
      const p = toScreen(sc, sc.d.tip), small = sc.kind === 'book' && book.drawP >= 1;
      emitAcc += dt * (small ? 70 : 150);
      while (emitAcc >= 1) {
        emitAcc--;
        if (small) spark(p[0], p[1], fr(-16, 16), fr(-26, 6), fr(4, 10), fr(.4, .9), 1);
        else spark(p[0], p[1], fr(-26, 26), fr(-34, 14), fr(6, 16), fr(.6, 1.3), -1);
      }
    }
    if (!drawing) sc.el.classList.add('is-settled');
    /* frames running long while drawing: give the phone less to do */
    if (rawDt > 28) slow++; else if (slow > 0) slow -= .5;
    if (slow > 14 && tier < 2 && now - lastDrop > 2000) {
      tier++; slow = 0; lastDrop = now;
      sizeSparks(); mountScene(sc); sc.d.refresh();
    }
  }
  const p1 = performance.now();
  if (stepSparks(dt)) alive = true;
  prof.sparks += performance.now() - p1; prof.frames++;
  if (alive || pendingDrag) raf = requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });

/* ============================ navigation =========================== */
const FINE = matchMedia('(hover:hover) and (pointer:fine)').matches;
if (FINE) { cueLabel.textContent = 'scroll'; cue.classList.add('down'); hint.textContent = 'click to read on'; }
let cueTimer = 0;

function chrome() {
  app.dataset.tone = scenes[cur].tone;
  [].forEach.call(rail.children, (b, i) => b.classList.toggle('on', i === cur));
  glowLight.style.opacity = cur === LAST ? (.08 + .92 * page / (PAGES - 1)).toFixed(3) : '0';
  clearTimeout(cueTimer);
  cue.classList.remove('on');
  if (cur < LAST) {
    cue.classList.toggle('quiet', cur > 0);
    cueTimer = setTimeout(() => cue.classList.add('on'), cur === 0 ? 2600 : 3400);
  }
}
function embers(sc, dir) {
  if (REDUCED || !sc.d.v) return;
  const tone = sc.tone === 'gold' || sc.tone === 'book' ? 1 : -1;
  sc.d.sample(70).forEach(p => {
    const s = toScreen(sc, p);
    spark(s[0], s[1], fr(-34, 34), -dir * fr(30, 150), fr(5, 15), fr(.45, 1.1), tone);
  });
}
function enter(i, dir) {
  const sc = scenes[i];
  cur = i;
  sc.el.style.setProperty('--dir', dir);
  sc.el.classList.remove('is-leaving', 'is-settled');
  sc.drag.style.cssText = '';
  sc.el.classList.add('is-active');
  mountScene(sc);
  if (i === LAST) showLine(page, true);
  sc.d.begin();
  if (!sc.d.animating) sc.el.classList.add('is-settled');
  placeGlow(sc);
  chrome();
  kick();
}
function go(to, dir) {
  if (busy || to === cur || to < 0 || to > LAST) return false;
  busy = true;
  const from = scenes[cur];
  from.el.style.setProperty('--dir', dir);
  from.el.classList.remove('is-active', 'is-settled');
  from.el.classList.add('is-leaving');
  embers(from, dir);
  from.d.animating = false; from.d.tip = null;
  clearTimeout(cueTimer); cue.classList.remove('on');
  setTimeout(() => {
    from.el.classList.remove('is-leaving');
    from.drag.style.cssText = '';
    from.d.free();
  }, 460);
  setTimeout(() => enter(to, dir), REDUCED ? 60 : 170);
  setTimeout(() => { busy = false; }, 660);
  kick();
  return true;
}

/* ---- the reply: one line at a time ---- */
let againTimer = 0, hintTimer = 0;
function showLine(p, quiet) {
  page = p;
  lines.forEach((li, i) => {
    li.style.cssText = '';
    li.classList.toggle('on', i === p);
  });
  [].forEach.call(ticks.children, (t, i) => t.classList.toggle('on', i <= p));
  glowLight.style.opacity = (.08 + .92 * p / (PAGES - 1)).toFixed(3);
  book.setPage(p);
  clearTimeout(againTimer); clearTimeout(hintTimer);
  again.classList.remove('show');
  glowLight.classList.remove('bloom');
  hint.classList.toggle('hide', p > 0);
  if (p === PAGES - 1) againTimer = setTimeout(() => again.classList.add('show'), 3200);
  else if (p > 0) hintTimer = setTimeout(() => hint.classList.remove('hide'), 7000);
  if (!quiet) kick();
}
book.onSigned = function () {
  if (REDUCED) return;
  glowLight.classList.add('bloom');
  const sc = scenes[LAST], o = toScreen(sc, book.O);
  for (let i = 0; i < 60; i++) {
    const a = -Math.PI / 2 + fr(-1.1, 1.1), sp2 = fr(40, 190);
    spark(o[0], o[1], Math.cos(a) * sp2, Math.sin(a) * sp2, fr(6, 18), fr(.9, 2.2), Math.random() < .8 ? 1 : 2);
  }
  for (let i = 0; i < 9; i++) setTimeout(() => { heart(fr(W * .12, W * .88), H + 16); kick(); }, i * 170);
  kick();
};
scenes[5].d.onClap = function () {
  const sc = scenes[5], o = toScreen(sc, [MONO.x, MONO.cy]);
  burst(o[0], o[1], 60, 170, -1);
};
function nextLine() {
  const now = performance.now();
  if (busy || now < lineLock) return false;
  if (page >= PAGES - 1) { again.classList.add('show'); return false; }
  lineLock = now + 430;
  showLine(page + 1);
  return true;
}
function prevLine() {
  const now = performance.now();
  if (busy || now < lineLock || page <= 0) return false;
  lineLock = now + 430;
  showLine(page - 1);
  return true;
}
function forward() { return cur < LAST ? go(cur + 1, 1) : nextLine(); }
function back() { return cur === LAST && page > 0 ? prevLine() : go(cur - 1, -1); }

again.addEventListener('click', () => {
  if (busy) return;
  again.classList.remove('show');
  page = 0;
  go(0, -1);
});
cue.addEventListener('click', () => { forward(); });

/* ---- touch: a swipe moves one step, a tap is only ever a tap ---- */
const g = { on: false, id: -1, x0: 0, y0: 0, t0: 0, x: 0, y: 0, axis: null, ui: false, el: null, py: 0, pt: 0, vy: 0 };
function settle(el) {
  if (!el) return;
  el.style.transition = 'transform .4s cubic-bezier(.22,.8,.24,1), opacity .4s ease';
  el.style.transform = ''; el.style.opacity = '';
  setTimeout(() => { el.style.transition = ''; }, 420);
}
app.addEventListener('pointerdown', e => {
  if (g.on || (e.pointerType === 'mouse' && e.button !== 0)) return;
  g.on = true; g.id = e.pointerId; g.x0 = g.x = e.clientX; g.y0 = g.y = e.clientY;
  g.t0 = g.pt = performance.now(); g.py = e.clientY; g.vy = 0; g.axis = null; g.el = null;
  g.ui = !!(e.target.closest && e.target.closest('button'));
});
addEventListener('pointermove', e => {
  if (!g.on || e.pointerId !== g.id || g.ui) return;
  const now = performance.now();
  g.x = e.clientX; g.y = e.clientY;
  if (now - g.pt > 16) { g.vy = (g.y - g.py) / (now - g.pt); g.py = g.y; g.pt = now; }
  const dx = g.x - g.x0, dy = g.y - g.y0;
  if (!g.axis && Math.hypot(dx, dy) > 9) g.axis = Math.abs(dy) >= Math.abs(dx) ? 'y' : 'x';
  if (!g.axis || busy || cur < 0) return;
  /* what follows the finger: the whole scene, or on the last scene just the line */
  let el = null, edge = false, mx = 0, my = 0;
  if (cur === LAST && !(g.axis === 'y' && dy > 0 && page === 0)) {
    el = lines[page];
    if (g.axis === 'y') { my = dy; edge = dy < 0 && page === PAGES - 1; }
    else { mx = dx; edge = dx < 0 ? page === PAGES - 1 : page === 0; }
  } else if (g.axis === 'y') {
    el = scenes[cur].drag; my = dy;
    edge = dy > 0 && cur === 0;
  }
  if (!el) return;
  if (g.el && g.el !== el) settle(g.el);
  g.el = el;
  const f = edge ? .08 : .3;
  pendingDrag = { el, x: mx * f, y: my * f, o: 1 - Math.min(.5, (Math.abs(mx) + Math.abs(my)) / 420) * (edge ? .3 : 1) };
  kick();
}, { passive: true });
function release(e, cancelled) {
  if (!g.on || e.pointerId !== g.id) return;
  g.on = false;
  if (g.ui) return;
  const dx = g.x - g.x0, dy = g.y - g.y0, held = performance.now() - g.t0;
  let moved = false;
  if (!cancelled && !g.axis && held < 600) {
    tap(g.x, g.y);
  } else if (!cancelled && g.axis === 'y') {
    const far = Math.abs(dy) > Math.min(110, H * .16) || (Math.abs(g.vy) > .45 && Math.abs(dy) > 28);
    if (far) moved = dy < 0 ? forward() : back();
  } else if (!cancelled && g.axis === 'x' && cur === LAST) {
    if (Math.abs(dx) > Math.min(90, W * .2)) moved = dx < 0 ? nextLine() : prevLine();
  }
  pendingDrag = null;
  if (g.el && !moved) settle(g.el);
  g.el = null;
}
addEventListener('pointerup', e => release(e, false));
addEventListener('pointercancel', e => release(e, true));
function tap(x, y) {
  if (cur === LAST) {
    const moved = x < W * .28 ? prevLine() : nextLine();
    if (moved) burst(x, y, 14, 80, 1);
  } else if (cur >= 0) {
    burst(x, y, 30, 150, -1);
    for (let i = 0; i < 3; i++) heart(x + fr(-28, 28), y + fr(-8, 8));
  }
  kick();
}
/* a finger can never drag the page itself around */
document.addEventListener('touchmove', e => { if (e.touches.length === 1 && e.cancelable) e.preventDefault(); }, { passive: false });
app.addEventListener('contextmenu', e => e.preventDefault());

/* ---- wheel and keys, for a laptop ---- */
let wheelAcc = 0, wheelLock = false, wheelTimer = 0;
addEventListener('wheel', e => {
  if (e.cancelable) e.preventDefault();
  clearTimeout(wheelTimer);
  wheelTimer = setTimeout(() => { wheelLock = false; wheelAcc = 0; }, 180);
  if (wheelLock) return;
  wheelAcc += e.deltaY;
  if (Math.abs(wheelAcc) > 50) {
    wheelLock = true;
    if (wheelAcc > 0) forward(); else back();
    wheelAcc = 0;
  }
}, { passive: false });
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key;
  if (k === 'ArrowDown' || k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) { e.preventDefault(); forward(); }
  else if (k === 'ArrowUp' || k === 'ArrowLeft' || k === 'PageUp' || (k === ' ' && e.shiftKey)) { e.preventDefault(); back(); }
  else if (k === 'Home') { e.preventDefault(); go(0, -1); }
});

/* ============================== start ============================== */
function start() {
  if (started) return;
  started = true;
  layoutAll();
  app.classList.add('ready');
  enter(0, 1);
  booted = true;
}
try {
  const fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  let waited = false;
  const begin = () => { if (!waited) { waited = true; requestAnimationFrame(start); } };
  fontsReady.then(begin, begin);
  setTimeout(begin, 1400);
  /* the fonts can still land after the first paint: measure again when they do */
  fontsReady.then(() => { if (started) { layoutAll(); kick(); } });
  window.__kitso = {
    get scene() { return cur; }, get page() { return page; }, get busy() { return busy; },
    get running() { return !!raf; }, get tier() { return tier; },
    get sparks() { return parts.length + hearts.length; }, prof, go, forward, back
  };
} catch (err) {
  root.className = '';
}
})();
