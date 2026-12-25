// Lucie's skeleton. Every channel is a damped spring chasing the target pose
// the performer sets, which is what gives movement weight and follow-through.
//
// Design space: 1000 wide, head centre near (500, 380), hips at y = 1120.
// The frame shows her from the chest up.
import { Glide, Spring, RAD, clamp, lerp, smooth } from './math.js';

const CX = 500, HIP = 1120, NECK_Y = 575, HEAD_UP = 148, HEAD_SIZE = .84;

// Fingers: index, middle, ring, pinky, thumb -> [angle, bend, curl] each.
export const HANDS = {
  relax: [-5, 12, .2, 0, 12, .2, 5, 14, .25, 11, 16, .3, -38, 16, .1],
  open: [-13, -2, 0, -3, 0, 0, 8, 2, 0, 20, 4, 0, -52, 8, 0],
  flat: [-3, 4, 0, 0, 4, 0, 3, 4, 0, 7, 5, .05, -26, 14, .1],
  cup: [-4, 10, .1, 0, 10, .08, 4, 11, .1, 9, 12, .15, -34, 10, 0],
  point: [-2, 0, 0, 0, 20, .88, 4, 20, .9, 9, 20, .92, -14, 38, .35],
  peace: [-13, 0, 0, 9, 0, 0, 5, 20, .9, 10, 20, .92, 6, 34, .4],
  thumb: [0, 20, .9, 2, 20, .9, 5, 20, .9, 9, 20, .92, -58, -10, -.12],
  fist: [-3, 20, .88, 0, 20, .88, 4, 20, .9, 9, 20, .92, -8, 40, .3],
  pinch: [-12, 32, .3, 0, 20, .45, 6, 20, .5, 12, 18, .5, -24, -6, .05],
  grip: [-6, 46, .42, 0, 50, .46, 5, 54, .5, 11, 58, .52, -20, 44, .1],
  heart: [-8, -88, 0, -5, -86, .04, -1, -84, .1, 3, -80, .16, -128, -30, -.1],
};

// At ease her hands rest in her lap, below the frame.
const LAP = { x: 150, y: 1062, head: 0, rot: 150, face: -1, pose: 'relax', cheek: 0, back: 1 };

export function neutralPose() {
  return {
    yaw: 0, pitch: 0, roll: 0, headX: 0, headY: 0,
    lean: 0, twist: 0, bob: 0, shrug: 0, near: 0, breath: 0,
    gazeX: 0, gazeY: 0, openL: 1, openR: 1, squint: 0, pupil: 1,
    browY: 0, browSad: 0, browAngry: 0,
    smile: .35, open: 0, wide: 0, grin: 0, blush: .25, tear: 0,
    armL: { ...LAP }, armR: { ...LAP },
  };
}

const FREQ = {
  bob: 3, shrug: 2.4,
  breath: 5, gazeX: 9, gazeY: 9, openL: 13, openR: 13, squint: 3, pupil: 2.5,
  browY: 3.4, browSad: 2.4, browAngry: 2.6, smile: 2.3, open: 13, wide: 9, grin: 5, blush: 1, tear: .8,
};
// The heavy parts glide: the head follows the eyes, the torso follows the head.
const BODY_FREQ = { yaw: 3.1, pitch: 4, roll: 2.6, headX: 2.8, headY: 2.8, lean: 1.8, twist: 1.7, near: 1.5 };
const ARM_FREQ = { x: 2.5, y: 2.6, head: 2.6, rot: 2.3, face: 2.8, cheek: 2, back: 5 };
const BACK_VIEW = new Set(['relax', 'flat', 'cup', 'grip', 'pinch']);
const FINGER_FREQ = [3.3, 3, 2.7, 2.4, 3.1]; // index leads, little finger arrives last

export class Rig {
  constructor() {
    const p = neutralPose();
    this.springs = {};
    for (const k of Object.keys(FREQ)) this.springs[k] = new Spring(p[k], FREQ[k], k.startsWith('open') ? 1 : .82);
    for (const k in BODY_FREQ) this.springs[k] = new Glide(p[k], BODY_FREQ[k]);
    this.arms = {};
    for (const side of ['armL', 'armR']) {
      const s = {}, late = side === 'armR' ? .92 : 1; // two hands never arrive in lockstep
      for (const k in ARM_FREQ) s[k] = new Glide(p[side][k], ARM_FREQ[k] * late);
      s.fingers = HANDS[p[side].pose].map((v, i) => new Glide(v, FINGER_FREQ[Math.floor(i / 3)] * late));
      this.arms[side] = s;
    }
    this.v = {};
    this.elbows = {};
    this.step(p, 0.001);
  }

  step(target, dt) {
    // The whole body takes part in a gesture: weight shifts away from a raised
    // arm, the chest turns with it and the head tips to balance.
    const up = (s) => (this.v[s] ? clamp((800 - this.v[s].y) / 260) : 0), l = up('armL'), r0 = up('armR');
    const follow = { twist: (r0 - l) * 4, lean: (l - r0) * 1.5, roll: (l - r0) * 1.8, headX: (l - r0) * 5, shrug: Math.max(l, r0) * .1 };
    for (const k in this.springs) this.v[k] = this.springs[k].step(target[k] + (follow[k] || 0), dt);
    for (const side of ['armL', 'armR']) {
      const s = this.arms[side], t = target[side], out = {};
      // Seen from behind, a natural hand has its own drawing.
      const goal = { ...t, back: t.face < 0 && BACK_VIEW.has(t.pose) ? 1 : 0 };
      for (const k in ARM_FREQ) out[k] = s[k].step(goal[k], dt);
      out.fingers = HANDS[t.pose].map((v, i) => s.fingers[i].step(v, dt));
      // In flight the hand swings out on an arc, trails behind the wrist and
      // stays loosely curled; the fingers open as it arrives.
      const speed = Math.hypot(s.x.v, s.y.v), loose = clamp(speed / 1500);
      out.x += clamp(Math.abs(s.y.v) * .026, 0, 44);
      out.rot += clamp(s.x.v * .03, -20, 20);
      for (let i = 0; i < 4; i++) { out.fingers[i * 3 + 1] += loose * 26; out.fingers[i * 3 + 2] += loose * .4; }
      out.raise = up(side);
      this.v[side] = out;
    }
    const { yaw, pitch, roll } = this.v;
    this.cy = Math.cos(yaw * RAD); this.sy = Math.sin(yaw * RAD);
    this.cp = Math.cos(pitch * RAD); this.sp = Math.sin(pitch * RAD);
    const r = (roll + this.v.lean * .6) * RAD;
    this.cr = Math.cos(r); this.sr = Math.sin(r);
    this.rollRad = r;
    this.neck = this.body(CX, NECK_Y, 20);
    // The exact elbow solution whips round when a hand passes the shoulder;
    // a real elbow has mass, so let it swing after the solution instead.
    for (const side of ['armL', 'armR']) {
      const { E } = this.solve(side);
      const e = this.elbows[side] ??= E.map((q) => new Spring(q, 2.6, 1));
      E.forEach((q, i) => e[i].step(q, dt));
    }
  }

  /** Body point -> screen. z is depth towards the viewer. */
  body(x, y, z = 0) {
    const v = this.v, u = clamp((HIP - y) / (HIP - NECK_Y), 0, 1.15);
    const chest = Math.exp(-(((y - 720) / 90) ** 2)), shoulder = Math.exp(-(((y - 620) / 75) ** 2));
    let dx = (x - CX) * (1 + chest * v.breath * .014) + z * Math.sin(v.twist * RAD);
    let dy = y - HIP - v.breath * 3.2 * u - v.bob * (.35 + .65 * u);
    dy -= v.shrug * 26 * shoulder * clamp(Math.abs(x - CX) / 140);
    const a = v.lean * RAD * u, c = Math.cos(a), s = Math.sin(a);
    return [CX + dx * c - dy * s, HIP + dx * s + dy * c];
  }

  /** Head-local point (origin at face centre, z towards viewer) -> screen. */
  head(x, y, z) {
    const zz = z === undefined ? Rig.skull(x, y) : z;
    const x1 = x * this.cy + zz * this.sy, z1 = -x * this.sy + zz * this.cy;
    // Pitch about the skull centre: positive looks down.
    const y1 = y * this.cp + z1 * this.sp, z2 = -y * this.sp + z1 * this.cp;
    const k = HEAD_SIZE * (1 + z2 * .00035);
    const hx = x1 * k + this.v.headX, hy = y1 * k - HEAD_UP + this.v.headY;
    return [this.neck[0] + hx * this.cr - hy * this.sr, this.neck[1] + hx * this.sr + hy * this.cr];
  }

  static skull(x, y) {
    return 125 * Math.sqrt(Math.max(0, 1 - (x / 140) ** 2 - (y / 222) ** 2));
  }

  arm(side) {
    return { ...this.solve(side), E: this.elbows[side].map((e) => e.x) };
  }

  /** Solve one arm. Offsets are mirrored: +x is outward, +rot is inward. */
  solve(side) {
    const sx = side === 'armL' ? -1 : 1, a = this.v[side];
    const S = this.body(CX + sx * (150 - a.raise * 5), 612 - a.raise * 13); // the collarbone lifts too
    const onBody = this.body(CX + sx * a.x, a.y, 70);
    const onHead = this.head(sx * a.x, a.y - 380, 130);
    const T = [lerp(onBody[0], onHead[0], a.head), lerp(onBody[1], onHead[1], a.head)];
    let dx = T[0] - S[0], dy = T[1] - S[1], d = Math.hypot(dx, dy) || 1;
    // Limbs pointing at the viewer look shorter; shrink both bones to suit.
    const reach = 430, f = clamp(d / (reach * .72), .74, 1.06);
    const l1 = 222 * f, l2 = 208 * f, max = (l1 + l2) * .995;
    if (d > max) { T[0] = S[0] + dx / d * max; T[1] = S[1] + dy / d * max; dx = T[0] - S[0]; dy = T[1] - S[1]; d = max; }
    // Low hands: the elbow points outward, away from the ribs.
    const fold = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), aim = Math.atan2(dy, dx) - sx * fold;
    const out = [S[0] + Math.cos(aim) * l1, S[1] + Math.sin(aim) * l1];
    // Raised or close hands: gravity keeps the elbow hanging under the shoulder,
    // pulled forward only as far as the forearm requires.
    const hang = [S[0] + sx * 38, S[1] + 165], hx = hang[0] - T[0], hy = hang[1] - T[1], h = Math.hypot(hx, hy) || 1, q = Math.min(1, 232 / h);
    const w = Math.max(smooth((S[1] + 90 - T[1]) / 110), 1 - smooth((d - 130) / 90));
    const E = [lerp(out[0], T[0] + hx * q, w), lerp(out[1], T[1] + hy * q, w)];
    const tilt = this.rollRad * a.head;
    return { sx, S, E, W: T, rot: a.rot * RAD * -sx + tilt, face: a.face, cheek: a.cheek, back: a.back, fingers: a.fingers };
  }
}
