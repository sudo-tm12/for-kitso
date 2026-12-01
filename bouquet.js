/* ------------------------------------------------------------------
   For Kitso — a bouquet that draws itself in, stroke by stroke,
   on a trail of sparks. Line art is generated, not traced.
------------------------------------------------------------------ */
const SVGNS = 'http://www.w3.org/2000/svg';
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3));

let _s = 20250915;
const rnd = () => { _s = (_s * 16807) % 2147483647; return (_s - 1) / 2147483646; };
const rr = (a, b) => a + (b - a) * rnd();

const P = (x, y) => `${x.toFixed(2)} ${y.toFixed(2)}`;

/* ------------------------- line-art pieces ------------------------- */

/* scalloped bloom silhouette */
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
    const c1x = cx + Math.cos(mid - 0.22) * bulge, c1y = cy + Math.sin(mid - 0.22) * bulge * 0.92;
    const c2x = cx + Math.cos(mid + 0.22) * bulge, c2y = cy + Math.sin(mid + 0.22) * bulge * 0.92;
    d += ` C ${P(c1x, c1y)} ${P(c2x, c2y)} ${P(b[0], b[1])}`;
  }
  return d + ' Z';
}

/* the spiral of inner petals — open arcs winding toward the heart */
function bloomSpiral(cx, cy, R, rot) {
  const out = [];
  // nested petal cups, each one sitting inside the last
  const turns = 4;
  for (let k = 0; k < turns; k++) {
    const r = R * (0.70 - k * 0.145);
    const ox = cx + Math.cos(rot + k * 1.9) * R * 0.035 * k;
    const oy = cy + Math.sin(rot + k * 1.9) * R * 0.03 * k;
    const a0 = rot + k * 1.55 + 0.4;
    const a1 = a0 + 3.5;
    const am = (a0 + a1) / 2;
    out.push(`M ${P(ox + Math.cos(a0) * r, oy + Math.sin(a0) * r * 0.9)}` +
             ` Q ${P(ox + Math.cos(am) * r * 1.22, oy + Math.sin(am) * r * 1.08)}` +
             ` ${P(ox + Math.cos(a1) * r, oy + Math.sin(a1) * r * 0.9)}`);
  }
  // three big outer petals, echoing the silhouette just inside it
  for (let k = 0; k < 3; k++) {
    const a0 = rot + k * (TAU / 3) + 0.25;
    const a1 = a0 + 1.5;
    const r = R * 0.9;
    const am = (a0 + a1) / 2;
    out.push(`M ${P(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r * 0.92)}` +
             ` Q ${P(cx + Math.cos(am) * R * 0.52, cy + Math.sin(am) * R * 0.48)}` +
             ` ${P(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r * 0.92)}`);
  }
  return out;
}

/* little sepal spikes under a bloom */
function sepals(cx, cy, R, rot) {
  const out = [];
  for (let i = 0; i < 3; i++) {
    const a = rot + Math.PI * 0.5 + (i - 1) * 0.55;
    const x0 = cx + Math.cos(a) * R * 0.8, y0 = cy + Math.sin(a) * R * 0.78;
    const x1 = cx + Math.cos(a) * R * 1.5, y1 = cy + Math.sin(a) * R * 1.45;
    const cxm = cx + Math.cos(a + 0.3) * R * 1.2, cym = cy + Math.sin(a + 0.3) * R * 1.15;
    out.push(`M ${P(x0, y0)} Q ${P(cxm, cym)} ${P(x1, y1)}`);
  }
  return out;
}

/* pointed leaf with midrib + veins */
function leaf(x, y, len, ang, flip) {
  const dx = Math.cos(ang), dy = Math.sin(ang);
  const px = -dy, py = dx;
  const w = len * 0.34 * (flip ? -1 : 1);
  const tx = x + dx * len, ty = y + dy * len;
  const c1x = x + dx * len * 0.22 + px * w, c1y = y + dy * len * 0.22 + py * w;
  const c2x = x + dx * len * 0.72 + px * w * 0.85, c2y = y + dy * len * 0.72 + py * w * 0.85;
  const c3x = x + dx * len * 0.72 - px * w * 0.75, c3y = y + dy * len * 0.72 - py * w * 0.75;
  const c4x = x + dx * len * 0.22 - px * w * 0.9, c4y = y + dy * len * 0.22 - py * w * 0.9;
  const outline = `M ${P(x, y)} C ${P(c1x, c1y)} ${P(c2x, c2y)} ${P(tx, ty)} C ${P(c3x, c3y)} ${P(c4x, c4y)} ${P(x, y)} Z`;
  const rib = `M ${P(x, y)} Q ${P(x + dx * len * 0.55 + px * w * 0.12, y + dy * len * 0.55 + py * w * 0.12)} ${P(tx, ty)}`;
  const veins = [];
  for (let i = 1; i <= 3; i++) {
    const t = i / 4.2;
    const bx = x + dx * len * t, by = y + dy * len * t;
    const ex = bx + dx * len * 0.17 + px * w * (0.62 - t * 0.3);
    const ey = by + dy * len * 0.17 + py * w * (0.62 - t * 0.3);
    const ex2 = bx + dx * len * 0.17 - px * w * (0.62 - t * 0.3);
    const ey2 = by + dy * len * 0.17 - py * w * (0.62 - t * 0.3);
    veins.push(`M ${P(bx, by)} L ${P(ex, ey)}`, `M ${P(bx, by)} L ${P(ex2, ey2)}`);
  }
  return { outline, rib, veins };
}

/* ---------------------------- the bouquet -------------------------- */
const VB = { w: 620, h: 720 };
const KNOT = { x: 310, y: 640 };

const BLOOMS = [
  { x: 310, y: 190, r: 86, rot: 0.3,  lobes: 8, big: true  },
  { x: 198, y: 246, r: 64, rot: 1.1,  lobes: 7, big: false },
  { x: 424, y: 250, r: 66, rot: 2.3,  lobes: 7, big: false },
  { x: 150, y: 372, r: 50, rot: 0.8,  lobes: 6, big: false },
  { x: 470, y: 378, r: 52, rot: 1.9,  lobes: 6, big: false },
  { x: 312, y: 352, r: 44, rot: 2.8,  lobes: 6, big: false }
];

const LEAVES = [
  { t: 0.30, len: 96, ang: -2.55, flip: 0 }, { t: 0.34, len: 88, ang: -0.62, flip: 1 },
  { t: 0.48, len: 108, ang: -2.75, flip: 0 }, { t: 0.52, len: 100, ang: -0.42, flip: 1 },
  { t: 0.66, len: 86, ang: -2.35, flip: 0 }, { t: 0.70, len: 92, ang: -0.80, flip: 1 },
  { t: 0.80, len: 74, ang: -2.90, flip: 0 }, { t: 0.84, len: 70, ang: -0.28, flip: 1 }
];

function buildStrokes() {
  const green = [], red = [], fills = [];

  // stems first — they rise out of the knot like the reference
  BLOOMS.forEach((b, i) => {
    const sway = (b.x - KNOT.x) * 0.55;
    const d = `M ${P(KNOT.x + (i - 2.5) * 3, KNOT.y + 40)} C ${P(KNOT.x + sway * 0.25, KNOT.y - 150)} ${P(b.x - sway * 0.22, b.y + 230)} ${P(b.x, b.y + b.r * 1.35)}`;
    green.push({ d, w: b.big ? 3.4 : 2.8 });
  });

  // leaves hang off the main stem line
  LEAVES.forEach(L => {
    const sx = lerp(KNOT.x + 4, 312, 1 - L.t) + Math.sin(L.t * 9) * 16;
    const sy = lerp(KNOT.y + 20, 300, L.t);
    const lf = leaf(sx, sy, L.len, L.ang, L.flip);
    green.push({ d: lf.outline, w: 2.6, fill: 'url(#leafFill)' });
    green.push({ d: lf.rib, w: 1.6 });
    lf.veins.forEach(v => green.push({ d: v, w: 1.1, faint: true }));
  });

  // blooms: sepals, silhouette, then the spiral heart
  BLOOMS.forEach(b => {
    sepals(b.x, b.y, b.r, b.rot).forEach(d => green.push({ d, w: 2.2 }));
    const out = bloomOutline(b.x, b.y, b.r, b.rot, b.lobes);
    red.push({ d: out, w: b.big ? 3.2 : 2.6, fill: 'url(#petalFill)' });
    bloomSpiral(b.x, b.y, b.r, b.rot).forEach((d, i) => red.push({ d, w: i < 4 ? 2.0 : 2.4 }));
  });

  return { green, red, fills };
}

/* ------------------------------ build ------------------------------ */
const svg = document.getElementById('bouquet');
svg.setAttribute('viewBox', `0 0 ${VB.w} ${VB.h}`);

const defs = document.createElementNS(SVGNS, 'defs');
defs.innerHTML = `
  <radialGradient id="petalFill" cx="42%" cy="34%" r="72%">
    <stop offset="0%"  stop-color="#ff6f86" stop-opacity=".95"/>
    <stop offset="45%" stop-color="#d4123b" stop-opacity=".92"/>
    <stop offset="100%" stop-color="#6b0219" stop-opacity=".95"/>
  </radialGradient>
  <radialGradient id="leafFill" cx="40%" cy="30%" r="80%">
    <stop offset="0%"  stop-color="#4ade80" stop-opacity=".55"/>
    <stop offset="100%" stop-color="#14532d" stop-opacity=".85"/>
  </radialGradient>
  <filter id="glowRed" x="-60%" y="-60%" width="220%" height="220%">
    <feGaussianBlur stdDeviation="5.5" result="b1"/>
    <feGaussianBlur stdDeviation="12" result="b2"/>
    <feMerge><feMergeNode in="b2"/><feMergeNode in="b1"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
  <filter id="glowGreen" x="-60%" y="-60%" width="220%" height="220%">
    <feGaussianBlur stdDeviation="4" result="b1"/>
    <feGaussianBlur stdDeviation="9" result="b2"/>
    <feMerge><feMergeNode in="b2"/><feMergeNode in="b1"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>`;
svg.appendChild(defs);

const gFill  = document.createElementNS(SVGNS, 'g');
const gGreen = document.createElementNS(SVGNS, 'g');
const gRed   = document.createElementNS(SVGNS, 'g');
gGreen.setAttribute('filter', 'url(#glowGreen)');
gRed.setAttribute('filter', 'url(#glowRed)');
svg.appendChild(gFill); svg.appendChild(gGreen); svg.appendChild(gRed);

const strokes = [];
function addStroke(group, spec, colour) {
  if (spec.fill) {
    const f = document.createElementNS(SVGNS, 'path');
    f.setAttribute('d', spec.d);
    f.setAttribute('fill', spec.fill);
    f.setAttribute('opacity', '0');
    gFill.appendChild(f);
    spec._fillEl = f;
  }
  const el = document.createElementNS(SVGNS, 'path');
  el.setAttribute('d', spec.d);
  el.setAttribute('fill', 'none');
  el.setAttribute('stroke', colour);
  el.setAttribute('stroke-width', spec.w);
  el.setAttribute('stroke-linecap', 'round');
  el.setAttribute('stroke-linejoin', 'round');
  if (spec.faint) el.setAttribute('opacity', '.55');
  group.appendChild(el);
  const len = el.getTotalLength();
  el.style.strokeDasharray = len;
  el.style.strokeDashoffset = len;
  strokes.push({ el, len, fillEl: spec._fillEl || null });
}

const built = buildStrokes();
built.green.forEach(s => addStroke(gGreen, s, '#5ef08a'));
built.red.forEach(s => addStroke(gRed, s, '#ff3759'));

/* each stroke gets its slice of the draw timeline */
const TOTAL = strokes.reduce((a, s) => a + Math.sqrt(s.len), 0);
let acc = 0;
strokes.forEach(s => {
  s.start = acc / TOTAL;
  acc += Math.sqrt(s.len);
  s.end = acc / TOTAL;
});

/* ---------------------------- sparks ------------------------------- */
const cv = document.getElementById('sparks');
const ctx = cv.getContext('2d');
let CW = 0, CH = 0, DPR = 1;
const parts = [];
const hearts = [];

function sizeCanvas() {
  DPR = Math.min(devicePixelRatio || 1, 2);
  CW = cv.clientWidth; CH = cv.clientHeight;
  cv.width = CW * DPR; cv.height = CH * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
addEventListener('resize', sizeCanvas);

/* svg user units -> page pixels */
function svgToPage(x, y) {
  const r = svg.getBoundingClientRect();
  const sc = Math.min(r.width / VB.w, r.height / VB.h);
  return {
    x: r.left + r.width / 2 + (x - VB.w / 2) * sc,
    y: r.top + r.height / 2 + (y - VB.h / 2) * sc
  };
}

function spark(x, y, opts = {}) {
  parts.push({
    x, y,
    vx: rr(-opts.spread || -24, opts.spread || 24),
    vy: rr(-(opts.rise || 30), (opts.spread || 24) * 0.6),
    life: opts.life || rr(0.7, 1.5), max: opts.life || 1.3,
    size: opts.size || rr(1.1, 3.0),
    hue: opts.hue !== undefined ? opts.hue : (rnd() < 0.28 ? 48 : 345)
  });
}

function heart(x, y) {
  hearts.push({ x, y, vy: rr(-14, -30), vx: rr(-8, 8), life: rr(5, 9), max: 9,
                size: rr(5, 13), rot: rr(-0.3, 0.3), hue: 345 });
}

function drawHeart(x, y, s, a, rot) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s / 16, s / 16);
  ctx.beginPath();
  ctx.moveTo(0, 5);
  ctx.bezierCurveTo(-9, -4, -5, -13, 0, -8);
  ctx.bezierCurveTo(5, -13, 9, -4, 0, 5);
  ctx.closePath();
  ctx.fillStyle = `hsla(345,100%,66%,${a})`;
  ctx.shadowColor = 'rgba(255,60,100,.9)'; ctx.shadowBlur = 16;
  ctx.fill(); ctx.restore();
}

/* ---------------------------- timeline ----------------------------- */
let drawP = 0, target = 0, intro = 0, last = performance.now();
const stage = document.documentElement;

function readScroll() {
  const max = document.documentElement.scrollHeight - innerHeight;
  target = max > 0 ? clamp(scrollY / max, 0, 1) : 0;
}
addEventListener('scroll', readScroll, { passive: true });

const DRAW_END = 0.42;            // bouquet is fully drawn by 42% of the page
const prefersReduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05); last = now;

  if (intro < 1) intro = Math.min(1, intro + dt / 4.2);   // it starts drawing itself
  const scrollDriven = target / DRAW_END;
  const p = clamp(Math.max(prefersReduced ? 1 : intro * 0.55, scrollDriven), 0, 1);
  drawP += (p - drawP) * Math.min(1, dt * 3.4);

  const t = ease(drawP);
  let tipX = null, tipY = null;

  strokes.forEach(s => {
    const local = clamp((t - s.start) / Math.max(0.0001, s.end - s.start), 0, 1);
    s.el.style.strokeDashoffset = s.len * (1 - local);
    if (s.fillEl) s.fillEl.setAttribute('opacity', local >= 1 ? String(clamp((t - s.end) * 6, 0, 0.82)) : '0');
    if (local > 0 && local < 1) {
      const pt = s.el.getPointAtLength(s.len * local);
      tipX = pt.x; tipY = pt.y;
    }
  });

  if (tipX !== null && !prefersReduced) {
    const pg = svgToPage(tipX, tipY);
    for (let i = 0; i < 4; i++) spark(pg.x, pg.y, { spread: 26, rise: 34, size: rr(1.2, 3.4) });
    if (rnd() < 0.08) spark(pg.x, pg.y, { spread: 60, rise: 70, size: 3.6, life: 1.8 });
  }

  // ambient hearts once the bouquet is alive
  if (t > 0.55 && rnd() < 0.05 && hearts.length < 40 && !prefersReduced) {
    heart(rr(0, CW), CH + 20);
  }

  ctx.clearRect(0, 0, CW, CH);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = parts.length - 1; i >= 0; i--) {
    const q = parts[i];
    q.life -= dt;
    if (q.life <= 0) { parts.splice(i, 1); continue; }
    q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 26 * dt;
    const a = clamp(q.life / q.max, 0, 1);
    ctx.beginPath();
    ctx.arc(q.x, q.y, q.size * a, 0, TAU);
    ctx.fillStyle = `hsla(${q.hue},100%,${q.hue === 48 ? 76 : 70}%,${a})`;
    ctx.shadowColor = q.hue === 48 ? 'rgba(255,214,150,.95)' : 'rgba(255,70,110,.95)';
    ctx.shadowBlur = 14;
    ctx.fill();
  }
  for (let i = hearts.length - 1; i >= 0; i--) {
    const h = hearts[i];
    h.life -= dt;
    if (h.life <= 0) { hearts.splice(i, 1); continue; }
    h.y += h.vy * dt; h.x += Math.sin(h.y * 0.02) * 12 * dt;
    drawHeart(h.x, h.y, h.size, clamp(h.life / h.max, 0, 1) * 0.75, h.rot);
  }
  ctx.globalCompositeOperation = 'source-over';

  stage.style.setProperty('--draw', t.toFixed(3));
}

/* panel reveals */
const io = new IntersectionObserver(es => es.forEach(e => {
  e.target.classList.toggle('on', e.isIntersecting);
  if (e.target.classList.contains('letter-panel')) document.body.classList.toggle('veil', e.isIntersecting);
}), { threshold: 0.32 });
document.querySelectorAll('.panel').forEach(p => io.observe(p));

/* tap bursts */
addEventListener('pointerdown', e => {
  for (let i = 0; i < 70; i++) spark(e.clientX, e.clientY, { spread: 150, rise: 160, size: rr(1.4, 4), life: rr(.8, 1.8) });
  for (let i = 0; i < 6; i++) heart(e.clientX + rr(-30, 30), e.clientY);
});

sizeCanvas();
readScroll();
requestAnimationFrame(frame);
document.getElementById('loader')?.classList.add('gone');
