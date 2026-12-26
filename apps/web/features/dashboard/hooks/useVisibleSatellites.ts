'use client';

import { useEffect, useRef, useState } from 'react';
import type { SkyPlace, SkyReply, SkyRequest } from '../lib/visibleSatellites';

const refreshMs = 10_000;

type SkyResult = Extract<SkyReply, { ok: true }>;

export interface VisibleSatellites {
  result: SkyResult | null;
  unavailable: boolean;
}

export function useVisibleSatellites(place: SkyPlace): VisibleSatellites {
  const { lat, lon } = place;
  const [answer, setAnswer] = useState<{ lat: number; lon: number; reply: SkyReply } | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const askedRef = useRef({ id: 0, lat, lon });

  useEffect(() => {
    const worker = new Worker(new URL('../../../workers/satellites.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<SkyReply>) => {
      const asked = askedRef.current;
      if (event.data.id === asked.id) setAnswer({ lat: asked.lat, lon: asked.lon, reply: event.data });
    };
    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const unavailable = answer?.reply.ok === false;

  useEffect(() => {
    if (unavailable) return;
    const ask = () => {
      const id = askedRef.current.id + 1;
      askedRef.current = { id, lat, lon };
      workerRef.current?.postMessage({ id, place: { lat, lon }, at: Date.now() } satisfies SkyRequest);
    };
    ask();
    const timer = window.setInterval(ask, refreshMs);
    return () => window.clearInterval(timer);
  }, [lat, lon, unavailable]);

  const current = answer && answer.lat === lat && answer.lon === lon && answer.reply.ok ? answer.reply : null;
  return { result: current, unavailable };
}
