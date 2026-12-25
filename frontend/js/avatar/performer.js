// Acts out what the AI decided. Movement has exactly three sources:
//   1. directions the model wrote, fired on the word they belong to
//   2. the live conversation (listening, thinking, speech rhythm)
//   3. involuntary life: breathing, blinking, tiny eye fixations
// There is no idle playlist and no random gesture picking.
import { neutralPose } from './rig.js';
import { ACTIONS, EMOTIONS } from './actions.js';
import { createLipSync } from './lipsync.js';
import { clamp, smooth } from './math.js';

const HAND_LEAD = .38; // hands start moving just before the word they stress
const FACE_LEAD = .08;
const PHRASE = [[5, 2.5], [-4, -3], [2, -4], [-6, 2], [3, 4]]; // yaw, roll per phrase

export function createPerformer() {
  let time = 0, state = 'idle', stateTime = 0;
  let emotion = 'neutral', intensity = .7, emotionAge = 0;
  let active = [];       // running actions: { name, def, t }
  let line = null;       // the line being spoken
  let blink = 0, nextBlink = 2, fix = [0, 0], nextFix = 1, wasLooking = 0;
  let pointer = { x: 0, y: 0, age: 99 };
  let user = { level: 0, talked: 0, quiet: 0 };
  let beat = 0, carriage = [0, 0];

  function play(name) {
    const def = ACTIONS[name];
    if (!def) return false;
    active = active.filter((a) => a.name !== name && !(def.hands && a.def.hands));
    active.push({ name, def, t: 0 });
    if (def.hands) nextBlink = Math.min(nextBlink, .04); // people blink as they start to move
    return true;
  }

  function setEmotion(name, level = .7) {
    if (!EMOTIONS[name]) return;
    emotion = name; intensity = level; emotionAge = 0;
  }

  function setState(next) {
    if (state === next) return;
    state = next; stateTime = 0;
    user = { level: 0, talked: 0, quiet: 0 };
  }

  /** Perform a line. `clock()` returns seconds into the voice; null = finished. */
  function perform({ words, cues, clock, level }) {
    const timeOf = (c) => (words[c.word]?.t ?? (words.length ? words.at(-1).t + words.at(-1).d : 0));
    line = {
      words, clock, level, mouth: createLipSync(words), next: 0,
      cues: cues.map((c) => ({ ...c, t: timeOf(c) - (ACTIONS[c.action]?.hands ? HAND_LEAD : FACE_LEAD) }))
        .sort((a, b) => a.t - b.t),
    };
    setState('speaking');
  }

  function stop() { line = null; carriage = [0, 0]; active = active.filter((a) => !a.def.hands); setState('idle'); }

  function backchannel(dt) {
    // Nod when the user pauses after a real stretch of talking.
    if (user.level > .025) { user.talked += dt; user.quiet = 0; } else user.quiet += dt;
    if (user.talked > 1.1 && user.quiet > .32) { user.talked = 0; play('nod'); }
  }

  function updateLine(p) {
    const now = line.clock();
    if (now === null) { // the rest of a cut-off line is dropped
      line = null; carriage = [0, 0]; setState('idle'); return;
    }
    while (line.cues.length && line.cues[0].t <= now) {
      const c = line.cues.shift();
      if (c.emotion) setEmotion(c.emotion, intensity);
      if (c.action) play(c.action);
    }
    while (line.next < line.words.length && line.words[line.next].t <= now) {
      const w = line.words[line.next++];
      // The head is re-posed with each phrase of what she says, then rests there.
      if (line.next % 3 === 1) carriage = PHRASE[((line.next - 1) / 3 + line.words.length) % PHRASE.length];
      if (w.d > .26 || /[!?]$/.test(w.w)) beat = 1; // stressed words land with a small nod
    }
    const [jaw, wide] = line.mouth(now);
    const loud = line.level ? clamp(line.level() * 7) ** .6 : .8;
    p.open = Math.max(p.open * .4, jaw * (.3 + .8 * loud));
    p.wide += wide * .8; p.grin *= 1 - jaw;
    p.browY += loud * .16;
  }

  function look(p, dt) {
    pointer.age += dt; nextFix -= dt;
    if (nextFix <= 0) { // eyes flick between the viewer's eyes and mouth
      fix = [(Math.random() - .5) * .09, Math.random() * .07 - .02];
      nextFix = .7 + Math.random() * 1.6;
    }
    const w = smooth((4 - pointer.age) / 1.2);
    const x = pointer.x * w, y = pointer.y * w;
    p.gazeX += x * .6 + fix[0]; p.gazeY += y * .5 + fix[1];
    p.yaw += x * 13; p.pitch += y * 8; p.twist += x * 5;
    // Keep the eyes on the viewer when an expression turns the head slightly.
    if (Math.abs(p.gazeX) < .4) p.gazeX -= clamp((p.yaw - x * 13) / 45, -.4, .4);
    p.gazeX = clamp(p.gazeX, -1, 1); p.gazeY = clamp(p.gazeY, -1, 1);
  }

  function blinking(p, dt) {
    nextBlink -= dt;
    if (Math.abs(p.gazeX - wasLooking) > .45) nextBlink = Math.min(nextBlink, .03); // big shifts trigger a blink
    wasLooking = p.gazeX;
    if (nextBlink <= 0) { blink = .13; nextBlink = (state === 'speaking' ? 2 : 2.8) + Math.random() * 2.6; }
    if (blink > 0) { blink -= dt; p.openL = Math.min(p.openL, 0); p.openR = Math.min(p.openR, 0); }
  }

  function update(dt) {
    time += dt; stateTime += dt; emotionAge += dt;
    const p = neutralPose();

    // Feelings fade back towards calm once the conversation has moved on.
    const hold = state === 'idle' ? 1 - .65 * smooth((emotionAge - 9) / 8) : 1;
    const e = EMOTIONS[emotion];
    for (const k in e) p[k] += e[k] * intensity * hold;

    p.breath = Math.sin(time * (emotion === 'excited' ? 2.2 : 1.55));
    p.pitch += p.breath * .35;
    p.twist += Math.sin(time * .42) * 1.2; // slow weight shift
    p.lean += Math.sin(time * .42) * .45;

    if (state === 'listening') {
      const k = smooth(clamp(user.talked * 3)) * .6 + .4;
      p.near += .22 * k; p.roll += 4.5 * k; p.browY += .22 * k; p.pupil += .05;
      backchannel(dt);
    } else if (state === 'thinking') {
      const k = smooth(stateTime * 2);
      p.gazeX += .4 * k; p.gazeY -= .5 * k; p.yaw += 6 * k; p.pitch -= 3 * k; p.browY += .2 * k;
      if (stateTime > 1.1) ACTIONS.think.pose(p, stateTime, .5);
    }
    if (line) updateLine(p);
    p.yaw += carriage[0]; p.roll += carriage[1];
    beat = Math.max(0, beat - dt * 4.5);
    p.pitch += Math.sin(beat * Math.PI) * 4.2;

    for (const a of active) {
      a.t += dt;
      a.def.pose(p, a.t, smooth(a.t / .4) * smooth((a.def.dur - a.t) / .5));
    }
    const grab = active.find((a) => a.def.hair && a.t > .7 && a.t < (a.def.hair.until ?? a.def.dur - .35))?.def.hair || null;
    active = active.filter((a) => a.t < a.def.dur);

    look(p, dt);
    blinking(p, dt);
    p.smile = clamp(p.smile, -1, 1); p.squint = clamp(p.squint); p.grin = clamp(p.grin); p.blush = clamp(p.blush);
    return { pose: p, grab };
  }

  return {
    play, setEmotion, setState, perform, stop, update,
    lookAt: (x, y) => { pointer = { x: clamp(x, -1, 1), y: clamp(y, -1, 1), age: 0 }; },
    setUserLevel: (level) => { user.level = level; },
    get state() { return state; },
    get actions() { return active.map((a) => a.name); },
    get emotion() { return emotion; },
  };
}
