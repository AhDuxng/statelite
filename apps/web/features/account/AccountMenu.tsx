'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { AuthDialog } from './AuthDialog';
import { AccountMenuView, SignInButton } from './components/AccountMenuView';
import { useAccount, useDeleteAccount, useHydrated, useSignOut } from './hooks/useAccount';
import { useReturnTo } from './hooks/useReturnTo';

export function AccountMenuPlaceholder() {
  return <div className="h-11 w-11 sm:w-[106px]" aria-hidden="true" />;
}

export function AccountMenu() {
  const t = useTranslations('auth');
  const router = useRouter();
  const pathname = usePathname();
  const returnTo = useReturnTo();
  const account = useAccount();
  const signOut = useSignOut();
  const deletion = useDeleteAccount();
  const hydrated = useHydrated();
  const [dialogOpen, setDialogOpen] = useState(false);
  const me = account.data?.account ?? null;

  // The admin page does not exist for a visitor, so leaving the account also leaves that page.
  const leave = () => {
    if (pathname.startsWith('/admin')) router.replace('/');
    else router.refresh();
  };

  if (!hydrated || account.isPending) return <AccountMenuPlaceholder />;
  return (
    <>
      {me ? (
        <AccountMenuView
          email={me.email}
          buttonLabel={t('menu', { email: me.email })}
          signedInLabel={t('signedInAs')}
          adminLabel={me.isAdmin ? t('admin') : null}
          signOutLabel={t('signOut')}
          deleteLabel={t('deleteAccount')}
          busy={signOut.isPending || deletion.isPending}
          onSignOut={() => signOut.mutate(undefined, { onSuccess: leave })}
          onDelete={() => {
            if (window.confirm(t('deleteAccountConfirm'))) deletion.mutate(undefined, { onSuccess: leave });
          }}
        />
      ) : (
        <SignInButton label={t('signIn')} onClick={() => setDialogOpen(true)} />
      )}
      <AuthDialog open={dialogOpen} onOpenChange={setDialogOpen} returnTo={returnTo} onSignedIn={() => router.refresh()} />
    </>
  );
}
