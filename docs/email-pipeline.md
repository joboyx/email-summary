# Email Processing Pipeline

## 1. Trigger & Entry

- **Function**: `summarizeAndSendDailyEmail`
- **Invocation**: Manual run (`npm start` / clasp run) or time-based UI trigger bound to `meta.activeDeploymentVersion`.
- **Guardrails**: Logs and rethrows every error, so Apps Script marks the run failed and emails the owner. When some emails could not be summarized, the digest is still sent, archive and label skip the threads of those emails (and of emails with an unknown category), then the run throws an error that names the count.
- **Watermark**: After a fully successful run (send, archive and label done, zero failed emails), the run start time is saved in the script property `EMAIL_SEARCH_WATERMARK`. A failed run leaves it unchanged, so the next run covers the missed period.
- **Heartbeat**: When the optional script property `HEARTBEAT_URL` is set, the daily entry point sends a GET ping to `<url>/start` at the start, to `<url>` on success, and to `<url>/fail` on an error or a failed email. The dry run sends the same pings (`<url>/fail` only when it throws), so the monitoring service counts a dry run as a run. A failed ping is logged and never changes the run. The ping has no body or query string.
- **Dry run**: `dryRunDailySummary` uses the same pipeline, sends the digest only to the owner with subject prefix `🧪 DRY RUN · ` and a diagnostics block (search string, watermark, counts, model time, resolved model), and never archives, labels or saves the watermark.

## 2. Message Discovery (`getSearchWindow`, `getInboxEmailsSince`)

- Window start: the stored watermark; with none stored (first run), 00:00 `EMAIL_SEARCH_PREVIOUS_DAYS` days ago in the script time zone.
- Builds Gmail search query: `in:inbox after:<epoch seconds> -subject:"📝 Daily Email Summary" -from:<sender>`. The `-from:` term excludes the Apps Script failure notices (`EMAIL_SEARCH_EXCLUDED_SENDER`), so a run does not summarize the notice about an earlier failure.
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
- Parses returned text into key/value pairs (`category`, `summary`, `actionItem`). Field prefixes match after leading whitespace is trimmed and without regard to case. The category is lower-cased.
- Validates emoji prefix; on mismatch, replaces summary with warning text.
- Collects successful summaries and sorts by category, then descending `messageDate`; returns failed emails separately.

## 4. Digest Assembly (`formatSummariesAsHTML`)

- A summary has an action item when `actionItem` is defined and not `none` (case-insensitive); `hasActionItem` is the one test for the digest, the subject and the label.
- Top block: with action items, a yellow block `⚠️ N need you` (`1 needs you`) with one line per action item (action in bold, sender, then the two thread links `📱 Phone →` and `💻 Desktop →`); without, a green `✅ Nothing needs you today` line.
- Counts line under the top block: `8 emails handled: 4 notifications · 3 transactions · 1 marketing` (highest count first, ties in `EMAIL_CATEGORIES` order, unknown categories last under their own text; `0 emails handled` when empty).
- Shows "N email(s) could not be summarized — they stay in your inbox" under the top block when N > 0.
- Lists summaries in two HTML tables: `Needs you (N)`, then `Everything else (M)`, each in incoming order; a section with no summaries is left out. Each row has summary, subject, sender, category, the action item in a yellow callout, and the two thread links.
- Thread links: `📱 Phone →` is the Gmail mobile web link `https://mail.google.com/mail/mu/mp/#cv/Inbox/<threadId>` behind Google's redirect `https://www.google.com/url?q=<encoded link>` (`formatPhoneThreadLink`). On a phone it opens the thread with archive, delete and reply, also after the run archived it; the redirect adds one tap on Google's "Redirect Notice" page. The redirected form is the one proven to open from a plain tap in the Gmail iOS app; the direct form was not proven. When a tap on any link in the digest does nothing, the Gmail iOS app opened the email from a notification (a known app bug): go back and open the email again from the inbox. Desktop Gmail ignores the mobile web link and shows its start page. `💻 Desktop →` is the thread permalink (`GmailThread.getPermalink()`), which opens the thread on desktop and, on a phone, as Gmail's print-style page. No single Gmail link does both, and no link opens a given thread in the Gmail iOS app.
- Appends legend enumerating all configured categories and descriptions.

## 5. Delivery (`sendSummaryEmail`)

- Respects `EMAIL_SEND_ENABLED`; skips sending when disabled.
- Uses `MailApp.sendEmail` with HTML body, recipient `Session.getActiveUser().getEmail()`, and the subject from `formatDigestSubject`: `📝 Daily Email Summary for <date>` then ` · N need you`, ` · 1 needs you`, or ` · nothing needs you`. The subject starts with `EMAIL_SUBJECT` unchanged, so the search exclusion keeps matching earlier digests.

## 6. Post Processing

- Threads whose summary has a category that is not a known name in `EMAIL_CATEGORIES` are not labelled or archived. They stay in the inbox, and one warning is logged for each.
- Labels are added before threads are archived.
- **Labeling (`addLabels`)**: when `EMAIL_LABEL_ENABLED` is true, attaches `🤖 EmailSummary/⚠️ ActionRequired` to threads with actionable items. Labels are created on demand with `getOrCreateLabel`.
- **Archiving (`archiveThreads`)**: when `EMAIL_ARCHIVE_ENABLED` is true, moves thread to archive when its category is known and is not listed in `EMAIL_CATEGORIES_SKIPPED_FOR_ARCHIVE` (default excludes `personal`).

## 7. Logging & Observability

- Logs watermark, search string, individual email payloads, OpenRouter responses, per-batch time, the resolved model id (once per run), final summary array, and label operations through `console.log`/`console.warn`.
- Errors during summarization or top-level execution are logged with `console.error` for visibility in Apps Script logs.
