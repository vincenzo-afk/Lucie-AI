const MAX_WORDS = 4;      // words per caption, as in subtitled short films
const MAX_CHARS = 24;

/** Split words into short captions, breaking after sentences. */
function group(words) {
  const groups = [[]];
  words.forEach((w, i) => {
    const g = groups.at(-1), chars = g.reduce((n, j) => n + words[j].length + 1, 0);
    if (g.length && (g.length >= MAX_WORDS || chars + w.length > MAX_CHARS || /[.!?…]$/.test(words[g.at(-1)]))) groups.push([i]);
    else g.push(i);
  });
  return groups;
}

export function createUiController() {
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement, caption = $('caption');
  let words = [], groups = [], shown = -1, spans = [];

  function show(kind, text) {
    words = []; shown = -1;
    caption.className = kind;
    caption.textContent = text || '';
  }

  return {
    stage: $('stage'),
    micButton: $('micButton'),
    form: $('chatForm'),
    input: $('chatInput'),

    setStatus(state, label) {
      $('statusDot').className = `status-${state}`;
      $('statusText').textContent = label;
    },
    setHint(text) { $('hint').textContent = text; },
    setMic(on) { $('micButton').setAttribute('aria-pressed', String(on)); },
    showUser(text) { show('user', text); },
    showNotice(text) { show('notice', text); },
    clearCaption() { show('', ''); },

    /** Prepare Lucie's line; captions appear as she reaches each word. */
    startLine(text) {
      show('', '');
      words = text.split(/\s+/).filter(Boolean);
      groups = group(words);
      $('spokenLine').textContent = text;
    },
    /** Highlight the word being spoken (index), or none (-1). */
    speakWord(index) {
      if (index < 0 || !words.length) return;
      const g = groups.findIndex((ids) => ids.includes(index));
      if (g !== shown) {
        shown = g;
        spans = groups[g].map((i) => { const s = document.createElement('span'); s.textContent = words[i]; return s; });
        caption.replaceChildren(...spans);
      }
      spans.forEach((s, j) => s.classList.toggle('now', groups[g][j] === index));
    },

    setMicLevel(level) { root.style.setProperty('--mic-level', Math.min(1, level * 6).toFixed(3)); },
  };
}
