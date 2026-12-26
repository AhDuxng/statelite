'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Segmented } from '@/components/ui/Segmented';
import { formatDateTime, formatNumber } from '@/lib/format';
import { SkyCard } from './components/SkyCard';
import { skyCities, useSkyPlace, type SkyChoice } from './hooks/useSkyPlace';
import { useVisibleSatellites } from './hooks/useVisibleSatellites';

export function SkySatellites() {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const sky = useSkyPlace();
  const { result, unavailable } = useVisibleSatellites(sky.place);
  if (unavailable) return null;

  const placeLabel: Record<SkyChoice, string> = { hanoi: t('skyHanoi'), danang: t('skyDanang'), hcmc: t('skyHcmc'), me: t('skyMe') };
  const choices: SkyChoice[] = [...skyCities.map((city) => city.key), 'me'];
  const status =
    sky.status === 'pending' ? t('skyLocating') : sky.status === 'denied' ? t('skyDenied') : sky.status === 'failed' ? t('skyLocateFailed') : null;
  return (
    <SkyCard
      labels={{
        title: t('skyH'),
        unit: result ? t('skyUnit', { deg: result.minElevationDeg }) : t('loading'),
        detail: result
          ? t('skyDetail', { count: formatNumber(result.tracked, locale, 0), time: formatDateTime(result.fetchedAt, locale) })
          : '',
        noteLabel: t('howMeasured'),
        note: t('skyNote'),
        status,
      }}
      count={result ? formatNumber(result.visible, locale, 0) : '-'}
      placePicker={
        <Segmented
          label={t('skyPlaceAria')}
          size="sm"
          options={choices.map((value) => ({ value, label: placeLabel[value] }))}
          value={sky.choice}
          onChange={sky.choose}
        />
      }
    />
  );
}
