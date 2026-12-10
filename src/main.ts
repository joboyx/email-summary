/**
 * Orchestration entry points for the daily email summary pipeline.
 */

/**
 * Search, summarize, and send the digest. A live run also archives and labels;
 * a dry run sends the digest with a prefixed subject and a diagnostics block, and changes nothing else.
 * Emails in a thread that has a failed email are not archived or labelled, so that thread stays in the inbox.
 * @param dryRun True to skip archive and label and to mark the digest as a dry run.
 * @returns Run start time and the number of emails that could not be summarized.
 */
function runDailySummary(dryRun: boolean): DailySummaryRun {
  const runStart = new Date();
  const searchWindow = getSearchWindow();
  const { searchString, emails } = getInboxEmailsSince(searchWindow.start);
  const { summaries, failed, modelTimeMs, resolvedModel } = summarizeEmails(emails);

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
      `${EMAIL_DRY_RUN_SUBJECT_PREFIX}${EMAIL_SUBJECT}`,
    );
    return { runStart, failed };
  }

  sendSummaryEmail(formatSummariesAsHTML(summaries, failed.length));
  const failedThreadIds = new Set(failed.map((email) => email.threadId));
  const processedSummaries = summaries.filter((summary) => !failedThreadIds.has(summary.threadId));
  archiveThreads(processedSummaries);
  addLabels(processedSummaries);
  return { runStart, failed };
}

/**
 * Daily trigger entry point: send the digest, archive and label threads, then move the search watermark.
 * Any error is logged and rethrown so Apps Script marks the run failed and emails the owner.
 * When some emails could not be summarized, the digest is still sent, then the run fails and the watermark stays.
 * @returns Success result for clasp runs.
 */
function summarizeAndSendDailyEmail(): DailySummaryResult {
  try {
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
  } catch (error) {
    console.error('Error in summarizeAndSendDailyEmail:', error);
    throw error;
  }
}

/**
 * Manual test entry point: run search and summarize like the daily run, then send the digest
 * only to the owner with a `🧪 DRY RUN` subject and diagnostics. No archive, label, or watermark change.
 * @returns Success result with the number of emails that could not be summarized.
 */
function dryRunDailySummary(): DailySummaryResult {
  const { failed } = runDailySummary(true);
  return {
    success: true,
    message: `Dry run digest sent; ${failed.length} email(s) could not be summarized`,
  };
}
