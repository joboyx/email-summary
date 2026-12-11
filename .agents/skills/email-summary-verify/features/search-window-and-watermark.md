# Search window and watermark

A run covers inbox mail from the start of the last fully successful daily run (Script Property `EMAIL_SEARCH_WATERMARK`) to now. With no watermark stored, it starts at 00:00 one day ago in the script time zone. Earlier digests and Apps Script failure notices are left out. Only a fully successful daily run moves the watermark, so no mail falls between two digests.

## Sub-features

- `window-watermark` searches `in:inbox after:<watermark epoch>` when a watermark is stored.
- `window-first-run` falls back to 00:00 `EMAIL_SEARCH_PREVIOUS_DAYS` days ago when none is stored.
- `window-exclusions` skips subjects with `📝 Daily Email Summary` and mail from the Apps Script failure sender.
- `watermark-save` saves the run start after send, label and archive with zero failed emails (daily run only).
- `watermark-keep` keeps the watermark on a dry run, on a failed email, and on any error.

## How to get to it (user POV)

- Notice which mail the morning digest covers.
- Read the search diagnostics of a dry-run digest.

## Driving it with clasp

Preconditions:

- `SKILL.md` steps 1 and 2 pass.

- **Window used.** Run `npm run dry-run:push`. The run log (`SKILL.md` step 3, proof 2: `clasp logs` only with a `projectId`, newest 50 entries, else the Executions page) shows `watermark: <time> (last successful run start)` or `watermark: none stored, using first-run window start <time>`, and `searchString:  in:inbox after:<epoch> -subject:"📝 Daily Email Summary" -from:...`. The dry-run digest shows the same values in `Search string` and `Watermark used`.
- **Plausible start.** With a stored watermark, `Watermark used` is the start time of the last successful scheduled run (05:00 to 06:00 in the script time zone). Say only whether it fits; do not copy the value into a report.
- **Dry run keeps it.** Run `npm run dry-run` a second time. `Watermark used` is the same in both dry-run digests. Report "same" or "different".
- **Scheduled run moves it.** After the first scheduled run after a deploy, the logs show `watermark saved: <time>` for a fully successful run, and none for a failed one.
- **Proved by.** Window and keep: `SKILL.md` step 3. Save: unit tests (step 1) and the first scheduled run after a deploy (step 4).
- **Owned by.** `src/gmail-search.ts` (`getSearchWindow`, `saveSearchWatermark`, `getInboxEmailsSince`), `src/main.ts` (`summarizeAndSendDailyEmail`), `src/config.ts` (`EMAIL_SEARCH_PREVIOUS_DAYS`, `EMAIL_SEARCH_RESULT_LIMIT`, `EMAIL_SEARCH_EXCLUDED_SENDER`). Tests: `test/gmail-search.test.ts`; the watermark tests in `test/main.test.ts`.

## Gotchas

- Only `EMAIL_WATERMARK_ENABLED` keeps the watermark. A live run with only `EMAIL_SEND_ENABLED`, `EMAIL_ARCHIVE_ENABLED` or `EMAIL_LABEL_ENABLED` off still saves it, and the next real run skips that mail. `npm run start:readonly` turns all three write flags off.
- The search is `in:inbox`: mail the owner already archived by hand is not in the digest.
- Do not delete or edit `EMAIL_SEARCH_WATERMARK` to test the first-run window. That changes what the next scheduled run covers.
