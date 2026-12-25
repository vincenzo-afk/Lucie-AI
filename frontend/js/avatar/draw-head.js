// Paints Lucie's face and hair: flat cel colour, tapered pen lines, small soft
// accents. Coordinates are head-local (origin at the centre of the face) and
// pass through rig.head(), so turning the head shifts every feature by depth.
import { bezier, clamp, dense, lerp, penStroke, poly, trace } from './math.js';
import { glow, paintSkin } from './soft.js';
import { SKIN, chain, paint, symmetric } from './draw-body.js';

const HAIR = {
  base: '#1b2129', sheen: '#242c36', deep: '#0c0e11', line: '#07080a',
  rim: '#7d858f', warm: '#aea595', cool: '#8b939c', dot: '#8fc0cb', hair: '#343d48',
  tones: ['#1c232c', '#1b2326', '#1f1f27'], // blue, green and plum blacks
};
const INK = '#141418';
const FACE = [[0, -176], [64, -172], [106, -112], [108, -34], [109, 18], [107, 50], [94, 84], [79, 113], [32, 151], [0, 158]];

const eyeDepth = (x, y) => 125 * Math.sqrt(Math.max(0, 1 - (x / 142) ** 2 - (y / 222) ** 2)) - 6;
const mixAll = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

// ── Hair ──────────────────────────────────────────────────────────────────

const fillAll = (ctx, items, color) => {
  if (!items?.length) return;
  ctx.beginPath(); for (const it of items) { poly(ctx, it.at); ctx.closePath(); } paint(ctx, color);
};
const inkAll = (ctx, items, color, k = 1) => {
  if (!items?.length) return;
  ctx.beginPath(); for (const it of items) penStroke(ctx, it.at, it.w * k, it.heavy); paint(ctx, color);
};
/** Many hair-thin lines at once; far cheaper than shaping each one. */
const threadAll = (ctx, items, color, width) => {
  ctx.lineCap = 'butt'; ctx.lineJoin = 'bevel';
  ctx.beginPath(); for (const it of items) poly(ctx, it.at); paint(ctx, null, color, width);
};
const outlineAll = (ctx, items, color, width) => {
  ctx.beginPath(); for (const it of items) { poly(ctx, it.at); ctx.closePath(); } paint(ctx, null, color, width);
};

const CROWN = [[0, -199], [22, -203], [56, -197], [88, -178], [115, -151], [134, -121], [148, -88]];
const SCALP = dense([...CROWN, [160, -40], [164, 40], [160, 120], [146, 190]]);

/** Light edge that separates dark hair from the dark room (drawn behind her). */
export function drawHairRim(ctx, rig, hair) {
  ctx.lineJoin = 'bevel';
  for (const s of hair.outer) {
    outlineAll(ctx, s.art.mass, HAIR.rim, 2.6);
  }
  for (const s of hair.loose.flat()) inkAll(ctx, s.art.fly, HAIR.rim);
  for (const s of hair.front) if (s.lift > .02) outlineAll(ctx, [...s.art.under, ...s.art.mass], HAIR.rim, 2.2);
  // Skull volume and the hair behind the neck.
  ctx.beginPath();
  poly(ctx, SCALP.map(([x, y]) => rig.head(x, y, 0)));
  for (const [x, y] of [[120, 214], [96, 204], [70, 218], [30, 214], [-30, 214], [-70, 218], [-96, 204], [-120, 214]]) ctx.lineTo(...rig.head(x, y, -20));
  poly(ctx, SCALP.map(([x, y]) => rig.head(-x, y, 0)).reverse(), false);
  ctx.closePath(); paint(ctx, HAIR.deep, HAIR.rim, 4.4);
  // Two hairs behind the neck catch the light.
  ctx.beginPath();
  for (const m of [-1, 1]) penStroke(ctx, dense([[m * 104, 118], [m * 103, 138], [m * 97, 156]], 4).map(([x, y]) => rig.head(x, y, 0)), 2.2, .3);
  paint(ctx, '#5f8ea0');
}

export function drawOuterHair(ctx, s) {
  fillAll(ctx, s.art.mass, HAIR.base);
  threadAll(ctx, s.art.fineDark, HAIR.line, .9); threadAll(ctx, s.art.fineLight, HAIR.hair, .7);
  inkAll(ctx, s.art.edges, HAIR.line);
  inkAll(ctx, s.art.lines, HAIR.line, .72);
}

const CROWN_LINES = [
  [2.6, .4, [3, -156], [22, -168], [48, -164], [76, -142]],
  [1.5, .4, [2, -146], [18, -153], [36, -148], [50, -134]],
  [1, .5, [44, -188], [78, -170], [106, -138]], [.9, .4, [20, -190], [52, -183], [80, -160]], [.8, .6, [60, -186], [92, -164], [118, -132]],
  [.9, .3, [8, -172], [34, -178], [60, -168], [80, -150]], [.8, .5, [70, -172], [98, -148], [116, -118]], [.8, .4, [30, -146], [50, -136], [62, -120]],
].map(([w, heavy, ...pts]) => ({ w, heavy, pts: dense(pts, 4) }));
const CROWN_ARCH = dense([[0, -140], [13, -138], [26, -130], [38, -115], [48, -97]]);
const CROWN_TOP = dense([[48, -97], [72, -96], [104, -88], [147, -92]]).concat(dense(CROWN).reverse());

const hairSurface = (x, y) => 130 * Math.sqrt(Math.max(0, 1 - (x / 172) ** 2 - (y / 228) ** 2));

/** The smooth top of the head, split at the centre parting. */
export function drawCrown(ctx, rig) {
  const H = ([x, y]) => rig.head(x, y, hairSurface(x, y));
  const flip = (pts, m) => pts.map(([x, y]) => H([x * m, y]));
  ctx.beginPath();
  for (const m of [-1, 1]) { poly(ctx, flip(CROWN_ARCH, m)); poly(ctx, flip(CROWN_TOP, m), false); ctx.closePath(); }
  paint(ctx, HAIR.base, HAIR.base, 1);
}

/** A free-hanging lock: its shadow on the hair beneath, then its own tint. */
function drawLock(ctx, s) {
  fillAll(ctx, s.art.shade, HAIR.line);
  fillAll(ctx, s.art.mass, HAIR.tones[s.tone]);
}

export function drawFrontHair(ctx, s, locks, stray) {
  const { art } = s;
  ctx.lineJoin = 'bevel';
  fillAll(ctx, art.under, HAIR.base); outlineAll(ctx, art.under, HAIR.line, 1.2);
  fillAll(ctx, art.mass, HAIR.base);
  fillAll(ctx, art.sheen, HAIR.sheen);
  inkAll(ctx, art.edges, HAIR.line, .8);
  for (const l of locks) drawLock(ctx, l);
  threadAll(ctx, art.fineDark, HAIR.line, 1.1); threadAll(ctx, art.fineDark2, HAIR.line, .6); threadAll(ctx, art.fineLight, HAIR.hair, .7);
  inkAll(ctx, art.lines, HAIR.line);
  for (const l of stray) drawLock(ctx, l);
  fillAll(ctx, art.bangs, HAIR.tones[0]);
  inkAll(ctx, art.bangEdges, HAIR.line, .85);
  ctx.globalAlpha = 1 - s.lift * .75; // glints lose the light as the lock is drawn out
  fillAll(ctx, art.warm, HAIR.warm); fillAll(ctx, art.cool, HAIR.cool); fillAll(ctx, art.dots, HAIR.dot);
  ctx.globalAlpha = 1;
}

/** Pen lines over the crown, and the light along its edge. */
export function drawCrownLines(ctx, rig) {
  const H = (m) => ([x, y]) => rig.head(x * m, y, hairSurface(x, y));
  ctx.beginPath();
  for (const m of [-1, 1]) {
    for (const l of CROWN_LINES) penStroke(ctx, l.pts.map(H(m)), l.w, l.heavy);
    penStroke(ctx, CROWN_ARCH.map(H(m)), 2, .7);
  }
  paint(ctx, HAIR.line);
}

// ── Face ──────────────────────────────────────────────────────────────────

export function drawEars(ctx, rig) {
  for (const m of [-1, 1]) {
    const H = (x, y) => rig.head(m * x, y, 24);
    ctx.beginPath();
    chain(ctx, [[98, 30], [104, 10], [124, 12], [128, 30], [131, 50], [124, 74], [112, 86], [104, 92], [98, 90], [92, 86]], H); ctx.closePath();
    paint(ctx, '#ecb091', SKIN.line, 1.7);
    ctx.beginPath(); // the hollow
    chain(ctx, [[104, 40], [110, 24], [122, 28], [120, 46], [118, 60], [112, 68], [106, 72], [110, 58], [106, 50], [104, 40]], H); paint(ctx, '#dd8f6d');
    ctx.beginPath();
    penStroke(ctx, dense([[103, 36], [112, 23], [122, 30], [121, 48], [113, 62]], 4).map((p) => H(...p)), 1.7, .4);
    penStroke(ctx, dense([[106, 54], [113, 47], [116, 54], [108, 70]], 4).map((p) => H(...p)), 1.4, .4);
    paint(ctx, '#8a4a38');
  }
}

const HALF_LINE = dense([[0, -101], [30, -101], [56, -98], [76, -86], [93, -58], [104, -18], [108, 26]]);
const HAIRLINE = [...HALF_LINE.map(([x, y]) => [-x, y]).reverse(), ...HALF_LINE];

const SKULL_EDGE = [[109, -34], [107, -112], [64, -172], [0, -176], [-64, -172], [-107, -112], [-109, -34]];

// Fine tapered hairs along the hairline: [x, y, dx, dy, width]
const FEATHERS = [[-47, -98, 17, -6], [-40, -98, 13, -9], [-24, -99, 9, -5], [-9, -100, -8, -5], [-3, -100, 9, -7], [4, -100, 12, -10], [18, -100, 13, -6], [33, -99, -6, -5], [43, -98, -10, -8]];

export function drawFace(ctx, rig, front, stray) {
  const v = rig.v, H = (x, y, z) => rig.head(x, y, z);
  symmetric(ctx, FACE, H); paint(ctx, SKIN.base, SKIN.line, 2.4);
  ctx.save(); ctx.clip();
  paintSkin(ctx, (x, y) => H(x, y, 70), .5 + v.blush * .28);
  // Shadow of the bangs follows them wherever they swing.
  ctx.beginPath();
  for (const s of front) for (const it of s.art.bangs) { poly(ctx, it.at.map(([x, y]) => [x + (x < H(0, 0)[0] ? 4 : -4), y + 5])); ctx.closePath(); }
  paint(ctx, 'rgba(206,146,128,.42)');
  ctx.beginPath();
  for (const s of stray.flat()) for (const it of s.art.mass) { poly(ctx, it.at.map(([x, y]) => [x + (x < H(0, 0)[0] ? 3 : -3), y + 3])); ctx.closePath(); }
  paint(ctx, 'rgba(206,146,128,.36)');
  // Warm shadow that the hair casts on the temples, then the hairline itself.
  for (const [inset, color] of [[9, 'rgba(226,170,150,.45)'], [5, 'rgba(210,146,126,.55)'], [0, HAIR.deep]]) {
    const edge = HAIRLINE.map(([x, y]) => [x - (x > 70 ? inset : x < -70 ? -inset : 0), y]);
    ctx.beginPath(); poly(ctx, [...edge, ...SKULL_EDGE].map((q) => H(...q, hairSurface(...q)))); ctx.closePath(); paint(ctx, color);
  }
  ctx.restore();
  const feather = (list, w) => { ctx.beginPath(); for (const [x, y, dx, dy] of list) { ctx.moveTo(...H(x - w, y + 2)); ctx.quadraticCurveTo(...H(x + dx * .3, y + dy * .6), ...H(x + dx, y + dy)); ctx.quadraticCurveTo(...H(x + w + dx * .3, y + dy * .4), ...H(x + w, y + 2)); } };
  feather(FEATHERS, 2.8); paint(ctx, SKIN.base);
  feather(FEATHERS.map(([x, y, dx, dy]) => [x + 6, y - 3, dx * .4, -dy * .5 - 1]), 2.2); paint(ctx, HAIR.deep);
  for (const m of [-1, 1]) { // tiny wet lights on the cheeks
    glow(ctx, '255,252,246', H(m * 93, 49), 2.6, 4.4, m * .5 + rig.rollRad, .95);
    glow(ctx, '255,252,246', H(m * 87, 57), 1.7, 2.2, 0, .8);
  }
  drawNose(ctx, rig);
  drawMouth(ctx, rig);
  for (const m of [-1, 1]) drawEye(ctx, rig, m);
}


function drawNose(ctx, rig) {
  const at = (x, y) => rig.head(x, y, 138), r = rig.rollRad;
  glow(ctx, '255,250,242', at(-3.2, 65), 2, 4.6, r, .5); glow(ctx, '255,250,242', at(4.2, 65), 1.8, 4.2, r, .4);
  ctx.beginPath(); penStroke(ctx, [at(0, 60.5), at(.8, 65), at(.6, 70)], 1.9, .4); paint(ctx, '#4a2b26');
}

function drawMouth(ctx, rig) {
  const v = rig.v, H = (x, y, z) => rig.head(x, y, z), Y = 98, z = 108;
  const grin = clamp(v.grin), smile = clamp(v.smile, -1, 1), wide = clamp(v.wide, -1, 1), open = clamp(Math.max(v.open, grin * .42));
  const joy = Math.max(0, smile);
  const w = Math.max(7, 19 + smile * 6 + wide * 7 + open * (3 + joy * 8 + Math.max(0, wide) * 6) + grin * 7 - (wide < 0 ? open * 5 : 0));
  const corner = Y - smile * 7, up = Y + joy * 2 - open * 9, low = Y + smile * 4 + open * 23;
  const map = ([x, y, zz = z]) => H(x, y, zz);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const closed = open <= .05, dip = Y + smile * 5, lip = closed ? dip : low;

  // Lips are pigment, not outline: soft peach that fades into the skin.
  const r0 = rig.rollRad, topLip = closed ? dip : up;
  glow(ctx, '233,128,100', H(0, lip + 4, z), w * .74, 8.5, r0, .85);
  glow(ctx, '236,150,128', H(0, topLip - 2.5, z), w * .72, 6.5, r0, .62);
  ctx.beginPath(); chain(ctx, [[-w * .62, topLip + 1, z], [-w * .32, topLip - 4.5, z], [-w * .1, topLip - 5.6, z], [0, topLip - 3.2, z], [w * .1, topLip - 5.6, z], [w * .32, topLip - 4.5, z], [w * .62, topLip + 1, z]], H); ctx.closePath(); paint(ctx, 'rgba(228,136,114,.3)');
  glow(ctx, '255,236,224', H(-w * .12, lip + 5, z), w * .26, 2.3, r0, .9); // moist light

  if (closed) {
    const curve = dense([[-w, corner, z], [-w * .55, dip - 1.4], [0, dip + .4], [w * .55, dip - 1.4], [w, corner]], 5).map(map);
    ctx.beginPath(); trace(ctx, curve); paint(ctx, null, '#4a2622', 1.2);
    ctx.beginPath(); // the pen rests at both corners
    for (const m of [-1, 1]) penStroke(ctx, [[m * (w + 1.6), corner - 1.6], [m * w, corner], [m * w * .82, corner + (dip - corner) * .55]].map(map), 2.4, .4);
    paint(ctx, INK);
  } else {
    const upper = [[-w, corner, z - 8], [-w * .7, up + 1, z], [-w * .3, up, z], [0, up + .8, z], [w * .3, up, z], [w * .7, up + 1, z], [w, corner, z - 8]];
    const lower = [[w, corner, z - 8], [w * lerp(.7, .95, open), lerp(low, low - 7, open), z], [w * .52, low + 2, z], [0, low + 2, z], [-w * .52, low + 2, z], [-w * lerp(.7, .95, open), lerp(low, low - 7, open), z], [-w, corner, z - 8]];
    const hole = () => { ctx.beginPath(); chain(ctx, upper, H); chain(ctx, lower, H, false); ctx.closePath(); };
    hole(); paint(ctx, open < .32 ? '#8c4038' : '#2a1719');
    ctx.save(); ctx.clip();
    const r = rig.rollRad, t = H(0, low + 4, z), k = H(0, up - 4, z), s = .84;
    ctx.beginPath(); ctx.ellipse(t[0], t[1], w * s * .86, open * 24 + 1, r, 0, 7); paint(ctx, '#ec7350');
    ctx.beginPath(); ctx.ellipse(t[0], t[1] + 1, w * s * .62, open * 18, r, 0, 7); paint(ctx, '#f07e59');
    glow(ctx, '255,176,140', H(-w * .1, low - open * 7, z), w * .42, open * 7, r, .75);
    ctx.beginPath(); penStroke(ctx, [H(0, low - open * 14, z), H(.6, low - open * 7, z), H(0, low, z)], 1.5); paint(ctx, '#d65f40');
    ctx.beginPath(); ctx.ellipse(k[0], k[1], w * s * .9, lerp(4 + open * 6.5, 30, grin), r, 0, 7); paint(ctx, '#fbfaf6');
    ctx.beginPath(); trace(ctx, [[-w, corner + 2], [-w * .6, up + 3], [0, up + 2.4], [w * .6, up + 3], [w, corner + 2]].map(map)); paint(ctx, null, 'rgba(120,130,150,.38)', 2.4);
    if (grin > .3) {
      ctx.globalAlpha = clamp((grin - .3) * 3);
      ctx.beginPath(); trace(ctx, [[-w, corner + 4], [-w * .5, lerp(up, low, .55)], [0, lerp(up, low, .62)], [w * .5, lerp(up, low, .55)], [w, corner + 4]].map(map)); paint(ctx, null, '#8390a0', 1.4);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    hole(); paint(ctx, null, '#2a1719', 1.2);
    ctx.beginPath();
    for (const m of [-1, 1]) penStroke(ctx, [[m * (w + 2.4), corner - 2.2], [m * w, corner], [m * w * .92, lerp(corner, low, .28)]].map(map), lerp(2.6, 3.6, open), .45);
    penStroke(ctx, dense([[-w, corner], [-w * .6, up + .6], [0, up + .4], [w * .6, up + .6], [w, corner]], 4).map(map), lerp(1.6, 2.4, open));
    paint(ctx, INK);
  }
  ctx.beginPath(); penStroke(ctx, [[-4.5, lip + 13], [0, lip + 14], [4.5, lip + 13]].map(map), 1.6); paint(ctx, 'rgba(140,74,56,.6)');
}

// Eye outlines as beziers from the inner corner to the outer one.
const LID_OPEN = [-27, 3, -21, -30, 19, -37, 32, 10], LID_REST = [-27, 6, -14, 17, 14, 19, 32, 8], LID_SMILE = [-29, 11, -15, -5, 16, -8, 34, 10];
const LOW_OPEN = [-27, 3, -25, 30, 21, 33, 32, 10];

function drawEye(ctx, rig, m) {
  const v = rig.v, EX = 60, EY = 17;
  const joy = clamp(v.squint), open = clamp((m < 0 ? v.openL : v.openR), 0, 1.25), sad = v.browSad * 6;
  const H = (x, y) => rig.head(m * (EX + x), EY + y, eyeDepth(EX + x, EY + y));
  const shut = mixAll(LID_REST, LID_SMILE, joy), lid = mixAll(shut, LID_OPEN, open);
  const low = mixAll(shut, LOW_OPEN.map((q, i) => (i === 3 || i === 5 ? q - joy * 12 : q)), clamp(open * 1.7));
  lid[1] -= sad * .3; lid[3] -= sad * .4; lid[5] += sad * .7; lid[7] += sad * .5; low[1] = lid[1]; low[7] = lid[7];
  const N = 16, U = [], L = [];
  for (let i = 0; i <= N; i++) { U.push(bezier(lid, i / N)); L.push(bezier(low, i / N)); }
  const up = U.map((p) => H(...p)), lo = L.map((p) => H(...p));

  if (open > .05) {
    const white = () => { ctx.beginPath(); poly(ctx, up); poly(ctx, [...lo].reverse(), false); ctx.closePath(); };
    white(); paint(ctx, '#e9f3f9');
    ctx.save(); ctx.clip();
    // Cool light pools at the outer side, with a faint echo by the nose.
    const c = H(31, 8), g = ctx.createRadialGradient(c[0], c[1], 3, c[0], c[1], 27);
    g.addColorStop(0, 'rgba(104,192,244,.95)'); g.addColorStop(.6, 'rgba(136,208,248,.6)'); g.addColorStop(1, 'rgba(160,220,250,0)');
    ctx.fillStyle = g; ctx.fillRect(c[0] - 28, c[1] - 28, 56, 56);
    ctx.beginPath(); ctx.ellipse(...H(-25, 12), 6, 10, 0, 0, 7); paint(ctx, 'rgba(170,222,248,.45)');
    drawIris(ctx, rig, H, m, clamp(open));
    ctx.beginPath(); trace(ctx, up); paint(ctx, null, 'rgba(40,66,96,.2)', 12); ctx.beginPath(); trace(ctx, up); paint(ctx, null, 'rgba(24,34,54,.34)', 6); // shade under the lid
    if (v.tear > .02) { ctx.beginPath(); trace(ctx, lo); paint(ctx, null, `rgba(196,234,255,${.95 * clamp(v.tear)})`, 8 * clamp(v.tear) + 2); }
    ctx.restore();
    // Lower lid: broken pen line and a few ticks at the outer side.
    const a = clamp(open * 2 - .3);
    ctx.globalAlpha = a; ctx.beginPath();
    penStroke(ctx, L.slice(4, 10).map(([x, y]) => H(x, y + .6)), 1.3);
    for (const i of [11, 13]) { const p = L[i]; penStroke(ctx, [H(p[0] - 1.6, p[1] + 1.2), H(p[0], p[1] + 1.6), H(p[0] + 1.8, p[1] + 1)], 1.6); }
    paint(ctx, '#3a2a30'); ctx.globalAlpha = 1;
  }

  // Upper lashes: one heavy tapered shape, thickest towards the outside.
  const body = lerp(lerp(.5, 1, joy), 1, clamp(open * 1.4)), top = [], bot = [];
  U.forEach(([x, y], i) => {
    const t = i / N, th = lerp(1.2, 8.4, Math.sin(Math.min(1, t * 1.28) * Math.PI / 2) ** 1.2) * lerp(1, .62, clamp((t - .8) * 5)) * body;
    top.push(H(x + t * 1.5, y - th)); bot.push(H(x, y + 1.3));
  });
  const e = U[N], dir = open > .35 ? -1 : lerp(1, -.4, joy);
  ctx.beginPath(); poly(ctx, top); ctx.lineTo(...H(e[0] + 8, e[1] + dir * 5 - 1)); ctx.lineTo(...H(e[0] + 2, e[1] + 2.4)); poly(ctx, bot.reverse(), false); ctx.closePath(); paint(ctx, INK, INK, .6);
  ctx.beginPath();
  const lash = (i, lift, dx, dy, w) => { const [x, y] = U[i]; penStroke(ctx, [H(x, y - lift), H(x + dx * .6, y - lift + dy * .35), H(x + dx, y - lift + dy)], w, .15); };
  lash(N - 1, 4, 8, 2.6 * dir, 4); lash(N - 3, 6, 6, 4.4 * dir, 2.8);
  if (joy > .3 && open < .3) lash(N - 5, 6, 5, 5 * dir, 2.4);
  lash(1, 0, -2.4, 3.6, 1.8); // split hairs by the nose
  paint(ctx, INK);
  if (open < .3 && joy > .3) { // small glints on the closed, smiling lid
    ctx.globalAlpha = clamp((.3 - open) * 5) * joy; ctx.beginPath();
    for (const [i, r] of [[7, 1.7], [8, 2.1], [10, 1.2]]) { const p = H(U[i][0], U[i][1] - 4.6); ctx.moveTo(p[0] + r, p[1]); ctx.ellipse(p[0], p[1], r, r * .75, 0, 0, 7); }
    paint(ctx, '#f2f7fa'); ctx.globalAlpha = 1;
  }

  // Fold above the lid: a thin crease that swells into a tan shadow by the nose.
  const roof = lerp(-15, -34, clamp(open)), nose = lerp(-5, -22, clamp(open));
  ctx.beginPath();
  chain(ctx, [[14, roof - 1], [-2, roof - 5], [-24, roof - 4], [-35, nose - 1], [-38, nose + 5], [-33, nose + 9], [-29, nose + 4], [-24, roof + 5], [-8, roof + 1], [14, roof - 1]], H);
  paint(ctx, 'rgba(214,158,136,.62)');
  glow(ctx, '206,142,118', H(-28, nose + 1), 10, 8, rig.rollRad, .6);
  ctx.beginPath(); penStroke(ctx, dense([[20, roof + 3], [4, roof - 1.4], [-12, roof], [-24, roof + 6], [-30, nose + 4]], 4).map((p) => H(...p)), 1.5, .5); paint(ctx, '#6f4a42');
}

function drawIris(ctx, rig, H, m, open) {
  const v = rig.v, gx = clamp(v.gazeX, -1, 1) * 11 * m - 2, gy = clamp(v.gazeY, -1, 1) * 7 + .5;
  const c = H(gx, gy), ex = H(15 + gx, gy), ey = H(gx, 19 + gy);
  const rx = Math.hypot(ex[0] - c[0], ex[1] - c[1]), ry = Math.hypot(ey[0] - c[0], ey[1] - c[1]);
  const oval = (x, y, a, b, color, line, w) => { ctx.beginPath(); ctx.ellipse(x, y, a, b, 0, 0, 7); paint(ctx, color, line, w); };
  ctx.save();
  ctx.translate(c[0], c[1]); ctx.rotate(rig.rollRad); ctx.scale(rx / 16, ry / 21);
  // Smoky, nearly black iris: depth comes from haze, not from lines.
  oval(0, 0, 16, 21, '#1d1e21', '#0a0b0d', 2);
  ctx.save(); ctx.beginPath(); ctx.ellipse(0, 0, 15.2, 20.2, 0, 0, 7); ctx.clip();
  glow(ctx, '150,154,158', [0, 15], 15, 10, 0, .85);   // light pooling at the bottom
  glow(ctx, '104,100,100', [-8, 5], 9, 13, .3, .6); glow(ctx, '84,82,88', [9, 4], 8, 13, -.3, .6);
  glow(ctx, '112,84,76', [-7, -5], 7, 8, 0, .4);       // a little warmth in the dark
  glow(ctx, '190,196,202', [4, 15], 6, 3.4, -.2, .5);
  glow(ctx, '0,0,0', [0, -17], 22, 14, 0, .95);        // shadow of the lid
  ctx.restore();
  oval(.4, 2, 4.4 * v.pupil, 7.2 * v.pupil, '#050506');
  glow(ctx, '0,0,0', [.4, 2], 8 * v.pupil, 11 * v.pupil, 0, .7);
  const glint = lerp(3, -9.8, open) - gy * .5; // the catchlight stays clear of the lid
  glow(ctx, '120,190,226', [-2.6, glint], 9, 9.6, 0, .6);
  oval(-2.6, glint, 4.7, 5.4, '#b9e2f4'); glow(ctx, '255,255,255', [-3, glint - .6], 5, 5.6, 0, 1);
  glow(ctx, '214,232,242', [6.6, 11], 2.6, 3, 0, .8);
  ctx.restore();
}

export function drawBrows(ctx, rig) {
  const v = rig.v;
  ctx.beginPath();
  for (const m of [-1, 1]) {
    const y = -39 - v.browY * 11, inner = -v.browSad * 13 + v.browAngry * 13, outer = v.browSad * 5 - v.browAngry * 6, x0 = 30 - v.browAngry * 6;
    const pts = [x0, y + 1 + inner, 44, y - 6 + inner * .4, 64, y - 6 + outer * .4, 88, y + 7 + outer], q = [];
    for (let i = 0; i <= 12; i++) q.push(rig.head(...((p) => [m * p[0], p[1]])(bezier(pts, i / 12))));
    penStroke(ctx, q, 5.2, .22);
    // Loose brush hairs where the stroke begins
    penStroke(ctx, [rig.head(m * (x0 - 3), y + 4 + inner), rig.head(m * (x0 + 4), y + .6 + inner * .9), rig.head(m * (x0 + 14), y - 2.6 + inner * .6)], 2.4, .7);
  }
  paint(ctx, INK);
  if (v.browAngry > .4) { // a playful pinch between the brows
    ctx.globalAlpha = clamp((v.browAngry - .4) * 1.6); ctx.beginPath();
    for (const m of [-1, 1]) penStroke(ctx, [rig.head(m * 9, -33), rig.head(m * 7, -27), rig.head(m * 8, -20)], 1.7);
    paint(ctx, '#7d5145'); ctx.globalAlpha = 1;
  }
}
