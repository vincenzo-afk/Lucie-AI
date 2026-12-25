"""
Lucie AI Companion - backend entrypoint.

Run with:
    uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
"""
import logging
import time
import traceback
from collections import deque

from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend import audio_utils
from backend import config
from backend import groq_client
from backend import tts_engine
from backend.memory import ConversationMemory

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("lucie.main")

app = FastAPI(title="Lucie AI Companion")


@app.middleware("http")
async def no_cache_static_assets(request, call_next):
    """Force browsers to revalidate every static frontend asset (JS/CSS) on
    every request. This makes it impossible to serve a stale, truncated copy
    from the local HTTP cache after an incomplete download or old deploy."""
    response = await call_next(request)
    if request.url.path.startswith(("/js/", "/css/", "/live2d/")):
        response.headers["Cache-Control"] = "no-cache, no-store"
        for stale in ("etag", "last-modified"):
            try:
                del response.headers[stale]
            except KeyError:
                pass
    return response

# Serve the frontend (avatar, JS, CSS) from the same service so a
# single Render instance hosts both the UI and the chat API.
FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"
app.mount("/model", StaticFiles(directory=FRONTEND_DIR / "model", check_dir=False), name="model_assets")
app.mount("/live2d", StaticFiles(directory=FRONTEND_DIR / "live2d", check_dir=False), name="live2d_cores")
app.mount("/css", StaticFiles(directory=FRONTEND_DIR / "css", check_dir=False), name="frontend_css")
app.mount("/js", StaticFiles(directory=FRONTEND_DIR / "js", check_dir=False), name="frontend_js")


@app.get("/")
async def serve_index():
    return FileResponse(FRONTEND_DIR / "index.html")


app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health():
    return {"status": "ok", "groq_configured": bool(config.GROQ_API_KEY)}


class RateLimiter:
    """Simple sliding-window limiter: N messages per rolling 60s window."""

    def __init__(self, max_per_minute: int):
        self.max_per_minute = max_per_minute
        self.timestamps: deque[float] = deque()

    def allow(self) -> bool:
        now = time.time()
        while self.timestamps and now - self.timestamps[0] > 60:
            self.timestamps.popleft()
        if len(self.timestamps) >= self.max_per_minute:
            return False
        self.timestamps.append(now)
        return True


async def read_user_input(message: dict) -> str:
    """Turn any incoming message into the line the model should react to."""
    msg_type = message.get("type")
    if msg_type == "audio_chunk":
        audio_bytes = audio_utils.b64_to_bytes(message["data"])
        return await groq_client.transcribe_audio(audio_bytes, message.get("mime_type", "audio/webm"))
    if msg_type == "event":
        return config.EVENTS.get(message.get("name", ""), "")
    return str(message.get("text", "")).strip()[:2000]


async def handle_message(websocket: WebSocket, message: dict, memory: ConversationMemory) -> None:
    # The client numbers its turns so it can drop answers it has moved on from.
    turn = message.get("turn")
    if message.get("type") not in ("audio_chunk", "text_message", "event"):
        await websocket.send_json({"type": "error", "turn": turn, "message": "Unknown message type."})
        return

    user_text = await read_user_input(message)
    if not user_text:
        await websocket.send_json({"type": "nothing_heard", "turn": turn})
        return

    reply = await groq_client.get_reply(user_text, memory.build_context(user_text))
    memory.add_turn(user_text, reply["text"])

    # Send the text first so her face reacts while the voice is synthesised.
    await websocket.send_json({"type": "response", "turn": turn, "transcript": user_text, **reply})

    # Always follow up, even without audio: the avatar then performs the line
    # silently on estimated timing instead of freezing.
    audio_data, words = await tts_engine.synthesize_speech(reply["text"])
    await websocket.send_json({
        "type": "audio",
        "turn": turn,
        "audio_base64": audio_utils.bytes_to_b64(audio_data) if audio_data else "",
        "words": words,
    })


@app.websocket("/ws/chat")
async def ws_chat(websocket: WebSocket):
    await websocket.accept()
    memory = ConversationMemory()
    limiter = RateLimiter(config.MAX_MESSAGES_PER_MINUTE)
    logger.info("Client connected: session %s", memory.session_id)

    try:
        while True:
            message = await websocket.receive_json()

            if message.get("type") == "ping":
                await websocket.send_json({"type": "pong"})
                continue

            if not limiter.allow():
                await websocket.send_json({
                    "type": "error",
                    "turn": message.get("turn"),
                    "message": "You're talking a bit fast for me! Give me a second.",
                })
                continue

            try:
                await handle_message(websocket, message, memory)
            except WebSocketDisconnect:
                raise
            except groq_client.GroqError as e:
                await websocket.send_json({"type": "error", "turn": message.get("turn"), "message": str(e)})
            except Exception:
                logger.error("Error handling message:\n%s", traceback.format_exc())
                await websocket.send_json({
                    "type": "error",
                    "turn": message.get("turn"),
                    "message": "Sorry, I didn't catch that. Could you say it again?",
                })

    except WebSocketDisconnect:
        logger.info("Client disconnected: session %s", memory.session_id)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.main:app", host=config.HOST, port=config.PORT, reload=True)
