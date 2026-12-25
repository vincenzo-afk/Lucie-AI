// Lucie's hair. The drawing (outlines, pen lines, glints) is authored once in
// head space, then bound to simulated strands: every point rides on the head
// and is bent by whatever its strand is doing. At rest the drawing is exact;
// in motion it follows the physics. Nothing here moves unless the head, a hand
// or a breath of air moves it.
import { clamp, dense, lerp, resample } from './math.js';

const ROWS = 5; // samples per spine segment

/** Depth of the hair surface at a head-local point. */
const depth = (x, y) => 130 * Math.sqrt(Math.max(0, 1 - (x / 172) ** 2 - (Math.min(y, 0) / 228) ** 2)) * lerp(1, .55, clamp(y / 240));

export class Strand {
  /** pts: head-local spine; stiff: 0 loose .. 1 rigid; art: { name: [items] } */
  constructor({ pts, stiff = .3, art, parent = null, swing = 0 }) {
    this.pts = pts; this.stiff = stiff; this.lift = 0; this.parent = parent; this.swing = swing;
    this.z = pts.map(([x, y]) => depth(x, y));
    this.flat = pts.map(() => 0);
    this.p = null;
    const spine = this.spine = resample(pts, this.flat, ROWS);
    if (parent) this.hung = pts.map((q) => parent.bind(q, parent.spine));
    this.art = {};
    for (const name in art) this.art[name] = art[name].map((item) => ({ ...item, bound: item.pts.map((q) => this.bind(q, spine)), at: null }));
  }

  /** Attach a point to the closest place on the spine: [x, y, z, row, fraction]. */
  bind([x, y], spine) {
    let best = Infinity, row = 0, frac = 0;
    for (let i = 0; i < spine.length - 1; i++) {
      const a = spine[i], b = spine[i + 1], dx = b[0] - a[0], dy = b[1] - a[1];
      const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1));
      const d = (a[0] + dx * t - x) ** 2 + (a[1] + dy * t - y) ** 2;
      if (d < best) { best = d; row = i; frac = t; }
    }
    return [x, y, depth(x, y), row, frac];
  }

  rest(rig) {
    const n = this.pts.length;
    this.rigid = this.pts.map((q, i) => rig.head(q[0], q[1], this.z[i]));
    // A lock that hangs from a bigger one goes wherever that one goes.
    if (this.parent) return this.hung.map((q) => this.parent.carry(q, rig));
    const out = [this.rigid[0]], c = Math.cos(-rig.rollRad), s = Math.sin(-rig.rollRad);
    for (let i = 1; i < n; i++) {
      const dx = this.rigid[i][0] - this.rigid[i - 1][0], dy = this.rigid[i][1] - this.rigid[i - 1][1];
      // Free ends hang straight down even when the head tilts.
      const loose = (1 - this.stiff) * (i / (n - 1));
      out.push([out[i - 1][0] + lerp(dx, dx * c - dy * s, loose), out[i - 1][1] + lerp(dy, dx * s + dy * c, loose)]);
    }
    return out;
  }

  step(rig, dt, wind, pull) {
    const rest = this.rest(rig);
    if (!this.p) { this.p = rest.map((q) => [...q]); this.o = rest.map((q) => [...q]); }
    const n = rest.length, steps = Math.max(1, Math.round(dt * 120)), h = dt / steps;
    const start = [...this.p[0]];
    for (let s = 1; s <= steps; s++) {
      this.p[0] = [lerp(start[0], rest[0][0], s / steps), lerp(start[1], rest[0][1], s / steps)];
      for (let i = 1; i < n; i++) {
        const f = i / (n - 1), k = lerp(420, lerp(lerp(55, 300, this.stiff), 34, this.swing), f);
        const damp = Math.exp(-lerp(lerp(16, 7, f * (1 - this.stiff)), 3.2, this.swing * f) * h);
        const p = this.p[i], o = this.o[i];
        let ax = (rest[i][0] - p[0]) * k + wind * f * f * (1 - this.stiff) * 260;
        let ay = (rest[i][1] - p[1]) * k;
        if (pull && i === pull.from) { ax += (pull.x - p[0]) * 1500 * pull.k; ay += (pull.y - p[1]) * 1500 * pull.k; }
        const vx = (p[0] - o[0]) * damp, vy = (p[1] - o[1]) * damp;
        this.o[i] = [p[0], p[1]];
        this.p[i] = [p[0] + vx + ax * h * h, p[1] + vy + ay * h * h];
      }
      for (let i = 1; i < n; i++) {
        const a = this.p[i - 1], b = this.p[i];
        const L = Math.hypot(rest[i][0] - rest[i - 1][0], rest[i][1] - rest[i - 1][1]);
        const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, q = (d - L) / d * .8;
        b[0] -= dx * q; b[1] -= dy * q;
      }
    }
    this.bend();
  }

  /** Work out how the strand is bent right now, compared with its drawn shape. */
  bend() {
    const from = resample(this.rigid, this.flat, ROWS), to = resample(this.p, this.flat, ROWS), last = from.length - 1;
    const turn = from.map((_, i) => {
      const a = Math.max(0, i - 2), b = Math.min(last, i + 2);
      const u = [from[b][0] - from[a][0], from[b][1] - from[a][1]], v = [to[b][0] - to[a][0], to[b][1] - to[a][1]];
      const l = (Math.hypot(...u) * Math.hypot(...v)) || 1;
      // A gathered lock gets narrower the further it is from the parting.
      const s = lerp(1, .42, this.lift * clamp((i / last - .06) * 4)) / l;
      return [(u[0] * v[0] + u[1] * v[1]) * s, (u[0] * v[1] - u[1] * v[0]) * s];
    });
    this.bent = { from, to, turn };
  }

  /** Where a bound point is now. */
  carry([x, y, z, i, f], rig) {
    const { from, to, turn } = this.bent, h = rig.head(x, y, z), g = 1 - f;
    const ox = h[0] - from[i][0] * g - from[i + 1][0] * f, oy = h[1] - from[i][1] * g - from[i + 1][1] * f;
    const c = turn[i][0] * g + turn[i + 1][0] * f, s = turn[i][1] * g + turn[i + 1][1] * f;
    return [to[i][0] * g + to[i + 1][0] * f + ox * c - oy * s, to[i][1] * g + to[i + 1][1] * f + ox * s + oy * c];
  }

  /** Bend the whole drawing to the current shape of the strand. */
  pose(rig) {
    for (const name in this.art) for (const item of this.art[name]) item.at = item.bound.map((q) => this.carry(q, rig));
  }
}

// ── The drawing, authored for the right-hand side of the picture ──────────

/** Closed shape from several smooth edges; the joints between them stay sharp. */
const shape = (...edges) => ({ pts: edges.flatMap((e) => dense(e)) });
/** A pointed strand: spine plus widths. */
function lock(spine, widths) {
  const rows = resample(spine, widths, 5), a = [], b = [];
  rows.forEach((r, i) => {
    const p = rows[Math.max(0, i - 1)], q = rows[Math.min(rows.length - 1, i + 1)];
    const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, w = r[2] / 2;
    a.push([r[0] - dy / l * w, r[1] + dx / l * w]); b.push([r[0] + dy / l * w, r[1] - dx / l * w]);
  });
  return { pts: [...a, ...b.reverse()] };
}
const line = (w, heavy, ...pts) => ({ pts: dense(pts, 4), w, heavy });

const FRONT = {
  spine: [[18, -160], [66, -140], [106, -92], [128, -24], [138, 54], [138, 128], [126, 190], [84, 234]],
  under: [ // tips that peep out from beneath the main lock
    lock([[150, 90], [155, 150], [150, 192], [130, 218], [108, 226]], [20, 22, 15, 7, 0]),
    lock([[134, 120], [139, 176], [126, 220], [104, 243], [84, 251]], [22, 24, 16, 6, 0]),
  ],
  mass: [shape(
    [[14, -152], [40, -122], [64, -82], [92, -40], [112, -4], [120, 32], [122, 72], [122, 112], [118, 152], [108, 184], [88, 212], [54, 236]],
    [[54, 236], [80, 243], [106, 236], [128, 216], [144, 186]],
    [[144, 186], [156, 150], [161, 104], [160, 46], [153, -14], [143, -62], [127, -110], [102, -146], [66, -168], [14, -152]],
  )],
  edges: [
    line(2.6, .7, [98, -28], [112, -4], [120, 32], [122, 72], [122, 112], [118, 152], [108, 184], [88, 212], [54, 236]),
    line(2.4, .3, [54, 236], [80, 243], [106, 236], [128, 216], [144, 186], [154, 150]),
  ],
  lines: [
    line(2.6, .35, [24, -166], [54, -158], [84, -128], [106, -80], [117, -34], [121, 8]),
    line(1.2, .4, [88, -132], [112, -84], [128, -30], [134, 16]),
  ],
  sheen: [ // slightly lighter planes that model the lock
    lock([[131, 6], [142, 70], [141, 132], [130, 180]], [0, 8, 7, 0]),
    lock([[96, -88], [113, -44], [122, 6]], [0, 9, 0]),
  ],
  // The bangs sweep from the parting to the temple over everything else.
  bangs: [
    shape([[38, -124], [47, -98], [58, -70], [74, -42], [92, -18], [113, 4]], [[113, 4], [106, -22], [101, -56], [93, -92], [74, -128], [38, -124]]),
  ],
  bangEdges: [
    line(2.4, .45, [43, -110], [48, -96], [58, -70], [74, -42], [92, -18], [113, 4]),
    line(1.6, .6, [92, -82], [101, -52], [106, -22], [113, 4]),
    line(1.1, .4, [62, -100], [73, -70], [88, -42]),
  ],
};

const OUTER = {
  spine: [[128, -100], [154, -30], [172, 52], [180, 122], [160, 196]],
  mass: [shape(
    [[116, -132], [134, -122], [147, -90], [158, -54], [168, -12], [177, 32], [188, 78], [196, 122], [196, 156], [180, 190]],
    [[180, 190], [184, 160], [176, 136]],
    [[176, 136], [176, 172], [164, 198], [140, 210]],
    [[140, 210], [152, 188], [150, 150], [134, 60], [116, -132]],
  )],
  edges: [
    line(1.8, .6, [147, -90], [158, -54], [168, -12], [177, 32], [188, 78], [196, 122], [196, 156], [180, 190]),
    line(1.8, .4, [180, 190], [184, 160], [176, 136], [170, 90]),
    line(2, .6, [176, 136], [176, 172], [164, 198], [140, 210]),
  ],
  lines: [
    line(2, .6, [156, -40], [165, 20], [170, 84], [170, 140]),
    line(1.1, .5, [176, 50], [184, 96], [186, 136]),
  ],
};

// Glints: clusters of long tapered shards lying along the hair.
// Glints, shaped like light breaking over combed hair: ragged at both ends.
const shard = (...pts) => ({ pts });
const GLINTS = {
  '-1': {
    warm: [
      shard([103, -156], [100, -140], [102, -126], [95, -130], [103, -110], [111, -97], [117, -80], [117, -102], [123, -92], [119, -118], [126, -112], [132, -98], [126, -128], [116, -146]),
      shard([122, -140], [128, -120], [134, -104], [143, -84], [153, -58], [164, -22], [157, -56], [149, -88], [139, -116]),
    ],
    cool: [shard([84, -122], [82, -109], [76, -112], [84, -92], [89, -97], [97, -84], [90, -106])],
    dots: [lock([[64, -112], [68, -98], [72, -82]], [0, 4.4, 0])],
  },
  1: {
    warm: [],
    cool: [
      shard([96, -154], [94, -138], [98, -124], [92, -128], [101, -106], [108, -92], [109, -110], [117, -92], [122, -78], [120, -104], [112, -130]),
      shard([74, -126], [73, -112], [68, -115], [74, -95], [80, -99], [87, -84], [84, -106]),
      shard([128, -112], [132, -94], [141, -70], [147, -52], [143, -82], [136, -104]),
    ],
    dots: [lock([[48, -114], [51, -100], [55, -86]], [0, 4.2, 0]), lock([[59, -119], [62, -105], [66, -89]], [0, 4.2, 0])],
  },
};

// Separate locks lying over the mass. Each is its own pendulum, so they part,
// overtake one another and settle at different times, as real hair does.
const LOCKS = [
  { tone: 2, swing: .75, stiff: .1, spine: [[146, -70], [157, 20], [159, 104], [149, 172], [120, 220]], w: [0, 18, 25, 17, 0] },
  { tone: 0, swing: .55, stiff: .16, spine: [[112, -92], [133, -10], [139, 76], [134, 158], [108, 216], [62, 241]], w: [0, 17, 25, 23, 13, 0] },
  { tone: 1, swing: .85, stiff: .08, spine: [[138, -40], [149, 54], [148, 134], [133, 200], [96, 240]], w: [0, 11, 15, 11, 0] },
  { tone: 2, swing: .65, stiff: .12, spine: [[118, -14], [127, 70], [126, 142], [110, 198], [68, 233]], w: [0, 9, 13, 11, 0] },
  // Ends that hook round on themselves over the shoulder
  { tone: 0, swing: .9, stiff: .07, spine: [[168, 60], [178, 130], [178, 184], [167, 211], [151, 213], [145, 203]], w: [0, 7, 7, 5, 3, 0] },
  { tone: 1, swing: .8, stiff: .08, spine: [[146, 130], [142, 188], [126, 228], [101, 250], [76, 251], [65, 241]], w: [0, 8, 8, 6, 4, 0] },
  { tone: 0, swing: 1, stiff: .05, spine: [[156, 120], [155, 184], [143, 228], [121, 246], [104, 242], [102, 232]], w: [0, 3.4, 3.4, 2.6, 2, 0] },
];
// Hairs that have worked loose, lightest and slowest to settle; some loop back.
const LOOSE = [
  { swing: 1, stiff: .03, spine: [[158, -44], [184, 34], [203, 104], [201, 160], [184, 190], [171, 180]], w: 1.4 },
  { swing: .9, stiff: .05, spine: [[166, 0], [192, 64], [209, 122], [202, 166], [178, 190]], w: 1.1 },
  { swing: 1, stiff: .02, spine: [[172, 36], [193, 88], [204, 140], [195, 170], [184, 142], [181, 92]], w: 1.2 },
  { swing: 1, stiff: .02, spine: [[160, 60], [176, 112], [186, 160], [176, 202], [158, 210]], w: 1 },
];

/** Fine hairs combed along a lock: seeded, so she always has the same hair. */
function combed(seed, count, spine, spread, tones) {
  let n = seed;
  const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const rows = resample(spine, spine.map((_, i) => spread * Math.min(1, .45 + i * .3) * (i === spine.length - 1 ? .2 : 1)), 6), out = tones.map(() => []);
  for (let i = 0; i < count; i++) {
    const from = Math.floor(rnd() * rows.length * .62), len = Math.floor(rows.length * (.2 + rnd() * .36)), u = rnd() * 2 - 1, drift = (rnd() - .5) * .35, pts = [];
    for (let j = from; j < Math.min(rows.length - 1, from + len); j += 3) {
      const a = rows[j], b = rows[j + 1], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, o = (u + drift * (j - from) / len) * a[2] / 2;
      pts.push([a[0] - dy / l * o, a[1] + dx / l * o]);
    }
    if (pts.length > 2) out[i % tones.length].push({ pts, w: .7 + rnd() * .9, heavy: .2 + rnd() * .6 });
  }
  return Object.fromEntries(tones.map((t, i) => [t, out[i]]));
}
const COMBED = combed(11, 36, FRONT.spine, 58, ['fineDark', 'fineLight', 'fineDark2']);
const COMBED_OUTER = combed(29, 12, OUTER.spine, 34, ['fineDark', 'fineLight']);

// The long hair that crosses her brow, and its companions by the temple.
const STRAY = {
  '-1': [
    { swing: .5, stiff: .3, spine: [[62, -104], [74, -62], [81, -22], [83, 20]], w: [7, 8, 5, 0] },
    { swing: .7, stiff: .2, spine: [[86, -40], [101, -12], [111, 14], [107, 32]], w: [4, 4, 3, 0] },
  ],
  1: [
    { swing: .6, stiff: .25, spine: [[78, -56], [94, -18], [113, 6], [125, 8]], w: [4, 5, 3, 0] },
    { swing: .8, stiff: .2, spine: [[66, -66], [84, -26], [102, 2], [119, 1]], w: [2.5, 3, 2.5, 0] },
  ],
};

const mirror = (m, items) => items.map((it) => ({ ...it, pts: it.pts.map(([x, y]) => [x * m, y]) }));

function side(m, { spine, ...art }, extra, stiff) {
  const all = { ...art, ...extra }, out = {};
  for (const name in all) out[name] = mirror(m, all[name]);
  return new Strand({ pts: spine.map(([x, y]) => [x * m, y]), stiff, art: out });
}

export function createHair() {
  const front = [-1, 1].map((m) => side(m, FRONT, { ...GLINTS[m], ...COMBED }, .22));
  const outer = [-1, 1].map((m) => side(m, OUTER, COMBED_OUTER, .16));
  const hang = (m, parent, { spine, w, tone = 0, stiff, swing }) => {
    const art = Array.isArray(w) ? { mass: [lock(spine, w)], shade: [lock(spine.map(([x, y]) => [x - 2.4, y + 1]), w.map((q) => q * 1.1))] } : { fly: [line(w, .5, ...spine)] }, out = {};
    for (const name in art) out[name] = mirror(m, art[name]);
    return Object.assign(new Strand({ pts: spine.map(([x, y]) => [x * m, y]), stiff, swing, parent, art: out }), { tone });
  };
  const each = (parents, lists) => [-1, 1].map((m, i) => lists(m).map((d) => hang(m, parents[i], d)));
  return {
    front, outer,
    locks: each(front, () => LOCKS), stray: each(front, (m) => STRAY[m]), loose: each(outer, () => LOOSE),
  };
}
