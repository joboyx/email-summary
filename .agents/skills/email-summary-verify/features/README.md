# email-summary verification map

This directory is the maintained source for verifying what the owner of email-summary sees: the daily digest, the inbox cleanup, the search window and the run heartbeat. Read the index, then use the matching feature file with the checks in [../SKILL.md](../SKILL.md).

## Baseline preconditions

- The checks of `SKILL.md` steps 1 and 2 pass: `npm test` is green, and the sign-in check and the capabilities report are done.
- The evidence directory `$EV` exists outside the repository (`SKILL.md` step 3).
- No other person or agent pushes to Apps Script Head during your run.

## Driving conventions

- The harness is clasp through the npm scripts: `npm run dry-run:push` (push the working tree to Head, then run the dry run), `npm run dry-run` (run Head again) and `npm run start:readonly` (read-only build of the working tree to Head, then run `summarizeAndSendDailyEmail`).
- Drive `summarizeAndSendDailyEmail` by hand only through `npm run start:readonly`. Never with `npm start` or `npm run start:push`: they archive, label and move the watermark.
- Read results from the owner's surfaces: the digest in Gmail, the inbox state, the run logs, and the monitoring service.
- Do not change the mailbox: no archive, label or delete.

## Proof and skip reporting

- Record the commit and worktree status, the command result, the log lines, and the digest content for the feature under test.
- A dry run proves the digest, the search window and the heartbeat. A read-only live run also proves the live entry point and its real digest. Neither can prove archive, label, the watermark move or the scheduled trigger: report those as "unit tests only" until the first scheduled run after a deploy, then as checked or failed.
- Report a check you could not run as `not checked` with the missing capability. Do not report it as passed through another path.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph that describes the behavior the owner sees. It then has four H2 sections in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with clasp` (with `Preconditions:`, the checks that prove it, and the code and tests that own it), and `Gotchas`.

## Features

- [Digest content and subject](./digest.md): the daily digest, its subject, entries, categories and the dry-run diagnostics.
- [Action items and labels](./action-items-and-labels.md): the yellow action box and the `🤖 EmailSummary/⚠️ ActionRequired` label.
- [Archive rule](./archive-rule.md): which threads leave the inbox after the digest.
- [Failed-email flow](./failed-email-flow.md): an email the model could not summarize.
- [Search window and watermark](./search-window-and-watermark.md): which mail a run covers.
- [Run heartbeat](./heartbeat.md): the pings to an outside monitoring service.
- [Multi-surface journeys](./multi-surface-journeys.md): the dry-run journey and the scheduled-run journey. A full sweep ends here.
