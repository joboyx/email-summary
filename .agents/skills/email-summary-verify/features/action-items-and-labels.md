# Action items and labels

When the model finds an essential or time-sensitive action in an email, the digest shows it in a yellow box with `⚠️`, and the daily run adds the Gmail label `🤖 EmailSummary/⚠️ ActionRequired` to that thread, so the owner finds it after it is archived.

## Sub-features

- `action-box` shows the action item in the digest entry; an action item `None` (any case) shows no box.
- `action-label` adds `🤖 EmailSummary/⚠️ ActionRequired` to the thread (daily run only).
- `label-create` creates the nested label when it does not exist yet.
- `label-skip` adds no label to a thread with a failed email or an unknown category.

## How to get to it (user POV)

- Read the yellow box in a digest entry.
- Open the `🤖 EmailSummary/⚠️ ActionRequired` label in Gmail.

## Driving it with clasp

Preconditions:

- `SKILL.md` steps 1 and 2 pass.
- The search window holds at least one email that needs an action (for example, a request with a deadline).

- **Action box.** Run `npm run dry-run:push`, then open the dry-run digest. The entry for the action email shows a yellow `⚠️ <action>` box; entries without an action show none.
- **No label from a dry run.** Open the action thread in Gmail. It has no new `🤖 EmailSummary/⚠️ ActionRequired` label from this run.
- **Label on the scheduled run.** After the first scheduled run after a deploy, the run log (`npx clasp logs` with a `projectId`, else the Executions page; match lines by timestamp) shows `Added label: 🤖 EmailSummary/⚠️ ActionRequired to email: ...`, and the thread carries the label in Gmail.
- **Proved by.** Action box: `SKILL.md` step 3. Label: unit tests (step 1) and the first scheduled run after a deploy (step 4).
- **Owned by.** `src/html-format.ts` (action box), `src/gmail-actions.ts` (`addLabels`, `getOrCreateLabel`, label cache), `src/main.ts` (`runDailySummary`: kept threads, label before archive). Tests: `addLabels` and `getOrCreateLabel` in `test/html-format.test.ts`; the label-order and unknown-category tests in `test/main.test.ts`.

## Gotchas

- The model decides what counts as an action. A missing box on a borderline email is a prompt question, not a code failure.
- The label is added before the archive, so an archive error still leaves the label in place.
- Deleting the label in Gmail is safe: the next daily run creates it again.
