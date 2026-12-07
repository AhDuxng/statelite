'use client';

import { useLocale, useTranslations } from 'next-intl';
import { formatNumber } from '@/lib/format';
import { PinLocation } from './components/PinLocation';
import type { GeoFix } from './hooks/useGeolocation';
import { usePinMap } from './hooks/usePinMap';

interface PinStepProps {
  initial: GeoFix | null;
  accuracyM: number | null;
  onConfirm: (lat: number, lon: number) => void;
  onRetryGps: () => Promise<GeoFix | null>;
  onSkip: () => void;
}

const minPinZoom = 14;

export function PinStep({ initial, accuracyM, onConfirm, onRetryGps, onSkip }: PinStepProps) {
  const t = useTranslations('pin');
  const mapT = useTranslations('map');
  const locale = useLocale();
  const pinMap = usePinMap(initial, { bienDong: mapT('bienDong') });
  const coordsText = `${formatNumber(pinMap.center.lat, locale, 5)}, ${formatNumber(pinMap.center.lon, locale, 5)}`;
  const zoomedEnough = pinMap.zoom >= minPinZoom;
  return (
    <PinLocation
      labels={{
        h1: t('h1'),
        back: t('back'),
        why: accuracyM !== null ? t('whyAccuracy', { accuracy: accuracyM }) : t('whyDenied'),
        coords: t('coords'),
        confirm: t('confirm'),
        gps: t('gps'),
        mapAria: t('mapAria'),
        zoomHint: t('zoomHint'),
      }}
      mapRef={pinMap.containerRef}
      coordsText={coordsText}
      zoomedEnough={zoomedEnough}
      onConfirm={() => (zoomedEnough ? onConfirm(pinMap.center.lat, pinMap.center.lon) : pinMap.flyTo(pinMap.center.lat, pinMap.center.lon))}
      onRetryGps={() =>
        void onRetryGps().then((fix) => {
          if (fix) pinMap.flyTo(fix.lat, fix.lon);
        })
      }
      onSkip={onSkip}
    />
  );
}
