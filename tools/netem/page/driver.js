const job = await (await fetch('/job.json', { cache: 'no-store' })).json();
const worker = new Worker('worker.js', { type: 'module' });
const log = [];

worker.onmessage = async (event) => {
  const message = event.data;
  if (message.type === 'log' || message.type === 'error') log.push(message.message);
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
