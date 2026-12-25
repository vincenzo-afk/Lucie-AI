"""
Speech synthesis with word timings.

edge-tts reports when each word starts, which drives lip sync and gesture
timing. If Microsoft blocks the host's IP we fall back to gTTS, which has no
timings; the frontend then estimates them from the audio length.
"""
import asyncio
import io
import logging
import re

import edge_tts

from backend import config

logger = logging.getLogger("lucie.tts")

_TICKS = 10_000_000  # edge-tts offsets are in 100 ns units
_TIMEOUT = 8  # seconds; then the backup voice takes over


def align_words(text: str, boundaries: list[tuple[float, float, str]]) -> list[dict]:
    """
    Map the engine's word boundaries onto text.split(). The engine may split a
    token ("9:30") or merge several, so match by character position, not index.
    """
    def squash(s: str) -> str:
        return re.sub(r"\W", "", s).lower()

    tokens = text.split()
    owner = [i for i, tok in enumerate(tokens) for _ in squash(tok)]
    spans: dict[int, list[float]] = {}
    pos = 0
    for start, duration, spoken in boundaries:
        size = len(squash(spoken))
        for i in {owner[p] for p in range(pos, min(pos + size, len(owner)))}:
            span = spans.setdefault(i, [start, start + duration])
            span[1] = max(span[1], start + duration)
        pos += size

    words, last = [], 0.0
    for i, tok in enumerate(tokens):
        start, end = spans.get(i, (last, last))
        words.append({"w": tok, "t": round(start, 3), "d": round(end - start, 3)})
        last = end
    return words


async def _edge_tts(text: str) -> tuple[bytes, list[dict]]:
    stream = edge_tts.Communicate(text, config.TTS_VOICE, pitch=config.TTS_PITCH, boundary="WordBoundary").stream()
    audio, boundaries = bytearray(), []
    async for chunk in stream:
        if chunk["type"] == "audio":
            audio.extend(chunk["data"])
        elif chunk["type"] == "WordBoundary":
            boundaries.append((chunk["offset"] / _TICKS, chunk["duration"] / _TICKS, chunk["text"]))
    if not audio:
        raise RuntimeError("edge-tts returned empty audio")
    return bytes(audio), align_words(text, boundaries) if boundaries else []


def _gtts(text: str) -> bytes:
    from gtts import gTTS

    buf = io.BytesIO()
    gTTS(text=text, lang="en", timeout=_TIMEOUT).write_to_fp(buf)
    return buf.getvalue()


async def synthesize_speech(text: str) -> tuple[bytes, list[dict]]:
    """Return (mp3 bytes, word timings). Both are empty if synthesis failed."""
    if not text.strip():
        return b"", []
    try:
        return await asyncio.wait_for(_edge_tts(text), _TIMEOUT)
    except Exception as e:
        logger.warning("edge-tts failed (%r), using gTTS fallback", e)
    try:
        return await asyncio.to_thread(_gtts, text), []
    except Exception as e:
        logger.error("TTS fallback error: %r", e)
        return b"", []
