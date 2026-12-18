'use client';

import { useEffect, useRef, useState } from 'react';
import { formatMs, formatNumber } from '@/lib/format';
import { sparkPath } from '@/features/measure/lib/liveStore';
import { pingSummary } from '../lib/dashboardStats';

const intervalMs = 1000;
const timeoutMs = 2000;
const keepSamples = 120;
const maxRunMs = 10 * 60_000;
export const pingSparkWidth = 300;
export const pingSparkHeight = 64;

function timingFor(target: string): number | null {
  const entry = performance.getEntriesByName(target).at(-1) as PerformanceResourceTiming | undefined;
  if (!entry || entry.requestStart <= 0 || entry.responseStart <= entry.requestStart) return null;
  return entry.responseStart - entry.requestStart;
}

async function pingOnce(url: string): Promise<number | null> {
  const target = `${url}?r=${Math.random().toString(36).slice(2)}`;
  const started = performance.now();
  try {
    const response = await fetch(target, { cache: 'no-store', mode: 'cors', signal: AbortSignal.timeout(timeoutMs) });
    await response.arrayBuffer();
  } catch {
    return null;
  }
  const elapsed = performance.now() - started;
  let timing = timingFor(target);
  for (let attempt = 0; timing === null && attempt < 3; attempt++) {
    await new Promise((resolve) => window.setTimeout(resolve, 10));
    timing = timingFor(target);
  }
  if (performance.getEntriesByType('resource').length > 200) performance.clearResourceTimings();
  return timing ?? elapsed;
}

export type MonitorState = 'running' | 'paused' | 'timedOut';

export function useLivePing(pingUrl: string | null, locale: string) {
  const valueRef = useRef<HTMLSpanElement>(null);
  const sparkRef = useRef<SVGPathElement>(null);
  const minRef = useRef<HTMLElement>(null);
  const medianRef = useRef<HTMLElement>(null);
  const lossRef = useRef<HTMLElement>(null);
  const countRef = useRef<HTMLElement>(null);
  const [state, setState] = useState<MonitorState>('running');

  useEffect(() => {
    if (!pingUrl || state !== 'running') return;
    const url = pingUrl;
    const samples: (number | null)[] = [];
    const startedAt = performance.now();
    let timer = 0;
    let cancelled = false;

    function render() {
      const summary = pingSummary(samples);
      const text = (ref: { current: HTMLElement | null }, value: string) => {
        if (ref.current) ref.current.textContent = value;
      };
      text(valueRef, summary.last === null ? '-' : formatMs(summary.last, locale));
      text(minRef, summary.min === null ? '-' : formatMs(summary.min, locale));
      text(medianRef, summary.median === null ? '-' : formatMs(summary.median, locale));
      text(lossRef, summary.lossPct === null ? '-' : `${formatNumber(summary.lossPct, locale, 1)}%`);
      text(countRef, String(summary.count));
      sparkRef.current?.setAttribute(
        'd',
        sparkPath(
          samples.filter((sample): sample is number => sample !== null),
          pingSparkWidth,
          pingSparkHeight,
        ),
      );
    }

    async function tick() {
      if (document.visibilityState === 'visible') {
        const sample = await pingOnce(url);
        if (cancelled) return;
        samples.push(sample);
        if (samples.length > keepSamples) samples.shift();
        render();
      }
      if (performance.now() - startedAt > maxRunMs) {
        setState('timedOut');
        return;
      }
      timer = window.setTimeout(() => void tick(), intervalMs);
    }

    render();
    void pingOnce(url).then(() => {
      if (!cancelled) void tick();
    });
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pingUrl, state, locale]);

  return {
    refs: { valueRef, sparkRef, minRef, medianRef, lossRef, countRef },
    state,
    toggle: () => setState((current) => (current === 'running' ? 'paused' : 'running')),
  };
}
