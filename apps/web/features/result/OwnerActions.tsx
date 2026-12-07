'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { DownloadIcon, TrashIcon } from '@/components/ui/icons';
import { outlineButton, quietButton } from '@/components/ui/buttonStyles';
import { Switch } from '@/components/ui/Switch';
import { useRouter } from '@/i18n/navigation';
import { useDeleteSession, useHidePoint } from './hooks/useSessionActions';

export function CsvLink({ sessionId }: { sessionId: string }) {
  const t = useTranslations('result');
  return (
    <a href={`/v1/sessions/${sessionId}/samples.csv`} download aria-label={t('csvAria')} className={outlineButton}>
      <DownloadIcon />
      {t('csv')}
    </a>
  );
}

export function DeleteButton({ sessionId }: { sessionId: string }) {
  const t = useTranslations('result');
  const router = useRouter();
  const deletion = useDeleteSession();
  return (
    <button
      type="button"
      disabled={deletion.isPending}
      onClick={() => {
        if (!window.confirm(t('deleteConfirm'))) return;
        deletion.mutate(sessionId, { onSuccess: () => router.push('/history') });
      }}
      className={`${quietButton} disabled:opacity-50`}
    >
      <TrashIcon />
      {t('delete')}
    </button>
  );
}

export function HidePointToggle({ sessionId, initialHidden }: { sessionId: string; initialHidden: boolean }) {
  const t = useTranslations('consent');
  const [hidden, setHidden] = useState(initialHidden);
  const mutation = useHidePoint();
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-line p-4">
      <span id="hidePointLabel" className="text-[15px] text-text2">
        {t('showOnMap')}
      </span>
      <Switch
        id="hidePoint"
        labelledBy="hidePointLabel"
        checked={!hidden}
        onChange={(show) => {
          setHidden(!show);
          mutation.mutate({ sessionId, hidePoint: !show }, { onError: () => setHidden(show) });
        }}
      />
    </div>
  );
}
