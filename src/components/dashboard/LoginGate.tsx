'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { OperatorUser } from '@/lib/auth';

interface LoginGateProps {
  onSuccess: (operator: OperatorUser) => void;
}

export function LoginGate({ onSuccess }: LoginGateProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submitCredentials = async (user: string, pass: string) => {
    if (loading) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: user, password: pass }),
      });

      const body = (await res.json().catch(() => ({}))) as {
        authenticated?: boolean;
        operator?: OperatorUser;
        error?: string;
      };

      if (!res.ok || !body.authenticated || !body.operator) {
        setError(body.error || 'Sign in failed. Check username and password.');
        return;
      }

      onSuccess(body.operator);
    } catch {
      setError('Network error while signing in.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitCredentials(username, password);
  };

  const handleQuickFill = (user: string, pass: string) => {
    setUsername(user);
    setPassword(pass);
    setError(null);
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f7f7f5] px-4 py-12 text-zinc-900">
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-1.5 text-center">
          <div className="mx-auto inline-flex h-9 w-9 items-center justify-center rounded-md border border-zinc-300 bg-white text-xs font-bold tracking-tight text-zinc-900">
            NP
          </div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-900">
            NagarPulse UP
          </h1>
          <p className="text-xs text-zinc-500">Municipal operations console</p>
        </div>

        <section
          aria-labelledby="operator-login-heading"
          className="rounded-lg border border-zinc-200 bg-white p-6"
        >
          <h2
            id="operator-login-heading"
            className="text-base font-semibold text-zinc-900"
          >
            Operator Sign In
          </h2>

          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <div>
              <label
                htmlFor="login-username"
                className="mb-1 block text-xs font-medium text-zinc-700"
              >
                Username
              </label>
              <input
                id="login-username"
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                className="w-full min-h-[42px] rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1 block text-xs font-medium text-zinc-700"
              >
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full min-h-[42px] rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900"
              />
            </div>

            {error && (
              <p
                role="alert"
                data-testid="login-error-alert"
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              data-testid="login-submit-btn"
              className="inline-flex w-full min-h-[42px] items-center justify-center rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="mt-5 border-t border-zinc-200 pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-zinc-500">Demo access</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="quickfill-dispatcher"
                  onClick={() => handleQuickFill('dispatcher', 'NagarPulse@2026')}
                  className="inline-flex min-h-[32px] items-center rounded-md border border-zinc-200 bg-zinc-50 px-2.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100"
                >
                  Fill Dispatcher
                </button>
                <button
                  type="button"
                  data-testid="quickfill-admin"
                  onClick={() => handleQuickFill('admin', 'AdminPulse@2026')}
                  className="inline-flex min-h-[32px] items-center rounded-md border border-zinc-200 bg-zinc-50 px-2.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100"
                >
                  Fill Admin
                </button>
              </div>
            </div>

            <details className="mt-2.5">
              <summary className="cursor-pointer text-[11px] text-zinc-500 hover:text-zinc-700 select-none">
                Show demo credentials
              </summary>
              <div className="mt-1.5 space-y-0.5 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-2 font-mono text-[11px] text-zinc-600">
                <div>dispatcher / NagarPulse@2026</div>
                <div>admin / AdminPulse@2026</div>
              </div>
            </details>
          </div>
        </section>

        <div className="space-y-1.5 text-center text-xs text-zinc-500">
          <div>
            <Link
              href="/report"
              className="underline decoration-zinc-300 underline-offset-4 hover:text-zinc-900 hover:decoration-zinc-500"
            >
              Citizen reporting portal
            </Link>
          </div>
          <p className="text-[11px] text-zinc-400">Demo dataset · Simulated fleet</p>
        </div>
      </div>
    </div>
  );
}
