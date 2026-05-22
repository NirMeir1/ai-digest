import cron from 'node-cron';
import logger from './logger.js';
import { runPipeline } from './pipeline.js';

const SCHEDULE = '0 10 * * *'; // 10:00 daily
const TZ = 'Asia/Jerusalem';

export function startScheduler() {
  if (!cron.validate(SCHEDULE)) {
    throw new Error(`invalid cron expression: ${SCHEDULE}`);
  }

  const task = cron.schedule(
    SCHEDULE,
    async () => {
      try {
        await runPipeline();
      } catch (err) {
        logger.error({ err: err.message, stack: err.stack }, 'scheduled run threw');
      }
    },
    { timezone: TZ }
  );

  logger.info({ schedule: SCHEDULE, timezone: TZ }, 'cron scheduler started');
  return task;
}
