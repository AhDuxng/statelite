'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ApiNode, CreateSessionResponse, SessionContext } from '@statelite/api-client/types';
import { engineVersion, type MeasurementParams, type PhaseName, type TestMode } from '@statelite/engine/protocol';
import { runStreamTest, type HlsConstructor } from '@statelite/engine/stream';
import type { WorkerInbound, WorkerOutbound } from '@statelite/engine/workerApi';
import { apiClient, errorCode } from '@/lib/apiClient';
import { writeLastResult } from '@/lib/lastResult';
import { storageKeys, writeStorage } from '@/lib/storage';
import { createLiveStore, type LiveStore } from '../lib/liveStore';
import { consentVersion } from '../lib/modes';
import { createUdpBridge, type UdpBridge } from '../lib/udpBridge';
import type { GeoFix } from './useGeolocation';

export type MeasureStatus = 'idle' | 'starting' | 'running' | 'processing' | 'processingLate' | 'notStarlink' | 'error';
export type MeasureError = 'busy' | 'rateLimited' | 'notAllowed' | 'apiDown' | 'nodeUnreachable' | 'failed' | 'aborted';

export type MeasureOutcome =
  | { kind: 'computed'; session: CreateSessionResponse }
  | { kind: 'late' | 'aborted' | 'notStarlink' }
  | { kind: 'error'; error: MeasureError; retryAfterMs: number };

export interface StartOptions {
  node: ApiNode | null;
  mode: TestMode;
  series?: boolean;
  connectionType: SessionContext['connectionType'];
  purchaseChannel: SessionContext['purchaseChannel'];
  finishLocation: () => GeoFix | null;
}

const pollIntervalMs = 500;
const pollTimeoutMs = 30000;
const busyRetries = 3;
const busyRetryMaxMs = 10_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function loadHls(): Promise<HlsConstructor> {
  const module = await import('hls.js');
  return module.default as unknown as HlsConstructor;
}

function retryAfterMs(response: Response): number {
  const seconds = Number(response.headers.get('Retry-After'));
  return (Number.isFinite(seconds) && seconds > 0 ? seconds : 5) * 1000;
}

export function useMeasurement(debug: boolean) {
  const queryClient = useQueryClient();
  const [liveStore] = useState<LiveStore>(() => createLiveStore());
  const [status, setStatus] = useState<MeasureStatus>('idle');
  const [error, setError] = useState<MeasureError | null>(null);
  const [phase, setPhase] = useState<PhaseName | null>(null);
  const [donePhases, setDonePhases] = useState<PhaseName[]>([]);
  const [session, setSession] = useState<CreateSessionResponse | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const workerRef = useRef<Worker | null>(null);
  const udpRef = useRef<UdpBridge | null>(null);
  const abortedRef = useRef(false);
  const finishLocationRef = useRef<() => GeoFix | null>(() => null);

  const log = useCallback(
    (message: string) => {
      if (debug) setLogs((previous) => [...previous.slice(-200), message]);
    },
    [debug],
  );

  const postContext = useCallback(async (sessionId: string, body: SessionContext) => {
    await apiClient.POST('/v1/sessions/{id}/context', { params: { path: { id: sessionId } }, body }).catch(() => undefined);
  }, []);

  const poll = useCallback(
    async (created: CreateSessionResponse): Promise<MeasureOutcome> => {
      const deadline = Date.now() + pollTimeoutMs;
      while (Date.now() < deadline) {
        const { response } = await apiClient
          .GET('/v1/sessions/{id}', { params: { path: { id: created.sessionId } } })
          .catch(() => ({ response: null }));
        if (response?.status === 200) {
          writeLastResult({ sessionId: created.sessionId, shareId: created.shareId });
          void queryClient.invalidateQueries({ queryKey: ['history'] });
          void queryClient.invalidateQueries({ queryKey: ['data'] });
          void queryClient.invalidateQueries({ queryKey: ['charts'] });
          return { kind: 'computed', session: created };
        }
        if (response && response.status !== 202 && response.status >= 400 && response.status !== 503) break;
        await sleep(pollIntervalMs);
      }
      setStatus('processingLate');
      return { kind: 'late' };
    },
    [queryClient],
  );

  const stopWorker = useCallback(() => {
    udpRef.current?.close();
    udpRef.current = null;
    workerRef.current?.terminate();
    workerRef.current = null;
  }, []);

  useEffect(() => {
    function onVisibility() {
      const worker = workerRef.current;
      if (worker) worker.postMessage({ type: 'visibility', hidden: document.visibilityState === 'hidden' } satisfies WorkerInbound);
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      udpRef.current?.close();
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  const runEngine = useCallback(
    (created: CreateSessionResponse, onOutcome: (outcome: MeasureOutcome) => void) => {
      const worker = new Worker(new URL('../../../workers/engine.worker.ts', import.meta.url), { type: 'module' });
      workerRef.current = worker;
      const udp = createUdpBridge((message) => worker.postMessage(message));
      udpRef.current = udp;
      worker.onmessage = (event: MessageEvent<WorkerOutbound>) => {
        const message = event.data;
        if (udp.handle(message)) return;
        switch (message.type) {
          case 'live':
            liveStore.push(message.live);
            return;
          case 'phase':
            if (message.state === 'start') setPhase(message.phase);
            else setDonePhases((previous) => [...previous, message.phase]);
            return;
          case 'log':
            log(message.message);
            return;
          case 'streamRequest':
            void runStreamTest(message.url, message.durationMs, loadHls)
              .then((payload) => worker.postMessage({ type: 'streamResult', requestId: message.requestId, payload } satisfies WorkerInbound))
              .catch((streamError: unknown) =>
                worker.postMessage({
                  type: 'streamResult',
                  requestId: message.requestId,
                  payload: null,
                  error: String(streamError),
                } satisfies WorkerInbound),
              );
            return;
          case 'error':
            log(message.message);
            return;
          case 'done': {
            stopWorker();
            const fix = finishLocationRef.current();
            setPhase(null);
            log(`done ${message.reason}`);
            if (abortedRef.current) {
              setStatus('idle');
              setError('aborted');
              onOutcome({ kind: 'aborted' });
              return;
            }
            if (message.reason === 'unreachable') {
              setStatus('error');
              setError('nodeUnreachable');
              onOutcome({ kind: 'error', error: 'nodeUnreachable', retryAfterMs: 0 });
              return;
            }
            setStatus('processing');
            const located = fix
              ? postContext(created.sessionId, { lat: fix.lat, lon: fix.lon, accuracyM: fix.accuracyM, locSource: 'gps' })
              : Promise.resolve();
            void located.then(() => poll(created)).then(onOutcome);
          }
        }
      };
      worker.postMessage({
        type: 'start',
        token: created.token,
        wsBase: created.node.wsBase,
        httpBase: created.node.httpBase,
        params: created.params as unknown as MeasurementParams,
        mode: created.mode,
        hardwareConcurrency: typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : null,
      } satisfies WorkerInbound);
    },
    [liveStore, log, poll, postContext, stopWorker],
  );

  const start = useCallback(
    async (options: StartOptions): Promise<MeasureOutcome> => {
      const fail = (failure: MeasureError, waitMs = 0): MeasureOutcome => {
        setStatus('error');
        setError(failure);
        options.finishLocation();
        return { kind: 'error', error: failure, retryAfterMs: waitMs };
      };
      abortedRef.current = false;
      setError(null);
      setPhase(null);
      setDonePhases([]);
      setLogs([]);
      finishLocationRef.current = options.finishLocation;
      liveStore.reset();
      setStatus('starting');

      let created: CreateSessionResponse | null = null;
      for (let attempt = 0; !created; attempt++) {
        const result = await apiClient
          .POST('/v1/sessions', {
            body: {
              nodeId: options.node?.id ?? null,
              mode: options.mode,
              consentVersion,
              engineVersion,
              series: options.series ?? false,
              client: {
                cpuCores: typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : null,
                platform: null,
              },
            },
          })
          .catch(() => null);
        if (abortedRef.current) {
          setStatus('idle');
          setError('aborted');
          options.finishLocation();
          return { kind: 'aborted' };
        }
        if (!result) return fail('apiDown');
        if (result.data) {
          created = result.data;
          break;
        }
        const code = errorCode(result.error);
        if (code === 'not_starlink') {
          setStatus('notStarlink');
          options.finishLocation();
          return { kind: 'notStarlink' };
        }
        const waitMs = retryAfterMs(result.response);
        if (code === 'rate_limited') return fail('rateLimited', waitMs);
        if (code === 'series_not_allowed' || code === 'auth_required') return fail('notAllowed');
        if (code !== 'node_busy') return fail('failed');
        if (attempt === busyRetries) return fail('busy', waitMs);
        await sleep(Math.min(busyRetryMaxMs, waitMs));
      }

      writeStorage(storageKeys.lastEstimateMb, String(created.dataEstimateMb));
      setSession(created);
      setStatus('running');
      const session = created;
      void postContext(session.sessionId, { connectionType: options.connectionType, purchaseChannel: options.purchaseChannel });
      return new Promise((resolve) => runEngine(session, resolve));
    },
    [liveStore, postContext, runEngine],
  );

  const abort = useCallback(() => {
    abortedRef.current = true;
    workerRef.current?.postMessage({ type: 'abort' } satisfies WorkerInbound);
  }, []);

  const reset = useCallback(() => {
    setStatus('idle');
    setError(null);
  }, []);

  return {
    liveStore,
    status,
    error,
    phase,
    donePhases,
    session,
    logs,
    start,
    abort,
    reset,
  };
}
