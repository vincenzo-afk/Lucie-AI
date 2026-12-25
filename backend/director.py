"""
Turns the model's script ("[wave] Hi! [tilt_head] Miss me?") into clean speech
plus cues, each pinned to the index of the spoken word it belongs to. The
frontend fires a cue when that word is actually heard, so every movement comes
from the model and lands on the right syllable.
"""
import json
import re

from backend import config

_TAG = re.compile(r"\[([^\[\]]{1,40})\]")
_NARRATION = re.compile(r"\*[^*\n]{1,80}\*")
_EMOJI = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F\u200D]")
_MAX_CUES = 6


def normalise_emotion(name: object, default: str = "neutral") -> str:
    key = str(name or "").strip().lower()
    key = config.EMOTION_ALIASES.get(key, key)
    return key if key in config.VALID_EMOTIONS else default


def _normalise_action(name: str) -> str:
    key = name.strip().lower().replace(" ", "_").replace("-", "_")
    key = config.ACTION_ALIASES.get(key, key)
    return key if key in config.ACTIONS else ""


def _clean(text: str) -> str:
    return _EMOJI.sub("", _NARRATION.sub(" ", text))


def parse_script(script: str) -> tuple[str, list[dict]]:
    """Return (spoken text, cues). A cue's `word` indexes text.split()."""
    words: list[str] = []
    cues: list[dict] = []
    pos = 0

    def add_words(chunk: str) -> None:
        for token in _clean(chunk).split():
            # Punctuation left dangling by a removed tag joins the previous word.
            if words and not any(c.isalnum() for c in token):
                words[-1] += token
            else:
                words.append(token)

    for match in _TAG.finditer(script):
        add_words(script[pos:match.start()])
        pos = match.end()
        tag = match.group(1).strip()
        if tag.lower().startswith("emotion:"):
            emotion = normalise_emotion(tag.split(":", 1)[1], default="")
            cue = {"emotion": emotion} if emotion else None
        else:
            action = _normalise_action(tag)
            cue = {"action": action} if action else None
        if cue and len(cues) < _MAX_CUES:
            cues.append({"word": len(words), **cue})
    add_words(script[pos:])
    return " ".join(words), cues


def parse_reply(raw: str) -> dict:
    """Parse the model's JSON, tolerating code fences and stray prose."""
    start, end = raw.find("{"), raw.rfind("}")
    data: object = None
    if start != -1 and end > start:
        try:
            data = json.loads(raw[start:end + 1])
        except json.JSONDecodeError:
            data = None
    if not isinstance(data, dict):
        if start != -1:
            raise ValueError("model returned malformed JSON")
        data = {"script": raw}

    text, cues = parse_script(str(data.get("script") or data.get("text") or ""))
    if not text and not cues:
        raise ValueError("model returned an empty reply")
    try:
        intensity = min(1.0, max(0.2, float(data.get("intensity", 0.7))))
    except (TypeError, ValueError):
        intensity = 0.7
    return {
        "text": text,
        "cues": cues,
        "emotion": normalise_emotion(data.get("emotion")),
        "intensity": intensity,
    }
