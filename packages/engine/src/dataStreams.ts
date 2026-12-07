import type { MeasurementParams } from './protocol';

const randomChunkMax = 65536;

export function randomBytes(size: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size);
  for (let offset = 0; offset < size; offset += randomChunkMax) {
    crypto.getRandomValues(bytes.subarray(offset, Math.min(size, offset + randomChunkMax)));
  }
  return bytes;
}

export function nextFrameSize(currentSize: number, bytesSentOnStream: number, maxSize: number): number {
  if (bytesSentOnStream > currentSize * 16 && currentSize < maxSize) {
    return Math.min(currentSize * 2, maxSize);
  }
  return currentSize;
}

export interface DataStreamSet {
  opened: Promise<number>;
  startSending: () => void;
  close: () => void;
}

interface OpenOptions {
  wsBase: string;
  token: string;
  dir: 'dl' | 'ul';
  count: number;
  params: MeasurementParams;
  payloadCache: Map<number, Uint8Array<ArrayBuffer>>;
}

function dataUrl(wsBase: string, token: string, dir: 'dl' | 'ul', stream: number): string {
  const query = new URLSearchParams({ token, dir, stream: String(stream) });
  return `${wsBase}/v1/ws/data?${query.toString()}`;
}

function payloadOfSize(cache: Map<number, Uint8Array<ArrayBuffer>>, size: number): Uint8Array<ArrayBuffer> {
  let payload = cache.get(size);
  if (!payload) {
    payload = randomBytes(size);
    cache.set(size, payload);
  }
  return payload;
}

export function openDataStreams(options: OpenOptions): DataStreamSet {
  const sockets: WebSocket[] = [];
  let sending = false;
  let closed = false;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  const opened = Promise.all(
    Array.from({ length: options.count }, (_, index) => {
      const socket = new WebSocket(dataUrl(options.wsBase, options.token, options.dir, index));
      socket.binaryType = 'arraybuffer';
      sockets.push(socket);
      return new Promise<boolean>((resolve) => {
        socket.onopen = () => resolve(true);
        socket.onerror = () => resolve(false);
        socket.onclose = () => resolve(false);
        socket.onmessage = () => undefined;
      });
    }),
  ).then((results) => results.filter(Boolean).length);

  function pump(socket: WebSocket, state: { size: number; sent: number }) {
    if (closed || !sending || socket.readyState !== WebSocket.OPEN) return;
    while (socket.bufferedAmount < options.params.ulBufferedMax && socket.readyState === WebSocket.OPEN) {
      const payload = payloadOfSize(options.payloadCache, state.size);
      socket.send(payload);
      state.sent += payload.byteLength;
      state.size = nextFrameSize(state.size, state.sent, options.params.msgSizeMax);
    }
    const timer = setTimeout(() => {
      timers.delete(timer);
      pump(socket, state);
    }, 1);
    timers.add(timer);
  }

  return {
    opened,
    startSending: () => {
      if (options.dir !== 'ul' || sending) return;
      sending = true;
      for (const socket of sockets) {
        pump(socket, { size: options.params.msgSizeInitial, sent: 0 });
      }
    },
    close: () => {
      closed = true;
      sending = false;
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      for (const socket of sockets) {
        if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
          socket.close(1000);
        }
      }
    },
  };
}
