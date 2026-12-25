// Turns word timings into mouth shapes: spelling picks the shape, the live
// audio level (applied by the performer) decides how far it opens.
import { clamp, lerp } from './math.js';

// [jaw open, lip width]
const SHAPES = {
  a: [.85, .25], e: [.5, .65], i: [.38, .8], o: [.68, -.6], u: [.36, -.95], y: [.32, .7],
  m: [0, 0], b: [0, 0], p: [0, 0], f: [.1, .3], v: [.1, .3], w: [.26, -.9], q: [.26, -.9],
  l: [.34, .2], r: [.28, -.35], s: [.14, .5], z: [.14, .5], c: [.18, .4], t: [.18, .35], d: [.2, .3],
  n: [.2, .3], j: [.2, -.4], x: [.16, .4], k: [.26, .2], g: [.26, .2], h: [.34, .1],
};
const PAIRS = { oo: 'u', ee: 'i', ea: 'i', ou: 'o', ow: 'o', ai: 'e', ay: 'e', th: 'l', sh: 'j', ch: 'j', ph: 'f', ck: 'k', wh: 'w', gh: '', ll: 'l', ss: 's', tt: 't', pp: 'p', mm: 'm', rr: 'r' };

function visemes(word) {
  let s = word.toLowerCase().replace(/[^a-z]/g, '');
  if (s.length > 3 && s.endsWith('e') && !s.endsWith('ee')) s = s.slice(0, -1); // silent e
  const out = [];
  for (let i = 0; i < s.length; i++) {
    const pair = s.slice(i, i + 2);
    if (pair in PAIRS) { if (PAIRS[pair]) out.push(PAIRS[pair]); i++; } else out.push(s[i]);
  }
  return out.length ? out : ['e'];
}

/** Spread words over `duration` when the voice engine gave no timings. */
export function estimateWords(text, duration) {
  const tokens = text.split(/\s+/).filter(Boolean);
  const cost = tokens.map((w) => Math.max(2, w.length) + (/[.!?]$/.test(w) ? 5 : /[,;:]$/.test(w) ? 3 : 1));
  const total = cost.reduce((a, b) => a + b, 0) || 1, unit = duration / total;
  let t = 0;
  return tokens.map((w, i) => {
    const row = { w, t, d: Math.max(2, w.length) * unit };
    t += cost[i] * unit;
    return row;
  });
}

/** How long a line takes to say when there is no audio at all. */
export const silentDuration = (text) => clamp(text.length * .068 + .5, 1.2, 14);

export function createLipSync(words) {
  const frames = [];
  for (const { w, t, d } of words) {
    const shapes = visemes(w), step = Math.max(d, .08) / shapes.length;
    shapes.forEach((v, i) => frames.push({ t: t + step * (i + .5), v: SHAPES[v] || SHAPES.e }));
    frames.push({ t: t + Math.max(d, .08) + .07, v: null });
  }
  let i = 0;
  return (now) => {
    while (i < frames.length - 1 && frames[i + 1].t <= now) i++;
    const a = frames[i], b = frames[i + 1];
    if (!a || now < a.t - .12) return [0, 0];
    const va = a.v || [0, 0], vb = b?.v || [0, 0];
    const f = b && b.t - a.t < .3 ? clamp((now - a.t) / (b.t - a.t || 1)) : 0;
    return [lerp(va[0], vb[0], f), lerp(va[1], vb[1], f)];
  };
}
