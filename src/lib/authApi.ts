type ApiResult = { ok: true; data?: any } | { ok: false; message?: string };

async function post(path: string, body: any): Promise<ApiResult> {
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    return json;
  } catch (e: any) {
    return { ok: false, message: e?.message || 'Network error' };
  }
}

export function sendRegistration(payload: { email: string; password: string }) {
  return post('/api/register', payload);
}

export function verifyCode(payload: { email: string; code: string }) {
  return post('/api/verify', payload);
}

export function login(payload: { email: string; password: string }) {
  return post('/api/login', payload);
}
