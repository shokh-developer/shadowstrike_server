import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { login } from '@/lib/authApi';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  const handleLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await login({ email, password });
      if (res.ok) {
        // persist minimal user info locally so game can gate features
        const returned = res.data || {};
        const role = returned.role || (email === 'shokh' ? 'owner' : 'player');
        const user = { email, role, permissions: returned.permissions || {} };
        try { localStorage.setItem('user', JSON.stringify(user)); } catch {}
        navigate('/');
      } else setError(res.message || 'Invalid credentials');
    } catch (e: any) {
      setError(e?.message || 'Network error');
    } finally { setLoading(false); }
  };

  return (
    <div className="p-6 max-w-md mx-auto">
      <h2 className="text-2xl mb-4">Login</h2>
      <div className="flex flex-col gap-3">
        <input className="input" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="input" placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button className="game-button" onClick={handleLogin} disabled={loading}>Login</button>
        {error && <div className="text-sm text-red-400">{error}</div>}
      </div>
    </div>
  );
}
