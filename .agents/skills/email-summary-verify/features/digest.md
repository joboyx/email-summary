# Digest content and subject

Each morning the owner gets one HTML email, `📝 Daily Email Summary for YYYY-MM-DD`, with one entry per summarized email: a one-line summary with a category emoji, the subject, the sender, the category and two links to the original email, `📱 Phone →` (Gmail mobile web) and `💻 Desktop →` (thread permalink). Entries are sorted by category, newest first inside a category, and a category legend closes the email. A dry run sends the same digest with the `🧪 DRY RUN · ` subject prefix and a `Dry run diagnostics` block.

## Sub-features

- `digest-subject` uses `📝 Daily Email Summary for <date>`, then ` · N need you`, ` · 1 needs you` or ` · nothing needs you`, with the `🧪 DRY RUN · ` prefix on a dry run.
- `digest-needs-you` starts the mail with a yellow block `⚠️ N need you` that lists each action item with its sender and the `📱 Phone →` and `💻 Desktop →` links, or a green line `✅ Nothing needs you today`; a counts line follows (`N emails handled:` and a count per category).
- `digest-sections` lists the emails with an action item under `Needs you (N)`, then the others under `Everything else (M)`; an empty section has no heading.
- `digest-entry` shows summary, `Subject:`, `From:`, `Category:` and the two original-email links for each email.
- `digest-links`: `📱 Phone →` is `https://mail.google.com/mail/mu/mp/#cv/Inbox/<threadId>` behind `https://www.google.com/url?q=` (the redirected form is the one proven on a plain tap in the Gmail iOS app); on a phone it opens the thread with actions after one "Redirect Notice" tap, also an archived thread; desktop Gmail ignores it. `💻 Desktop →` is the thread permalink; it opens the thread on desktop and, on a phone, as a print-style page. Only a person can check the phone side: an agent checks that each `href` holds the entry's thread id. The tester opens the digest from the inbox, not from its notification: the Gmail iOS app has a bug that makes every link in an email opened from a notification ignore a tap.
- `digest-order` sorts entries by category, then newest first.
- `digest-legend` lists the nine categories with emoji and description.
- `digest-diagnostics` (dry run only) shows search string, watermark used, messages found, summarized, failed, total model time and resolved model.
- `digest-recipient` sends only to the Google account that runs the script.

## How to get to it (user POV)

- Open the morning digest in Gmail.
- Open a dry-run digest after `npm run dry-run:push`.

## Driving it with clasp

Preconditions:

- `SKILL.md` steps 1 and 2 pass.
- The inbox has at least one message newer than the stored watermark, or the check covers only the empty-digest shape.

- **Trigger.** Run `npm run dry-run:push 2>&1 | tee "$EV/dry-run.log"`. The result is `{ success: true, message: 'Dry run digest sent; N email(s) could not be summarized' }`.
- **Subject.** Search the mailbox for `subject:"DRY RUN" newer_than:1h`. One new email, subject `🧪 DRY RUN · 📝 Daily Email Summary for <today>` plus the needs-you suffix, sent to the owner.
- **Needs you.** The number in the subject, in the top block heading and in the `Needs you (N)` section heading is the same, and equals the number of entries with a yellow action box. With none, the subject ends ` · nothing needs you` and the top line is green.
- **Entries.** In that email, each entry has the summary line, `Subject:`, `From:`, `Category:` and `Original email: 📱 Phone → · 💻 Desktop →`. `Messages found` minus `Failed` equals `Summarized`, and the entry count equals `Summarized`.
- **Diagnostics.** The `Dry run diagnostics` block shows all seven lines; `Resolved model` matches the `OpenRouter resolved model:` log line.
- **Proved by.** `SKILL.md` step 3 (command result, digest in the inbox). The real (non-prefixed) subject is proved only by the first scheduled run after a deploy (`SKILL.md` step 4).
- **Owned by.** `src/html-format.ts` (`formatSummariesAsHTML`, `formatDiagnosticsAsHTML`), `src/gmail-actions.ts` (`sendSummaryEmail`), `src/openrouter.ts` (summary, category, sort), `src/config.ts` (`EMAIL_SUBJECT`, `EMAIL_DRY_RUN_SUBJECT_PREFIX`, `EMAIL_CATEGORIES`). Tests: `test/html-format.test.ts`, `test/openrouter.test.ts`, and `dryRunDailySummary` in `test/main.test.ts`.

## Gotchas

- The subject date is the UTC date (`toISOString`), not the date in the script time zone. A morning run in a time zone ahead of UTC can show the previous day's date. Match the digest by the `DRY RUN` prefix and the arrival time, not by the date.
- An empty window still sends a digest with no entries.
- `EMAIL_SEND_ENABLED = false` makes the run return success with no digest. A success result without a digest is not a pass.
