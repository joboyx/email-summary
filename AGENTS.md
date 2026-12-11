# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a Google Apps Script that automatically summarizes daily emails using OpenRouter (OpenAI-compatible chat completions) and sends a formatted summary to the user. The script categorizes emails, identifies action items, and can automatically archive threads and add labels based on configurable rules.

## Technology Stack

- **Runtime**: Google Apps Script (V8 runtime) ⚙️
- **Language**: TypeScript (compiled to JavaScript for Apps Script)
- **APIs**: Gmail API, OpenRouter API (`~openai/gpt-luna-latest`, low reasoning), Google Script Services
- **Deployment**: Google clasp CLI tool
- **Node Version**: v22 (see `.nvmrc`)

## Key Components

### Core Architecture

- **Modular source layout**: TypeScript source lives under `src/`; `npm run build` emits Apps Script-compatible JavaScript to `dist/`; clasp `rootDir` points at `dist/`
- **Configuration-driven**: Debug flags at the top of `src/config.ts` control behavior
- **AI-powered Categorization**: Uses OpenRouter to categorize and summarize emails
- **Gmail Integration**: Uses Gmail API for email processing, archiving, and labeling

### Module Map (`src/` → `dist/` after build)

| File               | Responsibility                                                      |
| ------------------ | ------------------------------------------------------------------- |
| `types.d.ts`       | Shared interfaces (`EmailInput`, `EmailSummary`, OpenRouter shapes) |
| `config.ts`        | Side-effect flags, search limits, categories, OpenRouter constants  |
| `gmail-search.ts`  | Gmail search string builder and message retrieval                   |
| `openrouter.ts`    | OpenRouter API client and summarization prompt/parse logic          |
| `html-format.ts`   | Digest HTML: needs-you top block, counts line, sections, legend     |
| `gmail-actions.ts` | Digest subject, send digest, archive threads, labels, label cache   |
| `heartbeat.ts`     | Optional run heartbeat pings to an outside monitoring service       |
| `main.ts`          | Entry points: `summarizeAndSendDailyEmail`, `dryRunDailySummary`    |
| `appsscript.json`  | Manifest (timezone, scopes, runtime); copied to `dist/` on build    |

Apps Script loads all compiled `.js` files in `dist/` into a shared global namespace (`tsconfig` `module: "None"`). No duplicate function names across files.

### Email Processing Pipeline

1. **Email Retrieval**: Searches inbox for emails since the start of the last fully successful run (Script Property `EMAIL_SEARCH_WATERMARK`; with none stored, since 00:00 `EMAIL_SEARCH_PREVIOUS_DAYS` days ago)
2. **AI Summarization**: OpenRouter generates category, summary, and action item per email; requests go out in parallel batches of `OPENROUTER_BATCH_SIZE`
3. **Summary Generation**: Creates the HTML digest: a top block that answers "does anything need me today?" (yellow `⚠️ N need you` list of action items, or green `✅ Nothing needs you today`), a per-category counts line, then the summaries in `Needs you (N)` and `Everything else (M)` sections
4. **Email Delivery**: Sends the digest to the user with subject `EMAIL_SUBJECT` + ` · N need you` / ` · 1 needs you` / ` · nothing needs you` (`formatDigestSubject`). The subject must keep starting with `EMAIL_SUBJECT`: the inbox search excludes earlier digests by that text. `hasActionItem` is the one "has an action item" test for the digest, the subject and the label
5. **Post-processing**: Adds labels, then archives threads, based on rules (label first, so a Gmail error between the two steps cannot leave an archived thread without its label)

### Configuration Constants

Key configuration variables at the top of `src/config.ts`:

- `EMAIL_SEND_ENABLED`: Controls email sending
- `EMAIL_ARCHIVE_ENABLED`: Controls automatic archiving
- `EMAIL_LABEL_ENABLED`: Controls label management
- `EMAIL_WATERMARK_ENABLED`: Controls whether a successful live run saves the search watermark
- `EMAIL_SEARCH_PREVIOUS_DAYS`: Days to look back when no search watermark is stored (first run)
- `EMAIL_SEARCH_RESULT_LIMIT`: Limit number of emails processed

`dryRunDailySummary` runs search and summarize, sends the digest only to the owner with a `🧪 DRY RUN · ` subject and a diagnostics block, and never archives, labels, or moves the watermark. It sends the same heartbeat pings as the daily run.

**Read-only live run:** `npm run start:readonly` builds with `EMAIL_ARCHIVE_ENABLED`, `EMAIL_LABEL_ENABLED` and `EMAIL_WATERMARK_ENABLED` set to `false` in `dist/config.js` only, pushes to Head and runs the real entry point `summarizeAndSendDailyEmail`. It sends the real digest and the heartbeat pings and changes nothing else in the mailbox, so the next scheduled run still covers the same mail. Use it to test the live path now instead of waiting for the scheduled run. `npm run deploy` rebuilds with the committed flags first, so a read-only build cannot reach the schedule. Never commit the flags as `false`.

## Development Commands

### Setup and Authentication

```bash
# Install Node.js version from .nvmrc
nvm install && nvm use

# Install dependencies
npm install

# Clasp: global (~/.clasprc.json) for push/pull/deploy, then local (./.clasprc.json) for clasp run
npm run setup
npm run auth:status
```

See `docs/clasp-auth.md` for dual-auth details and troubleshooting (`invalid_grant` usually means stale **global** creds — run `npm run setup:global`).

### Development Workflow

```bash
# Compile TypeScript to dist/
npm run build

# Run the live entry point (builds first; uses already-pushed Apps Script HEAD). Not a test: it archives, labels and moves the watermark
npm start

# Push local changes to Apps Script HEAD, then run summarizeAndSendDailyEmail once
npm run start:push

# Read-only live run: build with archive, label and watermark off, push to HEAD, run summarizeAndSendDailyEmail once (sends the digest only)
npm run start:readonly

# Run dryRunDailySummary once on the code already on Apps Script HEAD (no archive, label or watermark change)
npm run dry-run

# Push the working tree to Apps Script HEAD, then run dryRunDailySummary once (the daily trigger keeps its deployed version)
npm run dry-run:push

# Local verification: lint with zero warnings, type coverage, Jest (TypeScript tests), and build
npm test

# Deploy to Google Apps Script (runs npm test, redeploys in place, auto-updates activeDeploymentVersion)
npm run deploy

# Watch logs in terminal
npm run watch

# Watch logs in browser
npm run watch:open
```

### Verification

To prove a change on Google's side without changing the mailbox, follow the `email-summary-verify` skill (`.agents/skills/email-summary-verify/SKILL.md`): local gate, sign-in check, a remote dry run of the working tree, and what only the first scheduled run after a deploy can prove. Run it before `npm run deploy` (`email-summary-deploy` skill).

### Deployment Management

```bash
# List all deployments
npm run deployments:list

# Clean up old deployments (keeps activeDeploymentVersion + HEAD)
npm run deployments:cleanup
```

## Required Configuration Files

### `.clasp.json` (not in repo)

```json
{
  "projectId": "your-google-cloud-project-id",
  "scriptId": "your-apps-script-id",
  "rootDir": "path-to-project/dist"
}
```

### `credentials.json` (not in repo)

OAuth 2.0 credentials file from Google Cloud Console for desktop application.

### Script Properties

Set in Google Apps Script > Settings > Script properties:

- `OPENROUTER_API_KEY`: Your OpenRouter API key
- `EMAIL_SEARCH_WATERMARK`: Written by the script after each fully successful run (start time, ISO 8601); delete it to fall back to the first-run window
- `HEARTBEAT_URL` (optional): Base ping URL of a job-monitoring service that follows the common "dead man's switch" convention (`<url>/start`, `<url>` on success, `<url>/fail`), such as healthchecks.io or a compatible service. Not set means no heartbeat

## Email Categories System

The script uses a predefined categorization system with emojis:

- 📢 marketing: Promotional content, ads, special offers
- 👥 personal: Messages from family, friends, personal contacts
- 📱 social-media: Notifications from social platforms
- 💳 transactions: Purchase receipts, orders, subscriptions
- 💼 jobs: Job postings, recruiter emails
- 🚫 spam: Unwanted or junk emails
- 📰 newsletter: Subscriptions to newsletters and blogs
- 🛟 support: Customer service communications
- 🔔 notifications: System notifications and alerts

## Gmail Integration Features

### Search and Processing

- Searches inbox for recent emails (excludes previous summaries and the Apps Script failure notices, `EMAIL_SEARCH_EXCLUDED_SENDER`)
- Processes email content (quoted reply text removed, then truncated to `EMAIL_MAX_CONTENT_LENGTH`)
- Extracts thread and message IDs for operations

### Labeling System

- Creates hierarchical labels: `🤖 EmailSummary/⚠️ ActionRequired`
- Automatically applies labels to emails with action items
- Implements label caching for performance

### Archive Management

- Automatically archives processed emails (except personal category)
- Configurable categories to skip archiving via `EMAIL_CATEGORIES_SKIPPED_FOR_ARCHIVE`
- The model category is trimmed and lower-cased when parsed; a thread is archived or labelled only when its category is a name in `EMAIL_CATEGORIES`. A thread with an unknown category stays in the inbox without a label, still shows in the digest, and gets one `console.warn` line

## OpenRouter Integration

### AI Prompt Structure

The script sends structured prompts to OpenRouter with:

- Email subject and content
- Category definitions in YAML format
- Specific guidelines for categorization and action item detection
- Output format requirements

### Response Processing

- Parses AI response for category, summary, and action items
- Validates emoji usage in summaries
- Field prefixes (`category:`, `summary:`, `actionItem:`) match after leading whitespace and without regard to case
- Retries only rate-limited (HTTP 429) and server-error (HTTP 5xx) requests, up to `OPENROUTER_MAX_RETRIES` attempts; other 4xx answers are not retried. Logs per-batch time and the resolved model id once per run

## Automation Setup

### Time-based Trigger

One-time UI setup in Apps Script → Triggers, bound to `meta.activeDeploymentVersion`:

| Setting              | Value                                                   |
| -------------------- | ------------------------------------------------------- |
| Function             | `summarizeAndSendDailyEmail`                            |
| Deployment           | Version `@N` (`meta.activeDeploymentVersion`), not Head |
| Schedule             | Time-driven → Day timer → 5–6 AM (`Asia/Manila`)        |
| Failure notification | Notify me immediately (UI-only)                         |

`npm run deploy` runs tests then redeploys in place; `activeDeploymentVersion` is updated automatically.

### Deployment Tracking

- `package.json` includes `meta.activeDeploymentVersion` for deployment management
- Deployment scripts handle versioning and cleanup

## Development Notes

### Debugging

- A live run is side-effect free (except the digest and the heartbeat) only with archive, label and watermark all off: use `npm run start:readonly`, not a hand edit of `src/config.ts`
- Use `console.log` statements throughout for debugging
- Gmail search strings are logged for verification

### Error Handling

- `summarizeAndSendDailyEmail` logs and rethrows every error, so Apps Script marks the run failed and emails the owner
- A failed email does not stop the run: the digest is sent with a "N email(s) could not be summarized" line, its thread is not archived or labelled, then the run throws
- The watermark moves only after a run with send, label, and archive done and zero failed emails, so the next run covers a failed run's period
- Run heartbeat (`src/heartbeat.ts`, `runWithHeartbeat` wraps both entry points): with `HEARTBEAT_URL` set, the run sends a GET to `<url>/start` before the work, `<url>` after a fully successful run, and `<url>/fail` when it throws; the monitoring service alerts when the run fails or never starts. Without the property it logs one "heartbeat: off" line. Pings send no body or query string (error text can hold email subjects). A failed ping or a non-2xx answer is logged with `console.error` and never changes the run. The dry run sends the same pings, so the monitoring service counts a dry run as a run

### Performance Considerations

- Email content is truncated to avoid token limits
- Label caching reduces API calls
- Batch processing of emails in single execution

## Time Zone Configuration

- Configured for Asia/Manila timezone in `src/appsscript.json`
- Date formatting uses ISO strings for consistency
