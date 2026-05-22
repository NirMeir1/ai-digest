import 'dotenv/config';
import logger from './src/logger.js';
import { runPipeline } from './src/pipeline.js';
import { startScheduler } from './src/scheduler.js';

process.on('unhandledRejection', (reason) => {
  logger.error({ reason: reason?.message || String(reason) }, 'unhandledRejection');
});
process.on('uncaughtException', (err) => {
  logger.error({ err: err.message, stack: err.stack }, 'uncaughtException');
});

const args = new Set(process.argv.slice(2));

async function main() {
  if (args.has('--now')) {
    logger.info('manual --now invocation: running pipeline immediately');
    await runPipeline();
    logger.info('manual run finished — exiting');
    process.exit(0);
  }

  startScheduler();
  logger.info('process is alive — waiting for next scheduled run');
}

main().catch((err) => {
  logger.error({ err: err.message, stack: err.stack }, 'fatal startup error');
  process.exit(1);
});
