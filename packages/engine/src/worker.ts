import type { StreamPayload } from './protocol';
import { startSession, type RunningSession } from './session';
import type { WorkerInbound, WorkerOutbound } from './workerApi';

interface WorkerScope {
  postMessage: (message: WorkerOutbound) => void;
  onmessage: ((event: MessageEvent<WorkerInbound>) => void) | null;
}

const scope = self as unknown as WorkerScope;
let running: RunningSession | null = null;
let nextRequestId = 1;
const pendingStreams = new Map<number, { resolve: (payload: StreamPayload) => void; reject: (error: Error) => void }>();

function post(message: WorkerOutbound) {
  scope.postMessage(message);
}

function requestStream(url: string, durationMs: number): Promise<StreamPayload> {
  const requestId = nextRequestId++;
  return new Promise((resolve, reject) => {
    pendingStreams.set(requestId, { resolve, reject });
    post({ type: 'streamRequest', requestId, url, durationMs });
  });
}

scope.onmessage = (event) => {
  const message = event.data;
  switch (message.type) {
    case 'start': {
      if (running) return;
      running = startSession(
        {
          token: message.token,
          wsBase: message.wsBase,
          httpBase: message.httpBase,
          params: message.params,
          mode: message.mode,
          hardwareConcurrency: message.hardwareConcurrency,
        },
        {
          onLive: (live) => post({ type: 'live', live }),
          onPhase: (phase, state, durationMs) => post({ type: 'phase', phase, state, durationMs }),
          onLog: (text) => post({ type: 'log', message: text }),
          requestStream,
        },
      );
      void running.done.then((reason) => {
        running = null;
        post({ type: 'done', reason });
      });
      return;
    }
    case 'abort':
      running?.abort();
      return;
    case 'visibility':
      running?.setHidden(message.hidden);
      return;
    case 'streamResult': {
      const pending = pendingStreams.get(message.requestId);
      if (!pending) return;
      pendingStreams.delete(message.requestId);
      if (message.payload) pending.resolve(message.payload);
      else pending.reject(new Error(message.error ?? 'stream failed'));
      return;
    }
  }
};
