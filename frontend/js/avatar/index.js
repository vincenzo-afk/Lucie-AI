// Lucie's avatar: ties the performer, rig, hair physics and painters together.
import { Rig } from './rig.js';
import { createHair } from './hair.js';
import { createPerformer } from './performer.js';
import { drawNeck, drawTop, drawCardigan, drawUpperArm, drawForearm } from './draw-body.js';
import { drawHairRim, drawOuterHair, drawFrontHair, drawCrown, drawCrownLines, drawEars, drawFace, drawBrows } from './draw-head.js';
import { clamp } from './math.js';

const VIEW = { top: 232, height: 562 }; // slice of design space that fills the stage
const REACH = 800;                      // widest area her arms can cover
const ZOOM = .6, PIVOT_Y = 285;         // leaning in brings her face right up to the screen
const QUALITY = [1, .8, .64, .5];       // render scales, best first
const SLOW_FRAME = .055;

export function createAvatar(stage) {
  const canvas = document.createElement('canvas');
  stage.append(canvas);
  const lc = canvas.getContext('2d');
  const rig = new Rig(), hair = createHair(), performer = createPerformer();
  const strands = [...hair.outer, ...hair.front, ...hair.loose.flat(), ...hair.locks.flat(), ...hair.stray.flat()]; // parents first
  let scale = 1, ox = 0, oy = 0, time = 0, quality = 0, lifted = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = stage.clientWidth || 1, h = stage.clientHeight || 1;
    const fit = Math.min(h / VIEW.height, w / 470), cssWidth = Math.min(w, REACH * fit), k = dpr * QUALITY[quality];
    canvas.style.cssText = `position:absolute;top:0;left:${(w - cssWidth) / 2}px;width:${cssWidth}px;height:${h}px`;
    canvas.width = Math.round(cssWidth * k); canvas.height = Math.round(h * k);
    scale = fit * k;
    ox = canvas.width / 2 - 500 * scale; oy = canvas.height - (VIEW.top + VIEW.height) * scale;
  }

  const zoom = () => 1 + clamp(rig.v.near, -.4, 1.1) * ZOOM;

  function update(dt) {
    time += dt;
    const { pose, grab } = performer.update(dt);
    rig.step(pose, dt);
    const air = Math.sin(time * .7) * .5 + Math.sin(time * 1.13 + 1) * .3; // a soft draught
    const hold = grab && rig.arm(grab.side > 0 ? 'armR' : 'armL');
    lifted += ((grab?.lift ? 1 : 0) - lifted) * Math.min(1, dt * 7);
    strands.forEach((s) => {
      const held = hold && s === hair.front[grab.side > 0 ? 1 : 0];
      const tip = held && [hold.W[0] + Math.sin(hold.rot) * 98, hold.W[1] - Math.cos(hold.rot) * 98];
      s.lift = s === hair.front[0] || s.parent === hair.front[0] ? lifted : 0;
      s.step(rig, dt, air, held ? { from: grab.from, x: tip[0], y: tip[1], k: 1 } : null);
    });
  }

  function render() {
    lc.setTransform(1, 0, 0, 1, 0, 0);
    lc.clearRect(0, 0, canvas.width, canvas.height);
    const z = zoom();
    lc.setTransform(scale * z, 0, 0, scale * z, ox + scale * 500 * (1 - z), oy + scale * PIVOT_Y * (1 - z));
    const L = rig.arm('armL'), R = rig.arm('armR');

    strands.forEach((q) => q.pose(rig));
    drawHairRim(lc, rig, hair);
    drawNeck(lc, rig);
    drawTop(lc, rig);
    drawCardigan(lc, rig);
    drawUpperArm(lc, L); drawUpperArm(lc, R);
    drawEars(lc, rig);
    drawFace(lc, rig, hair.front, hair.stray);
    drawBrows(lc, rig);
    hair.outer.forEach((q) => drawOuterHair(lc, q));
    drawCrown(lc, rig);
    hair.front.forEach((q, i) => drawFrontHair(lc, q, hair.locks[i], hair.stray[i]));
    drawCrownLines(lc, rig);
    drawForearm(lc, R); drawForearm(lc, L);
  }

  function toCanvas([x, y]) {
    const z = zoom();
    return [ox + scale * (500 + (x - 500) * z), oy + scale * (PIVOT_Y + (y - PIVOT_Y) * z)];
  }

  /** What part of her is under this CSS-pixel position? */
  function hitTest(clientX, clientY) {
    const r = canvas.getBoundingClientRect(), k = canvas.width / r.width;
    const p = [(clientX - r.left) * k, (clientY - r.top) * k];
    const within = (q, radius) => { const c = toCanvas(q); return Math.hypot(c[0] - p[0], c[1] - p[1]) < radius * scale * zoom(); };
    if (['armL', 'armR'].some((s) => within(rig.arm(s).W, 75))) return 'touch_hand';
    if (within(rig.head(0, 55), 95)) return 'touch_face';
    if (within(rig.head(0, -90), 150)) return 'touch_head';
    if (within(rig.body(500, 740), 190)) return 'touch_body';
    return null;
  }

  /** Aim her gaze at a CSS-pixel position. */
  function lookAt(clientX, clientY) {
    const r = canvas.getBoundingClientRect(), h = toCanvas(rig.head(0, 20)), k = canvas.width / r.width;
    performer.lookAt(((clientX - r.left) * k - h[0]) / (520 * scale), ((clientY - r.top) * k - h[1]) / (520 * scale));
  }

  function start() {
    let last = performance.now(), pace = 1 / 60, settled = 0;
    const frame = (now) => {
      const gap = Math.max(0, (now - last) / 1000), dt = Math.min(.1, gap); last = now;
      if (dt > 0) update(dt);
      render();
      // On machines without a working GPU, trade sharpness for smooth motion.
      if (gap < .12) { pace += (gap - pace) * .06; settled += 1; }
      if (settled > 40 && pace > SLOW_FRAME && quality < QUALITY.length - 1) { quality += 1; settled = 0; pace = 1 / 60; resize(); }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  resize();
  update(1 / 60);
  new ResizeObserver(() => { resize(); render(); }).observe(stage);
  return { performer, update, render, resize, hitTest, lookAt, start, rig };
}
