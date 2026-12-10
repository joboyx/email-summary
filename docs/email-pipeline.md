# Email Processing Pipeline

## 1. Trigger & Entry

- **Function**: `summarizeAndSendDailyEmail`
- **Invocation**: Manual run (`npm start` / clasp run) or time-based UI trigger bound to `meta.activeDeploymentVersion`.
- **Guardrails**: Logs and rethrows every error, so Apps Script marks the run failed and emails the owner. When some emails could not be summarized, the digest is still sent, archive and label skip the threads of those emails, then the run throws an error that names the count.
- **Watermark**: After a fully successful run (send, archive and label done, zero failed emails), the run start time is saved in the script property `EMAIL_SEARCH_WATERMARK`. A failed run leaves it unchanged, so the next run covers the missed period.
- **Dry run**: `dryRunDailySummary` uses the same pipeline, sends the digest only to the owner with subject prefix `🧪 DRY RUN · ` and a diagnostics block (search string, watermark, counts, model time, resolved model), and never archives, labels or saves the watermark.

## 2. Message Discovery (`getSearchWindow`, `getInboxEmailsSince`)

- Window start: the stored watermark; with none stored (first run), 00:00 `EMAIL_SEARCH_PREVIOUS_DAYS` days ago in the script time zone.
- Builds Gmail search query: `in:inbox after:<epoch seconds> -subject:"📝 Daily Email Summary"`.
- Retrieves threads with `GmailApp.search`; truncates to `EMAIL_SEARCH_RESULT_LIMIT` when defined.
- Keeps messages dated at or after the window start.
- Removes quoted reply text (lines that start with `>`, and everything from an `On <...> wrote:` line onward), then caps the body at `EMAIL_MAX_CONTENT_LENGTH` (15,000) characters.
- Captures per-message payload containing thread/message IDs, timestamps, sender, subject, body, and permalink.

## 3. Summarization (`summarizeEmails`)

- Constructs OpenRouter Chat Completions payload with:
  - Model `~openai/gpt-luna-latest`, `max_completion_tokens` = 4,000, `reasoning: { effort: "low", exclude: true }`.
  - Single user message containing email metadata and YAML-formatted category list.
  - Behavioral guidelines emphasizing new content and action item threshold.
- Sends the requests in batches of `OPENROUTER_BATCH_SIZE` (5) via `UrlFetchApp.fetchAll` with Bearer token from `OPENROUTER_API_KEY` script property and OpenRouter attribution headers.
- Parses returned text into key/value pairs (`category`, `summary`, `actionItem`).
- Validates emoji prefix; on mismatch, replaces summary with warning text.
- Collects successful summaries and sorts by category, then descending `messageDate`; returns failed emails separately.

## 4. Digest Assembly (`formatSummariesAsHTML`)

- Produces HTML table listing summaries with subject, sender, category, and permalink.
- Shows "N email(s) could not be summarized — they stay in your inbox" above the table when N > 0.
- Highlights action items in a yellow callout when `actionItem` is defined and not `none` (case-insensitive).
- Appends legend enumerating all configured categories and descriptions.

## 5. Delivery (`sendSummaryEmail`)

- Respects `EMAIL_SEND_ENABLED`; skips sending when disabled.
- Uses `MailApp.sendEmail` with HTML body, subject `📝 Daily Email Summary for <date>`, recipient `Session.getActiveUser().getEmail()`.

## 6. Post Processing

- **Archiving (`archiveThreads`)**: when `EMAIL_ARCHIVE_ENABLED` is true, moves thread to archive unless its category is listed in `EMAIL_CATEGORIES_SKIPPED_FOR_ARCHIVE` (default excludes `personal`).
- **Labeling (`addLabels`)**: when `EMAIL_LABEL_ENABLED` is true, attaches `🤖 EmailSummary/⚠️ ActionRequired` to threads with actionable items. Labels are created on demand with `getOrCreateLabel`.

## 7. Logging & Observability

- Logs watermark, search string, individual email payloads, OpenRouter responses, per-batch time, the resolved model id (once per run), final summary array, and label operations through `console.log`/`console.warn`.
- Errors during summarization or top-level execution are logged with `console.error` for visibility in Apps Script logs.
