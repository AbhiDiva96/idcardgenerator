import { Queue, Worker } from 'bullmq';
import { Prisma } from '@prisma/client';
import { env } from '../../config/env.js';
import { prisma } from '../db/prisma.js';
import { logger } from '../logger/logger.js';

export type QueueName = 'student-imports' | 'card-generation';

export interface JobPayloads {
  'student-imports': { importJobId: string; correlationId?: string };
  'card-generation': { cardGenerationJobId: string; correlationId?: string };
}

type JobHandler<Q extends QueueName> = (payload: JobPayloads[Q]) => Promise<void>;

const handlers = new Map<QueueName, JobHandler<any>>();
const bullQueues = new Map<QueueName, Queue>();
const bullWorkers: Worker[] = [];
let pollInterval: NodeJS.Timeout | null = null;
let isPollingTick = false;

function getRedisConnectionOptions() {
  if (!env.REDIS_URL) {
    throw new Error('REDIS_URL must be configured when QUEUE_DRIVER=bullmq');
  }
  const parsed = new URL(env.REDIS_URL);
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 6379),
    password: parsed.password || undefined,
    username: parsed.username || undefined,
    maxRetriesPerRequest: null as null,
  };
}

export async function enqueueJob<Q extends QueueName>(
  queueName: Q,
  payload: JobPayloads[Q],
  options: { maxAttempts?: number } = {}
): Promise<void> {
  const maxAttempts = options.maxAttempts ?? 3;

  if (env.QUEUE_DRIVER === 'bullmq') {
    let queue = bullQueues.get(queueName);
    if (!queue) {
      queue = new Queue(queueName, { connection: getRedisConnectionOptions() });
      bullQueues.set(queueName, queue);
    }
    await queue.add(queueName, payload, {
      attempts: maxAttempts,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: 100,
      removeOnFail: 200,
    });
    return;
  }

  await prisma.backgroundJob.create({
    data: {
      queueName,
      payloadJson: payload as unknown as Prisma.InputJsonValue,
      status: 'PENDING',
      maxAttempts,
    },
  });

  // Trigger an immediate poll cycle when running embedded worker
  void processNextPostgresJobs();
}

export function registerQueueHandler<Q extends QueueName>(
  queueName: Q,
  handler: JobHandler<Q>
): void {
  handlers.set(queueName, handler);
}

async function processSinglePostgresJob(): Promise<boolean> {
  const registeredQueues = Array.from(handlers.keys());
  if (registeredQueues.length === 0) return false;

  const claimed = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<
      Array<{ id: string; queueName: string; payloadJson: unknown; attempts: number; maxAttempts: number }>
    >`
      SELECT "id", "queueName", "payloadJson", "attempts", "maxAttempts"
      FROM "BackgroundJob"
      WHERE "status" = 'PENDING'
        AND "runAfter" <= NOW()
        AND "queueName" IN (${Prisma.join(registeredQueues)})
      ORDER BY "createdAt" ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    `;
    const job = rows[0];
    if (!job) return null;

    await tx.backgroundJob.update({
      where: { id: job.id },
      data: {
        status: 'RUNNING',
        lockedAt: new Date(),
        attempts: { increment: 1 },
      },
    });
    return job;
  });

  if (!claimed) return false;

  const handler = handlers.get(claimed.queueName as QueueName);
  if (!handler) return true;

  try {
    await handler(claimed.payloadJson as JobPayloads[QueueName]);
    await prisma.backgroundJob.update({
      where: { id: claimed.id },
      data: { status: 'COMPLETED', lockedAt: null },
    });
  } catch (err) {
    const nextAttempt = claimed.attempts + 1;
    const message = err instanceof Error ? err.message : 'Unknown worker error';
    logger.error({ err, jobId: claimed.id, queueName: claimed.queueName }, 'Background job failed');

    if (nextAttempt >= claimed.maxAttempts) {
      await prisma.backgroundJob.update({
        where: { id: claimed.id },
        data: { status: 'FAILED', lockedAt: null, lastError: message },
      });
    } else {
      const backoffMs = Math.min(30000, 1000 * 2 ** nextAttempt);
      await prisma.backgroundJob.update({
        where: { id: claimed.id },
        data: {
          status: 'PENDING',
          lockedAt: null,
          lastError: message,
          runAfter: new Date(Date.now() + backoffMs),
        },
      });
    }
  }
  return true;
}

export async function processNextPostgresJobs(): Promise<void> {
  if (isPollingTick) return;
  isPollingTick = true;
  try {
    while (await processSinglePostgresJob()) {
      // keep draining ready jobs
    }
  } catch (err) {
    logger.error({ err }, 'Error in Postgres job polling loop');
  } finally {
    isPollingTick = false;
  }
}

export function startWorkers(): void {
  if (env.QUEUE_DRIVER === 'bullmq') {
    for (const [queueName, handler] of handlers.entries()) {
      const worker = new Worker(
        queueName,
        async (job) => {
          await handler(job.data);
        },
        {
          connection: getRedisConnectionOptions(),
          concurrency: 2,
        }
      );
      worker.on('failed', (job, err) => {
        logger.error({ err, jobId: job?.id, queueName }, 'BullMQ job failed');
      });
      bullWorkers.push(worker);
    }
    logger.info('BullMQ workers started');
    return;
  }

  if (!pollInterval) {
    pollInterval = setInterval(() => {
      void processNextPostgresJobs();
    }, 1500);
    logger.info('Postgres persistent job worker started');
  }
}

export async function stopWorkers(): Promise<void> {
  if (pollInterval) {
    clearInterval(pollInterval);
    pollInterval = null;
  }
  await Promise.all(bullWorkers.map((w) => w.close()));
  await Promise.all(Array.from(bullQueues.values()).map((q) => q.close()));
  bullWorkers.length = 0;
  bullQueues.clear();
}
