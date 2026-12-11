# Testing Strategy

## Current Coverage

- **Remote dry run**: `npm run dry-run:push` pushes the working tree to Head and runs `dryRunDailySummary` against live Gmail data. It does not archive, label, or move the search watermark. This is the primary validation path (see `.agents/skills/email-summary-verify/SKILL.md`). `npm start` is the live run and is not a test.
- **Read-only live run**: `npm run start:readonly` pushes a build with archive, label and watermark off and runs `summarizeAndSendDailyEmail`, so the live path and its real digest are tested without waiting for the scheduled run.
- **Local verification (`npm test`)**: Runs ESLint with `--max-warnings=0`, `type-coverage` on `src/` (100% threshold via `tsconfig.json`), Jest tests in `test/*.test.ts`, and the TypeScript build without clasp side effects.
- **Logging review**: Reliant on console output for verifying pipeline stages (search results, OpenRouter responses, label operations).

## Local Unit Tests (`test/`)

Jest runs against a VM sandbox that transpiles `src/` modules in Apps Script load order. Gmail, UrlFetch, MailApp, PropertiesService, and related services are stubbed in `test/support/gas-mocks.ts`.

| Area                 | Coverage                                                                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gmail search         | `getSearchWindow` (watermark and first-run window), `saveSearchWatermark`, `prepareEmailBodyForModel`, `getInboxEmailsSince` (window filtering)      |
| OpenRouter           | `parseSummaryLine`, `fetchOpenRouterChatCompletions` (order, retry on 429 and 5xx only), `summarizeEmails` (batches, failures, resolved model)       |
| HTML / Gmail actions | `formatSummariesAsHTML` (failed-email notice), `sendSummaryEmail`, `archiveThreads`, `addLabels`, `getOrCreateLabel`                                 |
| Orchestration        | `summarizeAndSendDailyEmail` (watermark saved only on full success, summarize failure, rethrow), `dryRunDailySummary` (no side effects, diagnostics) |

## Gaps

- No end-to-end test against live Gmail or OpenRouter (the remote dry run, `npm run dry-run:push`, is the integration path).
- HTML output is asserted with string checks, not snapshot tests.
- The dry run (`dryRunDailySummary`) skips archive and label; it does not list the actions a live run would take.

## Suggested Enhancements

1. Add snapshot-style tests for HTML digest structure.
2. Add timezone-edge-case coverage for date-window logic (Apps Script runs in `Asia/Manila`).

## Pre-Deploy Checklist

- Ensure debug flags (`EMAIL_SEND_ENABLED`, `EMAIL_ARCHIVE_ENABLED`, `EMAIL_LABEL_ENABLED`, `EMAIL_WATERMARK_ENABLED`) are set to production-ready values, as documented in README.
- Run `npm run dry-run:push` to confirm pipeline success, and inspect the logs for warnings or errors.
