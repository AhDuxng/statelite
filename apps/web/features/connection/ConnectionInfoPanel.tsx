'use client';

import { useTranslations } from 'next-intl';
import { ConnectionInfoDialog, type ConnectionRow } from './components/ConnectionInfoDialog';
import { useConnectionInfo } from './hooks/useConnectionInfo';

interface ConnectionInfoPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  serverLabel: string | null;
  locationLabel: string | null;
}

export function ConnectionInfoPanel({ open, onOpenChange, serverLabel, locationLabel }: ConnectionInfoPanelProps) {
  const t = useTranslations('connection');
  const common = useTranslations('common');
  const info = useConnectionInfo();
  const data = info.data;
  const dash = common('dash');
  const device = data ? [data.browser, data.os].filter(Boolean).join(' · ') : '';
  const rows: ConnectionRow[] = data
    ? [
        { key: 'provider', label: t('provider'), value: data.isp ?? (data.isStarlink ? t('starlink') : common('unknown')) },
        { key: 'asn', label: t('asn'), value: data.asn ? `AS${data.asn}` : dash },
        { key: 'ip', label: t('ip'), value: data.maskedIp },
        { key: 'location', label: t('location'), value: locationLabel ?? t('locationAfterTest') },
        { key: 'device', label: t('device'), value: device || dash },
        { key: 'server', label: t('server'), value: serverLabel ?? dash },
      ]
    : [];
  return (
    <ConnectionInfoDialog
      open={open}
      onOpenChange={onOpenChange}
      rows={rows}
      isStarlink={data?.isStarlink ?? false}
      loading={info.isPending}
      failed={info.isError}
    />
  );
}
