'use client';

import { useTranslations } from 'next-intl';
import { Dialog } from '@/components/ui/Dialog';
import { outlineButton, primaryButton } from '@/components/ui/buttonStyles';

interface UsageWarnDialogProps {
  open: boolean;
  limitGb: number;
  onCancel: () => void;
  onContinue: () => void;
}

export function UsageWarnDialog({ open, limitGb, onCancel, onContinue }: UsageWarnDialogProps) {
  const t = useTranslations('measure');
  const common = useTranslations('common');
  const settings = useTranslations('settings');
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? undefined : onCancel())}
      title={settings('warn')}
      closeLabel={common('close')}
      maxWidth={480}
      footer={
        <>
          <button type="button" onClick={onCancel} className={outlineButton}>
            {common('cancel')}
          </button>
          <button type="button" onClick={onContinue} className={primaryButton}>
            {t('usageContinue')}
          </button>
        </>
      }
    >
      <p className="m-0 px-6 py-5 text-text2">{t('usageWarn', { limit: limitGb })}</p>
    </Dialog>
  );
}
