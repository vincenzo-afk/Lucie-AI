import test from 'node:test';
import assert from 'node:assert/strict';
import { createPerformer } from '../frontend/js/avatar/performer.js';
import { ACTIONS, EMOTIONS } from '../frontend/js/avatar/actions.js';
import { Rig } from '../frontend/js/avatar/rig.js';
import { createHair } from '../frontend/js/avatar/hair.js';
import { createLipSync, estimateWords } from '../frontend/js/avatar/lipsync.js';

const DT = 1 / 60;
const words = 'Hello there my love how are you'.split(' ').map((w, i) => ({ w, t: i * .5, d: .4 }));

function perform(p, cues, seconds, each = () => {}) {
  let t = 0;
  p.perform({ words, cues, level: null, clock: () => (t < words.length * .5 ? t : null) });
  for (; t < seconds; t += DT) { p.update(DT); each(t); }
}

test('nothing is acted out unless something directed it', () => {
  const p = createPerformer();
  for (let i = 0; i < 180 / DT; i++) { p.update(DT); assert.deepEqual(p.actions, []); }
});

test('directions fire on the word they belong to', () => {
  const p = createPerformer(), started = {};
  perform(p, [{ word: 5, emotion: 'sad' }, { word: 2, action: 'nod' }, { word: 4, action: 'wave' }], 4, (t) => {
    for (const a of p.actions) started[a] ??= t;
    if (p.emotion === 'sad') started.sad ??= t;
  });
  assert.ok(Math.abs(started.nod - 1) < .12, `nod at ${started.nod}`);
  assert.ok(started.wave > 1.6 && started.wave < 2.02, `wave at ${started.wave}`);
  assert.ok(Math.abs(started.sad - 2.5) < .12);
  assert.equal(p.state, 'idle');
});

test('a new hand gesture replaces the old one, head moves can overlap', () => {
  const p = createPerformer();
  p.play('wave'); p.play('nod'); p.play('heart');
  assert.deepEqual(p.actions, ['nod', 'heart']);
  assert.equal(p.play('backflip'), false);
});

test('she nods along only after the user pauses', () => {
  const p = createPerformer();
  p.setState('listening');
  p.setUserLevel(.1);
  for (let i = 0; i < 2 / DT; i++) { p.update(DT); assert.deepEqual(p.actions, []); }
  p.setUserLevel(0);
  for (let i = 0; i < .5 / DT; i++) p.update(DT);
  assert.deepEqual(p.actions, ['nod']);
});

test('every action and emotion stays finite, on screen and jump-free', () => {
  for (const emotion of Object.keys(EMOTIONS)) for (const name of Object.keys(ACTIONS)) {
    const p = createPerformer(), rig = new Rig(), hair = createHair();
    p.setEmotion(emotion, 1); p.play(name);
    let last = null;
    for (let t = 0; t < ACTIONS[name].dur + .6; t += DT) {
      rig.step(p.update(DT).pose, DT);
      const now = ['armL', 'armR'].flatMap((s) => { const a = rig.arm(s); return [a.E, a.W]; });
      now.forEach((q, i) => {
        assert.ok(q.every(Number.isFinite), `${emotion}/${name}`);
        assert.ok(q[0] > 60 && q[0] < 940 && q[1] > 250 && q[1] < 1150, `${name} off screen ${q}`);
        if (last) assert.ok(Math.hypot(q[0] - last[i][0], q[1] - last[i][1]) < 45, `${name} snapped at ${t.toFixed(2)}`);
      });
      last = now;
      if (emotion === 'happy') for (const s of hair.front) { s.step(rig, DT, 0, null); assert.ok(s.p.flat().every(Number.isFinite)); }
    }
  }
});

test('lips close on m/b/p and open on vowels; estimated words fill the audio', () => {
  const mouth = createLipSync([{ w: 'mama', t: 0, d: .4 }]);
  assert.ok(mouth(.05)[0] < .1);
  assert.ok(mouth(.15)[0] > .7);
  const est = estimateWords('Hi there, you!', 2);
  assert.equal(est.length, 3);
  assert.ok(est.at(-1).t + est.at(-1).d <= 2);
});
