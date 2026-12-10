import { runBrowseTest } from './browse';
import { openDataStreams, type DataStreamSet } from './dataStreams';
import { startLoopDelayMonitor } from './loopDelay';
import {
  parseNodeMessage,
  type ClientMessage,
  type EndReason,
  type LiveMessage,
  type MeasurementParams,
  type PhaseName,
  type StreamPayload,
  type TestMode,
} from './protocol';

export interface SessionOptions {
  token: string;
  wsBase: string;
  httpBase: string;
  params: MeasurementParams;
  mode: TestMode;
  hardwareConcurrency: number | null;
}

export interface SessionCallbacks {
  onLive: (live: LiveMessage) => void;
  onPhase: (phase: PhaseName, state: 'start' | 'end', durationMs: number | null) => void;
  onLog: (message: string) => void;
  requestStream: (url: string, durationMs: number) => Promise<StreamPayload>;
  udp?: UdpBridge;
}

export interface UdpBridge {
  offer: () => Promise<string | null>;
  accept: (answer: string) => void;
  report: () => Promise<string | null>;
  close: () => void;
}

export interface RunningSession {
  done: Promise<EndReason>;
  abort: () => void;
  setHidden: (hidden: boolean) => void;
}

export function mediaUrl(httpBase: string, token: string): string {
  return `${httpBase}/v1/media/${encodeURIComponent(token)}/master.m3u8`;
}

export function startSession(options: SessionOptions, callbacks: SessionCallbacks): RunningSession {
  const control = new WebSocket(`${options.wsBase}/v1/ws/control?token=${encodeURIComponent(options.token)}`);
  const abortController = new AbortController();
  const loopDelay = startLoopDelayMonitor();
  const payloadCache = new Map<number, Uint8Array<ArrayBuffer>>();
  const streams = new Map<PhaseName, DataStreamSet>();
  let currentPhase: PhaseName | null = null;
  let endReason: EndReason | null = null;
  let opened = false;
  let resolveDone: (reason: EndReason) => void = () => undefined;
  const done = new Promise<EndReason>((resolve) => {
    resolveDone = resolve;
  });
  // A blocked port drops the SYN, and the browser would only give up after the OS TCP timeout (minutes).
  const connectTimer = setTimeout(() => finish('unreachable'), options.params.connectTimeoutMs);

  function send(message: ClientMessage) {
    if (control.readyState === WebSocket.OPEN) control.send(JSON.stringify(message));
  }

  function closeStreams() {
    for (const set of streams.values()) set.close();
    streams.clear();
  }

  function finish(reason: EndReason) {
    if (endReason) return;
    endReason = reason;
    clearTimeout(connectTimer);
    abortController.abort();
    loopDelay.stop();
    closeStreams();
    callbacks.udp?.close();
    if (control.readyState === WebSocket.OPEN || control.readyState === WebSocket.CONNECTING) {
      control.close(1000);
    }
    resolveDone(reason);
  }

  function sendEnv(phase: PhaseName) {
    send({
      type: 'client_metrics',
      kind: 'env',
      payload: { phase, loopDelayP95Ms: loopDelay.takeP95(), hardwareConcurrency: options.hardwareConcurrency },
    });
  }

  async function runBrowse() {
    try {
      const payload = await runBrowseTest(
        options.httpBase,
        options.token,
        options.params.browseRuns,
        abortController.signal,
      );
      send({ type: 'client_metrics', kind: 'browse', payload });
    } catch (error) {
      callbacks.onLog(`browse failed: ${String(error)}`);
      send({ type: 'client_event', name: 'error', detail: 'browse' });
    }
  }

  async function runStream() {
    try {
      const payload = await callbacks.requestStream(
        mediaUrl(options.httpBase, options.token),
        options.params.streamDurationMs,
      );
      send({ type: 'client_metrics', kind: 'stream', payload });
    } catch (error) {
      callbacks.onLog(`stream failed: ${String(error)}`);
      send({ type: 'client_event', name: 'error', detail: 'stream' });
    }
  }

  async function openUdp() {
    const offer = (await callbacks.udp?.offer().catch(() => null)) ?? null;
    send(offer ? { type: 'udp_offer', sdp: offer } : { type: 'udp_skip' });
  }

  control.onmessage = (event: MessageEvent) => {
    if (typeof event.data !== 'string') return;
    const message = parseNodeMessage(event.data);
    if (!message) return;
    switch (message.type) {
      case 'probe':
        send({ type: 'probe_ack', seq: message.seq });
        return;
      case 'hello':
        callbacks.onLog(`hello ${message.node} protocol ${message.protocol}`);
        void openUdp();
        return;
      case 'udp_answer':
        callbacks.udp?.accept(message.sdp);
        return;
      case 'udp_report_request':
        void callbacks.udp?.report().then((received) => {
          if (received !== null) send({ type: 'udp_report', received });
        });
        return;
      case 'open_streams': {
        const set = openDataStreams({
          wsBase: options.wsBase,
          token: options.token,
          dir: message.dir,
          count: message.streams,
          params: options.params,
          payloadCache,
        });
        streams.set(message.phase, set);
        void set.opened.then((count) => callbacks.onLog(`${message.phase}: ${count}/${message.streams} streams`));
        return;
      }
      case 'phase_start':
        currentPhase = message.phase;
        loopDelay.takeP95();
        callbacks.onPhase(message.phase, 'start', message.durationMs);
        if (message.phase === 'upload') streams.get('upload')?.startSending();
        if (message.phase === 'browse') void runBrowse();
        if (message.phase === 'stream') void runStream();
        return;
      case 'live':
        callbacks.onLive(message);
        return;
      case 'phase_end':
        streams.get(message.phase)?.close();
        streams.delete(message.phase);
        if (message.phase === 'download' || message.phase === 'upload') sendEnv(message.phase);
        callbacks.onPhase(message.phase, 'end', null);
        currentPhase = null;
        return;
      case 'end':
        finish(message.reason);
        return;
    }
  };

  control.onopen = () => {
    opened = true;
    clearTimeout(connectTimer);
  };
  control.onclose = () => finish(endReason ?? (opened ? 'error' : 'unreachable'));
  control.onerror = () => callbacks.onLog('control socket error');

  return {
    done,
    abort: () => finish('client_closed'),
    setHidden: (hidden: boolean) => {
      send({ type: 'client_event', name: hidden ? 'visibility_hidden' : 'visibility_visible', detail: currentPhase ?? '' });
    },
  };
}
