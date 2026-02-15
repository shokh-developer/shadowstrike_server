type Message = { type: string; roomCode?: string; name?: string; payload?: any };

let ws: WebSocket | null = null;
let url = '';
const WS_URL_KEY = 'shadowstrike_ws_url';
const listeners: ((msg: Message) => void)[] = [];
const emit = (msg: Message) => listeners.forEach((l) => l(msg));
let connectingPromise: Promise<WebSocket> | null = null;

const getDefaultWsUrl = () => {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${location.hostname}:3002`;
};

export function getWsUrl() {
  try {
    const saved = localStorage.getItem(WS_URL_KEY);
    if (saved) return saved;
  } catch {}
  return getDefaultWsUrl();
}

export function setWsUrl(nextUrl: string) {
  const trimmed = nextUrl.trim();
  if (!trimmed) return;
  try { localStorage.setItem(WS_URL_KEY, trimmed); } catch {}
}

const connectWithUrl = (targetUrl: string) => {
  return new Promise<WebSocket>((resolve, reject) => {
    let settled = false;
    const socket = new WebSocket(targetUrl);
    const fail = () => {
      if (settled) return;
      settled = true;
      try { socket.close(); } catch {}
      reject(new Error(`Failed to connect: ${targetUrl}`));
    };
    const timer = window.setTimeout(fail, 2500);

    socket.addEventListener('open', () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      url = targetUrl;
      ws = socket;
      emit({ type: 'socket:open', payload: { url: targetUrl } });
      resolve(socket);
    }, { once: true });

    socket.addEventListener('message', (e) => {
      try { const data = JSON.parse(e.data); emit(data); } catch {}
    });
    socket.addEventListener('error', fail, { once: true });
    socket.addEventListener('close', () => {
      if (ws === socket) ws = null;
      emit({ type: 'socket:close', payload: { url: targetUrl } });
    });
  });
};

const buildCandidateUrls = () => {
  const envUrl = (import.meta as any)?.env?.VITE_WS_URL as string | undefined;
  const baseProtocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return Array.from(new Set([
    envUrl,
    getWsUrl(),
    `${baseProtocol}//${location.hostname}:3002`,
    'ws://localhost:3002',
    'ws://127.0.0.1:3002',
  ].filter(Boolean) as string[]));
};

export async function connect() {
  if (ws?.readyState === WebSocket.OPEN) return ws;
  if (connectingPromise) return connectingPromise;

  const candidates = buildCandidateUrls();
  connectingPromise = (async () => {
    for (const candidate of candidates) {
      try {
        const socket = await connectWithUrl(candidate);
        setWsUrl(candidate);
        return socket;
      } catch {}
    }
    emit({ type: 'socket:error', payload: { candidates } });
    throw new Error('WebSocket connect failed');
  })();

  try {
    return await connectingPromise;
  } finally {
    connectingPromise = null;
  }
}

export function onMessage(fn: (msg: Message) => void) {
  listeners.push(fn);
  return () => {
    const idx = listeners.indexOf(fn);
    if (idx >= 0) listeners.splice(idx, 1);
  };
}

export function hostRoom(roomCode: string, name = 'Host') {
  const data = JSON.stringify({ type: 'host', roomCode, name });
  connect().then((sock) => {
    if (sock.readyState === WebSocket.OPEN) sock.send(data);
  }).catch(() => {
    emit({ type: 'socket:error' });
  });
}

export function joinRoom(roomCode: string, name = 'Player') {
  const data = JSON.stringify({ type: 'join', roomCode, name });
  connect().then((sock) => {
    if (sock.readyState === WebSocket.OPEN) sock.send(data);
  }).catch(() => {
    emit({ type: 'socket:error' });
  });
}

export function broadcast(roomCode: string, payload: any, name?: string) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: 'broadcast', roomCode, name, payload }));
}

export function close() {
  try { ws?.close(); } catch {};
  ws = null;
  connectingPromise = null;
}
