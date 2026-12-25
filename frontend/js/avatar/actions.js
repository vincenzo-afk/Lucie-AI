// The physical vocabulary the AI can direct. Each entry shapes the target pose
// `p` at time `t` seconds, with `k` the 0..1 ease-in/out envelope; the rig's
// springs turn those targets into motion. Names must match ACTIONS in
// backend/config.py.
//
// Arm targets are wrist positions, mirrored per side: x is distance outward
// from the centre line, y is absolute, rot tilts the fingers inward from
// vertical. head: 1 pins the hand to the head so contact survives head turns.
import { lerp, smooth } from './math.js';

const { sin, PI } = Math;

function arm(p, side, target) {
  p[side] = { head: 0, rot: 0, face: 1, pose: 'relax', cheek: 0, ...target };
}
const arms = (p, target) => { arm(p, 'armL', target); arm(p, 'armR', target); };
const add = (p, k, d) => { for (const key in d) p[key] += d[key] * k; };

export const ACTIONS = {
  wave: { dur: 2.6, hands: true, pose(p, t, k) {
    const s = sin(t * 9.2);
    arm(p, 'armL', { x: 200 + s * 24, y: 520, rot: -6 - s * 40, pose: 'open' });
    add(p, k, { roll: -5, smile: .4, lean: -1, browY: .35 });
  } },
  nod: { dur: 1.15, pose(p, t, k) { add(p, k, { pitch: 17 * Math.max(0, sin(t * 10.9)) - 2 }); } },
  shake_head: { dur: 1.4, pose(p, t, k) { add(p, k, { yaw: 26 * sin(t * 9.5), pitch: 2, gazeX: -.3 * sin(t * 9.5) }); } },
  tilt_head: { dur: 1.9, pose(p, t, k) { add(p, k, { roll: 12, yaw: -4, browY: .35, pupil: .06 }); } },
  touch_hair: { dur: 2.9, hands: true, pose(p, t, k) {
    const u = smooth((t - .7) / 1); // sweep back over the ear, then down
    arm(p, 'armL', { x: lerp(158, 176, u), y: lerp(490, 540, u), head: 1, rot: lerp(16, -10, u), face: -.8, pose: 'cup' });
    add(p, k, { roll: 6, yaw: 7, pitch: 5, gazeX: .35, gazeY: .35, blush: .3, smile: .1 });
  } },
  play_hair: { dur: 3.4, hands: true, hair: { side: 1, from: 5 }, pose(p, t, k) {
    arm(p, 'armR', { x: 132 + sin(t * 4.4) * 13, y: 684 + sin(t * 4.4 + 1.4) * 13, rot: 8 + sin(t * 4.4) * 22, face: -1, pose: 'pinch' });
    add(p, k, { roll: 7, yaw: -5, pitch: 2, smile: .15, blush: .15 });
  } },
  giggle: { dur: 2.4, hands: true, pose(p, t, k) {
    arm(p, 'armL', { x: 104, y: 566, head: 1, rot: 56, face: -1, pose: 'relax' });
    add(p, k, { pitch: 6, roll: -5, squint: .9, smile: .5, blush: .3, bob: 5 * sin(t * 19), shrug: .35 + .2 * sin(t * 19) });
    p.openL = lerp(p.openL, .02, k); p.openR = lerp(p.openR, .02, k);
    p.open = Math.max(p.open, .4 * k);
  } },
  hands_on_cheeks: { dur: 5, hands: true, pose(p, t, k) {
    // Startled, lips parted; hands find her cheeks; she sinks into them; the
    // smile spreads; the eyes close last.
    const sink = smooth((t - .7) / 1.5), smile = k * smooth((t - 1.4) / .8), shut = k * smooth((t - 2.35) / .4);
    arms(p, { x: lerp(57, 38, sink), y: lerp(616, 608, sink), head: 1, rot: 5 * sink, face: .55, pose: 'flat', cheek: 1 });
    add(p, k, { near: .95 * sink, blush: .8, roll: 3.5 * sin(t * 1.5) * sink, browY: .5 * (1 - sink), browSad: .25, pitch: 3 * sink });
    p.smile = lerp(lerp(p.smile, -.1, k), 1, smile); p.open = lerp(Math.max(p.open, .22 * k * (1 - sink)), 0, smile);
    p.squint = Math.max(p.squint, shut);
    p.openL = lerp(p.openL, .02, shut); p.openR = lerp(p.openR, .02, shut);
  } },
  pull_hair: { dur: 4.4, hands: true, hair: { side: -1, from: 3, lift: true, until: 2.9 }, pose(p, t, k) {
    // Reaches to her parting, draws the lock out sideways, lets it fall, laughs.
    const out = smooth((t - .85) / 1.9), drop = smooth((t - 2.75) / .5);
    if (drop < .9) arm(p, 'armL', { x: lerp(132, 274, out), y: lerp(540, 402, smooth(t / .55)) + drop * 200, head: 1, rot: lerp(52, 40, out), face: -1, pose: t < .62 || drop > .2 ? 'relax' : 'grip' });
    add(p, k, { near: .8, roll: 6 * out, yaw: 5 * out, smile: .3, browY: .35 * (1 - drop), pupil: .04 });
    const joke = k * drop;
    add(p, joke, { squint: 1, browAngry: 1, smile: .65, wide: .8, blush: .2, bob: 4 * sin(t * 19) });
    p.openL = lerp(p.openL, .02, joke); p.openR = lerp(p.openR, .02, joke);
    p.grin = Math.max(p.grin, joke * smooth((3.5 - t) * 4)); p.open = Math.max(p.open, joke * smooth((t - 3.3) * 4) * .95);
  } },
  point_at_you: { dur: 2, hands: true, pose(p, t, k) {
    arm(p, 'armL', { x: 104, y: 684 - 14 * sin(PI * Math.min(1, t * 1.6)), rot: 22, face: -1, pose: 'point' });
    add(p, k, { near: .35, lean: 1.5, roll: 4, smile: .15 });
  } },
  point_up: { dur: 2.1, hands: true, pose(p, t, k) {
    arm(p, 'armL', { x: 176, y: 600 - 9 * sin(t * 6), rot: 4, face: -1, pose: 'point' });
    add(p, k, { browY: .6, pitch: -3, roll: 3, pupil: .08 });
  } },
  think: { dur: 2.8, hands: true, pose(p, t, k) {
    arm(p, 'armL', { x: 66, y: 632, head: 1, rot: 24, face: -1, pose: 'point' });
    add(p, k, { roll: 7, yaw: 9, pitch: -5, gazeX: .55, gazeY: -.7, browY: .25, smile: -.2 });
  } },
  heart: { dur: 3.2, hands: true, pose(p, t, k) {
    const beat = Math.max(0, sin(t * 6.5)) ** 3;
    arms(p, { x: 45, y: 690 - beat * 12, rot: -10, face: 1, pose: 'heart' });
    add(p, k, { smile: .4, blush: .35, near: .25 + beat * .1, roll: 4, squint: .25 });
  } },
  clap: { dur: 2.2, hands: true, pose(p, t, k) {
    const gap = (1 - Math.cos(t * 13)) / 2;
    arms(p, { x: 4 + gap * 92, y: 722, rot: 14, face: -.55, pose: 'flat' });
    add(p, k, { bob: 6 * gap, smile: .45, squint: .3, browY: .3 });
  } },
  cheer: { dur: 2.2, hands: true, pose(p, t, k) {
    const b = Math.abs(sin(t * 7.5));
    arms(p, { x: 198, y: 600 - b * 60, rot: 6, pose: 'fist' });
    add(p, k, { bob: 17 * b, smile: .55, browY: .55, pitch: -4 });
    p.open = Math.max(p.open, .55 * k);
  } },
  shrug: { dur: 2, hands: true, pose(p, t, k) {
    arms(p, { x: 222, y: 742, rot: -46, pose: 'open' });
    add(p, k, { shrug: 1, roll: 9, browY: .5, smile: -.15 });
  } },
  gasp: { dur: 2.2, hands: true, pose(p, t, k) {
    arms(p, { x: 104, y: 604, head: 1, rot: 38, face: -1, pose: 'relax' });
    add(p, k, { browY: 1, pitch: -4, shrug: .6, pupil: -.18, near: -.2 });
    p.openL += .16 * k; p.openR += .16 * k; p.open = Math.max(p.open, .6 * k);
  } },
  hand_on_heart: { dur: 2.8, hands: true, pose(p, t, k) {
    arm(p, 'armL', { x: 98, y: 734, rot: 64, face: -1, pose: 'relax' });
    add(p, k, { pitch: 5, roll: 5, browSad: .25, squint: .15, blush: .2 });
  } },
  peace: { dur: 2.4, hands: true, pose(p, t, k) {
    arm(p, 'armL', { x: 168, y: 520, head: 1, rot: -7 + 5 * sin(t * 5), pose: 'peace' });
    add(p, k, { roll: -9, smile: .5, browY: .3 });
    p.openR = lerp(p.openR, .02, k * smooth((t - .5) * 5) * smooth((1.7 - t) * 5)); p.squint = Math.max(p.squint, .8 * k);
  } },
  thumbs_up: { dur: 2.1, hands: true, pose(p, t, k) {
    arm(p, 'armL', { x: 92, y: 734 - 14 * sin(PI * Math.min(1, t * 1.5)), rot: 58, face: -1, pose: 'thumb' });
    add(p, k, { pitch: 4, smile: .4, browY: .25 });
  } },
  blow_kiss: { dur: 2.6, hands: true, pose(p, t, k) {
    const u = smooth((t - 1.05) / .45);
    arm(p, 'armL', { x: lerp(66, 128, u), y: lerp(590, 678, u), head: 1 - u, rot: lerp(34, -16, u), face: lerp(-1, 1, u), pose: 'flat' });
    const lips = k * smooth((t - .4) * 5) * (1 - u);
    add(p, 1, { wide: -.9 * lips, blush: .3 * k, near: .35 * u * k, roll: 5 * k, smile: .3 * u * k });
    p.openL = lerp(p.openL, .02, lips); p.openR = lerp(p.openR, .02, lips);
  } },
  reach_out: { dur: 2.9, hands: true, pose(p, t, k) {
    arm(p, 'armL', { x: 128, y: 664, rot: 2, pose: 'open' });
    add(p, k, { near: .4, lean: 1, browSad: .4, roll: 4, pitch: 2 });
  } },
  lean_in: { dur: 2.7, pose(p, t, k) { add(p, k, { near: 1, pitch: 3, roll: 4, lean: 1.5, browY: .2 }); } },
  bow: { dur: 2, pose(p, t, k) {
    add(p, k, { pitch: 24, headY: 26, near: .3, gazeY: .6, shrug: .1 });
    p.openL = lerp(p.openL, .02, k); p.openR = lerp(p.openR, .02, k);
  } },
  wink: { dur: 1.15, pose(p, t, k) {
    p.openL = lerp(p.openL, 0, k); p.squint = lerp(p.squint, .9, k);
    add(p, k, { roll: -7, smile: .3, browY: .15 });
  } },
  yawn: { dur: 3, hands: true, pose(p, t, k) {
    const y = smooth((t - .35) * 2) * smooth((2.4 - t) * 2);
    arm(p, 'armL', { x: 108, y: 578, head: 1, rot: 54, face: -1, pose: 'relax' });
    add(p, k, { pitch: -7 * y, browY: .5 * y, shrug: .5 * y, tear: .35 * y });
    p.openL = lerp(p.openL, .03, y); p.openR = lerp(p.openR, .03, y); p.open = Math.max(p.open, .85 * y);
  } },
  look_away: { dur: 1.9, pose(p, t, k) { add(p, k, { yaw: 17, pitch: 4, gazeX: .85, gazeY: .15, blush: .25 }); } },
  look_up: { dur: 1.8, pose(p, t, k) { add(p, k, { pitch: -9, yaw: 6, gazeX: .3, gazeY: -.85, browY: .3 }); } },
  look_down: { dur: 1.9, pose(p, t, k) { add(p, k, { pitch: 13, gazeY: .85 }); p.openL -= .55 * k; p.openR -= .55 * k; } },
};

/** Expression offsets at full intensity, added to the neutral pose. */
export const EMOTIONS = {
  neutral: {},
  happy: { smile: .55, open: .16, squint: .28, browY: .25, blush: .15 },
  excited: { smile: .65, open: .34, browY: .65, pupil: .14, blush: .25, openL: .08, openR: .08, near: .15 },
  loving: { smile: .45, squint: .38, blush: .5, pupil: .2, roll: 4, openL: -.12, openR: -.12, near: .15 },
  shy: { smile: .05, blush: .85, browSad: .45, pitch: 3, yaw: 5, roll: 3, gazeX: .15, gazeY: .1, shrug: .25, openL: -.14, openR: -.14 },
  laugh: { smile: .65, wide: .5, squint: 1, blush: .35, browY: .05, browAngry: .7, openL: -1, openR: -1, open: .75 },
  teasing: { smile: .6, squint: .45, browY: .2, browAngry: .3, grin: .85, near: .2, roll: 3 },
  surprised: { smile: -.2, wide: -.45, browY: 1, openL: .2, openR: .2, pupil: -.2, open: .4, near: -.15 },
  sad: { smile: -.55, browSad: 1, openL: -.25, openR: -.25, tear: .7, pitch: 9, gazeY: .45, shrug: -.15 },
  worried: { smile: -.5, browSad: .8, browY: .1, openL: -.05, openR: -.05, roll: 3 },
  pout: { smile: -.6, wide: -.55, browAngry: .8, blush: .4, yaw: 5, openL: -.12, openR: -.12 },
  sleepy: { smile: -.1, openL: -.45, openR: -.45, browY: .1, pitch: 4, roll: 4 },
};
