# Failed-email flow

When the model cannot summarize an email (an OpenRouter error after the retries), the run does not stop. The digest still goes out with a red line `⚠️ N email(s) could not be summarized — they stay in your inbox`, those threads are not archived or labelled, and then the daily run fails, so Apps Script emails the owner and the watermark stays where it was.

## Sub-features

- `failed-notice` shows the red count line at the top of the digest.
- `failed-kept` keeps every thread with a failed email in the inbox, without a label.
- `failed-run-fails` makes the daily run throw after the digest, with the subject and link of each failed email in the error.
- `failed-no-watermark` keeps the watermark, so the next run covers the same period.
- `failed-retry` retries HTTP 429 and 5xx answers up to 3 attempts; other 4xx answers fail at once.

## How to get to it (user POV)

- Read the red line in a digest.
- Read the Apps Script failure email for the morning run.

## Driving it with clasp

Preconditions:

- `SKILL.md` steps 1 and 2 pass.
- A failure happens only when OpenRouter refuses a request. Do not create one on purpose (for example, by changing the API key): that changes the shared project for the scheduled run.

- **Dry run result.** Run `npm run dry-run:push`. The result message says `N email(s) could not be summarized`. With N greater than `0`, the dry-run digest shows the red line, and the logs show `Failed to summarize email: <subject>. Error: <message>`.
- **Dry run does not fail.** The dry run returns success with N in the message; only the daily run throws on failed emails.
- **Scheduled run.** After a scheduled run with failed emails, the **Executions** page shows the run as **Failed**, the owner gets the Apps Script failure email with the failed subjects, the logs have no `watermark saved:` line, and the heartbeat sends `/fail`.
- **Proved by.** Unit tests (step 1) for the throw, kept threads and watermark. The dry run (step 3) proves the red line only when a real failure happens. The scheduled run (step 4) proves the rest.
- **Owned by.** `src/openrouter.ts` (`summarizeEmails`, `fetchOpenRouterChatCompletions` retry), `src/main.ts` (`summarizeAndSendDailyEmail` throw, kept threads), `src/html-format.ts` (red line). Tests: the failure and retry tests in `test/openrouter.test.ts`; the failed-email tests in `test/main.test.ts`.

## Gotchas

- An email that fails on every run keeps the watermark from moving until the owner archives it. The error text names it.
- The search skips the Apps Script failure notices (`-from:noreply-apps-scripts-notifications@google.com`), so the next run does not summarize the notice of its own failure.
