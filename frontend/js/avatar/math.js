export const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { const x = clamp(t); return x * x * (3 - 2 * x); };
export const RAD = Math.PI / 180;

/** Point on a cubic bezier given as [x0,y0,x1,y1,x2,y2,x3,y3]. */
export function bezier(c, t) {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t;
  return [a * c[0] + b * c[2] + d * c[4] + e * c[6], a * c[1] + b * c[3] + d * c[5] + e * c[7]];
}

/** Damped spring; stiffer springs take smaller steps so they cannot blow up. */
export class Spring {
  constructor(value = 0, freq = 3, damping = 0.9) {
    this.x = value; this.v = 0; this.w = freq * 2 * Math.PI; this.z = damping;
  }

  step(target, dt) {
    const n = Math.max(1, Math.ceil(dt * this.w * 3)), h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += ((target - this.x) * this.w * this.w - 2 * this.z * this.w * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

/** Two springs in a row: speed builds up, peaks and dies away like a muscle's,
 *  instead of jumping to full speed the way a single spring does. */
export class Glide {
  constructor(value, freq) { this.a = new Spring(value, freq, 1); this.b = new Spring(value, freq, .92); }
  step(target, dt) { return this.b.step(this.a.step(target, dt), dt); }
  get v() { return this.b.v; }
}

/** Smooth path through points (quadratic midpoints). */
export function trace(ctx, pts, closed = false, move = true) {
  const n = pts.length;
  if (closed) {
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const m0 = mid(pts[n - 1], pts[0]);
    ctx.moveTo(m0[0], m0[1]);
    for (let i = 0; i < n; i++) {
      const m = mid(pts[i], pts[(i + 1) % n]);
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
    }
    ctx.closePath();
    return;
  }
  if (move) ctx.moveTo(pts[0][0], pts[0][1]); else ctx.lineTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < n - 1; i++) {
    const mx = i === n - 2 ? pts[n - 1][0] : (pts[i][0] + pts[i + 1][0]) / 2;
    const my = i === n - 2 ? pts[n - 1][1] : (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
}

/** Resample a spine smoothly (Catmull-Rom), returning [x, y, width] rows. */
export function resample(spine, widths, per = 4) {
  const out = [], n = spine.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = spine[Math.max(0, i - 1)], p1 = spine[i], p2 = spine[i + 1], p3 = spine[Math.min(n - 1, i + 2)];
    for (let j = 0; j < per; j++) {
      const t = j / per, t2 = t * t, t3 = t2 * t;
      const f = (k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t
        + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2
        + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3);
      out.push([f(0), f(1), lerp(widths[i], widths[i + 1], t)]);
    }
  }
  out.push([spine[n - 1][0], spine[n - 1][1], widths[n - 1]]);
  return out;
}

/** Outline a ribbon between fractions a..b, offset sideways by `shift` half-widths. */
export function ribbonPath(ctx, rows, { a = 0, b = 1, scale = 1, shift = 0, taper = false } = {}) {
  const last = rows.length - 1, i0 = Math.round(a * last), i1 = Math.round(b * last);
  const left = [], right = [];
  for (let i = i0; i <= i1; i++) {
    const p = rows[Math.max(0, i - 1)], q = rows[Math.min(last, i + 1)], r = rows[i];
    const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    let w = (r[2] / 2) * scale;
    if (taper) w *= Math.sin(Math.PI * (i - i0) / Math.max(1, i1 - i0));
    const cx = r[0] + nx * shift * r[2] / 2, cy = r[1] + ny * shift * r[2] / 2;
    left.push([cx + nx * w, cy + ny * w]);
    right.push([cx - nx * w, cy - ny * w]);
  }
  if (left.length < 3) return;
  trace(ctx, left);
  trace(ctx, right.reverse(), false, false);
  ctx.closePath();
}

/** Dense smooth polyline through control points, for artwork that is bent later. */
export const dense = (pts, per = 5) => resample(pts, pts.map(() => 0), per).map(([x, y]) => [x, y]);

/** Add a polyline to the current path. */
export function poly(ctx, q, move = true) {
  for (let i = 0; i < q.length; i++) {
    if (i || !move) ctx.lineTo(q[i][0], q[i][1]); else ctx.moveTo(q[i][0], q[i][1]);
  }
}

/** Add one pen stroke to the current path: `w` wide, tapering at both ends.
 *  `heavy` (0..1) is where along the stroke the pen presses hardest. */
export function penStroke(ctx, q, w, heavy = .5) {
  if (q.length < 3) return;
  if (q.length === 3) { // a short flick: curve it instead of drawing a kink
    const [a, b, c] = q, x = 2 * b[0] - (a[0] + c[0]) / 2, y = 2 * b[1] - (a[1] + c[1]) / 2;
    q = [0, .12, .26, .42, .58, .74, .88, 1].map((t) => { const u = 1 - t; return [u * u * a[0] + 2 * u * t * x + t * t * c[0], u * u * a[1] + 2 * u * t * y + t * t * c[1]]; });
  }
  const n = q.length - 1, side = [];
  for (let i = 0; i <= n; i++) {
    const a = q[Math.max(0, i - 1)], b = q[Math.min(n, i + 1)], t = i / n;
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const press = Math.sqrt(Math.max(0, t < heavy ? t / heavy : (1 - t) / (1 - heavy || 1)));
    const h = w * .5 * press + .12;
    side.push([-dy / l * h, dx / l * h]);
  }
  ctx.moveTo(q[0][0] + side[0][0], q[0][1] + side[0][1]);
  for (let i = 1; i <= n; i++) ctx.lineTo(q[i][0] + side[i][0], q[i][1] + side[i][1]);
  for (let i = n; i >= 0; i--) ctx.lineTo(q[i][0] - side[i][0], q[i][1] - side[i][1]);
  ctx.closePath();
}
