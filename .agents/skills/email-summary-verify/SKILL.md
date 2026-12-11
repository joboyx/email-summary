---
name: email-summary-verify
description: >-
  Verify an email-summary change the way the owner gets it: the local gate, the clasp sign-in
  check, a remote dry run of the working tree on Apps Script Head against the real mailbox (no
  archive, label or watermark change), and the first scheduled run after a deploy. Use when
  verifying email-summary behavior, before npm run deploy, or after a deploy.
triggers:
  - 'email-summary-verify'
  - 'verify email-summary'
  - 'verify email summary'
---

# email-summary-verify

Run from the **email-summary** repository root. Read [6. Safety rules](#6-safety-rules) before you run anything remote.

The owner uses this app through Gmail: a digest arrives each morning, threads leave the inbox, action threads get a label, and an optional monitoring service gets a ping. Three facts decide how you verify it:

- **Two code versions live in Apps Script.** The daily trigger runs a numbered deployment version (`meta.activeDeploymentVersion` in `package.json`). `clasp push` changes only **Head**. Code on Head does not run on schedule until `npm run deploy`.
- **`clasp run` runs Head** (dev mode) with the project's real Script Properties and the owner's real mailbox.
- **Two safe remote tests.** The dry run `dryRunDailySummary` searches, summarizes and mails the digest to the owner with the `🧪 DRY RUN · ` subject and a diagnostics block. The read-only live run `npm run start:readonly` runs the real `summarizeAndSendDailyEmail` with archive, label and watermark off and sends the real digest. Neither archives, labels or moves the search watermark; both send the same heartbeat pings as the daily run. Do not wait for the scheduled run to see the live path: run `npm run start:readonly`.

The checks below go in order. The [feature map](features/README.md) says which check proves which behavior.

## 1. Local gate

```bash
nvm use
npm ci
npm test
```

- **Proof:** exit code `0`. The output shows ESLint with no warnings, `type-coverage success` at 100 %, `Tests: N passed, N total` with no failed suite, and `Build complete: dist/`.
- **Failure:** any non-zero exit. Fix the code and run again. Do not go to step 3 with a red gate: the push would put the broken build on Head.

The gate proves the logic with mocked Google services. It does not prove the change works on Google's side.

## 2. Sign-in check

Run these read-only checks. Any failed check stops the run: report which one and why.

```bash
npm run auth:status
test -s .clasprc.json && echo 'local sign-in: present' || echo 'local sign-in: MISSING'
jq '{scriptId: (.scriptId | type), rootDir, projectId: (.projectId | type)}' .clasp.json
git rev-parse --short HEAD && git status --short
```

| Check                       | Pass                                                                                                           |
| --------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Global sign-in (push, logs) | `auth:status` prints a signed-in Google account                                                                |
| Local sign-in (`clasp run`) | `local sign-in: present`                                                                                       |
| Project file                | `scriptId` is `"string"`; `rootDir` resolves to `dist/` of **this** checkout, not of another clone or worktree |
| Logs project (`clasp logs`) | `projectId` is `"string"`; if it is `"null"`, do not run `clasp logs`: read logs on the **Executions** page    |
| Code under test             | Record the commit and the status; the push uploads the working tree, so uncommitted edits count                |

`.clasp.json`, `.clasprc.json` and `credentials.json` are gitignored. A new clone or worktree has none of them: copy them from the checkout where the owner set them up, and do not print their content.

When the local sign-in is missing or stale:

- `credentials.json` present: the owner runs `npm run setup:local` and signs in in the browser (see `docs/clasp-auth.md`). It can exit `1` after `Authorization successful`; then check that `.clasprc.json` exists.
- `credentials.json` missing: it is the owner's Google Cloud **Desktop** OAuth client, and only the owner can supply it. Stop and ask the owner. Never create, guess or borrow an OAuth client.

A stale global sign-in shows as `invalid_grant` on push or logs: the owner runs `npm run setup:global`.

### Capabilities report

Before step 3, write one line per capability, `available` or `missing`:

| Capability                  | Needs                                                                   |
| --------------------------- | ----------------------------------------------------------------------- |
| Push to Head                | Global sign-in, `.clasp.json`                                           |
| Run on Head                 | Local sign-in                                                           |
| Read run logs               | `clasp logs` with a `projectId`, or the Apps Script **Executions** page |
| Read the owner's inbox      | The Gmail UI, or a Gmail read tool that the agent has                   |
| Read the monitoring service | Its own UI or API (only when the run logs show the heartbeat is on)     |

A missing capability that a claim needs is a stop for that claim: report it as **not checked**. Do not replace it with a weaker check (for example, do not call the digest "received" because `clasp run` returned success).

## 3. Remote dry run of the working tree

Run one verification at a time: the project has one Head, and a second push replaces it before your run starts.

Keep evidence **outside the repository** (it holds real mail subjects, and the repository is public):

```bash
set -o pipefail
EV="${TMPDIR:-/tmp}/email-summary-verify/$(date +%Y%m%dT%H%M%S)"
mkdir -p "$EV"
git rev-parse HEAD | tee "$EV/commit.txt"
git status --short | tee "$EV/worktree-status.txt"
npm run dry-run:push 2>&1 | tee "$EV/dry-run.log"
```

`npm run dry-run:push` builds, pushes the working tree to Head (`clasp push --force`), then runs `dryRunDailySummary`. The scheduled trigger keeps running the deployed version. Use `npm run dry-run` only to run again the code that is already on Head.

Check each proof below and record the result in `$EV/result.md`.

1. **Command result.** The output ends with `Running in dev mode.` and `{ success: true, message: 'Dry run digest sent; N email(s) could not be summarized' }`. N greater than `0` is not a run failure, but those emails are a finding: see [failed-email flow](features/failed-email-flow.md).
2. **Run log lines.** Read the logs of this run. When step 2 showed `projectId` as `"string"`, run:

   ```bash
   npx clasp logs 2>&1 | grep -E 'searchString|watermark|OpenRouter resolved model|heartbeat|Failed to summarize|Error in' | tee "$EV/log-lines.txt"
   ```

   When `projectId` is `"null"`, do not run `clasp logs` (it opens an interactive prompt): read the same lines on the Apps Script editor **Executions** page, on the newest execution of `dryRunDailySummary`.

   Match each line by its timestamp to the run you just made: older runs show in the same output. `clasp logs` prints only the newest 50 entries, so on a run with many emails the first lines (`searchString:`, `watermark:`, `heartbeat start`) can be out of view. Then the **Executions** page is the source.

   Expect, for this run: `searchString:` with `in:inbox after:<epoch>`, one `watermark:` line, `OpenRouter resolved model: <id>` (only when at least one email was summarized), and either `heartbeat start: sent` and `heartbeat success: sent`, or `heartbeat: off (...)`. Cloud Logging can lag: run the command again until this run's lines show, for up to about 5 minutes. The full logs hold email content: keep them in `$EV`, and quote only the lines above.

3. **The digest in the owner's inbox.** Search the owner's mailbox (Gmail UI, or a Gmail read tool) for `subject:"DRY RUN" newer_than:1h`. One new digest `🧪 DRY RUN · 📝 Daily Email Summary for <date>` arrived. Its diagnostics block shows `Search string`, `Watermark used`, `Messages found`, `Summarized`, `Failed`, `Total model time ms` and `Resolved model`. Check the behavior you changed in the digest itself (see the feature map).
4. **Nothing else changed.** Do not open threads (opening marks them read). Search `in:inbox` for subjects the digest lists: they are still in the inbox, and no new `🤖 EmailSummary/⚠️ ActionRequired` label was added by this run.
5. **The monitoring service** (only when the logs show `heartbeat start: sent`). Its own UI or API shows a new `start` ping and a new success ping at the run time. Read the ping list, not only the status: the status can stay "up" from older pings.

A failure looks like this:

| Sign                                                          | Meaning and next step                                                                                          |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `Exception: <message>` and a non-zero exit                    | The run threw. The logs show `Error in dryRunDailySummary:` and, with the heartbeat on, `heartbeat fail: sent` |
| `Exception: OPENROUTER_API_KEY script property is not set`    | The project lacks the key. Report to the owner; do not set it yourself                                         |
| "aren't authenticated for the scopes required by this script" | The local sign-in lacks a scope: the owner runs `npm run setup:local`                                          |
| `invalid_grant` during the push                               | The global sign-in is stale: the owner runs `npm run setup:global`                                             |
| Success result, but no digest arrives                         | Not verified. Check `EMAIL_SEND_ENABLED` in `src/config.ts` and the Gmail send quota                           |
| `heartbeat start: HTTP <status>` or `request failed`          | The run is fine; the ping failed. Report it: the monitor will alert on a missing ping                          |

## 4. What the dry run does not prove

The dry run skips these on purpose, so it cannot prove them:

- **Archive** of summarized threads (except `personal` and unknown categories).
- **Label** `🤖 EmailSummary/⚠️ ActionRequired` on threads with an action item.
- **Watermark move**: `EMAIL_SEARCH_WATERMARK` is saved only after a fully successful daily run.
- **The scheduled trigger**: that it fires each morning on the deployed version.

Two sources prove them:

- **Unit tests** (step 1): `test/main.test.ts` (`summarizeAndSendDailyEmail`: label before archive, kept threads, watermark only on full success) and `test/gmail-search.test.ts` (search window and watermark).
- **The first scheduled run after a deploy**, the next morning between 05:00 and 06:00 in the script time zone (`src/appsscript.json`). Read it in this order:
  1. Apps Script editor **Executions** page: one time-driven execution of `summarizeAndSendDailyEmail`, status **Completed**. A **Failed** status also sends the owner an Apps Script failure email. No execution at all means the trigger is missing or bound to the wrong deployment (`docs/deployment.md`).
  2. `npx clasp logs` (only with a `projectId`; otherwise the Executions page; match lines by timestamp, the newest 50 entries only): `watermark saved: <time>`, `Added label:` and `Moved to Archive:` lines, and `heartbeat success: sent` (or `heartbeat: off`).
  3. The mailbox: the digest `📝 Daily Email Summary for <date>` arrived; threads it lists outside `personal` left the inbox; action threads carry the label.
  4. The monitoring service: `start` and success pings at the scheduled time; a `/fail` ping or no ping is a failure.

## 5. After verifying: restore Head

After step 3, Head holds your working tree. The scheduled trigger is not affected, but `npm run dry-run`, `npm start` and the editor's **Run** button now run your code.

- **Leave Head as it is** when you deploy this same tree next: `npm run deploy` pushes it again.
- **Restore Head** when the change will not be deployed soon, the change is abandoned, or you verified a branch other than the default branch. In a clean, up-to-date checkout of the default branch, with the same `.clasp.json`, run:

  ```bash
  npm run build && npx clasp push --force
  ```

  The push output lists the uploaded files. Head then holds the default branch, which can be newer than the deployed version.

`npm run deploy` is a separate, deliberate step. It is not part of verification: follow the [email-summary-deploy](../email-summary-deploy/SKILL.md) skill, and only when the owner wants the change live.

## 6. Safety rules

- **Test the live entry point only read-only.** `npm start` and `npm run start:push` archive and label real threads and move the watermark: a manual run with them takes the mail out of the next morning's digest. `npm run start:readonly` runs the same `summarizeAndSendDailyEmail` with archive, label and watermark off (in `dist/` only): it sends the real digest, changes nothing else, and proves the live path without waiting for the scheduled run.
- **Prove a read-only live run.** Before and after it, list the inbox thread ids and read the `🤖 EmailSummary/⚠️ ActionRequired` label's thread count (Gmail API, read-only): no thread may leave the inbox and the count must stay the same. Then run a dry run: its `Watermark used` must be the same as before the live run.
- **Never print secrets.** Do not print the heartbeat URL or any Script Property value in chat, logs, commits or files. When you compare the `Watermark used` value of two dry runs, report only "same" or "different".
- **Do not change the mailbox.** Do not archive, label or delete the dry-run digest or any thread. The owner removes dry-run digests. The next daily run skips them, because their subject holds `📝 Daily Email Summary`.
- **A dry run counts as a run for the monitor.** With the heartbeat on, a dry run sends `start` and success (or `fail`) pings. A `fail` ping alerts the owner, and a success ping can hide a missed scheduled run until the next period. Tell the owner when you run a dry run while the monitor shows a problem.

## Evidence

Every verification report names: the commit and worktree status (`$EV/commit.txt`, `$EV/worktree-status.txt`), the entry point (`npm run dry-run:push`), the command result, the log lines, what the digest showed for the changed behavior, the inbox state of the checked threads, and the monitor pings, each as `pass`, `fail` or `not checked` with the reason. Cleanup never deletes `$EV`.

## Maintenance

When a change adds or alters a user-visible behavior, update the matching file under [features/](features/README.md) in the same change.
