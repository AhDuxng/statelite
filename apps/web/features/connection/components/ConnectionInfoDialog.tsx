'use client';

import { useTranslations } from 'next-intl';
import { Dialog } from '@/components/ui/Dialog';
import { CheckIcon } from '@/components/ui/icons';

export interface ConnectionRow {
  key: string;
  label: string;
  value: string;
}

interface ConnectionInfoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rows: ConnectionRow[];
  isStarlink: boolean;
  loading: boolean;
  failed: boolean;
}

export function ConnectionInfoDialog({ open, onOpenChange, rows, isStarlink, loading, failed }: ConnectionInfoDialogProps) {
  const t = useTranslations('connection');
  const common = useTranslations('common');
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('h1')}
      closeLabel={common('close')}
      maxWidth={520}
      headerExtra={
        isStarlink ? (
          <span className="flex items-center gap-1.5 text-[14px] text-primary-text">
            <CheckIcon size={16} />
            {t('starlink')}
          </span>
        ) : null
      }
    >
      <div className="flex flex-col gap-4 px-6 pb-5 pt-2">
        {loading ? <p className="m-0 py-4 text-text3">{common('loading')}</p> : null}
        {failed ? <p className="m-0 py-4 text-danger">{t('error')}</p> : null}
        <dl className="m-0">
          {rows.map((row) => (
            <div key={row.key} className="flex justify-between gap-4 border-b border-line-soft py-[11px] text-[15px]">
              <dt className="text-muted">{row.label}</dt>
              <dd className="m-0 text-right text-primary-text">{row.value}</dd>
            </div>
          ))}
        </dl>
        <p className="m-0 text-[13px] text-muted">{t('note')}</p>
      </div>
    </Dialog>
  );
}
