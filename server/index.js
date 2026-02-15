import express from 'express';
import bodyParser from 'body-parser';
import { WebSocketServer } from 'ws';
import { promises as fs } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Make nodemailer optional so server can run without installing it.
let nodemailer = null;
try {
  nodemailer = (await import('nodemailer')).default;
  console.log('nodemailer loaded');
} catch (e) {
  console.warn('nodemailer not available; email sending disabled.');
}

const app = express();
app.use(bodyParser.json());
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,x-bot-api-key');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const USERS_DB_PATH = path.join(__dirname, 'users.json');

async function loadDotenvIfPresent() {
  // Minimal .env loader (no dependency). Reads `server/.env`.
  // Does not override existing env vars.
  const envPath = path.join(__dirname, '.env');
  try {
    const raw = await fs.readFile(envPath, 'utf8');
    raw.split(/\r?\n/).forEach((line) => {
      const trimmed = String(line || '').trim();
      if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) return;
      const [k, ...rest] = trimmed.split('=');
      const key = String(k || '').trim();
      const val = rest.join('=').trim().replace(/^['"]|['"]$/g, '');
      if (!key) return;
      if (!process.env[key]) process.env[key] = val;
    });
  } catch {
    // ignore if missing/unreadable
  }
}

await loadDotenvIfPresent();

const BOT_API_KEY = process.env.BOT_API_KEY || '';
const BOT_ADMIN_USERNAME = String(process.env.BOT_ADMIN_USERNAME || '').trim().toLowerCase();

async function ensureUsersDb() {
  try {
    await fs.access(USERS_DB_PATH);
  } catch {
    await fs.writeFile(USERS_DB_PATH, JSON.stringify({ users: [] }, null, 2), 'utf8');
  }
}

async function readUsers() {
  await ensureUsersDb();
  const raw = await fs.readFile(USERS_DB_PATH, 'utf8');
  const parsed = JSON.parse(raw || '{"users":[]}');
  const users = Array.isArray(parsed.users) ? parsed.users : [];
  return users.map((u) => ({
    username: String(u.username || '').trim().toLowerCase(),
    password: String(u.password || ''),
    telegramUsername: u.telegramUsername ? String(u.telegramUsername).trim().toLowerCase() : null,
    blocked: Boolean(u.blocked),
    linkCode: u.linkCode || null,
    linkCodeExpiresAt: Number(u.linkCodeExpiresAt || 0),
  }));
}

async function writeUsers(users) {
  await fs.writeFile(USERS_DB_PATH, JSON.stringify({ users }, null, 2), 'utf8');
}

const createLinkCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
};

// In-memory store for demo purposes
const pending = new Map(); // email -> { code, password }

// Configure transporter via env vars if nodemailer is available
let transporter;
if (nodemailer) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.example.com',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER || 'user',
      pass: process.env.SMTP_PASS || 'pass',
    }
  });
} else {
  transporter = {
    sendMail: async () => { throw new Error('nodemailer not available'); }
  };
}

app.post('/api/register', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.json({ ok: false, message: 'Missing fields' });
  const code = Math.floor(100000 + Math.random() * 900000).toString();
  pending.set(email, { code, password });
  try {
    await transporter.sendMail({
      from: process.env.FROM_EMAIL || 'no-reply@example.com',
      to: email,
      subject: 'Your verification code',
      text: `Your verification code is: ${code}`,
    });
    return res.json({ ok: true });
  } catch (e) {
    console.error('mail error', e);
    return res.json({ ok: false, message: 'Failed to send email' });
  }
});

app.post('/api/verify', (req, res) => {
  const { email, code } = req.body || {};
  const entry = pending.get(email);
  if (!entry) return res.json({ ok: false, message: 'No pending registration' });
  if (entry.code !== String(code)) return res.json({ ok: false, message: 'Invalid code' });
  // In a real app persist user to DB. Here we just remove pending and return success.
  pending.delete(email);
  return res.json({ ok: true });
});

app.post('/api/login', (req, res) => {
  const { email, password } = req.body || {};
  // In this demo there is no DB; accept login if no pending entry and simple check
  // For a production app, check hashed password from DB
  if (!email || !password) return res.json({ ok: false, message: 'Missing fields' });
  // If user had a pending entry it's still not verified (fail)
  if (pending.has(email)) return res.json({ ok: false, message: 'Email not verified' });
  // Demo: accept any password after verification
  return res.json({ ok: true });
});

app.post('/api/profile/register', async (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!username) return res.json({ ok: false, message: 'Username required' });
  if (password.length < 4) return res.json({ ok: false, message: 'Password min 4 chars' });
  const users = await readUsers();
  if (users.some((u) => u.username === username)) {
    return res.json({ ok: false, message: 'User already exists' });
  }
  users.push({
    username,
    password,
    telegramUsername: null,
    blocked: false,
    linkCode: null,
    linkCodeExpiresAt: 0,
  });
  await writeUsers(users);
  return res.json({ ok: true });
});

app.post('/api/profile/login', async (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!username || !password) return res.json({ ok: false, message: 'Missing fields' });
  const users = await readUsers();
  const found = users.find((u) => u.username === username);
  if (!found || found.password !== password) {
    return res.json({ ok: false, message: 'Login or password invalid' });
  }
  if (found.blocked) {
    return res.json({ ok: false, message: 'Account is blocked' });
  }
  return res.json({ ok: true });
});

app.post('/api/profile/change-password', async (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const oldPassword = String(req.body?.oldPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  if (!username || !oldPassword || !newPassword) return res.json({ ok: false, message: 'Missing fields' });
  if (newPassword.length < 4) return res.json({ ok: false, message: 'Password min 4 chars' });
  const users = await readUsers();
  const idx = users.findIndex((u) => u.username === username);
  if (idx < 0) return res.json({ ok: false, message: 'User not found' });
  if (users[idx].blocked) return res.json({ ok: false, message: 'Account is blocked' });
  if (users[idx].password !== oldPassword) return res.json({ ok: false, message: 'Old password invalid' });
  users[idx].password = newPassword;
  await writeUsers(users);
  return res.json({ ok: true });
});

app.post('/api/profile/link-telegram', async (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const telegramUsername = String(req.body?.telegramUsername || '').trim().toLowerCase();
  if (!username || !telegramUsername) return res.json({ ok: false, message: 'Missing fields' });
  const users = await readUsers();
  const idx = users.findIndex((u) => u.username === username);
  if (idx < 0) return res.json({ ok: false, message: 'User not found' });
  if (users[idx].blocked) return res.json({ ok: false, message: 'Account is blocked' });
  users[idx].telegramUsername = telegramUsername;
  await writeUsers(users);
  return res.json({ ok: true });
});

app.post('/api/profile/link-code/create', async (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  if (!username) return res.json({ ok: false, message: 'Username required' });
  const users = await readUsers();
  const idx = users.findIndex((u) => u.username === username);
  if (idx < 0) return res.json({ ok: false, message: 'User not found' });
  if (users[idx].blocked) return res.json({ ok: false, message: 'Account is blocked' });
  const code = createLinkCode();
  users[idx].linkCode = code;
  users[idx].linkCodeExpiresAt = Date.now() + (10 * 60 * 1000);
  await writeUsers(users);
  return res.json({ ok: true, code, expiresInSec: 600 });
});

app.post('/api/profile/link-code/confirm', async (req, res) => {
  const apiKey = String(req.headers['x-bot-api-key'] || '');
  if (!BOT_API_KEY || apiKey !== BOT_API_KEY) {
    return res.status(401).json({ ok: false, message: 'Unauthorized' });
  }
  const code = String(req.body?.code || '').trim().toUpperCase();
  const telegramUsername = String(req.body?.telegramUsername || '').trim().toLowerCase();
  if (!code || !telegramUsername) return res.json({ ok: false, message: 'Missing fields' });
  const users = await readUsers();
  const idx = users.findIndex((u) => u.linkCode === code && Number(u.linkCodeExpiresAt || 0) > Date.now());
  if (idx < 0) return res.json({ ok: false, message: 'Code invalid or expired' });
  users[idx].telegramUsername = telegramUsername;
  users[idx].linkCode = null;
  users[idx].linkCodeExpiresAt = 0;
  await writeUsers(users);
  return res.json({ ok: true, username: users[idx].username });
});

app.post('/api/profile/reset-from-telegram', async (req, res) => {
  const apiKey = String(req.headers['x-bot-api-key'] || '');
  if (!BOT_API_KEY || apiKey !== BOT_API_KEY) {
    return res.status(401).json({ ok: false, message: 'Unauthorized' });
  }
  const username = String(req.body?.username || '').trim().toLowerCase();
  const telegramUsername = String(req.body?.telegramUsername || '').trim().toLowerCase();
  const newPassword = String(req.body?.newPassword || '');
  if (!username || !telegramUsername || !newPassword) {
    return res.json({ ok: false, message: 'Missing fields' });
  }
  if (newPassword.length < 4) return res.json({ ok: false, message: 'Password min 4 chars' });
  const users = await readUsers();
  const idx = users.findIndex((u) => u.username === username);
  if (idx < 0) return res.json({ ok: false, message: 'User not found' });
  if (users[idx].blocked) return res.json({ ok: false, message: 'Account is blocked' });
  if (!users[idx].telegramUsername || users[idx].telegramUsername !== telegramUsername) {
    return res.json({ ok: false, message: 'Telegram account is not linked' });
  }
  users[idx].password = newPassword;
  await writeUsers(users);
  return res.json({ ok: true });
});

app.post('/api/profile/reset-self-from-telegram', async (req, res) => {
  const apiKey = String(req.headers['x-bot-api-key'] || '');
  if (!BOT_API_KEY || apiKey !== BOT_API_KEY) {
    return res.status(401).json({ ok: false, message: 'Unauthorized' });
  }
  const telegramUsername = String(req.body?.telegramUsername || '').trim().toLowerCase();
  const newPassword = String(req.body?.newPassword || '');
  if (!telegramUsername || !newPassword) {
    return res.json({ ok: false, message: 'Missing fields' });
  }
  if (newPassword.length < 4) return res.json({ ok: false, message: 'Password min 4 chars' });
  const users = await readUsers();
  const idx = users.findIndex((u) => (u.telegramUsername || '') === telegramUsername);
  if (idx < 0) return res.json({ ok: false, message: 'Telegram account is not linked' });
  if (users[idx].blocked) return res.json({ ok: false, message: 'Account is blocked' });
  users[idx].password = newPassword;
  await writeUsers(users);
  return res.json({ ok: true, username: users[idx].username });
});

app.post('/api/profile/admin/block', async (req, res) => {
  const apiKey = String(req.headers['x-bot-api-key'] || '');
  const actor = String(req.body?.actorTelegramUsername || '').trim().toLowerCase();
  if (!BOT_API_KEY || apiKey !== BOT_API_KEY) {
    return res.status(401).json({ ok: false, message: 'Unauthorized' });
  }
  if (!BOT_ADMIN_USERNAME || actor !== BOT_ADMIN_USERNAME) {
    return res.status(403).json({ ok: false, message: 'Forbidden' });
  }
  const username = String(req.body?.username || '').trim().toLowerCase();
  const blocked = Boolean(req.body?.blocked);
  if (!username) return res.json({ ok: false, message: 'Username required' });
  const users = await readUsers();
  const idx = users.findIndex((u) => u.username === username);
  if (idx < 0) return res.json({ ok: false, message: 'User not found' });
  users[idx].blocked = blocked;
  await writeUsers(users);
  return res.json({ ok: true, blocked });
});

const port = process.env.PORT || 3001;
app.listen(port, () => console.log('Auth server listening on', port));

// Basic WebSocket multiplayer server (simple room relay)
const wssPort = Number(process.env.WS_PORT || 3002);
const wss = new WebSocketServer({ port: wssPort });
// rooms: code -> { host: ws, clients: Set<ws> }
const rooms = new Map();

wss.on('connection', (ws) => {
  ws.on('message', (msg) => {
    try {
      const data = JSON.parse(msg.toString());
      const { type, roomCode, name } = data;
      if (type === 'host') {
        if (!roomCode) return;
        rooms.set(roomCode, { host: ws, clients: new Set() });
        ws.roomCode = roomCode;
        ws.send(JSON.stringify({ type: 'host:ack', roomCode }));
      } else if (type === 'join') {
        const room = rooms.get(roomCode);
        if (!room) {
          ws.send(JSON.stringify({ type: 'join:fail', message: 'Room not found' }));
          return;
        }
        room.clients.add(ws);
        ws.roomCode = roomCode;
        // notify host
        if (room.host && room.host.readyState === 1) {
          room.host.send(JSON.stringify({ type: 'player:joined', name: name || 'Player' }));
        }
        ws.send(JSON.stringify({ type: 'join:ok', roomCode }));
      } else if (type === 'broadcast') {
        const room = rooms.get(roomCode);
        if (!room) return;
        // send to all clients and host
        const payload = JSON.stringify({ type: 'broadcast', from: name, payload: data.payload });
        room.clients.forEach((c) => { if (c.readyState === 1) c.send(payload); });
        if (room.host && room.host.readyState === 1) room.host.send(payload);
      }
    } catch (e) {
      console.error('ws parse error', e);
    }
  });

  ws.on('close', () => {
    const roomCode = ws.roomCode;
    if (!roomCode) return;
    const room = rooms.get(roomCode);
    if (!room) return;
    // remove from clients, if host closed remove whole room
    if (room.host === ws) {
      room.clients.forEach((c) => { if (c.readyState === 1) c.send(JSON.stringify({ type: 'room:closed' })); });
      rooms.delete(roomCode);
    } else {
      room.clients.delete(ws);
      if (room.host && room.host.readyState === 1) room.host.send(JSON.stringify({ type: 'player:left' }));
    }
  });
});

console.log('WebSocket server listening on', wssPort);
