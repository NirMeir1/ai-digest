# ai-digest

## Overview
`ai-digest` is a Node.js agent that fetches the day's news from 10 AI / Startup / Tech sources, normalizes and deduplicates them, asks OpenAI (`gpt-4o`) to produce a tight HTML digest, and emails it daily at 10:00 AM Israel time via Gmail. It runs inside the process with `node-cron` and is wrapped with a `pm2` config so it survives crashes and gets a safety-net cron restart. Failures in any single source, the LLM, or email never crash the process — they are logged and the run continues or aborts cleanly.

## Sources
The 10 sources fetched daily (links go to the human-facing site, not the API/RSS endpoint):

| # | Source | Category | Link |
|---|---|---|---|
| 1 | Hacker News | Tech | https://news.ycombinator.com/ |
| 2 | Show HN | Startup | https://news.ycombinator.com/show |
| 3 | OpenAI | AI | https://openai.com/news |
| 4 | The Decoder | AI | https://the-decoder.com/ |
| 5 | TechCrunch | Startup | https://techcrunch.com/ |
| 6 | Dev.to | Tech | https://dev.to/ |
| 7 | VentureBeat AI | AI | https://venturebeat.com/category/ai/ |
| 8 | MIT News AI | AI | https://news.mit.edu/topic/artificial-intelligence2 |
| 9 | Hugging Face Blog | AI | https://huggingface.co/blog |
| 10 | Lobste.rs | Tech | https://lobste.rs/ |

## Prerequisites
- **Node.js**: v20 or newer (uses native `fetch`).
- **pm2**: `npm install -g pm2`
- **Gmail App Password**: enable 2FA on the Gmail account, then create an App Password — https://myaccount.google.com/apppasswords. Use that 16-character value (no spaces) as `GMAIL_APP_PASS`.
- **OpenAI API key**: https://platform.openai.com/api-keys

## Installation
```
npm install
cp .env.example .env
# then fill in the secrets in .env
```

## .env.example
```
OPENAI_API_KEY=
GMAIL_USER=meirnir89@gmail.com
GMAIL_APP_PASS=
DIGEST_RECIPIENT=meirnir89@gmail.com
```

## Run manually (one-shot)
```
node index.js --now
```
Runs the full pipeline immediately and exits. Useful for testing or ad-hoc triggers.

## Run with cron (foreground)
```
node index.js
```
Starts the embedded `node-cron` scheduler and keeps the process alive. The job fires daily at **10:00 AM Asia/Jerusalem**.

## Run with pm2 (recommended)
```
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```
- `pm2 start` launches the process in the background under the name `ai-digest`.
- `pm2 save` persists the current process list.
- `pm2 startup` prints a one-line command to install a systemd/launchd hook so pm2 (and your agent) come back automatically after reboot — copy/paste that command into your shell.

The pm2 config also sets `cron_restart: '0 7 * * *'` (07:00 UTC = 10:00 AM Asia/Jerusalem) as a safety net that restarts the process daily, in case node-cron has drifted or the process has been idle for too long.

## Useful commands (cheat sheet)

### Running / status
| Command | What it does |
|---|---|
| `pm2 status` | Show all pm2-managed apps and whether they're online |
| `pm2 logs ai-digest` | Tail live logs from the digest process |
| `pm2 logs ai-digest --lines 100` | Show the last 100 log lines and exit |
| `pm2 monit` | Open a live CPU/memory dashboard |

### Control
| Command | What it does |
|---|---|
| `pm2 start ecosystem.config.cjs` | Start the app under pm2 (first time only) |
| `pm2 start ai-digest` | Start the app again after it was stopped |
| `pm2 restart ai-digest` | Restart the app (use after editing code) |
| `pm2 stop ai-digest` | Stop the app temporarily (still auto-starts on reboot) |
| `pm2 delete ai-digest` | Remove the app from pm2 completely |
| `pm2 save` | Snapshot the current app list so it survives reboots |

### One-off / debugging
| Command | What it does |
|---|---|
| `node index.js --now` | Run the pipeline once immediately (bypasses pm2 and the schedule) |
| `pm2 reset ai-digest` | Reset restart counters and CPU/memory stats |
| `pm2 flush ai-digest` | Clear old log files |

### Boot-time setup (already done — listed for reference)
| Command | What it does |
|---|---|
| `pm2 startup` | Generate the sudo command that registers pm2 with macOS launchd |
| `pm2 unstartup launchd` | Undo the boot-time auto-start |

## How to add a new source
1. **Implement the fetch+normalize function** in `src/sources.js`. It must return an array of normalized items:
   ```js
   { source: 'My Source', category: 'AI' | 'Startup' | 'Tech', title, url, summary, date: ISO, score: number | null }
   ```
   Use `httpRequest(url, { parse: 'json' | 'xml' | 'text', headers, sourceName })` — it already handles the 10s timeout and exponential-backoff retries.
2. **Register it** in the `sources` array at the bottom of `src/sources.js`:
   ```js
   { name: 'My Source', fn: fetchMySource }
   ```
3. **That's it.** The orchestrator picks it up automatically — it's fetched in parallel, deduped, capped to top 10, sent into the LLM, and rendered into the email.

## Project structure
```
index.js                  # entrypoint — --now or scheduler
ecosystem.config.cjs      # pm2 config
src/
  logger.js               # pino logger
  fetcher.js              # HTTP with timeout + retry + xml parsing
  sources.js              # per-source fetch + normalize
  aggregator.js           # dedupe by URL + per-source cap to 10
  llm.js                  # OpenAI call + HTML validation
  mailer.js               # nodemailer Gmail + email shell
  scheduler.js            # node-cron @ 10:00 Asia/Jerusalem
  pipeline.js             # orchestrator wiring everything
```
