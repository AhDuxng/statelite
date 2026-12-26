'use client';

import { useEffect, useRef, useState } from 'react';
import { formatMs, formatNumber } from '@/lib/format';
import { sparkPath } from '@/features/measure/lib/liveStore';
import { outageSummary, pingSummary, type PingSample } from '../lib/dashboardStats';

const intervalMs = 1000;
const timeoutMs = 2000;
const summarySamples = 120;
const maxRunMs = 10 * 60_000;
export const pingSparkWidth = 300;
export const pingSparkHeight = 64;

interface Probe {
  sentAt: number;
  rtt: number | null | undefined;
  resumed: boolean;
}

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

function settled(probes: Probe[]): PingSample[] {
  const out: PingSample[] = [];
  for (const probe of probes) {
    if (probe.rtt === undefined) break;
    out.push({ sentAt: probe.sentAt, rtt: probe.rtt, resumed: probe.resumed });
  }
  return out;
}

export type MonitorState = 'running' | 'paused' | 'timedOut';

export function useLivePing(pingUrl: string | null, locale: string) {
  const valueRef = useRef<HTMLSpanElement>(null);
  const sparkRef = useRef<SVGPathElement>(null);
  const minRef = useRef<HTMLElement>(null);
  const medianRef = useRef<HTMLElement>(null);
  const lossRef = useRef<HTMLElement>(null);
  const countRef = useRef<HTMLElement>(null);
  const outagesRef = useRef<HTMLElement>(null);
  const longestRef = useRef<HTMLElement>(null);
  const [state, setState] = useState<MonitorState>('running');

  useEffect(() => {
    if (!pingUrl || state !== 'running') return;
    const url = pingUrl;
    const probes: Probe[] = [];
    const startedAt = performance.now();
    let timer = 0;
    let cancelled = false;

    function render() {
      const done = settled(probes);
      const recent = done.slice(-summarySamples).map((sample) => sample.rtt);
      const summary = pingSummary(recent);
      const outages = outageSummary(done, intervalMs);
      const text = (ref: { current: HTMLElement | null }, value: string) => {
        if (ref.current) ref.current.textContent = value;
      };
      text(valueRef, summary.last === null ? '-' : formatMs(summary.last, locale));
      text(minRef, summary.min === null ? '-' : formatMs(summary.min, locale));
      text(medianRef, summary.median === null ? '-' : formatMs(summary.median, locale));
      text(lossRef, summary.lossPct === null ? '-' : `${formatNumber(summary.lossPct, locale, 1)}%`);
      text(countRef, String(summary.count));
      text(outagesRef, String(outages.count));
      text(longestRef, outages.longestMs === null ? '-' : formatNumber(outages.longestMs / 1000, locale, 0));
      sparkRef.current?.setAttribute(
        'd',
        sparkPath(
          recent.filter((sample): sample is number => sample !== null),
          pingSparkWidth,
          pingSparkHeight,
        ),
      );
    }

    // Probes leave on a fixed one-second schedule, not one second after the previous reply: an unanswered probe
    // would otherwise stretch the period to three seconds and a run of them could not be read as seconds.
    function send() {
      const sentAt = performance.now();
      const previous = probes.at(-1);
      const probe: Probe = { sentAt, rtt: undefined, resumed: previous !== undefined && sentAt - previous.sentAt > 2 * intervalMs };
      probes.push(probe);
      void pingOnce(url).then((rtt) => {
        if (cancelled) return;
        probe.rtt = rtt;
        render();
      });
    }

    function tick() {
      if (performance.now() - startedAt > maxRunMs) {
        setState('timedOut');
        return;
      }
      if (document.visibilityState === 'visible') send();
    }

    render();
    void pingOnce(url).then(() => {
      if (cancelled) return;
      tick();
      timer = window.setInterval(tick, intervalMs);
    });
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [pingUrl, state, locale]);

  return {
    refs: { valueRef, sparkRef, minRef, medianRef, lossRef, countRef, outagesRef, longestRef },
    state,
    toggle: () => setState((current) => (current === 'running' ? 'paused' : 'running')),
  };
}
