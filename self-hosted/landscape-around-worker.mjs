// Worker thread for one landscape; see self-hosted/landscape-around.mjs.
import { parentPort, workerData } from 'node:worker_threads';
import { gather, packAround } from './landscape-around.mjs';

try {
  const { found, trouble } = await gather(workerData.plan);
  if (trouble.length) console.error('Landscape around:', workerData.plan.slug, trouble.slice(0, 6).join('; '));
  parentPort.postMessage({ file: packAround(workerData.plan, found) });
} catch (e) { parentPort.postMessage({ error: e?.message ?? 'stopped' }); }
