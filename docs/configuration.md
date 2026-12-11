# Configuration Reference

## Runtime Flags (`src/config.ts`)

- `EMAIL_SEND_ENABLED` (default `true`): Enables sending the digest email.
- `EMAIL_ARCHIVE_ENABLED` (default `true`): Determines whether processed threads are archived.
- `EMAIL_LABEL_ENABLED` (default `true`): Controls whether action-required labels are added.
- `EMAIL_WATERMARK_ENABLED` (default `true`): Controls whether a successful live run saves `EMAIL_SEARCH_WATERMARK`. With archive, label and watermark off, a live run is read-only apart from the digest and the heartbeat: `npm run start:readonly` builds that way without a change to `src/config.ts`.
- `EMAIL_SEARCH_PREVIOUS_DAYS` (default `1`): Number of days back to include in the Gmail search when no `EMAIL_SEARCH_WATERMARK` is stored (first run).
- `EMAIL_SEARCH_RESULT_LIMIT` (default `undefined`): Maximum number of threads processed. Leave `undefined` for no limit.
- `EMAIL_MAX_CONTENT_LENGTH` (`15_000`): Maximum characters from each message forwarded to OpenRouter, after quoted reply text is removed.
- `EMAIL_CATEGORIES_SKIPPED_FOR_ARCHIVE` (`["personal"]`): Categories exempted from archiving.
- `EMAIL_LABEL_ROOT` (`"🤖 EmailSummary"`): Root label name for auto-created labels.
- `EMAIL_LABEL_ACTION_REQUIRED` (derived): Full label applied when action items exist.
- `OPENROUTER_MODEL` (`"~openai/gpt-luna-latest"`), `OPENROUTER_MAX_TOKENS` (`4_000`): Model alias and completion token budget for chat completions. Reasoning effort is `low`.
- `OPENROUTER_BATCH_SIZE` (`5`): Number of OpenRouter requests sent in parallel.

## Script Properties

- `OPENROUTER_API_KEY`: Required for authenticating to the OpenRouter API. Configure via Apps Script UI (`Project Settings > Script properties`). Remove legacy `OPENAI_API_KEY` after migration.
- `HEARTBEAT_URL` (optional): Base ping URL of an outside job-monitoring service that uses the "dead man's switch" convention. The daily entry point sends GET `<url>/start`, then GET `<url>` on success or GET `<url>/fail` on failure. The dry run (`dryRunDailySummary`) sends the same pings, so the monitoring service counts a dry run as a run. A failed ping is logged and never changes the run.
- `EMAIL_SEARCH_WATERMARK`: Written by the script; the start time (ISO 8601) of the last fully successful run, used as the search start. Delete it to fall back to the `EMAIL_SEARCH_PREVIOUS_DAYS` window.

## Apps Script Project Settings (`src/appsscript.json`)

- `timeZone`: `Asia/Manila` (affects trigger scheduling and date calculations).
- `dependencies.enabledAdvancedServices`: Enables Gmail advanced service (not directly used in code but available).
- `exceptionLogging`: `STACKDRIVER` (routes logs to Stackdriver).
- `oauthScopes`:
  - `https://www.googleapis.com/auth/userinfo.email`
  - `https://www.googleapis.com/auth/gmail.modify`
  - `https://www.googleapis.com/auth/script.external_request`
  - `https://www.googleapis.com/auth/script.send_mail`
  - `https://www.googleapis.com/auth/script.scriptapp`
- `runtimeVersion`: `V8`.
- `executionApi.access`: `MYSELF` (limits execution API access to owner).

## Node & Clasp Metadata (`package.json`)

- `@google/clasp` pinned at `^2.4.2`.
- `setup` / `setup:global` / `setup:local` / `auth:status`: clasp authentication (see [clasp-auth.md](clasp-auth.md)).
- Scripts for deploy, testing, log streaming, deployment management.
- `meta.activeDeploymentVersion`: Deployment version (`@N`). UI trigger binds to this; auto-updated by `npm run deploy`.

## External Files

- `.clasp.json`: Contains `projectId`, `scriptId`, and `rootDir` (set to `dist/`; not committed). Run `npm run build` before push/deploy.
- `credentials.json`: Desktop OAuth client for **local** clasp login (`setup:local`); not in repo.
- `~/.clasprc.json`: **Global** clasp auth for push, pull, deploy (`setup:global`); not in repo.
- `./.clasprc.json`: **Local** clasp auth for `clasp run` / `npm start`; not in repo.

## Trigger Configuration (one-time UI setup)

The daily trigger must be created once in the Apps Script UI, bound to `meta.activeDeploymentVersion`. Routine deploys update that deployment in place; `npm run deploy` auto-updates the version in `package.json`.

| Setting              | Value                                                      |
| -------------------- | ---------------------------------------------------------- |
| Function             | `summarizeAndSendDailyEmail`                               |
| Deployment           | `meta.activeDeploymentVersion` (e.g. Version 77), not Head |
| Event source         | Time-driven                                                |
| Type                 | Day timer                                                  |
| Time of day          | 5am to 6am (GMT+08:00 / `Asia/Manila`)                     |
| Failure notification | **Notify me immediately** (UI-only; no API equivalent)     |

`ScriptApp.newTrigger()` cannot bind to a versioned deployment or set failure notifications; do not use programmatic trigger install for production.
