'use client';

import { useTranslations } from 'next-intl';
import { Dialog } from '@/components/ui/Dialog';
import { AuthForm, type AuthPurpose } from './components/AuthForm';
import { googleStartUrl, useAccount } from './hooks/useAccount';

interface AuthDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnTo: string;
  onSignedIn?: () => void;
  purpose?: AuthPurpose;
}

export function AuthDialog({ open, onOpenChange, returnTo, onSignedIn, purpose = 'comment' }: AuthDialogProps) {
  const t = useTranslations('auth');
  const common = useTranslations('common');
  const account = useAccount();
  const providers = account.data?.providers ?? { google: false, dev: false };

  const finish = () => {
    onOpenChange(false);
    onSignedIn?.();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t('titleSignIn')} closeLabel={common('close')} maxWidth={440}>
      <AuthForm purpose={purpose} google={providers.google} dev={providers.dev} googleHref={googleStartUrl(returnTo)} onSignedIn={finish} />
    </Dialog>
  );
}
