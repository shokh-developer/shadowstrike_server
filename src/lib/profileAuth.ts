export type ProfileUser = {
  username: string;
  password: string;
};

const CURRENT_KEY = "shadowstrike_current_user";
const API_BASE = (import.meta as any)?.env?.VITE_API_BASE_URL || '';

type AuthResult = { ok: boolean; message?: string };
type LinkCodeResult = { ok: boolean; message?: string; code?: string; expiresInSec?: number };

async function post(path: string, body: any): Promise<AuthResult> {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return await res.json();
  } catch {
    return { ok: false, message: 'Server bilan ulanishda xatolik' };
  }
}

export const getCurrentUser = (): string | null => {
  try {
    return localStorage.getItem(CURRENT_KEY);
  } catch {
    return null;
  }
};

export const logout = () => {
  try {
    localStorage.removeItem(CURRENT_KEY);
  } catch {}
};

export const register = async (username: string, password: string): Promise<{ ok: boolean; message?: string }> => {
  const u = username.trim().toLowerCase();
  if (!u) return { ok: false, message: "Username kiriting" };
  if (password.length < 4) return { ok: false, message: "Parol kamida 4 ta belgi bo'lsin" };
  const result = await post('/api/profile/register', { username: u, password });
  if (!result.ok) return result;
  localStorage.setItem(CURRENT_KEY, u);
  return { ok: true };
};

export const login = async (username: string, password: string): Promise<{ ok: boolean; message?: string }> => {
  const u = username.trim().toLowerCase();
  const result = await post('/api/profile/login', { username: u, password });
  if (!result.ok) return { ok: false, message: result.message || "Login yoki parol xato" };
  localStorage.setItem(CURRENT_KEY, u);
  return { ok: true };
};

export const changePassword = async (
  username: string,
  oldPassword: string,
  newPassword: string
): Promise<{ ok: boolean; message?: string }> => {
  const u = username.trim().toLowerCase();
  if (newPassword.length < 4) return { ok: false, message: "Yangi parol kamida 4 ta belgi bo'lsin" };
  return await post('/api/profile/change-password', { username: u, oldPassword, newPassword });
};

export const linkTelegram = async (
  username: string,
  telegramUsername: string
): Promise<{ ok: boolean; message?: string }> => {
  const u = username.trim().toLowerCase();
  const tg = telegramUsername.trim().toLowerCase().replace(/^@/, '');
  if (!u || !tg) return { ok: false, message: "Username va Telegram username kiriting" };
  return await post('/api/profile/link-telegram', { username: u, telegramUsername: tg });
};

export const createTelegramLinkCode = async (
  username: string
): Promise<LinkCodeResult> => {
  const u = username.trim().toLowerCase();
  if (!u) return { ok: false, message: 'Username kiriting' };
  return await post('/api/profile/link-code/create', { username: u }) as LinkCodeResult;
};
