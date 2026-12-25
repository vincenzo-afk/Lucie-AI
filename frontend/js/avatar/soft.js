// Soft light. Skin and cloth shading is painted once into small images and
// laid over the line art every frame, which keeps it cheap without a GPU.
import { clamp } from './math.js';

const sprites = new Map();

function canvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function blob(rgb) {
  if (!sprites.has(rgb)) {
    const [c, x] = canvas(64, 64), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(${rgb},${(Math.cos(Math.PI * i / 8) + 1) / 2})`);
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); sprites.set(rgb, c);
  }
  return sprites.get(rgb);
}

/** A soft elliptical patch of light or colour. rgb is 'r,g,b'. It tints what is
 *  already painted and never spills onto the empty background. */
export function glow(ctx, rgb, [x, y], rx, ry, angle, alpha, mode = 'source-atop') {
  if (alpha <= .01) return;
  const before = ctx.globalAlpha;
  ctx.save(); ctx.globalAlpha = before * clamp(alpha); ctx.globalCompositeOperation = mode;
  ctx.translate(x, y); ctx.rotate(angle); ctx.drawImage(blob(rgb), -rx, -ry, rx * 2, ry * 2);
  ctx.restore();
}

// Face paintings, in head units: x -130..130, y -190..170.
const W = 260, H = 360, K = 2;
let face, blush;

function paintFace() {
  const [c, x] = canvas(W * K, H * K);
  x.scale(K, K); x.translate(130, 190);
  x.fillStyle = '#e2dbd4'; x.fillRect(-130, -190, W, H);
  const both = (rgb, px, py, rx, ry, a, o) => { for (const m of [-1, 1]) glow(x, rgb, [m * px, py], rx, ry, m * a, o); };
  glow(x, '233,219,198', [0, -66], 120, 84, 0, .95);      // warm light on the forehead
  glow(x, '213,214,217', [0, 112], 92, 74, 0, .7);        // cooler towards the chin
  both('236,186,168', 112, -40, 34, 96, .12, .75);        // blood under the skin at the temples
  both('232,180,160', 106, 62, 30, 70, .2, .6);
  both('222,164,142', 62, 142, 58, 20, -.55, .6);         // the jaw turns away from the light
  both('178,212,230', 60, 22, 48, 38, 0, .42);            // blue bounce from the screen round the eyes
  both('250,240,228', 62, 46, 30, 9, -.08, .5);           // light resting on the cheekbones
  both('226,176,156', 24, 6, 11, 34, .1, .38);            // sides of the nose bridge
  glow(x, '255,249,240', [0, 16], 13, 46, 0, .4);         // bridge
  glow(x, '255,250,244', [-3, 47], 5, 4, 0, .6);          // tip
  glow(x, '214,154,132', [0, 70], 18, 6, 0, .3);          // under the nose
  glow(x, '218,164,146', [0, 84], 7, 9, 0, .28);          // philtrum
  glow(x, '222,160,138', [0, 121], 18, 6, 0, .32);        // under the lower lip
  glow(x, '250,246,240', [0, 138], 20, 10, 0, .6);        // chin
  const px = x.getImageData(0, 0, c.width, c.height);      // the faintest grain, so it is not plastic
  let seed = 7;
  for (let i = 0; i < px.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const n = (seed / 2147483647 - .5) * 5;
    px.data[i] += n; px.data[i + 1] += n; px.data[i + 2] += n;
  }
  x.putImageData(px, 0, 0);
  return c;
}

function paintBlush() {
  const [c, x] = canvas(W * K, H * K);
  x.scale(K, K); x.translate(130, 190);
  for (const m of [-1, 1]) {
    glow(x, '238,142,104', [m * 72, 61], 42, 23, m * -.06, .8, 'source-over');
    glow(x, '232,122,88', [m * 78, 58], 25, 12, m * -.1, .45, 'source-over');
    glow(x, '244,166,134', [m * 56, 68], 26, 14, 0, .35, 'source-over');
  }
  glow(x, '236,140,106', [0, 52], 18, 16, 0, .75, 'source-over');
  return c;
}

// Skin and blush merged; repainted only when the blush has visibly changed.
const TOP = -112, SHOWN = 284; // the rest is always under hair
let merged, mergedWarmth = -1;

function skinFor(warmth) {
  if (Math.abs(warmth - mergedWarmth) < .04) return merged[0];
  face ??= paintFace(); blush ??= paintBlush(); merged ??= canvas(W * K, SHOWN * K);
  const [c, x] = merged, from = (TOP + 190) * K;
  x.globalAlpha = 1; x.drawImage(face, 0, -from);
  x.globalAlpha = clamp(warmth); x.drawImage(blush, 0, -from);
  mergedWarmth = warmth;
  return c;
}

/** Lay the painted skin over the face; `at` maps head points to the screen. */
export function paintSkin(ctx, at, warmth) {
  const o = at(0, 20), r = at(60, 20), l = at(-60, 20), u = at(0, -80), d = at(0, 100);
  ctx.save();
  ctx.transform((r[0] - l[0]) / 120, (r[1] - l[1]) / 120, (d[0] - u[0]) / 180, (d[1] - u[1]) / 180, o[0], o[1]);
  ctx.drawImage(skinFor(warmth), -130, TOP - 20, W, SHOWN);
  ctx.restore();
}
