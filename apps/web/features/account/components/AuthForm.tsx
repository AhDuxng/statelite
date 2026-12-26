'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { primaryButton, quietButton, textField } from '@/components/ui/buttonStyles';
import { ApiFailure, useDevLogin } from '../hooks/useAccount';

export type AuthPurpose = 'comment' | 'series';

interface AuthFormProps {
  purpose: AuthPurpose;
  google: boolean;
  dev: boolean;
  googleHref: string;
  onSignedIn: () => void;
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.83.86-3.04.86-2.34 0-4.33-1.58-5.04-3.7H.96v2.33A9 9 0 0 0 9 18Z" />
      <path fill="#FBBC05" d="M3.96 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3-2.33Z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3 2.33C4.67 5.16 6.66 3.58 9 3.58Z" />
    </svg>
  );
}

function DevLoginForm({ onSignedIn }: { onSignedIn: () => void }) {
  const t = useTranslations('auth');
  const login = useDevLogin();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    login.mutate(email, {
      onSuccess: onSignedIn,
      onError: (err) => {
        const code = err instanceof ApiFailure ? err.code : 'internal';
        setError(t.has(`errors.${code}`) ? t(`errors.${code}`) : t('errors.internal'));
      },
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 border-t border-line pt-5" noValidate>
      <label htmlFor="devEmail" className="text-[14px] font-medium text-text2">
        {t('devTitle')}
      </label>
      <p className="m-0 text-[13px] leading-relaxed text-text3">{t('devHint')}</p>
      <input
        id="devEmail"
        type="email"
        autoComplete="email"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        className={textField}
      />
      {error ? (
        <p role="alert" className="m-0 text-[14px] text-danger">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={login.isPending} className={`${primaryButton} w-full`}>
        {t('devSubmit')}
      </button>
    </form>
  );
}

export function AuthForm({ purpose, google, dev, googleHref, onSignedIn }: AuthFormProps) {
  const t = useTranslations('auth');
  return (
    <div className="flex flex-col gap-5 px-6 py-5">
      <p className="m-0 text-[15px] leading-relaxed text-text2">{t(purpose === 'series' ? 'seriesLead' : 'lead')}</p>
      {purpose === 'comment' ? <p className="m-0 rounded-lg bg-select px-4 py-3 text-[14px] leading-relaxed text-deep">{t('publicNotice')}</p> : null}
      {google ? (
        <a href={googleHref} className={`${quietButton} w-full`}>
          <GoogleMark />
          {t('google')}
        </a>
      ) : (
        <p className="m-0 text-[14px] text-text2">{t('googleOff')}</p>
      )}
      {dev ? <DevLoginForm onSignedIn={onSignedIn} /> : null}
    </div>
  );
}
