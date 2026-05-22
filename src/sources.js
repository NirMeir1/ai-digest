import { httpRequest } from './fetcher.js';
import logger from './logger.js';

const UA = 'Mozilla/5.0 (compatible; ai-digest/1.0; +https://github.com/)';

function safeIso(dateLike) {
  if (!dateLike) return new Date(0).toISOString();
  const d = new Date(dateLike);
  if (Number.isNaN(d.getTime())) return new Date(0).toISOString();
  return d.toISOString();
}

function cleanText(s) {
  if (!s) return '';
  const str = typeof s === 'string' ? s : (s.__cdata ?? String(s));
  return str
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function pickString(maybe) {
  if (!maybe) return '';
  if (typeof maybe === 'string') return maybe;
  if (maybe.__cdata) return maybe.__cdata;
  if (maybe['#text']) return maybe['#text'];
  return String(maybe);
}

function normalizeRssItems(rss, { source, category }) {
  const channel = rss?.rss?.channel;
  if (!channel) return [];
  const rawItems = Array.isArray(channel.item) ? channel.item : channel.item ? [channel.item] : [];
  return rawItems
    .map((it) => {
      const title = cleanText(pickString(it.title));
      const url = cleanText(pickString(it.link));
      const summary = cleanText(pickString(it.description));
      const date = safeIso(pickString(it.pubDate));
      if (!title || !url) return null;
      return { source, category, title, url, summary, date, score: null };
    })
    .filter(Boolean);
}

// ---------- Source 1: HN Algolia ----------
async function fetchHNAlgolia() {
  const source = 'Hacker News';
  const data = await httpRequest(
    'https://hn.algolia.com/api/v1/search_by_date?tags=front_page&hitsPerPage=30',
    { parse: 'json', sourceName: source }
  );
  const hits = Array.isArray(data?.hits) ? data.hits : [];
  return hits
    .map((h) => {
      const title = cleanText(h.title || h.story_title);
      const url = h.url || (h.objectID ? `https://news.ycombinator.com/item?id=${h.objectID}` : null);
      if (!title || !url) return null;
      return {
        source,
        category: 'Tech',
        title,
        url,
        summary: cleanText(h.story_text || ''),
        date: safeIso(h.created_at),
        score: typeof h.points === 'number' ? h.points : null
      };
    })
    .filter(Boolean);
}

// ---------- Source 2: HN Firebase Show HN ----------
async function fetchHNShow() {
  const source = 'Show HN';
  const ids = await httpRequest(
    'https://hacker-news.firebaseio.com/v0/showstories.json?print=pretty&limitToFirst=20&orderBy=%22%24priority%22',
    { parse: 'json', sourceName: source }
  );
  const list = Array.isArray(ids) ? ids.slice(0, 20) : [];
  const items = await Promise.allSettled(
    list.map((id) =>
      httpRequest(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, {
        parse: 'json',
        sourceName: `${source}#${id}`
      })
    )
  );
  return items
    .filter((r) => r.status === 'fulfilled' && r.value)
    .map((r) => r.value)
    .map((it) => {
      const title = cleanText(it.title);
      const url = it.url || `https://news.ycombinator.com/item?id=${it.id}`;
      if (!title) return null;
      return {
        source,
        category: 'Startup',
        title,
        url,
        summary: cleanText(it.text || ''),
        date: safeIso(it.time ? it.time * 1000 : null),
        score: typeof it.score === 'number' ? it.score : null
      };
    })
    .filter(Boolean);
}

// ---------- Source 3: OpenAI News RSS ----------
async function fetchOpenAINews() {
  const source = 'OpenAI';
  const rss = await httpRequest('https://openai.com/news/rss.xml', {
    parse: 'xml',
    headers: { 'User-Agent': UA },
    sourceName: source
  });
  return normalizeRssItems(rss, { source, category: 'AI' });
}

// ---------- Source 4: The Decoder ----------
async function fetchTheDecoder() {
  const source = 'The Decoder';
  const rss = await httpRequest('https://the-decoder.com/feed/', {
    parse: 'xml',
    headers: { 'User-Agent': UA },
    sourceName: source
  });
  return normalizeRssItems(rss, { source, category: 'AI' });
}

// ---------- Source 5: TechCrunch ----------
async function fetchTechCrunch() {
  const source = 'TechCrunch';
  const rss = await httpRequest('https://techcrunch.com/feed/', {
    parse: 'xml',
    headers: { 'User-Agent': UA },
    sourceName: source
  });
  return normalizeRssItems(rss, { source, category: 'Startup' });
}

// ---------- Source 7: Dev.to ----------
async function fetchDevTo() {
  const source = 'Dev.to';
  const data = await httpRequest('https://dev.to/api/articles/latest?per_page=30', {
    parse: 'json',
    headers: { Accept: 'application/vnd.forem.api-v1+json', 'User-Agent': UA },
    sourceName: source
  });
  const arr = Array.isArray(data) ? data : [];
  return arr
    .map((a) => {
      if (!a?.title || !a?.url) return null;
      return {
        source,
        category: 'Tech',
        title: cleanText(a.title),
        url: a.url,
        summary: cleanText(a.description || ''),
        date: safeIso(a.published_at),
        score: typeof a.public_reactions_count === 'number' ? a.public_reactions_count : null
      };
    })
    .filter(Boolean);
}

// ---------- Source 8: VentureBeat AI ----------
async function fetchVentureBeat() {
  const source = 'VentureBeat AI';
  const rss = await httpRequest('https://venturebeat.com/category/ai/feed/', {
    parse: 'xml',
    headers: { 'User-Agent': UA },
    sourceName: source
  });
  return normalizeRssItems(rss, { source, category: 'AI' });
}

// ---------- Source 9: MIT News AI ----------
async function fetchMITNews() {
  const source = 'MIT News AI';
  const rss = await httpRequest('https://news.mit.edu/topic/mitartificial-intelligence2-rss.xml', {
    parse: 'xml',
    headers: { 'User-Agent': UA },
    sourceName: source
  });
  return normalizeRssItems(rss, { source, category: 'AI' });
}

// ---------- Source 10: Hugging Face Blog ----------
async function fetchHuggingFace() {
  const source = 'Hugging Face';
  const rss = await httpRequest('https://huggingface.co/blog/feed.xml', {
    parse: 'xml',
    headers: { 'User-Agent': UA },
    sourceName: source
  });
  return normalizeRssItems(rss, { source, category: 'AI' });
}

// ---------- Source 11: Lobste.rs ----------
async function fetchLobsters() {
  const source = 'Lobste.rs';
  const data = await httpRequest('https://lobste.rs/hottest.json', {
    parse: 'json',
    headers: { 'User-Agent': UA },
    sourceName: source
  });
  const arr = Array.isArray(data) ? data : [];
  return arr
    .map((it) => {
      const title = cleanText(it.title);
      const url = it.url || it.short_id_url;
      if (!title || !url) return null;
      return {
        source,
        category: 'Tech',
        title,
        url,
        summary: cleanText(it.description || ''),
        date: safeIso(it.created_at),
        score: typeof it.score === 'number' ? it.score : null
      };
    })
    .filter(Boolean);
}

export const sources = [
  { name: 'Hacker News', fn: fetchHNAlgolia },
  { name: 'Show HN', fn: fetchHNShow },
  { name: 'OpenAI', fn: fetchOpenAINews },
  { name: 'The Decoder', fn: fetchTheDecoder },
  { name: 'TechCrunch', fn: fetchTechCrunch },
  { name: 'Dev.to', fn: fetchDevTo },
  { name: 'VentureBeat AI', fn: fetchVentureBeat },
  { name: 'MIT News AI', fn: fetchMITNews },
  { name: 'Hugging Face', fn: fetchHuggingFace },
  { name: 'Lobste.rs', fn: fetchLobsters }
];

/**
 * Run every source in parallel via Promise.allSettled.
 * Failures are logged and dropped; never throws.
 * Returns: { items: [...], stats: [{ source, ok, count, error }] }
 */
export async function fetchAllSources() {
  const results = await Promise.allSettled(sources.map((s) => s.fn()));
  const items = [];
  const stats = [];

  results.forEach((r, i) => {
    const name = sources[i].name;
    if (r.status === 'fulfilled') {
      const list = Array.isArray(r.value) ? r.value : [];
      items.push(...list);
      stats.push({ source: name, ok: true, count: list.length });
      logger.info({ source: name, count: list.length }, 'source ok');
    } else {
      const error = r.reason?.message || String(r.reason);
      stats.push({ source: name, ok: false, count: 0, error });
      logger.error({ source: name, error }, 'source failed');
    }
  });

  return { items, stats };
}
