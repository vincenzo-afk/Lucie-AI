"""
Small helpers for moving audio between the WebSocket (base64 JSON)
and the speech APIs (raw bytes).
"""
import base64


def b64_to_bytes(b64_str: str) -> bytes:
    """Decode a base64 string (with or without a data: URL prefix) to raw bytes."""
    if "," in b64_str and b64_str.strip().startswith("data:"):
        b64_str = b64_str.split(",", 1)[1]
    return base64.b64decode(b64_str)


def bytes_to_b64(data: bytes) -> str:
    """Encode raw bytes as a plain base64 string (no data: URL prefix)."""
    return base64.b64encode(data).decode("utf-8")
