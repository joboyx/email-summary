# Archive rule

After the daily digest is sent, the summarized threads leave the inbox, except threads in the `personal` category, threads whose category is not one of the nine names, and threads with an email that could not be summarized. The owner keeps those in the inbox.

## Sub-features

- `archive-default` archives each summarized thread after the digest and the labels.
- `archive-skip-personal` keeps `personal` threads (any case of the model's category) in the inbox.
- `archive-skip-unknown` keeps a thread with an unknown category in the inbox, without a label, with one `Unknown category, not archived or labelled:` warning.
- `archive-skip-failed` keeps a thread that has a failed email in the inbox.

## How to get to it (user POV)

- Look at the inbox after the morning digest arrives.

## Driving it with clasp

Preconditions:

- `SKILL.md` steps 1 and 2 pass.
- A deploy of the change has happened, and its first scheduled run is over.

- **Dry run changes nothing.** Run `npm run dry-run:push`, then open two or three threads that the dry-run digest lists. All are still in the inbox.
- **Scheduled run archives.** After the first scheduled run after a deploy, the run log (`npx clasp logs` with a `projectId`, else the Executions page; match lines by timestamp) shows `Moved to Archive:` for non-personal threads and `Skipped Archive:` for personal ones. In Gmail, the listed non-personal threads are out of the inbox, and the personal ones stay.
- **Unknown category.** When the logs show `Unknown category, not archived or labelled: ...`, that thread is still in the inbox and still in the digest.
- **Proved by.** Unit tests (step 1) and the first scheduled run after a deploy (step 4). A dry run proves only that it does not archive.
- **Owned by.** `src/gmail-actions.ts` (`archiveThreads`, `isKnownCategory`), `src/main.ts` (`runDailySummary` kept threads), `src/config.ts` (`EMAIL_CATEGORIES_SKIPPED_FOR_ARCHIVE`, `EMAIL_ARCHIVE_ENABLED`). Tests: `archiveThreads` in `test/html-format.test.ts`; the personal, unknown-category and failed-email tests in `test/main.test.ts`.

## Gotchas

- Archiving does not check the action item. Action threads leave the inbox too; the label is how the owner finds them.
- Never test the archive rule by running `summarizeAndSendDailyEmail` by hand, and never with `EMAIL_ARCHIVE_ENABLED = false`: either way the watermark moves and the next real run skips that mail.
