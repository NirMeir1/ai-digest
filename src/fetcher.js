import { XMLParser } from 'fast-xml-parser';
import logger from './logger.js';

const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_RETRIES = 2;
const BACKOFF_MS = [1_000, 2_000];

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
  parseTagValue: false,
  cdataPropName: '__cdata'
});

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * HTTP fetch with hard 10s timeout + exponential backoff retries.
 * Pure HTTP — no parsing, no AI. Throws after final retry.
 */
export async function httpRequest(url, options = {}) {
  const {
    parse = 'text',
    headers = {},
    method = 'GET',
    body,
    sourceName,
    timeoutMs = DEFAULT_TIMEOUT_MS
  } = options;
  let lastError;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        method,
        headers,
        body,
        signal: controller.signal,
        redirect: 'follow'
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }

      if (parse === 'json') return await res.json();
      if (parse === 'xml') {
        const text = await res.text();
        return xmlParser.parse(text);
      }
      return await res.text();
    } catch (err) {
      lastError = err;
      const isLast = attempt === MAX_RETRIES;
      logger.warn(
        {
          source: sourceName,
          url,
          attempt: attempt + 1,
          err: err.message,
          willRetry: !isLast
        },
        'fetch attempt failed'
      );
      if (isLast) break;
      await sleep(BACKOFF_MS[attempt]);
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}
