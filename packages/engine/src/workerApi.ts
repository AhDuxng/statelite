import type { EndReason, LiveMessage, MeasurementParams, PhaseName, StreamPayload, TestMode } from './protocol';

export type WorkerInbound =
  | {
      type: 'start';
      token: string;
      wsBase: string;
      httpBase: string;
      params: MeasurementParams;
      mode: TestMode;
      hardwareConcurrency: number | null;
    }
  | { type: 'abort' }
  | { type: 'visibility'; hidden: boolean }
  | { type: 'streamResult'; requestId: number; payload: StreamPayload | null; error?: string }
  | { type: 'udpOffer'; sdp: string | null }
  | { type: 'udpReport'; received: string | null };

export type WorkerOutbound =
  | { type: 'live'; live: LiveMessage }
  | { type: 'phase'; phase: PhaseName; state: 'start' | 'end'; durationMs: number | null }
  | { type: 'log'; message: string }
  | { type: 'streamRequest'; requestId: number; url: string; durationMs: number }
  | { type: 'udpOfferRequest' }
  | { type: 'udpAnswer'; sdp: string }
  | { type: 'udpReportRequest' }
  | { type: 'udpClose' }
  | { type: 'done'; reason: EndReason }
  | { type: 'error'; message: string };
