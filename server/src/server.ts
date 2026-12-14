import { env } from './config/env.js';
import { createApp } from './app.js';
import { logger } from './lib/logger/logger.js';
import { prisma } from './lib/db/prisma.js';
import { startWorkers, stopWorkers } from './lib/queue/queue.js';
import { registerAllWorkers } from './workers/register.js';

const app = createApp();

if (env.RUN_EMBEDDED_WORKER) {
  registerAllWorkers();
  startWorkers();
}

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV, embeddedWorker: env.RUN_EMBEDDED_WORKER },
    'SMS ID Card API server listening'
  );
});

async function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down server gracefully');
  server.close(async () => {
    await stopWorkers();
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
