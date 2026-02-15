import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

export default function Register() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  const handleRegister = () => {
    setError(null);
    if (!username.trim()) return setError('Username is required');
    if (password.length < 4) return setError('Password must be at least 4 characters');
    if (password !== confirm) return setError('Passwords do not match');

    const role = username === 'shokh' ? 'owner' : 'player';
    const user = { email: username, role, permissions: role === 'owner' ? { wow: true } : {} };
    try { localStorage.setItem('user', JSON.stringify(user)); } catch {}
    navigate('/');
  };

  return (
    <div className="p-6 max-w-md mx-auto">
      <h2 className="text-2xl mb-4">Register</h2>
      <div className="flex flex-col gap-3">
        <input className="input" placeholder="Username or email" value={username} onChange={(e) => setUsername(e.target.value)} />
        <input className="input" placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <input className="input" placeholder="Confirm password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <button className="game-button" onClick={handleRegister}>Create account</button>
        {error && <div className="text-sm text-red-400">{error}</div>}
      </div>
    </div>
  );
}
