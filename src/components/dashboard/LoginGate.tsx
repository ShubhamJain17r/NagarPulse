'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Shield, KeyRound, ArrowRight, AlertCircle, UserCheck } from 'lucide-react';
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
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500 text-lg font-black text-slate-950 shadow-md">
            NP
          </div>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-white">
            NagarPulse UP — Municipal Command
          </h1>
          <p className="mt-1.5 text-sm text-slate-300">
            GIS Triage, H3 Hotspot Clustering &amp; Vehicle Dispatch Console
          </p>
          <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
            DEMO DATA &amp; SIMULATED FLEET
          </div>
        </div>

        <section
          aria-labelledby="operator-login-heading"
          className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl"
        >
          <h2
            id="operator-login-heading"
            className="flex items-center gap-2 text-lg font-bold text-white"
          >
            <Shield className="h-5 w-5 text-amber-400" aria-hidden="true" />
            Operator Sign In
          </h2>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300"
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
                placeholder="dispatcher or admin"
                className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300"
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
                placeholder="Enter operator password"
                className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            {error && (
              <div
                role="alert"
                data-testid="login-error-alert"
                className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-950/60 px-3.5 py-2.5 text-xs text-red-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              data-testid="login-submit-btn"
              className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              {loading ? 'Signing in...' : 'Sign In to Control Room'}
            </button>
          </form>

          {/* Clearly marked Demo Credentials */}
          <div className="mt-6 rounded-xl border border-amber-500/30 bg-slate-950/70 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              DEMO OPERATOR CREDENTIALS
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Quick-fill demo roles for evaluation (dispatcher vs admin RBAC):
            </p>

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                data-testid="quickfill-dispatcher"
                onClick={() => handleQuickFill('dispatcher', 'NagarPulse@2026')}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700"
              >
                <UserCheck className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                Fill Dispatcher
              </button>
              <button
                type="button"
                data-testid="quickfill-admin"
                onClick={() => handleQuickFill('admin', 'AdminPulse@2026')}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700"
              >
                <UserCheck className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                Fill Admin
              </button>
            </div>
            <div className="mt-2.5 space-y-0.5 text-[11px] font-mono text-slate-400">
              <div>dispatcher / NagarPulse@2026</div>
              <div>admin / AdminPulse@2026</div>
            </div>
          </div>
        </section>

        <div className="text-center">
          <Link
            href="/report"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-amber-300 hover:bg-slate-800"
          >
            Open Citizen Reporting PWA (/report)
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
