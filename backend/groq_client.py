"""
Groq API client for speech-to-text (Whisper) and chat.

Calls the REST API directly over httpx instead of using the groq SDK, because
some hosts (e.g. Render) set HTTP_PROXY variables that the SDK mishandles.
trust_env=False avoids all proxy interference.
"""
import logging

import httpx

from backend import config, director

logger = logging.getLogger("lucie.groq")

_BASE_URL = "https://api.groq.com/openai/v1"


class GroqError(RuntimeError):
    """The reply could not be produced; the message is safe to show the user."""


def _get_client() -> httpx.AsyncClient:
    if not config.GROQ_API_KEY:
        raise GroqError("GROQ_API_KEY is not set on the server, so I can't think or listen yet.")
    # No Content-Type here: httpx must set it itself (JSON vs multipart upload).
    return httpx.AsyncClient(
        base_url=_BASE_URL,
        timeout=45.0,
        trust_env=False,
        headers={"Authorization": f"Bearer {config.GROQ_API_KEY}"},
    )


async def _post(path: str, **kwargs) -> httpx.Response:
    try:
        async with _get_client() as client:
            resp = await client.post(path, **kwargs)
            resp.raise_for_status()
            return resp
    except httpx.HTTPStatusError as e:
        status = e.response.status_code
        logger.error("Groq %s failed: HTTP %s %s", path, status, e.response.text[:300])
        if status == 401:
            raise GroqError("The server's Groq API key was rejected.") from e
        if status == 404:
            raise GroqError("The configured Groq model isn't available. Check GROQ_LLM_MODEL.") from e
        if status == 429:
            raise GroqError("I've hit my Groq rate limit. Give me a minute?") from e
        raise GroqError("My thoughts got scrambled for a second. Try again?") from e
    except httpx.HTTPError as e:
        logger.error("Groq %s unreachable: %r", path, e)
        raise GroqError("I can't reach my brain right now. Is the server online?") from e


async def transcribe_audio(audio_bytes: bytes, mime_type: str) -> str:
    """Transcribe audio with Whisper. Returns "" when nothing was said."""
    ext = next((e for e in ("webm", "mp4", "ogg", "mpeg") if e in mime_type), "wav")
    resp = await _post(
        "/audio/transcriptions",
        files={"file": (f"audio.{ext}", audio_bytes, mime_type)},
        data={"model": config.GROQ_STT_MODEL, "response_format": "text", "prompt": "Talking to Lucie."},
    )
    return resp.text.strip()


async def get_reply(user_text: str, memory_context: str) -> dict:
    """Ask the model for a performed reply: text, emotion and word-level cues."""
    system = config.SYSTEM_PROMPT
    if memory_context:
        system += f"\n\nWhat you remember:\n{memory_context}"
    payload = {
        "model": config.GROQ_LLM_MODEL,
        "temperature": 0.8,
        "max_completion_tokens": 700,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user_text},
        ],
    }
    if "gpt-oss" in config.GROQ_LLM_MODEL:
        payload["reasoning_effort"] = "low"

    resp = await _post("/chat/completions", json=payload)
    try:
        return director.parse_reply(resp.json()["choices"][0]["message"]["content"] or "")
    except (KeyError, IndexError, ValueError) as e:
        logger.error("Unusable model reply (%s): %s", e, resp.text[:300])
        raise GroqError("My thoughts got scrambled for a second. Try again?") from e
