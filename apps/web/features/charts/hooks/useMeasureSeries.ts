'use client';

import { useEffect, useRef, useState } from 'react';
import type { ApiNode } from '@statelite/api-client/types';
import type { ConsentAnswers } from '@/features/measure/hooks/useConsentFlow';
import type { GeoFix } from '@/features/measure/hooks/useGeolocation';
import { useMeasurement, type MeasureError } from '@/features/measure/hooks/useMeasurement';
import { useWakeLock } from './useWakeLock';

export type SeriesStop = MeasureError | 'notStarlink' | 'notCounted';

export type SeriesState =
  | { kind: 'idle' }
  | { kind: 'running'; counted: number }
  | { kind: 'waiting'; counted: number; reason: 'rateLimited' | 'busy'; until: number }
  | { kind: 'stopped'; reason: SeriesStop };

export interface SeriesPlan {
  target: number;
  node: ApiNode | null;
  answers: ConsentAnswers;
  countTests: () => Promise<number>;
  currentFix: () => GeoFix | null;
  onEnd: () => void;
}

const maxUncounted = 3;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function useMeasureSeries() {
  const measurement = useMeasurement(false);
  const [state, setState] = useState<SeriesState>({ kind: 'idle' });
  const runRef = useRef(0);
  const endRef = useRef<() => void>(() => undefined);
  useWakeLock(state.kind === 'running' || state.kind === 'waiting');

  useEffect(
    () => () => {
      runRef.current += 1;
      endRef.current();
    },
    [],
  );

  const finish = (next: SeriesState) => {
    runRef.current += 1;
    endRef.current();
    endRef.current = () => undefined;
    setState(next);
    measurement.reset();
  };

  const start = async (plan: SeriesPlan) => {
    const run = ++runRef.current;
    const live = () => runRef.current === run;
    endRef.current = plan.onEnd;
    const recount = (previous: number) => plan.countTests().catch(() => previous);

    let counted = await recount(0);
    let uncounted = 0;
    while (live() && counted < plan.target) {
      setState({ kind: 'running', counted });
      const outcome = await measurement.start({
        node: plan.node,
        mode: 'speed',
        series: true,
        connectionType: plan.answers.connectionType,
        purchaseChannel: plan.answers.purchaseChannel,
        finishLocation: plan.currentFix,
      });
      if (!live()) return;
      if (outcome.kind === 'error' && (outcome.error === 'rateLimited' || outcome.error === 'busy')) {
        setState({ kind: 'waiting', counted, reason: outcome.error, until: Date.now() + outcome.retryAfterMs });
        await sleep(outcome.retryAfterMs);
        continue;
      }
      if (outcome.kind === 'error') return finish({ kind: 'stopped', reason: outcome.error });
      if (outcome.kind === 'aborted' || outcome.kind === 'notStarlink') return finish({ kind: 'stopped', reason: outcome.kind });
      const next = await recount(counted);
      uncounted = next > counted ? 0 : uncounted + 1;
      counted = next;
      if (uncounted === maxUncounted) return finish({ kind: 'stopped', reason: 'notCounted' });
    }
    if (live()) finish({ kind: 'idle' });
  };

  const stop = () => {
    measurement.abort();
    finish({ kind: 'stopped', reason: 'aborted' });
  };

  return { measurement, state, start, stop };
}
