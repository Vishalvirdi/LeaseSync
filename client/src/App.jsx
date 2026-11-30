import { useEffect, useState } from 'react';
import { getHealth } from './api.js';

export default function App() {
  // 'checking' → 'ok' or 'down'
  const [status, setStatus] = useState('checking');

  useEffect(() => {
    getHealth()
      .then((data) => setStatus(data.ok ? 'ok' : 'down'))
      .catch(() => setStatus('down'));
  }, []);

  const label = {
    checking: 'Checking API…',
    ok: 'API ok',
    down: 'API down',
  }[status];

  const colour = {
    checking: 'bg-slate-100 text-slate-700',
    ok: 'bg-emerald-100 text-emerald-800',
    down: 'bg-red-100 text-red-800',
  }[status];

  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="text-center space-y-4">
        <h1 className="text-3xl font-semibold text-slate-900">LeaseSync</h1>
        <p className="text-slate-600">Your tenancy, as a calm calendar.</p>
        <p
          role="status"
          className={`inline-block rounded-full px-4 py-1 text-sm font-medium ${colour}`}
        >
          {label}
        </p>
      </div>
    </main>
  );
}
