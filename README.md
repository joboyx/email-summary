<h1 align="center">Email Summary</h1>

<p align="center"><strong>Yesterday's inbox, in one email.</strong></p>

<p align="center">A Google Apps Script that summarizes your Gmail inbox with an LLM (GPT Luna through OpenRouter), emails you a daily digest with categories and action items, then archives and labels the threads.</p>

<p align="center">
  <a href="https://developers.google.com/apps-script"><img src="https://img.shields.io/badge/Google%20Apps%20Script-V8-4285f4.svg?logo=google&logoColor=white" alt="Google Apps Script, V8 runtime"></a>
  <a href="tsconfig.json"><img src="https://img.shields.io/badge/TypeScript-100%25%20typed-3178c6.svg?logo=typescript&logoColor=white" alt="TypeScript, 100% type coverage"></a>
  <a href="#how-it-works"><img src="https://img.shields.io/badge/works%20with-Gmail%20%C2%B7%20OpenRouter-6f42c1.svg" alt="Works with Gmail and OpenRouter"></a>
</p>

<p align="center">
  <a href="#install"><img src="https://img.shields.io/badge/runs-daily%20trigger-2ea44f.svg" alt="Runs on a daily time-driven trigger"></a>
  <a href="#does-it-send-my-emails-to-a-third-party"><img src="https://img.shields.io/badge/digest%20sent%20to-you%20only-2ea44f.svg" alt="Digest sent to you only"></a>
  <a href="#does-it-send-my-emails-to-a-third-party"><img src="https://img.shields.io/badge/email%20text%20sent%20to-OpenRouter-e3b341.svg" alt="Email text sent to OpenRouter"></a>
</p>

<p align="center">
  <a href="#install"><strong>Install</strong></a> ·
  <a href="#features">Features</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#configuration">Configuration</a> ·
  <a href="#faq">FAQ</a>
</p>

![A daily digest email titled "Daily Email Summary" with made-up emails. The subject line above it ends with "2 need you". The mail starts with a yellow block "2 need you" that lists two actions, "Reply to Sam to confirm Saturday lunch" and "Send the router model number before Friday", each with its sender and two links, "Phone" and "Desktop". One line under it reads "8 emails handled" with a count per category. A section "Needs you (2)" follows with the two emails and their yellow action boxes: a personal email "Sam asks if Saturday lunch at 12:30 still works" and a support email "Ticket #5521 needs your router model to continue". A section "Everything else (6)" lists the other six, such as "Order #48213 shipped, arrives Thursday" and "Weekly roundup: 5 tips for faster TypeScript builds". Each entry shows Subject, From, Category and the line "Original email: Phone · Desktop".](docs/images/digest.png)

## Features

- **One digest a day.** A time-driven trigger sends one HTML email to the Google account that runs the script. The subject tells you if anything needs you: `📝 Daily Email Summary for YYYY-MM-DD · 2 need you` (or `· 1 needs you`, `· nothing needs you`). Each entry has a one-line summary, the subject, the sender, the category and two links to the original email: `📱 Phone →` opens it in Gmail on a phone (with archive and reply), `💻 Desktop →` opens it in Gmail on a computer.
- **Needs you first.** The digest starts with the answer: a yellow block with one line per action item (the action, the sender and the two links), or a green `✅ Nothing needs you today` line. Under it, one line counts the emails per category. The entries follow in two sections, `Needs you (N)` and `Everything else (M)`.
- **Nine categories.** marketing, personal, social-media, transactions, jobs, spam, newsletter, support and notifications, each with its emoji. Inside each section the digest is sorted by category, newest first inside a category.
- **Only the action items that matter.** The model flags an action item only when it is essential or time-sensitive. The digest also shows it in a yellow box in the entry, and the thread gets the Gmail label `🤖 EmailSummary/⚠️ ActionRequired`.
- **Inbox cleanup.** After the digest, the script archives every summarized thread except the `personal` category. A thread whose model category is not one of the nine names stays in the inbox, without a label.
- **Switches.** Flags in `src/config.ts` turn sending, archiving and labeling off. They do not stop a live run from moving the search start, so the next real run skips that mail: to test, use the dry run.
- **Retry on rate limits and server errors.** An OpenRouter HTTP 429 or 5xx gets up to 3 attempts, 2 seconds apart. Other 4xx errors are not retried.
- **Loud failures, no lost days.** Any error fails the run, so Apps Script emails you. A failed email does not stop the digest: the digest says how many could not be summarized, those stay in the inbox, then the run fails. The next run searches from the start of the last fully successful run, so it covers the missed period.
- **Optional heartbeat.** Set `HEARTBEAT_URL` and a job-monitoring service alerts you when the daily run fails or never starts. See [Configuration](#configuration).
- **Dry run.** Run `dryRunDailySummary` (`npm run dry-run`) to get a `🧪 DRY RUN` digest with search and model diagnostics; it does not archive, label or move the search start. It sends the same heartbeat pings as the daily run.
- **Tested TypeScript.** `npm test` runs ESLint with zero warnings, a 100% type-coverage check, the Jest tests and the build.

## How it works

1. **Search.** Gmail search `in:inbox after:<start of the last successful run>`, without earlier digests and without the Apps Script failure notices. Before the first successful run, the search starts at 00:00 yesterday.
2. **Summarize.** Each message, without quoted reply text, goes to OpenRouter (`~openai/gpt-luna-latest`, low reasoning effort) in parallel batches of 5. The model returns a category, a summary and an action item.
3. **Send.** The script builds the HTML digest and sends it to you.
4. **Label and archive.** The script labels the threads with an action item, then archives the threads.

The TypeScript source is in `src/`. `npm run build` compiles it to `dist/`, and clasp uploads `dist/` to Apps Script. Module map and design notes: [AGENTS.md](AGENTS.md) and [docs/](docs/system-overview.md).

## Install

1. Clone the repository:

   ```bash
   git clone https://github.com/joboyx/email-summary.git
   cd email-summary
   ```

2. Install dependencies:
   - Use `nvm` to install `node` and `npm` (`.nvmrc` pins Node 22), then install the packages:
     ```bash
     nvm install
     nvm use
     npm install
     ```

3. Set up configuration files:
   - Create a `.clasp.json` file with your project details:

     ```json
     {
       "projectId": "your-google-cloud-project-id",
       "scriptId": "your-apps-script-id",
       "rootDir": "/path/to/email-summary/dist"
     }
     ```

   - Ensure you have a `credentials.json` file for Google API access. This file should be obtained from the Google Cloud Console > Credentials > OAuth 2.0 Client IDs > Desktop App > Download JSON.

4. Authenticate with clasp (two logins required):

   Clasp keeps **global** and **local** credentials separately. Push, pull, and deploy use global auth (`~/.clasprc.json`). `clasp run` / `npm start` use local auth (`./.clasprc.json` from your `credentials.json`).

   ```bash
   npm run setup          # runs setup:global, then setup:local (browser sign-in each)
   npm run auth:status    # confirm global login (prints your Google account)
   npx clasp pull         # optional: confirm push/pull auth works
   ```

   To refresh tokens later:

   ```bash
   npm run setup:global   # push, pull, deploy, logs
   npm run setup:local    # npm start / clasp run only
   ```

   See [docs/clasp-auth.md](docs/clasp-auth.md) for `invalid_grant`, WSL/headless, and `setup:local` exiting with code 1 after credentials are saved.

5. Set the OpenRouter API key in Apps Script:
   - Open your project in the [Apps Script editor](https://script.google.com/home) → **Project Settings** → **Script properties**
   - Add `OPENROUTER_API_KEY` with your OpenRouter API key ([openrouter.ai/keys](https://openrouter.ai/keys))
   - Remove legacy `OPENAI_API_KEY` if present

   **Migration note:** Set `OPENROUTER_API_KEY` before deploying code that reads it; the script fails fast if the property is missing.

6. Build and deploy the script:
   - Compile TypeScript to `dist/` (also runs automatically before push/run/deploy scripts):
     ```bash
     npm run build
     ```
   - Push and deploy the script:
     ```bash
     npm run deploy
     ```

   **Note:** Set `.clasp.json` `rootDir` to `dist/`, not `src/`. Source lives in `src/` as `.ts` files; clasp uploads compiled output from `dist/`.

7. Create a trigger for the script to run daily (**one-time setup**):

   `npm run deploy` updates the fixed deployment in place; the trigger does **not** need to be recreated after each deploy. Set it up once:
   - Go to the Apps Script editor → Triggers → **Add Trigger**
   - Function: `summarizeAndSendDailyEmail`
   - Deployment: Version `@N` matching `meta.activeDeploymentVersion` in `package.json` (see `npm run deployments:list`)
   - Event source: Time-driven → Day timer → 5am to 6am
   - Failure notification: **Notify me immediately**

   Delete any existing Head-bound trigger before creating this one.

## Usage

| Command                  | Effect                                                                                                            |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `npm start`              | Build, then run `summarizeAndSendDailyEmail` once on the pushed Apps Script code                                  |
| `npm run start:push`     | Build, push to Apps Script HEAD, then run `summarizeAndSendDailyEmail` once                                       |
| `npm run start:readonly` | Read-only build (archive, label and watermark off), push to HEAD, then run `summarizeAndSendDailyEmail` once      |
| `npm run dry-run`        | Build, then run `dryRunDailySummary` once on the pushed Apps Script HEAD code                                     |
| `npm run dry-run:push`   | Build, push to Apps Script HEAD, then run `dryRunDailySummary` once; the daily trigger keeps its deployed version |
| `npm test`               | Local verification: lint with zero warnings, type coverage, Jest tests and the build                              |
| `npm run watch`          | Watch the logs in the terminal                                                                                    |
| `npm run watch:open`     | Open the logs in a browser                                                                                        |

`npm start` and `npm run start:push` are real runs: they archive, label and move the search start. To test against your real mailbox without changes, use `npm run start:readonly` (the real daily run; it sends the digest and changes nothing else) or the dry run. To verify a change end to end, use the [email-summary-verify](.agents/skills/email-summary-verify/SKILL.md) skill.

## Configuration

Settings at the top of `src/config.ts`:

| Constant                               | Default                   | Effect                                                 |
| -------------------------------------- | ------------------------- | ------------------------------------------------------ |
| `EMAIL_SEND_ENABLED`                   | `true`                    | Send the digest email                                  |
| `EMAIL_ARCHIVE_ENABLED`                | `true`                    | Archive the summarized threads                         |
| `EMAIL_LABEL_ENABLED`                  | `true`                    | Label threads that have an action item                 |
| `EMAIL_WATERMARK_ENABLED`              | `true`                    | Save the search start for the next run                 |
| `EMAIL_SEARCH_PREVIOUS_DAYS`           | `1`                       | Days to look back when no successful run is stored yet |
| `EMAIL_SEARCH_RESULT_LIMIT`            | `undefined`               | Maximum number of threads; `undefined` means no limit  |
| `EMAIL_CATEGORIES_SKIPPED_FOR_ARCHIVE` | `['personal']`            | Categories that stay in the inbox                      |
| `EMAIL_MAX_CONTENT_LENGTH`             | `15000`                   | Maximum body characters sent to the model per email    |
| `OPENROUTER_MODEL`                     | `~openai/gpt-luna-latest` | OpenRouter model id or alias                           |
| `OPENROUTER_MAX_TOKENS`                | `4000`                    | `max_completion_tokens` per request                    |
| `OPENROUTER_BATCH_SIZE`                | `5`                       | Requests sent in parallel                              |

The script stores the start of the last fully successful run in the script property `EMAIL_SEARCH_WATERMARK`. Delete it to search from 00:00 yesterday again.

Optional script property `HEARTBEAT_URL`: the base ping URL of a job-monitoring service that uses the common "dead man's switch" convention (healthchecks.io and compatible services). The daily run sends a GET to `<url>/start` when it starts, `<url>` when it succeeds and `<url>/fail` when it fails, with no body or query string. Set the expected schedule in the service, so it also alerts when a run never starts. A failed ping is logged and does not change the run. Without the property, the run sends no ping. The dry run sends the same pings, so the monitoring service counts a dry run as a run.

The time zone (`Asia/Manila`) and the OAuth scopes are in `src/appsscript.json`. More detail: [docs/configuration.md](docs/configuration.md).

## Deployment Process

After making local changes and testing, follow these steps to deploy to production:

### Pre-deployment Checklist

- Run `npm run build` so `dist/` matches `src/`.
- Ensure all debug configuration values in `src/config.ts` are set to their default production values (see [Configuration](#configuration)).

### Deployment Steps

1. **Deploy the script:**

   ```bash
   npm run deploy
   ```

   Runs tests, pushes, redeploys in place, and updates `meta.activeDeploymentVersion` automatically.

2. **Clean up old deployments (optional):**

   ```bash
   npm run deployments:list
   npm run deployments:cleanup
   ```

3. **Commit (optional):**
   Commit `package.json` if you want the updated `activeDeploymentVersion` tracked in git.

### Automated verification and deployment (agent skills)

Before a deploy, use the [email-summary-verify](.agents/skills/email-summary-verify/SKILL.md) skill to prove a change on Google's side with a dry run of your working tree. It does not change the mailbox.

Use the [email-summary-deploy](.agents/skills/email-summary-deploy/SKILL.md) skill in your AI agent (Cursor, Codex, Claude Code, etc.) to run the full flow: config validation, deploy, deployment ID update, cleanup, and optional commit. If you prefer to execute each step manually, follow the procedures in Deployment Steps above.

## FAQ

### How do I get a daily AI summary of my Gmail inbox?

Follow [Install](#install): deploy the script with clasp, add your OpenRouter API key as a script property, and add a daily time-driven trigger. Each morning you get one digest email with a summary, a category and any action item for each email.

### Which AI model does it use, and can I change it?

It uses the latest GPT Luna (OpenRouter alias `~openai/gpt-luna-latest`) through the OpenRouter chat completions API. The log shows the model id that the alias resolved to. To use another model, set `OPENROUTER_MODEL` in `src/config.ts` to another OpenRouter model id and deploy again.

### Does it send my emails to a third party?

Yes. The subject, the sender and the plain-text body of each email go to OpenRouter, which passes them to the model provider. The digest goes only to your own Google account. See [docs/security-and-compliance.md](docs/security-and-compliance.md).

### Will it archive emails I still need to act on?

Yes, unless they are in the `personal` category: archiving does not check the action item. Those threads keep the `🤖 EmailSummary/⚠️ ActionRequired` label, so you find them under that label. To keep more categories in the inbox, add them to `EMAIL_CATEGORIES_SKIPPED_FOR_ARCHIVE`.

## References

- [Clasp authentication (this project)](docs/clasp-auth.md) — global vs local credentials, troubleshooting
- [Troubleshooting](docs/troubleshooting.md) and [operations](docs/operations.md)
- [clasp GitHub repository](https://github.com/google/clasp)
- [clasp run documentation](https://github.com/google/clasp/blob/master/docs/run.md)
