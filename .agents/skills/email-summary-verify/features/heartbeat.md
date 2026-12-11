# Run heartbeat

When the optional Script Property `HEARTBEAT_URL` is set, each run sends GET pings to an outside job-monitoring service: `<url>/start` before the work, `<url>` after success, `<url>/fail` when the run throws. The service alerts the owner when a run fails or never starts. Both the daily run and the dry run send these pings, so the service counts a dry run as a run.

## Sub-features

- `heartbeat-start` sends `<url>/start` before the search.
- `heartbeat-success` sends `<url>` after the run returns.
- `heartbeat-fail` sends `<url>/fail` when the run throws, then rethrows the same error.
- `heartbeat-off` sends nothing and logs `heartbeat: off (script property HEARTBEAT_URL is not set)` when the property is not set.
- `heartbeat-tolerant` logs a failed ping or a non-2xx answer and never changes the run.

## How to get to it (user POV)

- Open the check in the monitoring service and read its ping list.
- Receive the service's alert when a run fails or does not start.

## Driving it with clasp

Preconditions:

- `SKILL.md` steps 1 and 2 pass.
- Access to the monitoring service's own UI or API, when the heartbeat is on.

- **Trigger.** Run `npm run dry-run:push`.
- **Log lines.** the `heartbeat` lines of the run log (`npx clasp logs | grep heartbeat` with a `projectId`, else the Executions page; match by timestamp) show `heartbeat start: sent`, then `heartbeat success: sent`. With the property not set, it shows one `heartbeat: off (...)` line and the rest of this check is `not applicable`.
- **Service.** The monitoring service shows a new `start` ping and a new success ping at the run time.
- **Failure signs.** `heartbeat start: HTTP <status>` or `heartbeat <signal>: request failed:` means the ping did not arrive; the run itself still completes.
- **Proved by.** `SKILL.md` step 3 for the dry run. The daily run's pings: unit tests (step 1) and the first scheduled run after a deploy (step 4).
- **Owned by.** `src/heartbeat.ts` (`getHeartbeatUrl`, `buildHeartbeatUrl`, `sendHeartbeat`, `runWithHeartbeat`), `src/main.ts` (both entry points). Tests: `run heartbeat` and `dry run heartbeat` in `test/main.test.ts`.

## Gotchas

- Never print the ping URL: anyone who has it can send pings.
- A dry run's `fail` ping alerts the owner, and its success ping can hide a missed scheduled run until the next period.
- The pings carry no body or query string, by design: the error text can hold email subjects.
