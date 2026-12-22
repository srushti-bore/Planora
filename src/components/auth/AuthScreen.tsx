'use client';

import { useState } from 'react';
import { AtmosphericScene } from '@/components/ui/AtmosphericScene';
import { Button } from '@/components/ui/Button';
import { getTimePeriodMetadata, type TimePeriod } from '@/lib/dates';

interface AuthScreenProps {
  initialPeriod: TimePeriod;
  timeZone: string;
  previewPeriod?: TimePeriod;
}

export function AuthScreen({ initialPeriod, timeZone, previewPeriod }: AuthScreenProps) {
  const period = previewPeriod ?? initialPeriod;
  const periodMeta = getTimePeriodMetadata(period);

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login'
          ? { email: email.trim(), password }
          : { name: name.trim(), email: email.trim(), password };

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const body = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;

      if (!response.ok) {
        setError(body?.error?.message ?? 'Authentication failed. Please check your details.');
        return;
      }

      window.location.reload();
    } catch {
      setError('Unable to reach Planora authentication service. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      data-period={period}
      className="min-h-screen bg-[var(--bg-color)] text-[var(--text-color)]"
    >
      <div className="relative h-[240px] w-full overflow-hidden sm:h-[260px]">
        <AtmosphericScene period={period} />
        <div className="relative z-10 mx-auto flex h-full max-w-[1100px] flex-col justify-end px-4 pb-10 sm:px-6">
          <p
            className="text-xs font-medium tracking-wide sm:text-sm"
            style={{ color: 'var(--scene-muted)' }}
          >
            Planora | {timeZone}
          </p>
          <h1
            className="mt-1 flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-4xl"
            style={{ color: 'var(--scene-text)' }}
          >
            <span>{periodMeta.greeting}</span>
            <span aria-hidden="true">{periodMeta.emoji}</span>
          </h1>
        </div>
      </div>

      <main className="relative z-10 mx-auto -mt-6 max-w-md px-4 pb-16 sm:px-6">
        <section
          aria-labelledby="auth-heading"
          className="rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-6 shadow-[var(--shadow-card)]"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id="auth-heading" className="text-lg font-semibold text-[var(--text-color)]">
              {mode === 'login' ? 'Sign in to Planora' : 'Create your Planora account'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login');
                setError(null);
              }}
              className="cursor-pointer text-xs font-semibold text-[var(--scene-accent)] underline"
            >
              {mode === 'login' ? 'Create account' : 'Sign in instead'}
            </button>
          </div>

          <p className="mt-1 text-xs text-[var(--muted-color)]">
            {mode === 'login'
              ? 'Access your personal tasks, conversations, and AI assistant.'
              : 'Your tasks and conversations remain strictly private to your account.'}
          </p>

          {error ? (
            <div
              role="alert"
              className="mt-4 rounded-[var(--radius-md)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] px-3 py-2 text-xs font-medium text-[var(--overdue-fg)]"
            >
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'register' ? (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-semibold text-[var(--text-color)]"
                >
                  Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] px-3 py-2 text-sm text-[var(--text-color)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--scene-accent)]"
                  placeholder="Your name"
                />
              </div>
            ) : null}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-[var(--text-color)]"
              >
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                maxLength={255}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] px-3 py-2 text-sm text-[var(--text-color)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--scene-accent)]"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold text-[var(--text-color)]"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={mode === 'register' ? 8 : 1}
                maxLength={128}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] px-3 py-2 text-sm text-[var(--text-color)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--scene-accent)]"
                placeholder={mode === 'register' ? 'At least 8 characters' : 'Your password'}
              />
            </div>

            <Button type="submit" disabled={submitting} className="w-full justify-center">
              {submitting
                ? mode === 'login'
                  ? 'Signing in...'
                  : 'Creating account...'
                : mode === 'login'
                  ? 'Sign in'
                  : 'Create account'}
            </Button>
          </form>
        </section>
      </main>
    </div>
  );
}
