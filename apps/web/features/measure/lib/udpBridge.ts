import { openUdpEcho, type UdpEcho } from '@statelite/engine/udpEcho';
import type { WorkerInbound, WorkerOutbound } from '@statelite/engine/workerApi';

export interface UdpBridge {
  handle: (message: WorkerOutbound) => boolean;
  close: () => void;
}

export function createUdpBridge(post: (message: WorkerInbound) => void): UdpBridge {
  let echo: UdpEcho | null = null;
  const close = () => {
    echo?.close();
    echo = null;
  };
  return {
    close,
    handle(message) {
      switch (message.type) {
        case 'udpOfferRequest':
          void openUdpEcho()
            .catch(() => null)
            .then((opened) => {
              echo = opened;
              post({ type: 'udpOffer', sdp: opened?.offer ?? null });
            });
          return true;
        case 'udpAnswer':
          void echo?.accept(message.sdp).catch(close);
          return true;
        case 'udpReportRequest':
          post({ type: 'udpReport', received: echo?.report() ?? null });
          return true;
        case 'udpClose':
          close();
          return true;
        default:
          return false;
      }
    },
  };
}
