import OpenAI from 'openai';
import logger from './logger.js';

const MODEL = 'gpt-4.1-mini';
const TEMPERATURE = 0.2;

const PRICING_PER_1M = {
  'gpt-4.1-mini': { input: 0.4,  cachedInput: 0.1,   output: 1.6 },
  'gpt-5-mini':   { input: 0.25, cachedInput: 0.025, output: 2.0 },
  'gpt-4o':       { input: 2.5,  cachedInput: 1.25,  output: 10.0 }
};

function computeCost(model, usage) {
  const p = PRICING_PER_1M[model];
  if (!p || !usage) return null;
  const cachedIn = usage.prompt_tokens_details?.cached_tokens ?? 0;
  const freshIn  = (usage.prompt_tokens ?? 0) - cachedIn;
  const out      = usage.completion_tokens ?? 0;
  const cost = (freshIn * p.input + cachedIn * p.cachedInput + out * p.output) / 1_000_000;
  return { freshIn, cachedIn, out, costUsd: cost };
}

const SYSTEM_PROMPT = `You are the editor of a daily AI/Startup/Tech digest email.

You will receive an aggregated JSON payload grouped by category: AI, Startup, Tech.
Each item has: source, title, url, summary, date, score.

Rules:
1. If any item title or summary is in Hebrew (or any non-English language), translate it to English first.
2. Produce a digest grouped by category, in this order: "AI News", "Startup", "Tech".
3. For each category, choose at most 5 of the most newsworthy items.
4. For each item: write one punchy headline (≤ 12 words), followed by ONE sentence summary (≤ 30 words).
   The headline must be wrapped in an <a href="ORIGINAL_URL"> tag.
   Show the source name in small text after the summary.
5. Tone: smart, casual, no fluff. No emojis inside body text. No filler like "In today's digest...".
6. If a category has no usable items, omit it entirely.

Output format:
- Return VALID COMPLETE HTML ONLY.
- No markdown, no code fences, no commentary before/after.
- Use only inline styles. No <style> blocks, no <link>, no <script>.
- Structure: a wrapping <div> followed by per-category <section> elements with an <h2> title and <ul> or <div> list of items.
- Each item: bold linked headline, then a one-line summary, then "Source: <name>" in muted small text.`;

function isValidHtml(s) {
  if (!s || typeof s !== 'string') return false;
  const trimmed = s.trim();
  if (trimmed.length < 30) return false;
  // must contain at least one tag
  return /<[a-z][\s\S]*?>/i.test(trimmed) && /<\/[a-z]+>/i.test(trimmed);
}

function stripCodeFences(s) {
  return s
    .replace(/^\s*```(?:html)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
}

const MAX_SUMMARY_CHARS = 240;
const MAX_TITLE_CHARS = 200;

function trimForLlm(grouped) {
  const out = {};
  for (const [cat, items] of Object.entries(grouped)) {
    out[cat] = items.map((it) => ({
      source: it.source,
      title: (it.title || '').slice(0, MAX_TITLE_CHARS),
      url: it.url,
      summary: (it.summary || '').slice(0, MAX_SUMMARY_CHARS),
      date: it.date,
      score: it.score
    }));
  }
  return out;
}

export async function generateDigestHtml(groupedPayload) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY missing in env');
  }
  const client = new OpenAI({ apiKey });

  const trimmed = trimForLlm(groupedPayload);
  const userPayload = JSON.stringify(trimmed);

  const resp = await client.chat.completions.create({
    model: MODEL,
    temperature: TEMPERATURE,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: `Here is today's aggregated source data as JSON. Produce the HTML digest now.\n\n${userPayload}`
      }
    ]
  });

  const raw = resp?.choices?.[0]?.message?.content ?? '';
  const html = stripCodeFences(raw);

  if (!isValidHtml(html)) {
    logger.error({ rawLength: raw.length, sample: raw.slice(0, 200) }, 'LLM response invalid HTML');
    throw new Error('LLM returned empty or invalid HTML');
  }

  const cost = computeCost(MODEL, resp?.usage);
  logger.info({ length: html.length, model: MODEL, usage: resp?.usage, cost }, 'LLM digest generated');
  return html;
}
