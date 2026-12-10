'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { formatNumber } from '@/lib/format';
import { PinLocation } from './components/PinLocation';
import type { GeoFix } from './hooks/useGeolocation';
import { usePinMap } from './hooks/usePinMap';
import { usePinProvince } from './hooks/usePinProvince';

interface PinStepProps {
  initial: GeoFix | null;
  accuracyM: number | null;
  rejected: boolean;
  onConfirm: (lat: number, lon: number) => void;
  onConfirmProvince: (provinceCode: string) => void;
  onRetryGps: () => Promise<GeoFix | null>;
  onSkip: () => void;
}

const minPinZoom = 14;

export function PinStep({ initial, accuracyM, rejected, onConfirm, onConfirmProvince, onRetryGps, onSkip }: PinStepProps) {
  const t = useTranslations('pin');
  const mapT = useTranslations('map');
  const locale = useLocale();
  const pinMap = usePinMap(initial, { bienDong: mapT('bienDong') });
  const coordsText = `${formatNumber(pinMap.center.lat, locale, 5)}, ${formatNumber(pinMap.center.lon, locale, 5)}`;
  const zoomedEnough = pinMap.zoom >= minPinZoom;
  const place = usePinProvince(pinMap.center.lat, pinMap.center.lon, locale);
  const [chosenProvince, setChosenProvince] = useState('');
  const outside = zoomedEnough && place.loaded && place.province === null;
  const placeText = !place.loaded ? null : place.province ? (locale === 'vi' ? place.province.nameVi : place.province.nameEn) : t('noProvince');
  return (
    <PinLocation
      labels={{
        h1: t('h1'),
        back: t('back'),
        why: accuracyM !== null ? t('whyAccuracy', { accuracy: accuracyM }) : t('whyDenied'),
        coords: t('coords'),
        place: t('place'),
        confirm: !zoomedEnough ? t('zoomIn') : outside ? t('confirmAnyway') : t('confirm'),
        gps: t('gps'),
        mapAria: t('mapAria'),
        zoomHint: t('zoomHint'),
        provinceOnly: t('provinceOnly'),
        provincePlaceholder: t('provincePlaceholder'),
        provinceConfirm: t('provinceConfirm'),
        provinceNote: t('provinceNote'),
      }}
      provinceOptions={place.options}
      chosenProvince={chosenProvince}
      onChooseProvince={setChosenProvince}
      onConfirmProvince={() => {
        if (chosenProvince) onConfirmProvince(chosenProvince);
      }}
      mapRef={pinMap.containerRef}
      coordsText={coordsText}
      placeText={placeText}
      warning={rejected ? t('rejected') : outside ? t('outsideWarning') : null}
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
