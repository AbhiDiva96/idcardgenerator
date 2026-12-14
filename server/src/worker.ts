import { logger } from './lib/logger/logger.js';
import { prisma } from './lib/db/prisma.js';
import { startWorkers, stopWorkers } from './lib/queue/queue.js';
import { registerAllWorkers } from './workers/register.js';

registerAllWorkers();
startWorkers();
logger.info('Standalone background worker process running');

async function shutdown(signal: string) {
  logger.info({ signal }, 'Stopping background workers gracefully');
  await stopWorkers();
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
