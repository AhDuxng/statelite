// Runs on the main thread: RTCPeerConnection is not available in Web Workers.
// An unordered data channel with maxRetransmits 0 carries each probe in one UDP datagram with no
// retransmission (RFC 8831 §6.1), the method Cloudflare's speed test uses for packet loss.

const gatherTimeoutMs = 2000;

export interface UdpEcho {
  offer: string;
  accept: (answer: string) => Promise<void>;
  report: () => string;
  close: () => void;
}

export function markReceived(bits: Uint8Array<ArrayBuffer>, seq: number): Uint8Array<ArrayBuffer> {
  if (seq < 1) return bits;
  const index = (seq - 1) >> 3;
  let out = bits;
  if (index >= bits.length) {
    out = new Uint8Array(Math.max(index + 1, bits.length * 2));
    out.set(bits);
  }
  out[index] = (out[index] ?? 0) | (1 << ((seq - 1) & 7));
  return out;
}

export function encodeReceived(bits: Uint8Array, maxSeq: number): string {
  const used = bits.subarray(0, Math.ceil(maxSeq / 8));
  let binary = '';
  for (const byte of used) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function gathered(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, gatherTimeoutMs);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(timer);
        resolve();
      }
    });
  });
}

export async function openUdpEcho(): Promise<UdpEcho | null> {
  if (typeof RTCPeerConnection === 'undefined') return null;
  const pc = new RTCPeerConnection({ iceServers: [] });
  const channel = pc.createDataChannel('probe', { ordered: false, maxRetransmits: 0 });
  channel.binaryType = 'arraybuffer';
  let bits = new Uint8Array(1024);
  let maxSeq = 0;
  channel.onmessage = (event: MessageEvent<ArrayBuffer>) => {
    const data = event.data;
    if (!(data instanceof ArrayBuffer) || data.byteLength < 4) return;
    const seq = new DataView(data).getUint32(0);
    bits = markReceived(bits, seq);
    maxSeq = Math.max(maxSeq, seq);
    try {
      channel.send(data);
    } catch {
      // The probe arrived; a failed echo counts as upstream loss on the node.
    }
  };
  try {
    await pc.setLocalDescription(await pc.createOffer());
    await gathered(pc);
  } catch {
    pc.close();
    return null;
  }
  const offer = pc.localDescription?.sdp;
  if (!offer) {
    pc.close();
    return null;
  }
  return {
    offer,
    accept: (answer) => pc.setRemoteDescription({ type: 'answer', sdp: answer }),
    report: () => encodeReceived(bits, maxSeq),
    close: () => pc.close(),
  };
}
