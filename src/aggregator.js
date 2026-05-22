import logger from './logger.js';

const PER_SOURCE_CAP = 10;
const MAX_AGE_HOURS = 36;
const MAX_AGE_MS = MAX_AGE_HOURS * 60 * 60 * 1000;

function compareItems(a, b) {
  const sa = a.score ?? -1;
  const sb = b.score ?? -1;
  if (sb !== sa) return sb - sa;
  const da = new Date(a.date).getTime() || 0;
  const db = new Date(b.date).getTime() || 0;
  return db - da;
}

function isFresh(item, nowMs) {
  const t = new Date(item.date).getTime();
  if (!t) return false; // unparseable date → treat as stale
  return nowMs - t <= MAX_AGE_MS;
}

/**
 * Aggregator:
 *  1. dedupe by exact URL
 *  2. group by source, sort each group, keep top 10
 *  3. emit a payload grouped by category for the LLM
 */
export function aggregate(items) {
  const nowMs = Date.now();
  const seen = new Set();
  const deduped = [];
  for (const it of items) {
    if (!it?.url) continue;
    if (seen.has(it.url)) continue;
    seen.add(it.url);
    deduped.push(it);
  }

  const fresh = deduped.filter((it) => isFresh(it, nowMs));
  const staleCount = deduped.length - fresh.length;

  const bySource = new Map();
  for (const it of fresh) {
    if (!bySource.has(it.source)) bySource.set(it.source, []);
    bySource.get(it.source).push(it);
  }
  const capped = [];
  for (const [, list] of bySource) {
    list.sort(compareItems);
    capped.push(...list.slice(0, PER_SOURCE_CAP));
  }

  const grouped = { AI: [], Startup: [], Tech: [] };
  for (const it of capped) {
    const cat = grouped[it.category] ? it.category : 'Tech';
    grouped[cat].push({
      source: it.source,
      title: it.title,
      url: it.url,
      summary: it.summary,
      date: it.date,
      score: it.score
    });
  }

  for (const cat of Object.keys(grouped)) grouped[cat].sort(compareItems);

  logger.info(
    {
      raw: items.length,
      dedupedCount: deduped.length,
      droppedAsStale: staleCount,
      freshWindowHours: MAX_AGE_HOURS,
      freshCount: fresh.length,
      capped: capped.length,
      byCategory: {
        AI: grouped.AI.length,
        Startup: grouped.Startup.length,
        Tech: grouped.Tech.length
      }
    },
    'aggregation done'
  );

  return {
    grouped,
    totalAfterDedupe: deduped.length,
    totalFresh: fresh.length,
    totalAfterCap: capped.length,
    droppedAsStale: staleCount
  };
}
