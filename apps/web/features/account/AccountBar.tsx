'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { usePathname as useRawPathname, useSearchParams } from 'next/navigation';
import { linkButton, outlineButton } from '@/components/ui/buttonStyles';
import { Link, useRouter } from '@/i18n/navigation';
import { AuthDialog } from './AuthDialog';
import { useAccount, useDeleteAccount, useHydrated, useSignOut } from './hooks/useAccount';

export function useReturnTo(): string {
  const pathname = useRawPathname();
  const params = useSearchParams();
  const query = new URLSearchParams(params.toString());
  query.delete('authError');
  const rest = query.toString();
  return `${pathname}${rest ? `?${rest}` : ''}`;
}

export function AuthErrorNotice() {
  const t = useTranslations('auth');
  const code = useSearchParams().get('authError');
  if (!code) return null;
  return (
    <p role="alert" className="m-0 rounded-lg border border-line px-4 py-3 text-[14px] text-danger">
      {t.has(`errors.${code}`) ? t(`errors.${code}`) : t('errors.internal')}
    </p>
  );
}

export function AccountBar() {
  const t = useTranslations('auth');
  const router = useRouter();
  const account = useAccount();
  const signOut = useSignOut();
  const deletion = useDeleteAccount();
  const [open, setOpen] = useState(false);
  const returnTo = useReturnTo();
  const me = account.data?.account ?? null;
  const hydrated = useHydrated();

  if (!hydrated || account.isPending) return <div className="h-11" aria-hidden="true" />;
  return (
    <div className="flex flex-col gap-3">
      <AuthErrorNotice />
      {me ? (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px] text-text2">
          <span className="min-w-0 break-all">{t('signedInAs', { email: me.email })}</span>
          {me.isAdmin ? (
            <Link href="/admin" className="text-primary-text underline underline-offset-4 hover:text-deep">
              {t('admin')}
            </Link>
          ) : null}
          <button type="button" className={linkButton} onClick={() => signOut.mutate(undefined, { onSuccess: () => router.refresh() })}>
            {t('signOut')}
          </button>
          <button
            type="button"
            className={linkButton}
            onClick={() => {
              if (window.confirm(t('deleteAccountConfirm'))) deletion.mutate(undefined, { onSuccess: () => router.refresh() });
            }}
          >
            {t('deleteAccount')}
          </button>
        </div>
      ) : (
        <div>
          <button type="button" className={outlineButton} onClick={() => setOpen(true)}>
            {t('signIn')}
          </button>
        </div>
      )}
      <AuthDialog open={open} onOpenChange={setOpen} returnTo={returnTo} onSignedIn={() => router.refresh()} />
    </div>
  );
}
