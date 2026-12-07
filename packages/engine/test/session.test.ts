import { createServer, type Server, type Socket } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { phasesForMode, type PhaseName, type StreamPayload } from '../src/protocol';
import { startSession } from '../src/session';
import { fastParams, startFakeNode, type FakeNode } from './fakeNode';

const fakeStream: StreamPayload = {
  startupMs: 500,
  stalls: 0,
  stallMs: 0,
  maxLevel: '1080p',
  levelSwitches: 1,
  droppedFrames: 0,
  nativeHls: false,
};

let node: FakeNode | null = null;

afterEach(async () => {
  await node?.close();
  node = null;
});

describe('startSession', () => {
  it('runs a full session following the node', async () => {
    node = await startFakeNode(phasesForMode('full'));
    const phases: string[] = [];
    const streamUrls: string[] = [];
    let liveCount = 0;
    const session = startSession(
      {
        token: 'tok.en.x',
        wsBase: node.wsBase,
        httpBase: node.httpBase,
        params: fastParams,
        mode: 'full',
        hardwareConcurrency: 4,
      },
      {
        onLive: () => {
          liveCount += 1;
        },
        onPhase: (phase: PhaseName, state) => phases.push(`${phase}:${state}`),
        onLog: () => undefined,
        requestStream: async (url) => {
          streamUrls.push(url);
          return fakeStream;
        },
      },
    );

    expect(await session.done).toBe('complete');
    expect(phases).toEqual([
      'idle:start',
      'idle:end',
      'download:start',
      'download:end',
      'upload:start',
      'upload:end',
      'browse:start',
      'browse:end',
      'stream:start',
      'stream:end',
    ]);
    expect(node.record.probeAcks).toEqual([0, 1, 2, 3, 4]);
    expect(node.record.dataConnections.filter((c) => c.dir === 'dl')).toHaveLength(2);
    expect(node.record.dataConnections.filter((c) => c.dir === 'ul')).toHaveLength(2);
    expect(node.record.uploadBytes).toBeGreaterThan(0);
    expect(liveCount).toBeGreaterThan(0);
    expect(streamUrls[0]).toBe(`${node.httpBase}/v1/media/tok.en.x/master.m3u8`);

    const kinds = node.record.clientMetrics.map((m) => m.kind);
    expect(kinds).toEqual(['env', 'env', 'browse', 'stream']);
    const browse = node.record.clientMetrics.find((m) => m.kind === 'browse')?.payload as {
      runsMs: number[];
      objects: number;
      bytes: number;
    };
    expect(browse.runsMs).toHaveLength(2);
    expect(browse.objects).toBe(3);
    expect(browse.bytes).toBe(2048 + 4096 + 8192);
    expect(node.record.pageRequests.some((url) => url.startsWith('/v1/page/tok.en.x/obj/'))).toBe(true);
  });

  it('only opens upload streams for upload mode', async () => {
    node = await startFakeNode(phasesForMode('upload'));
    const session = startSession(
      {
        token: 't',
        wsBase: node.wsBase,
        httpBase: node.httpBase,
        params: fastParams,
        mode: 'upload',
        hardwareConcurrency: null,
      },
      { onLive: () => undefined, onPhase: () => undefined, onLog: () => undefined, requestStream: async () => fakeStream },
    );
    expect(await session.done).toBe('complete');
    expect(node.record.dataConnections.every((c) => c.dir === 'ul')).toBe(true);
    expect(node.record.probeAcks).toHaveLength(0);
  });

  it('reports client_closed when aborted', async () => {
    node = await startFakeNode(phasesForMode('speed'));
    const session = startSession(
      {
        token: 't',
        wsBase: node.wsBase,
        httpBase: node.httpBase,
        params: fastParams,
        mode: 'speed',
        hardwareConcurrency: null,
      },
      {
        onLive: () => undefined,
        onPhase: (phase, state) => {
          if (phase === 'idle' && state === 'start') session.setHidden(true);
          if (phase === 'download' && state === 'start') session.abort();
        },
        onLog: () => undefined,
        requestStream: async () => fakeStream,
      },
    );
    expect(await session.done).toBe('client_closed');
    expect(node.record.clientEvents).toContain('visibility_hidden');
  });

  it('gives up on a node that never answers instead of waiting for the OS TCP timeout', async () => {
    const sockets: Socket[] = [];
    const silent: Server = createServer((socket) => sockets.push(socket));
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
    const port = (silent.address() as { port: number }).port;
    const started = Date.now();
    const session = startSession(
      {
        token: 'tok.en.x',
        wsBase: `ws://127.0.0.1:${port}`,
        httpBase: `http://127.0.0.1:${port}`,
        params: { ...fastParams, connectTimeoutMs: 300 },
        mode: 'speed',
        hardwareConcurrency: 4,
      },
      { onLive: () => undefined, onPhase: () => undefined, onLog: () => undefined, requestStream: () => Promise.reject(new Error('unused')) },
    );
    expect(await session.done).toBe('unreachable');
    expect(Date.now() - started).toBeLessThan(2000);
    sockets.forEach((socket) => socket.destroy());
    await new Promise((resolve) => silent.close(resolve));
  });

  it('reports a refused node as unreachable', async () => {
    const closed: Server = createServer();
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const port = (closed.address() as { port: number }).port;
    await new Promise((resolve) => closed.close(resolve));
    const session = startSession(
      {
        token: 'tok.en.x',
        wsBase: `ws://127.0.0.1:${port}`,
        httpBase: `http://127.0.0.1:${port}`,
        params: fastParams,
        mode: 'speed',
        hardwareConcurrency: 4,
      },
      { onLive: () => undefined, onPhase: () => undefined, onLog: () => undefined, requestStream: () => Promise.reject(new Error('unused')) },
    );
    expect(await session.done).toBe('unreachable');
  });
});
