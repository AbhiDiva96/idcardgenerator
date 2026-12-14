import { registerQueueHandler } from '../lib/queue/queue.js';
import { processImportJob } from './import-worker.js';
import { processCardGenerationJob } from './card-generation-worker.js';

let registered = false;

export function registerAllWorkers(): void {
  if (registered) return;
  registerQueueHandler('student-imports', processImportJob);
  registerQueueHandler('card-generation', processCardGenerationJob);
  registered = true;
}
