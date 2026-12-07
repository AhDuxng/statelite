'use client';

import { useLocale } from 'next-intl';
import { usePathname, useRouter } from '@/i18n/navigation';
import { formatDataSize } from '@/lib/format';
import { SettingsDialog } from './components/SettingsDialog';
import { useDataUsage } from './hooks/useDataUsage';
import { useSpeedUnit } from './hooks/useSpeedUnit';
import { defaultWarnLimitGb, useWarnLimit } from './hooks/useWarnLimit';

interface SettingsPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SettingsPanel({ open, onOpenChange }: SettingsPanelProps) {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const { unit, setUnit } = useSpeedUnit();
  const { limitGb, setEnabled } = useWarnLimit();
  const usage = useDataUsage(open);
  const usedMb = usage.data?.dataUsedMb ?? null;
  const size = formatDataSize(usedMb ?? 0, locale);
  return (
    <SettingsDialog
      open={open}
      onOpenChange={onOpenChange}
      unit={unit}
      onUnitChange={setUnit}
      locale={locale}
      onLocaleChange={(next) => router.replace(pathname, { locale: next })}
      usageValue={usage.data ? size.value : '—'}
      usageUnit={size.unit}
      usageRatio={limitGb && usedMb !== null ? usedMb / (limitGb * 1000) : null}
      warnLimitGb={limitGb}
      defaultLimitGb={defaultWarnLimitGb}
      onWarnChange={setEnabled}
    />
  );
}
