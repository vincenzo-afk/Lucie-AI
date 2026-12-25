import { createAvatar } from './avatar/index.js';
import { estimateWords, silentDuration } from './avatar/lipsync.js';
import { createChatSocket } from './websocket.js';
import { createAudioHandler } from './audio-handler.js';
import { createUiController } from './ui-controller.js';

const REPLY_TIMEOUT_MS = 75000;
const SILENCE_MS = 50000;      // quiet time before the AI may act on its own
const MAX_SELF_STARTS = 2;     // ...and how often, until the user is back
const TOUCH_COOLDOWN_MS = 2500;

const ui = createUiController();
const audio = createAudioHandler();
const avatar = createAvatar(ui.stage);
const { performer } = avatar;
avatar.start();

let connected = false;
let turn = 0;          // numbers our messages, so stale replies can be ignored
let waiting = false;   // a reply is on its way
let reply = null;      // the reply being performed
let handsFree = false;
let replyTimer = 0;
let selfStarts = 0, talkedYet = false, lastActivity = performance.now(), lastTouch = 0;

const socket = createChatSocket({
  onWaking: () => ui.setStatus('connecting', 'waking her up…'),
  onOpen: () => { connected = true; ui.setStatus('connected', 'connected'); settle(); },
  onClose: () => {
    connected = false;
    ui.setStatus('connecting', 'reconnecting…');
    audio.cancelListening();
    if (waiting) { waiting = false; clearTimeout(replyTimer); performer.setState('idle'); }
  },
  onMessage: (msg) => {
    if (msg.turn !== turn) return; // the user has moved on
    if (msg.type === 'response') onReply(msg);
    else if (msg.type === 'audio') void speak(msg);
    else if (msg.type === 'nothing_heard') endTurn();
    else if (msg.type === 'error') { performer.setEmotion('worried', .6); ui.showNotice(msg.message); endTurn(); }
  },
});

/** Send something for her to react to; interrupts whatever she was saying. */
function send(message, { thinking = true } = {}) {
  interrupt();
  turn += 1;
  if (!socket.send({ ...message, turn })) { ui.showNotice('Still connecting, one moment…'); return false; }
  waiting = true;
  lastActivity = performance.now();
  if (thinking) { performer.setState('thinking'); ui.setHint('…'); }
  clearTimeout(replyTimer);
  const sent = turn;
  replyTimer = setTimeout(() => {
    if (turn === sent && waiting) { turn += 1; ui.showNotice("That took too long. Try again?"); endTurn(); }
  }, REPLY_TIMEOUT_MS);
  return true;
}

function interrupt() {
  audio.cancelListening();
  audio.stopVoice();
  performer.stop();
  reply = null;
}

function onReply(msg) {
  reply = msg;
  performer.setEmotion(msg.emotion, msg.intensity);
  if (!msg.transcript.startsWith('(')) ui.showUser(msg.transcript);
}

/** Perform the line: voice, lips, words and movement share one clock. */
async function speak(msg) {
  const mine = turn, line = reply;
  if (!line) return;
  let buffer = null;
  if (msg.audio_base64 && audio.unlocked) {
    try { buffer = await audio.decode(msg.audio_base64); } catch (err) { console.warn('[voice] could not decode', err); }
    if (mine !== turn) return;
  }
  waiting = false;
  clearTimeout(replyTimer);
  const words = msg.words.length ? msg.words : estimateWords(line.text, buffer?.duration ?? silentDuration(line.text));
  const spoken = words.length ? words.at(-1).t + words.at(-1).d : 1;
  const length = buffer?.duration ?? spoken + .3;
  ui.startLine(line.text);
  if (buffer) audio.play(buffer);
  const startedAt = performance.now();
  const now = buffer ? audio.voiceTime : () => (performance.now() - startedAt) / 1000;
  ui.setHint(buffer ? '' : 'no voice right now');

  performer.perform({
    words, cues: line.cues, level: buffer ? audio.voiceLevel : null,
    clock: () => {
      if (mine !== turn) return null;
      const t = now();
      ui.speakWord(words.findLastIndex((w) => w.t <= t));
      if (t < length) return t;
      queueMicrotask(endTurn);
      return null;
    },
  });
}

function endTurn() {
  waiting = false; reply = null;
  clearTimeout(replyTimer);
  audio.stopVoice();
  lastActivity = performance.now();
  settle();
}

/** Go back to listening, or to resting when hands-free is off. */
function settle() {
  if (waiting || reply) return;
  performer.setState(handsFree && connected ? 'listening' : 'idle');
  ui.setHint(handsFree ? "I'm listening, just talk" : 'tap the mic to talk hands-free, or type');
  if (handsFree && connected) void listenOnce();
}

async function listenOnce() {
  const clip = await audio.listen({
    onLevel: (level) => { performer.setUserLevel(level); ui.setMicLevel(level); if (level > .025) lastActivity = performance.now(); },
  });
  ui.setMicLevel(0);
  if (!clip) return;
  userSpoke();
  send({ type: 'audio_chunk', data: clip.base64, mime_type: clip.mimeType });
}

function userSpoke() { talkedYet = true; selfStarts = 0; }

// --- What the user can do ---

ui.micButton.addEventListener('click', async () => {
  await audio.unlock();
  if (handsFree) {
    handsFree = false;
    audio.closeMic();
  } else {
    try {
      await audio.openMic();
      handsFree = true;
    } catch (err) {
      console.warn('[mic]', err);
      ui.setHint('microphone is blocked; allow it in your browser, or type instead');
      return;
    }
  }
  ui.setMic(handsFree);
  settle();
});

ui.form.addEventListener('submit', (e) => {
  e.preventDefault();
  void audio.unlock();
  const text = ui.input.value.trim();
  if (!text || !send({ type: 'text_message', text })) return;
  userSpoke();
  ui.input.value = '';
  ui.showUser(text);
});

window.addEventListener('pointermove', (e) => avatar.lookAt(e.clientX, e.clientY));

ui.stage.addEventListener('pointerdown', (e) => {
  void audio.unlock();
  avatar.lookAt(e.clientX, e.clientY);
  const name = avatar.hitTest(e.clientX, e.clientY), now = performance.now();
  if (!name || waiting || reply || now - lastTouch < TOUCH_COOLDOWN_MS) return;
  lastTouch = now;
  if (send({ type: 'event', name }, { thinking: false })) {
    userSpoke();
    performer.setEmotion('shy', .45); // a reflex; the AI decides the real reaction
  }
});

// When it has been quiet, the AI (not a timer playing clips) picks what to do.
setInterval(() => {
  if (!connected || !talkedYet || waiting || reply || document.hidden || ui.input.value) return;
  if (selfStarts >= MAX_SELF_STARTS || performance.now() - lastActivity < SILENCE_MS) return;
  selfStarts += 1;
  send({ type: 'event', name: 'silence' }, { thinking: false });
}, 2000);
