import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket as ServerSocket } from 'ws';
import type { MeasurementParams } from '../src/protocol';

export interface FakeNodeRecord {
  probeAcks: number[];
  uploadBytes: number;
  clientMetrics: { kind: string; payload: unknown }[];
  clientEvents: string[];
  dataConnections: { dir: string; stream: string }[];
  pageRequests: string[];
}

export interface FakeNode {
  httpBase: string;
  wsBase: string;
  record: FakeNodeRecord;
  close: () => Promise<void>;
}

export const fastParams: MeasurementParams = {
  idleProbeCount: 5,
  probeIntervalMs: 20,
  probeTimeoutMs: 500,
  dlStreams: 2,
  ulStreams: 2,
  dlDurationMs: 300,
  ulDurationMs: 300,
  gapMs: 50,
  steadySkipMs: 100,
  sampleIntervalMs: 100,
  msgSizeInitial: 1024,
  msgSizeMax: 16384,
  ulBufferedMax: 65536,
  connectTimeoutMs: 1000,
  browseRuns: 2,
  streamDurationMs: 200,
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function waitForCount(sockets: ServerSocket[], count: number, timeoutMs: number): Promise<void> {
  const started = Date.now();
  return new Promise((resolve) => {
    const check = () => {
      if (sockets.length >= count || Date.now() - started > timeoutMs) resolve();
      else setTimeout(check, 10);
    };
    check();
  });
}

export async function startFakeNode(phases: string[], params: MeasurementParams = fastParams): Promise<FakeNode> {
  const record: FakeNodeRecord = {
    probeAcks: [],
    uploadBytes: 0,
    clientMetrics: [],
    clientEvents: [],
    dataConnections: [],
    pageRequests: [],
  };
  const objects = [
    { name: 'index.html', bytes: 2048 },
    { name: 'app.js', bytes: 4096 },
    { name: 'img01.jpg', bytes: 8192 },
  ];

  const server: Server = createServer((request, response) => {
    const url = request.url ?? '';
    record.pageRequests.push(url);
    response.setHeader('Access-Control-Allow-Origin', '*');
    if (url.includes('/manifest.json')) {
      response.setHeader('Content-Type', 'application/json');
      response.end(
        JSON.stringify({ objects, count: objects.length, totalBytes: objects.reduce((a, o) => a + o.bytes, 0) }),
      );
      return;
    }
    const match = objects.find((object) => url.includes(`/obj/${object.name}`));
    response.end(Buffer.alloc(match?.bytes ?? 10));
  });

  const wss = new WebSocketServer({ noServer: true });
  const dlSockets: ServerSocket[] = [];
  const ulSockets: ServerSocket[] = [];
  let pendingMetrics: ((kind: string) => void) | null = null;

  server.on('upgrade', (request: IncomingMessage, socket, head) => {
    wss.handleUpgrade(request, socket, head, (ws) => wss.emit('connection', ws, request));
  });

  wss.on('connection', (ws: ServerSocket, request: IncomingMessage) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (url.pathname === '/v1/ws/data') {
      const dir = url.searchParams.get('dir') ?? '';
      record.dataConnections.push({ dir, stream: url.searchParams.get('stream') ?? '' });
      if (dir === 'dl') dlSockets.push(ws);
      else {
        ulSockets.push(ws);
        ws.on('message', (data: Buffer) => {
          record.uploadBytes += data.byteLength;
        });
      }
      return;
    }
    void runControl(ws);
  });

  async function runControl(ws: ServerSocket) {
    const t0 = Date.now();
    const t = () => (Date.now() - t0) * 1000;
    const send = (message: object) => ws.send(JSON.stringify(message));
    ws.on('message', (raw: Buffer) => {
      const message = JSON.parse(raw.toString()) as { type: string; seq?: number; kind?: string; payload?: unknown; name?: string };
      if (message.type === 'probe_ack' && message.seq !== undefined) record.probeAcks.push(message.seq);
      if (message.type === 'client_metrics' && message.kind) {
        record.clientMetrics.push({ kind: message.kind, payload: message.payload });
        pendingMetrics?.(message.kind);
      }
      if (message.type === 'client_event' && message.name) record.clientEvents.push(message.name);
    });
    send({ type: 'hello', sid: 'test', protocol: 1, node: 'fake', t0Wall: new Date().toISOString(), prm: params });
    let seq = 0;
    for (const phase of phases) {
      if (phase === 'idle') {
        send({ type: 'phase_start', phase, t: t(), durationMs: params.idleProbeCount * params.probeIntervalMs });
        for (let i = 0; i < params.idleProbeCount; i++) {
          send({ type: 'probe', seq: seq++, t: t() });
          await sleep(params.probeIntervalMs);
        }
        send({ type: 'phase_end', phase, t: t(), reason: 'done' });
      }
      if (phase === 'download' || phase === 'upload') {
        const dir = phase === 'download' ? 'dl' : 'ul';
        const sockets = dir === 'dl' ? dlSockets : ulSockets;
        const count = dir === 'dl' ? params.dlStreams : params.ulStreams;
        send({ type: 'open_streams', phase, dir, streams: count });
        await waitForCount(sockets, count, params.connectTimeoutMs);
        send({ type: 'phase_start', phase, t: t(), durationMs: params.dlDurationMs });
        const end = Date.now() + params.dlDurationMs;
        while (Date.now() < end) {
          if (dir === 'dl') for (const socket of dlSockets) socket.send(Buffer.alloc(4096));
          send({ type: 'live', phase, t: t(), mbps: 10, rttMs: 30 });
          await sleep(25);
        }
        for (const socket of sockets) socket.close(1000);
        sockets.length = 0;
        send({ type: 'phase_end', phase, t: t(), reason: 'duration' });
        await sleep(params.gapMs);
      }
      if (phase === 'browse' || phase === 'stream') {
        const received = new Promise<void>((resolve) => {
          pendingMetrics = (kind) => {
            if (kind === phase) resolve();
          };
        });
        send({ type: 'phase_start', phase, t: t(), durationMs: 5000 });
        await Promise.race([received, sleep(5000)]);
        pendingMetrics = null;
        send({ type: 'phase_end', phase, t: t(), reason: 'done' });
      }
    }
    send({ type: 'end', reason: 'complete' });
    ws.close(1000);
  }

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    httpBase: `http://127.0.0.1:${port}`,
    wsBase: `ws://127.0.0.1:${port}`,
    record,
    close: () =>
      new Promise<void>((resolve) => {
        wss.close();
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
