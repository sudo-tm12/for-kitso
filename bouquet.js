/* ------------------------------------------------------------------
   For Kitso — a bouquet that draws itself in, stroke by stroke.
   Line art is generated, not traced. No SVG filters and no canvas
   shadowBlur: the glow is stacked strokes and the sparks are cached
   sprites, so it holds frame rate on a phone.
------------------------------------------------------------------ */
const SVGNS = 'http://www.w3.org/2000/svg';
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3));

let _s = 20250915;
const rnd = () => { _s = (_s * 16807) % 2147483647; return (_s - 1) / 2147483646; };
const rr = (a, b) => a + (b - a) * rnd();
const P = (x, y) => `${x.toFixed(1)} ${y.toFixed(1)}`;

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const LOW = (navigator.hardwareConcurrency || 8) <= 4;

/* --------------------------- line art ---------------------------- */
function bloomOutline(cx, cy, R, rot, lobes) {
  const pts = [];
  for (let i = 0; i < lobes; i++) {
    const a = rot + (i / lobes) * TAU;
    const r = R * rr(0.93, 1.05);
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.92, a]);
  }
  let d = `M ${P(pts[0][0], pts[0][1])}`;
  for (let i = 0; i < lobes; i++) {
    const a = pts[i], b = pts[(i + 1) % lobes];
    const mid = a[2] + (TAU / lobes) * 0.5;
    const bulge = R * rr(1.12, 1.26);
    d += ` C ${P(cx + Math.cos(mid - 0.22) * bulge, cy + Math.sin(mid - 0.22) * bulge * 0.92)}` +
         ` ${P(cx + Math.cos(mid + 0.22) * bulge, cy + Math.sin(mid + 0.22) * bulge * 0.92)}` +
         ` ${P(b[0], b[1])}`;
  }
  return d + ' Z';
}

/* one path, several subpaths — a bloom's whole heart draws as a unit */
function bloomHeart(cx, cy, R, rot) {
  let d = '';
  for (let k = 0; k < 4; k++) {
    const r = R * (0.70 - k * 0.145);
    const ox = cx + Math.cos(rot + k * 1.9) * R * 0.035 * k;
    const oy = cy + Math.sin(rot + k * 1.9) * R * 0.03 * k;
    const a0 = rot + k * 1.55 + 0.4, a1 = a0 + 3.5, am = (a0 + a1) / 2;
    d += ` M ${P(ox + Math.cos(a0) * r, oy + Math.sin(a0) * r * 0.9)}` +
         ` Q ${P(ox + Math.cos(am) * r * 1.22, oy + Math.sin(am) * r * 1.08)}` +
         ` ${P(ox + Math.cos(a1) * r, oy + Math.sin(a1) * r * 0.9)}`;
  }
  for (let k = 0; k < 3; k++) {
    const a0 = rot + k * (TAU / 3) + 0.25, a1 = a0 + 1.5, am = (a0 + a1) / 2, r = R * 0.9;
    d += ` M ${P(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r * 0.92)}` +
         ` Q ${P(cx + Math.cos(am) * R * 0.52, cy + Math.sin(am) * R * 0.48)}` +
         ` ${P(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r * 0.92)}`;
  }
  return d.trim();
}

function sepals(cx, cy, R, rot) {
  let d = '';
  for (let i = 0; i < 3; i++) {
    const a = rot + Math.PI * 0.5 + (i - 1) * 0.55;
    d += ` M ${P(cx + Math.cos(a) * R * 0.8, cy + Math.sin(a) * R * 0.78)}` +
         ` Q ${P(cx + Math.cos(a + 0.3) * R * 1.2, cy + Math.sin(a + 0.3) * R * 1.15)}` +
         ` ${P(cx + Math.cos(a) * R * 1.5, cy + Math.sin(a) * R * 1.45)}`;
  }
  return d.trim();
}

function leaf(x, y, len, ang, flip) {
  const dx = Math.cos(ang), dy = Math.sin(ang), px = -dy, py = dx;
  const w = len * 0.34 * (flip ? -1 : 1);
  const tx = x + dx * len, ty = y + dy * len;
  const outline = `M ${P(x, y)} C ${P(x + dx * len * 0.22 + px * w, y + dy * len * 0.22 + py * w)}` +
    ` ${P(x + dx * len * 0.72 + px * w * 0.85, y + dy * len * 0.72 + py * w * 0.85)} ${P(tx, ty)}` +
    ` C ${P(x + dx * len * 0.72 - px * w * 0.75, y + dy * len * 0.72 - py * w * 0.75)}` +
    ` ${P(x + dx * len * 0.22 - px * w * 0.9, y + dy * len * 0.22 - py * w * 0.9)} ${P(x, y)} Z`;
  let inner = `M ${P(x, y)} Q ${P(x + dx * len * 0.55 + px * w * 0.12, y + dy * len * 0.55 + py * w * 0.12)} ${P(tx, ty)}`;
  for (let i = 1; i <= 2; i++) {
    const t = i / 3.2;
    const bx = x + dx * len * t, by = y + dy * len * t;
    const k = 0.62 - t * 0.3;
    inner += ` M ${P(bx, by)} L ${P(bx + dx * len * 0.17 + px * w * k, by + dy * len * 0.17 + py * w * k)}` +
             ` M ${P(bx, by)} L ${P(bx + dx * len * 0.17 - px * w * k, by + dy * len * 0.17 - py * w * k)}`;
  }
  return { outline, inner };
}

/* --------------------------- the bouquet -------------------------- */
const VB = { w: 620, h: 720 };
const KNOT = { x: 310, y: 640 };

const BLOOMS = [
  { x: 310, y: 190, r: 86, rot: 0.3, lobes: 8, big: true },
  { x: 198, y: 246, r: 64, rot: 1.1, lobes: 7 },
  { x: 424, y: 250, r: 66, rot: 2.3, lobes: 7 },
  { x: 150, y: 372, r: 50, rot: 0.8, lobes: 6 },
  { x: 470, y: 378, r: 52, rot: 1.9, lobes: 6 },
  { x: 312, y: 352, r: 44, rot: 2.8, lobes: 6 }
];

const LEAVES = [
  { t: 0.30, len: 96, ang: -2.55, flip: 0 }, { t: 0.34, len: 88, ang: -0.62, flip: 1 },
  { t: 0.48, len: 108, ang: -2.75, flip: 0 }, { t: 0.52, len: 100, ang: -0.42, flip: 1 },
  { t: 0.66, len: 86, ang: -2.35, flip: 0 }, { t: 0.70, len: 92, ang: -0.80, flip: 1 },
  { t: 0.80, len: 74, ang: -2.90, flip: 0 }, { t: 0.84, len: 70, ang: -0.28, flip: 1 }
];

const svg = document.getElementById('bouquet');
svg.setAttribute('viewBox', `0 0 ${VB.w} ${VB.h}`);

const defs = document.createElementNS(SVGNS, 'defs');
defs.innerHTML = `
  <radialGradient id="petalFill" cx="42%" cy="34%" r="72%">
    <stop offset="0%" stop-color="#ff6f86" stop-opacity=".9"/>
    <stop offset="45%" stop-color="#d4123b" stop-opacity=".88"/>
    <stop offset="100%" stop-color="#6b0219" stop-opacity=".92"/>
  </radialGradient>
  <radialGradient id="leafFill" cx="40%" cy="30%" r="80%">
    <stop offset="0%" stop-color="#4ade80" stop-opacity=".45"/>
    <stop offset="100%" stop-color="#14532d" stop-opacity=".8"/>
  </radialGradient>`;
svg.appendChild(defs);

/* paint order: fills, wide soft halo, then the crisp cores */
const gFill = document.createElementNS(SVGNS, 'g');
const gHalo = document.createElementNS(SVGNS, 'g');
const gMid  = document.createElementNS(SVGNS, 'g');
const gCore = document.createElementNS(SVGNS, 'g');
[gFill, gHalo, gMid, gCore].forEach(g => svg.appendChild(g));

const PALETTE = {
  red:   { halo: '#ff0f3d', core: '#ff8098' },
  green: { halo: '#10a344', core: '#8dffae' }
};

const strokes = [];
function addStroke(spec) {
  const pal = PALETTE[spec.kind];
  let fillEl = null;
  if (spec.fill) {
    fillEl = document.createElementNS(SVGNS, 'path');
    fillEl.setAttribute('d', spec.d);
    fillEl.setAttribute('fill', spec.fill);
    fillEl.setAttribute('opacity', '0');
    gFill.appendChild(fillEl);
  }
  const mk = (parent, width, colour, op) => {
    const el = document.createElementNS(SVGNS, 'path');
    el.setAttribute('d', spec.d);
    el.setAttribute('fill', 'none');
    el.setAttribute('stroke', colour);
    el.setAttribute('stroke-width', width);
    el.setAttribute('stroke-linecap', 'round');
    el.setAttribute('stroke-linejoin', 'round');
    el.setAttribute('opacity', op);
    parent.appendChild(el);
    return el;
  };
  const halo = mk(gHalo, spec.w * 4.2, pal.halo, 0.22);
  const mid  = LOW ? null : mk(gMid, spec.w * 2.2, pal.halo, 0.4);
  const core = mk(gCore, spec.w, pal.core, spec.faint ? 0.5 : 1);
  const len = core.getTotalLength();
  const layers = mid ? [halo, mid, core] : [halo, core];
  layers.forEach(el => {
    el.setAttribute('stroke-dasharray', len);
    el.setAttribute('stroke-dashoffset', len);
  });
  strokes.push({ layers, core, len, fillEl, last: -1 });
}

BLOOMS.forEach((b, i) => {
  const sway = (b.x - KNOT.x) * 0.55;
  addStroke({ kind: 'green', w: b.big ? 3.4 : 2.8,
    d: `M ${P(KNOT.x + (i - 2.5) * 3, KNOT.y + 40)} C ${P(KNOT.x + sway * 0.25, KNOT.y - 150)} ${P(b.x - sway * 0.22, b.y + 230)} ${P(b.x, b.y + b.r * 1.35)}` });
});

LEAVES.forEach(L => {
  const sx = lerp(KNOT.x + 4, 312, 1 - L.t) + Math.sin(L.t * 9) * 16;
  const sy = lerp(KNOT.y + 20, 300, L.t);
  const lf = leaf(sx, sy, L.len, L.ang, L.flip);
  addStroke({ kind: 'green', w: 2.6, d: lf.outline, fill: 'url(#leafFill)' });
  addStroke({ kind: 'green', w: 1.4, d: lf.inner, faint: true });
});

BLOOMS.forEach(b => {
  addStroke({ kind: 'green', w: 2.2, d: sepals(b.x, b.y, b.r, b.rot) });
  addStroke({ kind: 'red', w: b.big ? 3.2 : 2.6, d: bloomOutline(b.x, b.y, b.r, b.rot, b.lobes), fill: 'url(#petalFill)' });
  addStroke({ kind: 'red', w: 2.1, d: bloomHeart(b.x, b.y, b.r, b.rot) });
});

const TOTAL = strokes.reduce((a, s) => a + Math.sqrt(s.len), 0);
let acc = 0;
strokes.forEach(s => { s.start = acc / TOTAL; acc += Math.sqrt(s.len); s.end = acc / TOTAL; s.span = s.end - s.start || 1e-4; });

/* ----------------------------- sparks ----------------------------- */
const cv = document.getElementById('sparks');
const ctx = cv.getContext('2d');
let CW = 0, CH = 0;
const MAX_PARTS = LOW ? 140 : 300;
const parts = [];
const hearts = [];

function sprite(h, s, l) {
  const c = document.createElement('canvas');
  c.width = c.height = 48;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(24, 24, 0, 24, 24, 24);
  grd.addColorStop(0, `hsla(${h},${s}%,${l}%,1)`);
  grd.addColorStop(0.3, `hsla(${h},${s}%,${l}%,.5)`);
  grd.addColorStop(1, `hsla(${h},${s}%,${l}%,0)`);
  g.fillStyle = grd; g.fillRect(0, 0, 48, 48);
  return c;
}
const SPR = [sprite(345, 100, 70), sprite(40, 100, 78), sprite(0, 0, 100)];

const heartSprite = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.translate(32, 36); g.scale(2.2, 2.2);
  g.beginPath();
  g.moveTo(0, 5);
  g.bezierCurveTo(-9, -4, -5, -13, 0, -8);
  g.bezierCurveTo(5, -13, 9, -4, 0, 5);
  g.closePath();
  g.fillStyle = 'hsla(345,100%,66%,1)'; g.fill();
  return c;
})();

function sizeCanvas() {
  const dpr = Math.min(devicePixelRatio || 1, LOW ? 1.5 : 2);
  CW = innerWidth; CH = innerHeight;
  cv.width = Math.round(CW * dpr); cv.height = Math.round(CH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  rectDirty = true;
}

let rect = null, rectDirty = true;
addEventListener('resize', sizeCanvas);

function spark(x, y, spread, rise, size, life) {
  if (parts.length >= MAX_PARTS) return;
  parts.push({ x, y, vx: rr(-spread, spread), vy: rr(-rise, rise * 0.4),
    life, max: life, size, spr: SPR[rnd() < 0.22 ? 1 : (rnd() < 0.14 ? 2 : 0)] });
}
function heart(x, y) {
  if (hearts.length >= 24) return;
  hearts.push({ x, y, vy: rr(-14, -30), life: rr(5, 9), max: 9, size: rr(10, 22) });
}

/* ---------------------------- timeline ---------------------------- */
let drawP = 0, target = 0, intro = 0, last = performance.now(), lastVar = -1;
const root = document.documentElement;
const DRAW_END = 0.42;

function readScroll() {
  const max = document.documentElement.scrollHeight - innerHeight;
  target = max > 0 ? clamp(scrollY / max, 0, 1) : 0;
  rectDirty = true;
}
addEventListener('scroll', readScroll, { passive: true });

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05); last = now;

  if (intro < 1) intro = Math.min(1, intro + dt / 4.2);
  const p = clamp(Math.max(REDUCED ? 1 : intro * 0.55, target / DRAW_END), 0, 1);
  const moving = Math.abs(p - drawP) > 0.0003;
  if (moving) drawP += (p - drawP) * Math.min(1, dt * 3.4);
  const t = ease(drawP);

  let tipX = 0, tipY = 0, drawing = false;

  if (moving) {
    for (let i = 0; i < strokes.length; i++) {
      const s = strokes[i];
      const local = clamp((t - s.start) / s.span, 0, 1);
      const fillPending = s.fillEl && !s.fillFull;
      if (local === s.last && !fillPending) continue;  // nothing to write
      if (local !== s.last) {
        s.last = local;
        const off = (s.len * (1 - local)).toFixed(1);
        for (let L = 0; L < s.layers.length; L++) s.layers[L].setAttribute('stroke-dashoffset', off);
      }
      if (s.fillEl) {
        if (local >= 1) {
          const o = clamp((t - s.end) * 5, 0, 0.78);
          s.fillEl.setAttribute('opacity', o.toFixed(2));
          s.fillFull = o >= 0.78;
        } else if (s.fillFull !== false) {
          s.fillEl.setAttribute('opacity', 0);
          s.fillFull = false;
        }
      }
      if (local > 0 && local < 1) {
        const pt = s.core.getPointAtLength(s.len * local);
        tipX = pt.x; tipY = pt.y; drawing = true;
      }
    }
    if (lastVar < 0 || Math.abs(t - lastVar) > 0.02) { root.style.setProperty('--draw', t.toFixed(2)); lastVar = t; }
  }

  if (drawing && !REDUCED) {
    if (rectDirty || !rect) { rect = svg.getBoundingClientRect(); rectDirty = false; }
    const sc = Math.min(rect.width / VB.w, rect.height / VB.h);
    const px = rect.left + rect.width / 2 + (tipX - VB.w / 2) * sc;
    const py = rect.top + rect.height / 2 + (tipY - VB.h / 2) * sc;
    for (let i = 0; i < 3; i++) spark(px, py, 26, 34, rr(6, 16), rr(0.6, 1.3));
    if (rnd() < 0.09) spark(px, py, 60, 70, 22, 1.7);
  }

  if (t > 0.55 && !REDUCED && rnd() < 0.03) heart(rr(0, CW), CH + 20);

  if (parts.length || hearts.length) {
    ctx.clearRect(0, 0, CW, CH);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i];
      q.life -= dt;
      if (q.life <= 0) { parts.splice(i, 1); continue; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 26 * dt;
      const a = q.life / q.max, s = q.size * (0.4 + a * 0.6);
      ctx.globalAlpha = a;
      ctx.drawImage(q.spr, q.x - s / 2, q.y - s / 2, s, s);
    }
    ctx.globalCompositeOperation = 'source-over';
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i];
      h.life -= dt;
      if (h.life <= 0) { hearts.splice(i, 1); continue; }
      h.y += h.vy * dt; h.x += Math.sin(h.y * 0.02) * 12 * dt;
      ctx.globalAlpha = (h.life / h.max) * 0.6;
      ctx.drawImage(heartSprite, h.x - h.size / 2, h.y - h.size / 2, h.size, h.size);
    }
    ctx.globalAlpha = 1;
  }
}

const io = new IntersectionObserver(es => es.forEach(e => {
  e.target.classList.toggle('on', e.isIntersecting);
  if (e.target.classList.contains('closing')) document.body.classList.toggle('veil', e.isIntersecting);
}), { threshold: 0.3 });
document.querySelectorAll('.panel').forEach(p => io.observe(p));

addEventListener('pointerdown', e => {
  for (let i = 0; i < 40; i++) spark(e.clientX, e.clientY, 150, 160, rr(8, 22), rr(.7, 1.6));
  for (let i = 0; i < 4; i++) heart(e.clientX + rr(-30, 30), e.clientY);
}, { passive: true });

sizeCanvas();
readScroll();
requestAnimationFrame(frame);
