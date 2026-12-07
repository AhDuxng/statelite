'use client';

import { useTranslations } from 'next-intl';
import { Dialog } from '@/components/ui/Dialog';
import { Segmented } from '@/components/ui/Segmented';
import { Switch } from '@/components/ui/Switch';
import type { SpeedUnit } from '@/lib/format';

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  unit: SpeedUnit;
  onUnitChange: (unit: SpeedUnit) => void;
  locale: string;
  onLocaleChange: (locale: 'vi' | 'en') => void;
  usageValue: string;
  usageUnit: string;
  usageRatio: number | null;
  warnLimitGb: number | null;
  defaultLimitGb: number;
  onWarnChange: (enabled: boolean) => void;
}

export function SettingsDialog(props: SettingsDialogProps) {
  const t = useTranslations('settings');
  const common = useTranslations('common');
  const limit = props.warnLimitGb ?? props.defaultLimitGb;
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange} title={t('h1')} closeLabel={common('close')} maxWidth={520}>
      <div className="flex flex-col px-6 pb-6 pt-2">
        <div className="flex items-center justify-between gap-4 border-b border-line-soft py-4">
          <span className="flex flex-col leading-[1.35]">
            <span className="text-primary-text">{t('unit')}</span>
            <span className="text-[13px] text-muted">{t('unitNote')}</span>
          </span>
          <Segmented
            label={t('unit')}
            value={props.unit}
            onChange={props.onUnitChange}
            options={[
              { value: 'mbit', label: common('mbps') },
              { value: 'mbyte', label: common('mBps') },
            ]}
          />
        </div>
        <div className="flex items-center justify-between gap-4 border-b border-line-soft py-4">
          <span className="text-primary-text">{t('language')}</span>
          <Segmented
            label={t('language')}
            value={props.locale === 'en' ? 'en' : 'vi'}
            onChange={props.onLocaleChange}
            options={[
              { value: 'vi', label: t('vi') },
              { value: 'en', label: t('en') },
            ]}
          />
        </div>
        <div className="flex flex-col gap-2.5 border-b border-line-soft py-4">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-primary-text">{t('usage')}</span>
            <span className="num text-[15px]">
              <span className="font-medium">{t('usageValue', { used: props.usageValue, unit: props.usageUnit })}</span>
              {props.warnLimitGb ? ` ${t('usageOfLimit', { limit: props.warnLimitGb })}` : ''}
            </span>
          </div>
          {props.usageRatio !== null ? (
            <span className="h-2 overflow-hidden rounded bg-line-soft">
              <span className="block h-full rounded bg-primary" style={{ width: `${Math.min(100, props.usageRatio * 100)}%` }} />
            </span>
          ) : null}
          <span className="text-[13px] text-muted">{t('usageNote')}</span>
        </div>
        <div className="flex items-center justify-between gap-4 py-4">
          <span id="warnLabel" className="flex flex-col leading-[1.35]">
            <span className="text-primary-text">{t('warn')}</span>
            <span className="text-[13px] text-muted">{t('warnNote', { limit })}</span>
          </span>
          <Switch id="warnSwitch" labelledBy="warnLabel" checked={props.warnLimitGb !== null} onChange={props.onWarnChange} />
        </div>
      </div>
    </Dialog>
  );
}
