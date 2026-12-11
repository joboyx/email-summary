/**
 * Orchestration entry points for the daily email summary pipeline.
 */

/**
 * Search, summarize, and send the digest. A live run also archives and labels;
 * a dry run sends the digest with a prefixed subject and a diagnostics block, and changes nothing else.
 * Emails in a thread that has a failed email, or an email with an unknown category, are not archived
 * or labelled, so that thread stays in the inbox. Threads are labelled before they are archived.
 * @param dryRun True to skip archive and label and to mark the digest as a dry run.
 * @returns Run start time and the number of emails that could not be summarized.
 */
function runDailySummary(dryRun: boolean): DailySummaryRun {
  const runStart = new Date();
  const searchWindow = getSearchWindow();
  const { searchString, emails } = getInboxEmailsSince(searchWindow.start);
  const { summaries, failed, modelTimeMs, resolvedModel } = summarizeEmails(emails);
  const subject = formatDigestSubject(summaries);

  if (dryRun) {
    const diagnostics: DailySummaryDiagnostics = {
      searchString,
      searchWindow,
      messagesFound: emails.length,
      summarized: summaries.length,
      failed: failed.length,
      modelTimeMs,
      resolvedModel,
    };
    sendSummaryEmail(
      formatSummariesAsHTML(summaries, failed.length, diagnostics),
      `${EMAIL_DRY_RUN_SUBJECT_PREFIX}${subject}`,
    );
    return { runStart, failed };
  }

  sendSummaryEmail(formatSummariesAsHTML(summaries, failed.length), subject);
  const unknownCategory = summaries.filter((summary) => !isKnownCategory(summary.category));
  unknownCategory.forEach((summary) => {
    console.warn(`Unknown category, not archived or labelled: ${explainEmail(summary)}`);
  });
  const keptThreadIds = new Set([...failed, ...unknownCategory].map((email) => email.threadId));
  const processedSummaries = summaries.filter((summary) => !keptThreadIds.has(summary.threadId));
  // Label first: a Gmail error between the two steps then cannot leave an archived thread without its label.
  addLabels(processedSummaries);
  archiveThreads(processedSummaries);
  return { runStart, failed };
}

/**
 * Daily trigger entry point: send the digest, label and archive threads, then move the search watermark.
 * Any error is logged and rethrown so Apps Script marks the run failed and emails the owner.
 * When some emails could not be summarized, the digest is still sent, then the run fails and the watermark stays.
 * When the `HEARTBEAT_URL` script property is set, the run pings start, then success or fail.
 * @returns Success result for clasp runs.
 */
function summarizeAndSendDailyEmail(): DailySummaryResult {
  return runWithHeartbeat('summarizeAndSendDailyEmail', () => {
    const { runStart, failed } = runDailySummary(false);

    if (failed.length > 0) {
      // Name each failed email: one that fails on every run keeps the watermark from moving until it is archived.
      const failedList = failed.map((email) => `- ${email.subject} (${email.link})`).join('\n');
      throw new Error(
        `${failed.length} email(s) could not be summarized; the digest was sent without them and the search watermark was not moved:\n${failedList}`,
      );
    }

    saveSearchWatermark(runStart);
    return { success: true, message: 'Email summary processed successfully' };
  });
}

/**
 * Manual test entry point: run search and summarize like the daily run, then send the digest
 * only to the owner with a `🧪 DRY RUN` subject and diagnostics. No archive, label, or watermark change.
 * When the `HEARTBEAT_URL` script property is set, the dry run pings start, then success or fail,
 * like the daily run; the monitoring service counts it as a run.
 * @returns Success result with the number of emails that could not be summarized.
 */
function dryRunDailySummary(): DailySummaryResult {
  return runWithHeartbeat('dryRunDailySummary', () => {
    const { failed } = runDailySummary(true);
    return {
      success: true,
      message: `Dry run digest sent; ${failed.length} email(s) could not be summarized`,
    };
  });
}
