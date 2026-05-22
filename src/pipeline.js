import logger from './logger.js';
import { fetchAllSources } from './sources.js';
import { aggregate } from './aggregator.js';
import { generateDigestHtml } from './llm.js';
import { sendDigest } from './mailer.js';

/**
 * Full orchestrator. Never throws — logs and returns a status object.
 */
export async function runPipeline() {
  const startedAt = Date.now();
  logger.info({ startedAt: new Date(startedAt).toISOString() }, 'run start');

  let stats = [];
  let aggregateInfo = null;
  let llmInfo = { ok: false };
  let emailInfo = { ok: false };

  try {
    const fetched = await fetchAllSources();
    stats = fetched.stats;

    if (fetched.items.length === 0) {
      logger.error('no items fetched from any source — aborting run');
      return summarize();
    }

    aggregateInfo = aggregate(fetched.items);
    const grouped = aggregateInfo.grouped;
    const hasAny = Object.values(grouped).some((arr) => arr.length > 0);
    if (!hasAny) {
      logger.error('all categories empty after aggregation — aborting');
      return summarize();
    }

    let html;
    try {
      html = await generateDigestHtml(grouped);
      llmInfo = { ok: true, length: html.length };
    } catch (err) {
      llmInfo = { ok: false, error: err.message };
      logger.error({ err: err.message }, 'LLM step failed — aborting email send');
      return summarize();
    }

    try {
      const info = await sendDigest(html);
      emailInfo = {
        ok: true,
        recipient: process.env.DIGEST_RECIPIENT,
        messageId: info?.messageId
      };
    } catch (err) {
      emailInfo = { ok: false, recipient: process.env.DIGEST_RECIPIENT, error: err.message };
      logger.error({ err: err.message }, 'email send failed');
    }
  } catch (err) {
    logger.error({ err: err.message, stack: err.stack }, 'unexpected pipeline error');
  }

  return summarize();

  function summarize() {
    const durationMs = Date.now() - startedAt;
    const summary = {
      durationMs,
      sources: stats,
      aggregated: aggregateInfo
        ? {
            afterDedupe: aggregateInfo.totalAfterDedupe,
            afterCap: aggregateInfo.totalAfterCap
          }
        : null,
      llm: llmInfo,
      email: emailInfo
    };
    logger.info(summary, 'run complete');
    return summary;
  }
}
