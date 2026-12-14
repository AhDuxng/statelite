export const engineVersion = 'web-1.0.0';

export type TestMode = 'full' | 'speed' | 'download' | 'upload' | 'latency' | 'browse' | 'stream';
export type PhaseName = 'idle' | 'download' | 'upload' | 'browse' | 'stream';
export type EndReason = 'complete' | 'client_closed' | 'timeout' | 'error' | 'unreachable';

export interface MeasurementParams {
  idleProbeCount: number;
  probeIntervalMs: number;
  probeTimeoutMs: number;
  dlStreams: number;
  ulStreams: number;
  dlDurationMs: number;
  ulDurationMs: number;
  gapMs: number;
  steadySkipMs: number;
  sampleIntervalMs: number;
  msgSizeInitial: number;
  msgSizeMax: number;
  ulBufferedMax: number;
  connectTimeoutMs: number;
  browseRuns: number;
  streamDurationMs: number;
  udpIntervalMs?: number;
  udpTimeoutMs?: number;
  pathRounds?: number;
  pathMaxTtl?: number;
}

export interface HelloMessage {
  type: 'hello';
  sid: string;
  protocol: number;
  node: string;
  t0Wall: string;
  prm: MeasurementParams;
}

export interface ProbeMessage {
  type: 'probe';
  seq: number;
  t: number;
}

export interface OpenStreamsMessage {
  type: 'open_streams';
  phase: PhaseName;
  dir: 'dl' | 'ul';
  streams: number;
}

export interface PhaseStartMessage {
  type: 'phase_start';
  phase: PhaseName;
  t: number;
  durationMs: number;
}

export interface LiveMessage {
  type: 'live';
  phase: PhaseName;
  t: number;
  mbps: number;
  rttMs: number | null;
  jitterMs?: number | null;
  udpRttMs?: number | null;
  udpLossPct?: number | null;
}

export interface PhaseEndMessage {
  type: 'phase_end';
  phase: PhaseName;
  t: number;
  reason: string;
}

export interface UdpAnswerMessage {
  type: 'udp_answer';
  sdp: string;
}

export interface UdpReportRequestMessage {
  type: 'udp_report_request';
}

export interface EndMessage {
  type: 'end';
  reason: EndReason;
}

export type NodeMessage =
  | HelloMessage
  | ProbeMessage
  | OpenStreamsMessage
  | PhaseStartMessage
  | LiveMessage
  | PhaseEndMessage
  | UdpAnswerMessage
  | UdpReportRequestMessage
  | EndMessage;

export interface BrowsePayload {
  runsMs: number[];
  objects: number;
  bytes: number;
}

export interface StreamPayload {
  startupMs: number | null;
  stalls: number;
  stallMs: number;
  maxLevel: string | null;
  levelSwitches: number;
  droppedFrames: number;
  nativeHls: boolean;
}

export interface EnvPayload {
  phase: PhaseName;
  loopDelayP95Ms: number | null;
  hardwareConcurrency: number | null;
}

export type ClientMetrics =
  | { type: 'client_metrics'; kind: 'browse'; payload: BrowsePayload }
  | { type: 'client_metrics'; kind: 'stream'; payload: StreamPayload }
  | { type: 'client_metrics'; kind: 'env'; payload: EnvPayload };

export interface ProbeAck {
  type: 'probe_ack';
  seq: number;
}

export interface ClientEvent {
  type: 'client_event';
  name: 'visibility_hidden' | 'visibility_visible' | 'error';
  detail?: string;
}

export type UdpMessage =
  | { type: 'udp_offer'; sdp: string }
  | { type: 'udp_skip' }
  | { type: 'udp_report'; received: string };

export type ClientMessage = ProbeAck | ClientMetrics | ClientEvent | UdpMessage;

export interface PageManifest {
  objects: { name: string; bytes: number }[];
  count: number;
  totalBytes: number;
}

const nodeMessageTypes = new Set([
  'hello',
  'probe',
  'open_streams',
  'phase_start',
  'live',
  'phase_end',
  'udp_answer',
  'udp_report_request',
  'end',
]);

export function parseNodeMessage(raw: string): NodeMessage | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const type = (value as { type?: unknown }).type;
  if (typeof type !== 'string' || !nodeMessageTypes.has(type)) return null;
  return value as NodeMessage;
}

export function phasesForMode(mode: TestMode): PhaseName[] {
  switch (mode) {
    case 'full':
      return ['idle', 'download', 'upload', 'browse', 'stream'];
    case 'speed':
      return ['idle', 'download', 'upload'];
    case 'download':
      return ['download'];
    case 'upload':
      return ['upload'];
    case 'latency':
      return ['idle'];
    case 'browse':
      return ['browse'];
    case 'stream':
      return ['stream'];
  }
}
