# Multi-surface journeys

Two journeys cross the features of this map. The dry-run journey is safe to drive at any time. The scheduled-run journey happens once a day, and you only read it.

## Sub-features

- `journey-dry-run` push the working tree, run the dry run, then read the result, the logs, the digest, the inbox state and the monitor.
- `journey-scheduled-run` read the first scheduled run after a deploy across the Executions page, the logs, the mailbox and the monitor.

## How to get to it (user POV)

- Dry run: the owner or an agent runs `npm run dry-run:push` before a deploy.
- Scheduled run: the trigger runs `summarizeAndSendDailyEmail` each morning between 05:00 and 06:00 in the script time zone.

## Driving it with clasp

Preconditions:

- `SKILL.md` steps 1 and 2 pass, and `$EV` exists.

- **Dry-run journey.** Run `npm run dry-run:push 2>&1 | tee "$EV/dry-run.log"`. Then check in order: the result message ([digest](./digest.md)), the log lines ([search window](./search-window-and-watermark.md), [heartbeat](./heartbeat.md)), the dry-run digest ([digest](./digest.md), [action items](./action-items-and-labels.md), [failed emails](./failed-email-flow.md)), the inbox state ([archive rule](./archive-rule.md): nothing moved), and the monitor ([heartbeat](./heartbeat.md)). Restore Head after it when `SKILL.md` step 5 says so.
- **Scheduled-run journey.** After a deploy, wait for the next scheduled run; do not start it by hand. Then read the **Executions** page (one time-driven `summarizeAndSendDailyEmail`, **Completed**), the logs (`watermark saved:`, `Added label:`, `Moved to Archive:`, `heartbeat success: sent`), the digest, the inbox, and the monitor.
- **Proved by.** `SKILL.md` steps 3 and 4.

## Gotchas

- Between a `dry-run:push` and a deploy, Head and the deployed version hold different code. Name which one each proof ran on.
- A scheduled run that does not appear at all is a trigger problem (`docs/deployment.md`), not a code problem.
