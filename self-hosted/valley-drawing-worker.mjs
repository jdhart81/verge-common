// Worker thread for one drawing; see self-hosted/valley-drawing.mjs.
import { parentPort, workerData } from 'node:worker_threads';
import { keptAnswers } from './kept-answers.mjs';
import { askMaps, drawValley } from './valley-maker.mjs';

try {
  const kept = workerData.answers ? keptAnswers(workerData.answers) : undefined;
  await kept?.tidy();
  parentPort.postMessage({ plan: drawValley(await askMaps(workerData.place, { kept })) });
} catch (e) {
  const known = Number.isInteger(e?.status);
  if (!known) console.error('Valley drawing:', e?.message);
  parentPort.postMessage({ error: known ? e.message : 'The drawing stopped before it was done. Try again in a few minutes.', status: known ? e.status : 503 });
}
