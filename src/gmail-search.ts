/**
 * Gmail search window (watermark), search string construction, and message retrieval/normalization.
 */

/**
 * Get the start of the search window: the start time of the last fully successful run.
 * @returns Window start and whether it came from the stored watermark.
 */
function getSearchWindow(): SearchWindow {
  const stored = PropertiesService.getScriptProperties().getProperty(
    EMAIL_SEARCH_WATERMARK_PROPERTY,
  );

  if (stored) {
    const start = new Date(stored);
    console.log(`watermark: ${start.toISOString()} (last successful run start)`);
    return { start, fromWatermark: true };
  }

  // First run, or a run before the watermark existed: legacy window from 00:00 N days ago (script time zone).
  const start = new Date();
  start.setDate(start.getDate() - EMAIL_SEARCH_PREVIOUS_DAYS);
  start.setHours(0, 0, 0, 0);
  console.log(`watermark: none stored, using first-run window start ${start.toISOString()}`);
  return { start, fromWatermark: false };
}

/**
 * Store a run start time as the search watermark for the next run, when saving is enabled.
 * @param runStart Start time of a fully successful run.
 */
function saveSearchWatermark(runStart: Date): void {
  if (!EMAIL_WATERMARK_ENABLED) {
    console.log(
      `watermark not saved (EMAIL_WATERMARK_ENABLED is false): ${runStart.toISOString()}`,
    );
    return;
  }

  PropertiesService.getScriptProperties().setProperty(
    EMAIL_SEARCH_WATERMARK_PROPERTY,
    runStart.toISOString(),
  );
  console.log(`watermark saved: ${runStart.toISOString()}`);
}

/**
 * Remove quoted reply text from a plain-text body and cap its length for the model.
 * Drops lines that start with `>` and everything from an `On <...> wrote:` reply header onward.
 * @param plainBody Plain-text message body from Gmail.
 * @returns Body text of the new message, at most `EMAIL_MAX_CONTENT_LENGTH` characters.
 */
function prepareEmailBodyForModel(plainBody: string): string {
  const lines = plainBody.split(/\r?\n/);
  const replyHeaderIndex = lines.findIndex((line) => /^On .+ wrote:$/.test(line.trim()));
  const ownLines = replyHeaderIndex === -1 ? lines : lines.slice(0, replyHeaderIndex);

  return ownLines
    .filter((line) => !line.startsWith('>'))
    .join('\n')
    .substring(0, EMAIL_MAX_CONTENT_LENGTH);
}

/**
 * Search the inbox for messages dated at or after the window start and normalize them into pipeline inputs.
 * The search skips earlier digests and the Apps Script failure notices.
 * @param windowStart Earliest message date to include.
 * @returns The Gmail search string used and the email payloads ready for OpenRouter summarization.
 */
function getInboxEmailsSince(windowStart: Date): InboxSearchResult {
  const afterEpochSeconds = Math.floor(windowStart.getTime() / 1000);
  const searchString = `in:inbox after:${afterEpochSeconds} -subject:"${EMAIL_SUBJECT.split(' for')[0]}" -from:${EMAIL_SEARCH_EXCLUDED_SENDER}`;
  console.log('searchString: ', searchString);
  let threads = GmailApp.search(searchString);
  const emails: EmailInput[] = [];

  threads = threads.slice(0, EMAIL_SEARCH_RESULT_LIMIT);

  for (const thread of threads) {
    const messages = thread.getMessages();

    const recentMessages = messages.filter((message) => message.getDate() >= windowStart);

    recentMessages.forEach((message) => {
      const email: EmailInput = {
        threadId: thread.getId(),
        messageId: message.getId(),
        messageDate: message.getDate().toISOString(),
        from: message.getFrom(),
        subject: message.getSubject(),
        content: prepareEmailBodyForModel(message.getPlainBody()),
        link: message.getThread().getPermalink(),
      };
      console.log('email: ', JSON.stringify(email, undefined, 2));
      emails.push(email);
    });
  }

  return { searchString, emails };
}
