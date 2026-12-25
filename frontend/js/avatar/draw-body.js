// Paints Lucie's neck, top, cardigan and hands: flat cel colour, soft folds and
// tapered pen lines. x is measured from the body's centre line and mapped
// through rig.body().
import { clamp, dense, lerp, penStroke, poly, resample, ribbonPath, trace } from './math.js';
import { glow } from './soft.js';

export const SKIN = { base: '#dfdad5', shade: '#d88f6b', line: '#33262a', soft: '#b07060' };
const CARDIGAN = { base: '#b4daf9', shade: '#8dbde6', deep: '#6fa3cb', lining: '#45bce6', liningDeep: '#2a93c4', line: '#3b5468' };
const TOP = { base: '#70c2d5', shade: '#2a9fbb', line: '#2c6476' };

const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

/** Stroke/fill a chain of cubic points [p0, c, c, p, c, c, p ...]. */
export function chain(ctx, pts, map, move = true) {
  const q = pts.map((p) => map(p[0], p[1], p[2]));
  if (move) ctx.moveTo(q[0][0], q[0][1]); else ctx.lineTo(q[0][0], q[0][1]);
  for (let i = 1; i + 2 < q.length; i += 3) {
    ctx.bezierCurveTo(q[i][0], q[i][1], q[i + 1][0], q[i + 1][1], q[i + 2][0], q[i + 2][1]);
  }
}

/** Closed left/right symmetric shape from its right-hand edge. */
export function symmetric(ctx, pts, map) {
  ctx.beginPath();
  chain(ctx, pts, map);
  chain(ctx, pts.map(([x, y, z]) => [-x, y, z]).reverse(), map, false);
  ctx.closePath();
}

export function paint(ctx, fill, line, width = 1.8) {
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (line) { ctx.strokeStyle = line; ctx.lineWidth = width; ctx.stroke(); }
}

const mapper = (rig) => (x, y, z = 0) => rig.body(500 + x, y, z);
/** Pen lines given as [width, heaviest point, ...points], one fill for all. */
function pen(ctx, lines, map, color) {
  ctx.beginPath();
  for (const [w, heavy, ...pts] of lines) penStroke(ctx, dense(pts, 4).map(([x, y]) => map(x, y, 20)), w, heavy);
  paint(ctx, color);
}
/** Closed smooth patch, e.g. a fold shadow. */
function patch(ctx, pts, map, color) {
  ctx.beginPath(); trace(ctx, pts.map(([x, y]) => map(x, y, 20)), true); paint(ctx, color);
}

export function drawNeck(ctx, rig) {
  const B = mapper(rig), H = (x, y, z) => rig.head(x, y, z);
  // Back of the collar, then neck and chest
  symmetric(ctx, [[0, 552], [40, 546], [84, 546], [108, 562], [112, 596], [104, 630], [90, 650], [60, 650], [30, 650], [0, 650]], B); paint(ctx, CARDIGAN.liningDeep);
  ctx.beginPath();
  ctx.moveTo(...H(-48, 110, 0));
  chain(ctx, [[-39, 562], [-41, 584], [-62, 592], [-98, 602]], B, false);
  ctx.lineTo(...B(-92, 690)); ctx.lineTo(...B(92, 690));
  chain(ctx, [[98, 602], [62, 592], [41, 584], [39, 562]], B, false);
  ctx.lineTo(...H(48, 110, 0)); ctx.closePath();
  paint(ctx, SKIN.base, SKIN.line);
  ctx.save(); ctx.clip();
  // Hard-edged shadow under the jaw, with a thin glow along its border
  const edge = [[-112, 598], [-84, 594], [-72, 602], [-58, 606], [-46, 617], [-32, 619], [-21, 625], [-15, 632], [-4, 629], [10, 631], [22, 624], [38, 622], [50, 612], [64, 607], [80, 594], [112, 598]];
  for (const [dy, color] of [[2.6, '#f0b393'], [0, SKIN.shade]]) {
    ctx.beginPath(); poly(ctx, [[-112, 530], ...edge.map(([x, y]) => [x, y + dy]), [112, 530]].map(([x, y]) => B(x, y, 20))); ctx.closePath(); paint(ctx, color);
  }
  patch(ctx, [[-40, 545], [-20, 572], [0, 582], [20, 572], [40, 545], [0, 540]], B, '#d18560');
  for (const m of [-1, 1]) glow(ctx, '236,186,166', B(m * 62, 640, 20), 34, 16, m * -.2, .8);
  glow(ctx, '250,240,230', B(0, 645, 20), 18, 14, 0, .7);
  ctx.restore();
  pen(ctx, [
    [1.7, .3, [-88, 610], [-62, 620], [-38, 622], [-24, 632], [-17, 645]], [1.7, .3, [88, 610], [62, 620], [40, 622], [28, 632], [21, 644]],
    [1.2, .5, [-50, 630], [-36, 634], [-27, 641]], [1.2, .5, [52, 630], [38, 634], [30, 641]],
  ], B, '#8a5a4c');
  pen(ctx, [[1.7, .3, [-40, 556], [-39, 572], [-43, 588]], [1.7, .3, [40, 556], [39, 572], [43, 588]], [1.2, .5, [-6, 640], [-4, 648], [-5, 654]]], B, '#7a4534');
}

export function drawTop(ctx, rig) {
  const B = mapper(rig);
  symmetric(ctx, [[0, 657, 40], [34, 656, 36], [62, 642, 20], [90, 608, 0], [110, 640, 0], [118, 700, 0], [118, 940, 0], [80, 950, 0], [40, 950, 0], [0, 950, 0]], B);
  paint(ctx, TOP.base, TOP.line);
  // Folds: a deep one falling from the neckband, softer ones around it
  patch(ctx, [[46, 668], [38, 690], [24, 710], [14, 742], [22, 738], [38, 712], [50, 684]], B, TOP.shade);
  patch(ctx, [[-52, 668], [-44, 686], [-34, 696], [-44, 676]], B, TOP.shade);
  patch(ctx, [[72, 700], [58, 744], [46, 800], [60, 800], [74, 760]], B, 'rgba(56,160,188,.4)');
  patch(ctx, [[-72, 690], [-64, 744], [-48, 806], [-70, 806], [-78, 750]], B, 'rgba(56,160,188,.35)');
  pen(ctx, [
    [1.6, .2, [-52, 672], [-40, 694], [-26, 712], [-16, 726]], [1.5, .2, [50, 670], [40, 694], [26, 716], [15, 744]],
    [1.1, .4, [-66, 690], [-58, 722], [-46, 750]], [1, .4, [62, 700], [54, 736], [40, 776]],
  ], B, TOP.line);
  // Ribbed neckband
  symmetric(ctx, [[0, 657, 40], [34, 656, 36], [62, 642, 20], [90, 608, 0], [94, 614, 0], [96, 620, 0], [98, 626, 0], [68, 660, 20], [36, 676, 36], [0, 677, 40]], B);
  paint(ctx, '#86d0e0', TOP.line, 1.3);
  ctx.beginPath();
  for (const x of [-78, -64, -50, -37, -25, -13, -2, 9, 21, 33, 46, 60, 74]) {
    const y = 676 - (x / 98) ** 2 * 48, strong = x === -13 || x === 9 ? 2 : 1;
    penStroke(ctx, [B(x, y, 38), B(x * .98, y - 7, 38), B(x * .95, y - 15, 38)], strong, .2);
  }
  paint(ctx, TOP.line);
}

export function drawCardigan(ctx, rig) {
  const B = mapper(rig), cloth = CARDIGAN.base;
  for (const m of [-1, 1]) {
    const F = (x, y, z) => B(m * x, y, z);
    // Turned-out lining at the neck
    ctx.beginPath();
    chain(ctx, [[40, 545], [62, 538], [92, 542], [118, 556], [116, 588], [100, 612], [80, 632], [80, 604], [66, 570], [40, 545]], F);
    ctx.closePath(); paint(ctx, CARDIGAN.lining, CARDIGAN.line, 1.4);
    patch(ctx, [[66, 556], [84, 574], [88, 606], [80, 626], [79, 596]], F, CARDIGAN.liningDeep);
    ctx.beginPath();
    chain(ctx, [[80, 556], [90, 580], [84, 620], [78, 670], [75, 730], [73, 830], [68, 950]], F);
    chain(ctx, [[196, 950], [190, 800], [186, 720], [190, 660], [190, 600], [168, 562], [136, 552], [116, 546], [96, 546], [80, 556]], F, false);
    ctx.closePath(); paint(ctx, cloth, CARDIGAN.line, 1.5);
    patch(ctx, [[84, 660], [90, 720], [88, 800], [76, 830], [80, 740]], F, 'rgba(120,172,218,.34)');
    patch(ctx, [[126, 700], [118, 744], [112, 800], [122, 836], [134, 780], [132, 730]], F, CARDIGAN.shade);
    pen(ctx, [[1.2, .4, [90, 566], [97, 596], [91, 640], [87, 700], [84, 770], [80, 840]]], F, CARDIGAN.line);
  }
}

/** Point on a sleeve: t along it, u across it (+1 = the outward side). */
const onTube = (rows, sx) => (t, u) => {
  const f = clamp(t) * (rows.length - 1), i = Math.min(rows.length - 2, Math.floor(f)), a = rows[i], b = rows[i + 1], k = f - i;
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, w = lerp(a[2], b[2], k) / 2 * u * -sx;
  return [lerp(a[0], b[0], k) - dy / l * w, lerp(a[1], b[1], k) + dx / l * w];
};
const edgeLine = (T, u, from, to) => { const q = []; for (let i = 0; i <= 14; i++) q.push(T(lerp(from, to, i / 14), u)); return q; };

export function drawUpperArm(ctx, { S, E, sx }) {
  const cloth = CARDIGAN.base, R = 56;
  const rows = resample([S, mix(S, E, .5), E], [R * 2, 118, 102], 8), T = onTube(rows, sx);
  // How far the arm is lifted from hanging: only then does it part from the body.
  const down = Math.atan2(E[1] - S[1], E[0] - S[0]), raised = clamp(Math.abs(down - Math.PI / 2) * 2.4 - .3);
  ctx.beginPath(); ctx.arc(E[0], E[1], 51, 0, 7); paint(ctx, cloth, CARDIGAN.line, 1.5);
  ctx.beginPath(); ctx.arc(S[0], S[1], R, 0, 7); paint(ctx, cloth);
  ctx.beginPath(); ribbonPath(ctx, rows); paint(ctx, cloth);
  ctx.beginPath(); ctx.arc(S[0], S[1], R - .5, down - sx * Math.PI / 2, down - sx * Math.PI * 1.04, sx > 0); paint(ctx, null, CARDIGAN.line, 1.5);
  const tilt = down - Math.PI / 2;
  glow(ctx, '232,246,255', T(.1, .1), 38, 46, tilt, .5);      // light on the shoulder
  glow(ctx, '92,144,196', T(.6, -.62), 18, 74, tilt, .24);     // the inside falls into shade
  // One long teardrop fold, and wedges gathering above the elbow
  patch(ctx, [[.07, .04], [.12, -.12], [.28, -.1], [.52, -.2], [.34, .08], [.16, .18]], T, CARDIGAN.shade);
  patch(ctx, [[.1, .03], [.18, -.06], [.36, -.08], [.24, .06]], T, CARDIGAN.deep);
  patch(ctx, [[.5, .1], [.62, -.04], [.84, -.3], [1, -.36], [1, -.1], [.8, .02]], T, CARDIGAN.shade);
  patch(ctx, [[.56, .84], [.66, .6], [.84, .24], [1, .12], [1, .4], [.84, .62]], T, CARDIGAN.shade);
  patch(ctx, [[.66, .56], [.8, .34], [.96, .2], [.9, .42]], T, CARDIGAN.deep);
  ctx.beginPath(); penStroke(ctx, edgeLine(T, 1, 0, 1), 1.9, .5); paint(ctx, CARDIGAN.line);
  if (raised > 0) { ctx.globalAlpha = raised; ctx.beginPath(); penStroke(ctx, edgeLine(T, -1, .1, 1), 2.4, .6); paint(ctx, CARDIGAN.line); ctx.globalAlpha = 1; }
  pen(ctx, [
    [1.5, .4, [.2, .97], [.32, .6], [.44, .2], [.56, -.06]], [1.4, .5, [.16, .36], [.34, .1], [.56, -.18], [.78, -.26], [1, -.24]],
    [1.1, .4, [1, .66], [.86, .5], [.74, .3]],
  ], T, CARDIGAN.line);
}

export function drawForearm(ctx, arm) {
  const { E, W, sx, rot } = arm;
  const dx = W[0] - E[0], dy = W[1] - E[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
  // Wide sleeve opening: far rim and lining, then the arm, then the near side.
  const hem = mix(E, W, .64), angle = Math.atan2(uy, ux);
  const rows = resample([E, mix(E, W, .34), hem], [100, 104, 112], 7), T = onTube(rows, sx), cloth = CARDIGAN.base;
  ctx.beginPath(); ctx.arc(E[0], E[1], 50, 0, 7); paint(ctx, cloth);
  ctx.beginPath(); ribbonPath(ctx, rows); paint(ctx, cloth);
  glow(ctx, '232,246,255', T(.55, .45), 30, l * .34, angle + Math.PI / 2, .7);
  glow(ctx, '92,144,196', T(.5, -.5), 24, l * .4, angle + Math.PI / 2, .5);
  patch(ctx, [[.02, -.2], [.2, -.5], [.5, -.62], [.8, -.6], [.7, -.86], [.3, -.95], [.04, -.8]], T, CARDIGAN.shade);
  patch(ctx, [[.06, .3], [.2, .16], [.42, .2], [.6, .34], [.4, .42], [.18, .5]], T, CARDIGAN.shade);
  patch(ctx, [[.1, .34], [.22, .24], [.38, .28], [.26, .38]], T, CARDIGAN.deep);
  ctx.beginPath(); penStroke(ctx, edgeLine(T, 1, .06, 1), 2.6, .7); penStroke(ctx, edgeLine(T, -1, .06, 1), 2.6, .7); paint(ctx, CARDIGAN.line);
  pen(ctx, [
    [1.4, .3, [0, .1], [.18, .12], [.42, .18], [.62, .32]], [1.4, .3, [.02, -.3], [.2, -.46], [.48, -.6], [.76, -.6]],
    [1.1, .4, [.04, .62], [.2, .56], [.38, .6]], [1, .4, [.5, -.1], [.68, -.06], [.84, .02]],
    [1.3, .5, [.86, 1], [.9, .5], [.91, 0], [.9, -.5], [.86, -1]], // edge of the turned cuff
  ], T, CARDIGAN.line);
  ctx.beginPath(); ctx.ellipse(hem[0], hem[1], 17, 56, angle, 0, 7); paint(ctx, CARDIGAN.lining, CARDIGAN.line, 1.6);
  ctx.beginPath(); ctx.ellipse(hem[0] - ux * 5, hem[1] - uy * 5, 9, 46, angle, 0, 7); paint(ctx, CARDIGAN.liningDeep);
  // Forearm, curving into the hand so the wrist reads as one form
  const hx = Math.sin(rot), hy = -Math.cos(rot);
  const skin = resample([mix(E, W, .61), mix(E, W, .78), [W[0] - ux * 13 - hx * 2, W[1] - uy * 13 - hy * 2], [W[0] + hx * 8, W[1] + hy * 8], [W[0] + hx * 24, W[1] + hy * 24]], [50, 45, 38, 36, 40], 5);
  ctx.beginPath(); ribbonPath(ctx, skin); paint(ctx, SKIN.base);
  const K = onTube(skin, sx);
  patch(ctx, [[0, -1], [.12, -.5], [.3, -.6], [.5, -.78], [.4, -1]], K, 'rgba(226,150,116,.5)');
  glow(ctx, '214,150,128', K(.32, -.42), 9, l * .13, angle + Math.PI / 2, .7);
  glow(ctx, '252,244,238', K(.34, .3), 9, l * .13, angle + Math.PI / 2, .8);
  ctx.beginPath(); penStroke(ctx, edgeLine(K, 1, 0, .94), 2.6, .4); penStroke(ctx, edgeLine(K, -1, 0, .94), 2.6, .4); paint(ctx, SKIN.line);
  // The hand turns edge-on as it settles against her cheek.
  const turned = clamp((arm.cheek - .55) * 4);
  if (turned < 1) { if (arm.back > .5) drawBackHand(ctx, W, rot, sx, arm); else drawHand(ctx, W, rot, sx, arm); }
  if (turned > 0) { ctx.globalAlpha = turned; drawCheekHand(ctx, W, rot, sx); ctx.globalAlpha = 1; }
}

// ── Hands ─────────────────────────────────────────────────────────────────

// index, middle, ring, pinky, thumb: base x, base y, length, width
const FINGER = [[-14.6, -50, 52, 12.4], [-4.8, -54, 58, 12.8], [5.6, -52, 53, 12.2], [14.8, -45, 42, 10.8], [-15, -15, 47, 14]];
const TAPER = [1.02, 1, .98, .9, .84, .62];

/** Outline of a finger with a rounded tip, from its centre line. */
function fingerPath(ctx, rows, close) {
  const a = [], b = [], last = rows.length - 1;
  rows.forEach((r, i) => {
    const p = rows[Math.max(0, i - 1)], q = rows[Math.min(last, i + 1)], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, w = r[2] / 2;
    a.push([r[0] - dy / l * w, r[1] + dx / l * w]); b.push([r[0] + dy / l * w, r[1] - dx / l * w]);
  });
  const p = rows[last - 1], e = rows[last], dx = e[0] - p[0], dy = e[1] - p[1], l = Math.hypot(dx, dy) || 1, r = e[2] * .62;
  poly(ctx, a);
  ctx.bezierCurveTo(a[last][0] + dx / l * r, a[last][1] + dy / l * r, b[last][0] + dx / l * r, b[last][1] + dy / l * r, b[last][0], b[last][1]);
  poly(ctx, b.reverse(), false);
  if (close) ctx.closePath();
}

function drawHand(ctx, W, rot, sx, { face, fingers }) {
  ctx.save();
  ctx.translate(W[0], W[1]); ctx.rotate(rot);
  const flip = Math.sign(face || 1) * Math.max(.5, Math.min(1, Math.abs(face)));
  ctx.scale(flip * sx * 1.16, 1.16);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const digits = FINGER.map(([bx, by, len, w], i) => {
    const [ang, bend, curl] = [fingers[i * 3], fingers[i * 3 + 1], fingers[i * 3 + 2]];
    const c = clamp(curl, -.3, 1), a1 = ang * Math.PI / 180, a2 = a1 + bend * .55 * Math.PI / 180, a3 = a1 + bend * Math.PI / 180;
    const l1 = len * .46 * (1 - .4 * c), l2 = len * .30 * (1 - .86 * c), l3 = len * .24 * (1 - .95 * c);
    const p0 = [bx - Math.sin(a1) * 9, by + Math.cos(a1) * 9];
    const p1 = [bx + Math.sin(a1) * l1, by - Math.cos(a1) * l1];
    const p2 = [p1[0] + Math.sin(a2) * l2, p1[1] - Math.cos(a2) * l2];
    const p3 = [p2[0] + Math.sin(a3) * l3, p2[1] - Math.cos(a3) * l3];
    const folded = c > .6, widths = TAPER.map((k) => w * (folded ? lerp(k, 1.02, .7) : k));
    return { rows: resample([p0, [bx, by], p1, mix(p1, p2, .5), p2, p3], widths, 3), p1, p2, p3, a: a3, w, folded };
  });
  const digit = (d) => {
    ctx.beginPath(); fingerPath(ctx, d.rows); paint(ctx, SKIN.base, SKIN.line, 1.5);
    const [x, y] = d.p3, s = Math.sin(d.a), c = -Math.cos(d.a);
    if (d.folded) { // creases of a bent finger
      ctx.beginPath(); ctx.arc(d.p2[0], d.p2[1] + 5, d.w * .32, .3, 2.8); paint(ctx, null, SKIN.soft, 1.2);
      ctx.beginPath(); ctx.ellipse(d.p2[0], d.p2[1] - 2, d.w * .3, 2.6, 0, 0, 7); paint(ctx, 'rgba(239,178,152,.6)');
      return;
    }
    // Rounded by light on one side, blood showing at the tip and joints
    const mid = [(d.p1[0] + d.p2[0]) / 2, (d.p1[1] + d.p2[1]) / 2];
    glow(ctx, '218,158,138', [mid[0] + d.w * .3, mid[1]], d.w * .32, 17, d.a, .75);
    glow(ctx, '253,246,240', [mid[0] - d.w * .16, mid[1]], d.w * .24, 15, d.a, .85);
    glow(ctx, '236,142,122', [x - s * 2, y - c * 2], d.w * .46, 8.5, d.a, .5);
    glow(ctx, '236,156,136', d.p1, d.w * .5, 5, d.a, .28);
    if (face < 0) { // back of the hand: nail and knuckle
      ctx.beginPath(); ctx.ellipse(x, y, d.w * .23, 4.4, d.a, 0, 7); paint(ctx, '#f6e2dc', '#c49486', .7); glow(ctx, '255,255,255', [x - 1, y - 1], 1.4, 2.8, d.a, .9);
    }
    ctx.beginPath();
    for (const p of [d.p1, d.p2]) penStroke(ctx, [[p[0] - d.w * .28, p[1] + .8], [p[0], p[1] - .5], [p[0] + d.w * .26, p[1] + .8]], 1.2);
    paint(ctx, 'rgba(170,104,82,.75)');
  };
  const palm = () => {
    ctx.moveTo(-16, 4);
    ctx.bezierCurveTo(-18, -8, -23, -20, -21.4, -46);
    ctx.bezierCurveTo(-18, -59, 17, -60, 20.6, -44);
    ctx.bezierCurveTo(24, -22, 18.5, -8, 16, 4);
  };
  const thumbInFront = digits[4].folded || fingers[14] > .22;
  if (!thumbInFront) digit(digits[4]);
  ctx.beginPath(); palm(); paint(ctx, null, SKIN.line, 2.6);
  for (const i of [3, 2, 1, 0]) digit(digits[i]);
  ctx.beginPath(); palm(); ctx.lineTo(14, 10); ctx.lineTo(-14, 10); ctx.closePath(); paint(ctx, SKIN.base);
  // Short lines where the fingers part, then the modelling of the palm or back
  ctx.beginPath();
  for (const [x, y] of [[-9.8, -56], [.4, -58], [10.4, -54]]) penStroke(ctx, [[x, y - 3], [x + .3, y + 4], [x + .9, y + 11]], 1.8, .1);
  paint(ctx, SKIN.line);
  if (face > 0) {
    glow(ctx, '236,160,138', [-11, -20], 12, 22, .25, .75); glow(ctx, '236,160,138', [12, -22], 9, 22, -.1, .7); glow(ctx, '252,244,238', [2, -28], 9, 14, 0, .8);
    ctx.beginPath();
    penStroke(ctx, dense([[-16, -38], [-5, -33], [-2, -20], [-6, -4]], 4), 1.7, .3);
    penStroke(ctx, dense([[17, -38], [6, -31], [-9, -40]], 4), 1.5, .4); penStroke(ctx, dense([[15, -30], [4, -24], [-5, -28]], 4), 1.2, .4);
    paint(ctx, SKIN.soft);
  } else {
    for (const q of [[-14, -47], [-4.6, -50], [5.4, -48.5], [14, -42]]) glow(ctx, '234,150,130', q, 6, 6.5, 0, .42);
    glow(ctx, '252,245,240', [-5, -28], 11, 20, .1, .8); glow(ctx, '214,156,138', [15, -24], 7, 22, 0, .6);
    ctx.beginPath();
    for (const [x, y] of [[-8, -40], [1, -42], [10, -38]]) penStroke(ctx, [[x, y], [x * .8, y + 9], [x * .62, y + 18]], 1.1, .2);
    paint(ctx, 'rgba(170,104,82,.6)');
  }
  if (thumbInFront) digit(digits[4]);
  ctx.restore();
}

// The back of her hand, drawn once open and once closed on something. Each
// finger is blended between the two by its own curl, so they fold in turn.
// +x is the thumb side, the wrist is at the origin.
const BACK = [ // [open spine, closed spine, widths]
  [[[22, -62], [27, -98], [23, -127], [12, -151]], [[21, -62], [27, -93], [13, -111], [-6, -102]], [19, 17.5, 15.5, 11]],
  [[[8, -68], [10, -109], [4, -139], [-8, -163]], [[7, -68], [10, -100], [-6, -113], [-22, -99]], [19, 18, 16, 11]],
  [[[-7, -66], [-8, -104], [-15, -132], [-27, -153]], [[-7, -66], [-9, -95], [-24, -102], [-34, -85]], [18, 17, 15, 10.5]],
  [[[-20, -56], [-26, -87], [-33, -109], [-44, -126]], [[-20, -56], [-27, -79], [-39, -82], [-42, -65]], [16, 14.5, 13, 9]],
];
const BACK_THUMB = [[[12, -26], [31, -56], [38, -84], [34, -108]], [[12, -26], [30, -54], [27, -82], [10, -99]], [21, 18, 16, 11]];
const GROOVES = [[[16, -86], [14, -70], [9, -48]], [[1, -89], [0, -72], [-2, -50]], [[-14, -81], [-14, -66], [-13, -46]]];

function drawBackHand(ctx, W, rot, sx, { fingers }) {
  ctx.save();
  ctx.translate(W[0], W[1]); ctx.rotate(rot); ctx.scale(sx, 1);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const digit = ([open, shut, widths], i) => {
    const g = clamp(fingers[i * 3 + 2] / .5), pts = open.map((p, j) => mix(p, shut[j], g)), rows = resample(pts, widths, 5);
    ctx.beginPath(); fingerPath(ctx, rows); paint(ctx, SKIN.base, SKIN.line, 1.35);
    const at = (t) => rows[Math.round(t * (rows.length - 1))], a = (t) => { const p = at(Math.max(0, t - .12)), q = at(Math.min(1, t + .12)); return Math.atan2(q[0] - p[0], p[1] - q[1]); };
    const m = at(.42), j = at(.6), e = at(1), ae = a(1), w = widths[1];
    // The underside turns away from the light; the top edge catches it.
    glow(ctx, '208,150,132', [m[0] - w * .28, m[1]], w * .34, 24, a(.42), .75);
    glow(ctx, '252,246,241', [m[0] + w * .14, m[1]], w * .28, 24, a(.42), .85);
    glow(ctx, '236,158,138', j, w * .5, 6, a(.6), .5);
    glow(ctx, '236,142,122', e, w * .5, 9, ae, .55);
    ctx.beginPath(); // skin gathers over the middle and end joints
    for (const [t, k] of [[.36, .3], [.4, .22], [.7, .22]]) { const p = at(t), n = a(t), c = Math.cos(n) * w * k, s = Math.sin(n) * w * k; penStroke(ctx, [[p[0] - c, p[1] - s + 1], [p[0], p[1] - 1], [p[0] + c, p[1] + s + 1]], 1.1); }
    paint(ctx, 'rgba(160,98,82,.6)');
    if (i < 4 && g < .75) { // nail: bed, pale tip, shine
      const n = [e[0] + Math.sin(ae) * 1.5, e[1] - Math.cos(ae) * 1.5], before = ctx.globalAlpha;
      ctx.globalAlpha = before * clamp((.75 - g) * 4);
      ctx.beginPath(); ctx.ellipse(n[0], n[1], 3.5, 6.2, ae, 0, 7); paint(ctx, '#f0cfc6', '#b98476', .8);
      ctx.beginPath(); ctx.ellipse(n[0] + Math.sin(ae) * 4.2, n[1] - Math.cos(ae) * 4.2, 2.9, 1.6, ae, 0, 7); paint(ctx, '#fbf3ee');
      glow(ctx, '255,255,255', [n[0] + 1, n[1]], 1.5, 4, ae, .95);
      ctx.globalAlpha = before;
    }
  };
  digit(BACK_THUMB, 4);
  for (const i of [3, 2, 1, 0]) digit(BACK[i], i);
  // Back of the hand: one unbroken form from the wrist into the knuckles
  const thumbSide = dense([[18, -14], [21, -30], [29, -48], [31.5, -68]], 5), littleSide = dense([[-28, -62], [-27, -46], [-22, -28], [-18, -14]], 5);
  ctx.beginPath(); poly(ctx, thumbSide); poly(ctx, dense([[31.5, -68], [20, -75], [8, -80], [-7, -77], [-20, -68], [-28, -62]], 4), false); poly(ctx, littleSide, false); ctx.lineTo(-16, 2); ctx.lineTo(16, 2); ctx.closePath(); paint(ctx, SKIN.base);
  glow(ctx, '208,150,132', [-20, -38], 9, 34, .1, .7);
  glow(ctx, '253,247,242', [9, -42], 14, 34, .12, .85);
  for (const [q, r] of [[[21, -69], 8], [[8, -75], 8.5], [[-7, -72], 8], [[-20, -62], 7]]) { glow(ctx, '236,156,138', q, r, r, 0, .55); glow(ctx, '255,248,243', [q[0] + 1.5, q[1] - 2], r * .7, r * .5, 0, .35); }
  ctx.beginPath(); penStroke(ctx, thumbSide, 1.9, .5); penStroke(ctx, littleSide, 1.9, .5);
  for (const g of GROOVES) penStroke(ctx, dense(g, 4), 2.3, .12); // tendons run back from between the fingers
  paint(ctx, SKIN.line);
  ctx.beginPath();
  for (const q of [[[17, -60], [14, -48], [10, -34]], [[3, -64], [2, -50], [1, -36]], [[-10, -60], [-9, -48], [-7, -36]], [[-9, -12], [0, -9], [10, -12]], [[24, -44], [19, -40], [13, -39]]]) penStroke(ctx, q, 1.2, .3);
  paint(ctx, 'rgba(170,112,96,.5)');
  ctx.restore();
}

// Seen edge-on, cupping her cheek: fingers together along the jaw and ear.
// x points away from the face, the wrist is at the origin.
const CUP_FINGERS = dense([[21, 6], [30, -15], [51, -45], [67, -64], [77, -87], [85, -114], [86, -140], [87, -164], [84, -174]])
  .concat(dense([[84, -174], [78, -172], [72, -158], [67, -147]]), dense([[67, -147], [61, -148], [56, -136], [54, -118], [51, -96], [38, -74], [22, -60]]));
const CUP_THUMB = dense([[4, -44], [22, -66], [38, -84], [48, -100], [53, -112], [49, -118], [42, -115], [30, -99], [17, -80], [-6, -61], [-20, -42], [-23, -19], [-20, 6]]);
const CUP_LINES = [
  [1.4, .3, [82, -168], [81, -140], [79, -112], [70, -84], [62, -66]], [1.5, .3, [67, -147], [66, -122], [62, -98], [54, -76], [50, -66]],
  [1.1, .3, [76, -160], [74, -128], [71, -104], [60, -78]],
].map(([w, h, ...p]) => [w, h, dense(p, 5)]);

function drawCheekHand(ctx, W, rot, sx) {
  ctx.save();
  ctx.translate(W[0], W[1]); ctx.rotate(rot); ctx.scale(sx, 1);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); poly(ctx, CUP_FINGERS); ctx.lineTo(-16, -30); ctx.lineTo(-16, 8); ctx.closePath(); paint(ctx, SKIN.base);
  ctx.beginPath(); poly(ctx, CUP_FINGERS); paint(ctx, null, SKIN.line, 1.4);
  glow(ctx, '252,246,241', [58, -92], 7, 40, -.3, .7);
  for (const q of [[82, -164], [66, -140]]) glow(ctx, '236,142,122', q, 4, 9, -.1, .4);
  ctx.beginPath(); for (const [w, h, p] of CUP_LINES) penStroke(ctx, p, w, h); paint(ctx, SKIN.line);
  ctx.beginPath(); poly(ctx, CUP_THUMB); ctx.lineTo(10, 8); ctx.closePath(); paint(ctx, SKIN.base);
  ctx.beginPath(); poly(ctx, CUP_THUMB); paint(ctx, null, SKIN.line, 1.4);
  glow(ctx, '236,146,126', [46, -106], 6, 13, .7, .8); glow(ctx, '236,160,138', [8, -48], 12, 24, .75, .7); glow(ctx, '252,246,241', [-6, -22], 10, 20, .1, .8);
  ctx.beginPath(); penStroke(ctx, dense([[34, -82], [29, -77], [22, -76]], 4), 1.3); penStroke(ctx, dense([[24, -8], [16, -4], [10, -5]], 4), 1.3); paint(ctx, SKIN.soft);
  ctx.restore();
}
