# Architecture

## Runtime Context

- **Platform**: Google Apps Script, V8 runtime (`src/appsscript.json`).
- **Deployment tooling**: `clasp` CLI (see `package.json` scripts); TypeScript in `src/` compiles to `dist/`; `rootDir` in `.clasp.json` points at `dist/`.
- **Hosting**: Bound to the user's Google account; execution scoped to the owner's Gmail data.

## Components

Apps Script loads all compiled `.js` files in `dist/` into a shared global namespace (`tsconfig` `module: "None"`; no ES modules).

| Module (source)                | Key symbols                                                                                                    |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `src/main.ts`                  | **Entry points**: `summarizeAndSendDailyEmail` (daily trigger), `dryRunDailySummary`; shared `runDailySummary` |
| `src/config.ts`                | `EMAIL_*` flags, `EMAIL_CATEGORIES`, `OPENROUTER_*` constants                                                  |
| `src/gmail-search.ts`          | `getSearchWindow`, `saveSearchWatermark`, `prepareEmailBodyForModel`, `getInboxEmailsSince`                    |
| `src/openrouter.ts`            | `fetchOpenRouterChatCompletions`, `summarizeEmails`                                                            |
| `src/html-format.ts`           | `formatSummariesAsHTML`                                                                                        |
| `src/gmail-actions.ts`         | `sendSummaryEmail`, `archiveThreads`, `addLabels`, `getOrCreateLabel`, `explainEmail`, `labelCache`            |
| `src/types.d.ts`               | Shared interfaces for email and OpenRouter data contracts                                                      |
| `src/appsscript.json`          | Time zone (Asia/Manila), OAuth scopes, advanced Gmail API (copied to `dist/` on build)                         |
| `package.json`                 | Node metadata, clasp scripts, `meta.activeDeploymentVersion` (auto-updated on deploy)                          |
| `scripts/clasp-deployment.mjs` | Resolve clasp ID from version, redeploy in place, cleanup stale deployments                                    |
| `credentials.json`             | OAuth credentials for clasp (not tracked in git)                                                               |

## Data Flow

1. **Input**: Gmail threads returned by `GmailApp.search` using `after:<epoch seconds>` from the search watermark (`getSearchWindow`).
2. **Transformation**:
   - Messages filtered to the same window client-side (dated at or after the window start).
   - Quoted reply text removed, then plain text content trimmed to `EMAIL_MAX_CONTENT_LENGTH`.
   - OpenRouter chat completions request formed with category YAML block, reasoning config, and behavior guidelines.
   - Response parsed into `summary`, `category`, `actionItem` fields.
   - Summaries sorted by category then message date (descending).
3. **Output**:
   - HTML digest string: a "needs you" top block with per-category counts, summary rows in `Needs you` and `Everything else` sections, and the category legend.
   - Email sent via `MailApp.sendEmail` (subject that ends with the number of action items, + HTML body).
   - Label `🤖 EmailSummary/⚠️ ActionRequired` attached when `actionItem` is not `None`.
   - Threads archived afterwards (unless category is in `EMAIL_CATEGORIES_SKIPPED_FOR_ARCHIVE`). Threads with an unknown category are neither labelled nor archived.

## External Integrations

- **GmailApp**: Search, thread access, move to archive.
- **MailApp**: Send composed summary email.
- **UrlFetchApp**: Send HTTPS POST requests to `https://openrouter.ai/api/v1/chat/completions` in parallel batches (`fetchAll`). Also sends the optional heartbeat GET pings.
- **PropertiesService**: Read `OPENROUTER_API_KEY` script property for authorization header; read and write the `EMAIL_SEARCH_WATERMARK` script property; read the optional `HEARTBEAT_URL` script property.

## Error Surfaces

- `summarizeAndSendDailyEmail` logs and rethrows every error, so Apps Script marks the run failed and emails the owner.
- OpenRouter failures logged with the subject; failing emails do not halt the digest, their threads are not archived or labelled, and the run throws after the send, archive and label steps.
- Emoji validation warns if the response does not include a known category emoji, substituting an error marker.
- Label creation falls back to on-demand creation per segment using cached references (`labelCache`).

## Concurrency & Idempotency

- No explicit locking; each run searches from the start of the last fully successful run, so a failed run's period is covered by the next run. Since Gmail search excludes the summary email subject, digest email itself is not reprocessed.
- Archiving modifies inbox state; reruns will not find archived threads unless labels or time window includes them.
