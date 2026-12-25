// Manages the single WebSocket connection to the FastAPI backend.
// Handles Render free-tier cold starts (instance asleep -> ~50s wake-up) by
// sending a lightweight HTTP wake-up request before each connection attempt,
// and reconnects with capped exponential backoff forever.

// The backend serves this page, so the socket lives on the same host and port.
// Overridable via window.WS_URL.
const WS_URL = window.WS_URL || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/chat`;
const MAX_BACKOFF_MS = 8000;
const PING_INTERVAL_MS = 20000;
const WARMUP_INTERVAL_MS = 25000; // periodic HTTP ping keeps Render instance awake

export function createChatSocket(handlers = {}) {
  const { onOpen, onClose, onMessage, onWaking } = handlers;

  let socket = null;
  let backoff = 500;
  let pingTimer = null;
  let warmupTimer = null;
  let manuallyClosed = false;
  let wakeRequested = false;

  // Fires a no-op GET request to wake the Render instance before connecting.
  async function wakeServer() {
    if (wakeRequested) return;
    wakeRequested = true;
    onWaking?.();
    try {
      // /health is served instantly once the instance is alive; the GET itself
      // is what tells Render to boot the sleeping container.
      await fetch('/health', { cache: 'no-store' });
    } catch {
      // ignore — the websocket connect attempt will still run
    }
  }

  function connect() {
    manuallyClosed = false;

    // On Render (https origin), wake the instance before attempting the
    // websocket handshake so we don't burn attempts during cold start.
    if (location.protocol === 'https:') {
      void wakeServer().then(() => { socket = newSocket(); });
    } else {
      socket = newSocket();
    }
  }

  function newSocket() {
    if (manuallyClosed) return null;
    const s = new WebSocket(WS_URL);

    s.addEventListener('open', () => {
      backoff = 500;
      wakeRequested = false;
      pingTimer = setInterval(() => sendRaw({ type: 'ping' }), PING_INTERVAL_MS);
      // Render free instances sleep after 15min of inactivity. A lightweight
      // HTTP ping every 25s keeps the instance awake as long as this tab is
      // open, so returning users never hit the cold-start wait again.
      warmupTimer = setInterval(
        () => void fetch('/health', { cache: 'no-store' }).catch(() => {}),
        WARMUP_INTERVAL_MS,
      );
      onOpen?.();
    });

    s.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.type !== 'pong') onMessage?.(msg);
    });

    s.addEventListener('close', () => {
      clearInterval(pingTimer);
      clearInterval(warmupTimer);
      onClose?.();
      if (!manuallyClosed) scheduleReconnect();
    });

    s.addEventListener('error', () => {
      s.close();
    });
    return s;
  }

  function scheduleReconnect() {
    // Reset the wake flag so the next attempt re-triggers a wake-up when the
    // server appears to be asleep again.
    wakeRequested = false;
    setTimeout(connect, backoff);
    backoff = Math.min(backoff * 1.5, MAX_BACKOFF_MS);
  }

  function sendRaw(obj) {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }

  function close() {
    manuallyClosed = true;
    clearInterval(pingTimer);
    clearInterval(warmupTimer);
    socket?.close();
  }

  connect();
  return { send: sendRaw, close };
}
