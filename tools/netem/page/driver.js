import { openUdpEcho } from './udpEcho.js';

const job = await (await fetch('/job.json', { cache: 'no-store' })).json();
let udp = null;
const worker = new Worker('worker.js', { type: 'module' });
const log = [];

worker.onmessage = async (event) => {
  const message = event.data;
  if (message.type === 'log' || message.type === 'error') log.push(message.message);
  if (message.type === 'udpOfferRequest') {
    udp = await openUdpEcho().catch(() => null);
    worker.postMessage({ type: 'udpOffer', sdp: udp ? udp.offer : null });
  }
  if (message.type === 'udpAnswer') await udp?.accept(message.sdp).catch(() => undefined);
  if (message.type === 'udpReportRequest') worker.postMessage({ type: 'udpReport', received: udp ? udp.report() : null });
  if (message.type === 'udpClose') udp?.close();
  if (message.type === 'done') {
    await fetch('/done', { method: 'POST', body: JSON.stringify({ sessionId: job.sessionId, reason: message.reason, log }) });
  }
};

worker.postMessage({
  type: 'start',
  token: job.token,
  wsBase: job.wsBase,
  httpBase: job.httpBase,
  params: job.params,
  mode: job.mode,
  hardwareConcurrency: navigator.hardwareConcurrency,
});
