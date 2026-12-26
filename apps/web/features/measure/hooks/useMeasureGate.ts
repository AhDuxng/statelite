'use client';

import { useRef, useState } from 'react';
import { useDataUsage } from '@/features/settings/hooks/useDataUsage';
import { useWarnLimit } from '@/features/settings/hooks/useWarnLimit';
import { useConsentFlow, type ConsentAnswers } from './useConsentFlow';
import { useGeolocation } from './useGeolocation';

type OnReady = (answers: ConsentAnswers) => void;

export function useMeasureGate() {
  const { limitGb } = useWarnLimit();
  const usage = useDataUsage(limitGb !== null);
  const consent = useConsentFlow();
  const geo = useGeolocation();
  const [warnOpen, setWarnOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const skipLocationRef = useRef<(() => void) | null>(null);
  const onReadyRef = useRef<OnReady | null>(null);

  const locate = async () => {
    setLocating(true);
    const skipped = new Promise<void>((resolve) => {
      skipLocationRef.current = resolve;
    });
    await Promise.race([geo.start(), skipped]);
    skipLocationRef.current = null;
    setLocating(false);
  };

  const proceed = () => consent.begin((answers) => void locate().then(() => onReadyRef.current?.(answers)));

  const request = (onReady: OnReady, plannedMb = 0) => {
    onReadyRef.current = onReady;
    const usedMb = usage.data?.dataUsedMb ?? 0;
    if (limitGb !== null && usedMb + plannedMb >= limitGb * 1024) setWarnOpen(true);
    else proceed();
  };

  return {
    geo,
    consent,
    locating,
    skipLocation: () => skipLocationRef.current?.(),
    request,
    warn: {
      open: warnOpen,
      limitGb: limitGb ?? 0,
      cancel: () => setWarnOpen(false),
      confirm: () => {
        setWarnOpen(false);
        proceed();
      },
    },
  };
}

export type MeasureGate = ReturnType<typeof useMeasureGate>;
