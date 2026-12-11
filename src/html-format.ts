/**
 * HTML digest email builder and category legend rendering.
 */

/**
 * Render summarized emails as the HTML body sent in the daily digest.
 * The digest opens with the answer to "does anything need me today?", then lists the
 * summaries with an action item before all others.
 * @param summaries Categorized summaries produced by OpenRouter.
 * @param failedCount Number of emails that could not be summarized; a notice line shows when above 0.
 * @param diagnostics Run diagnostics appended at the bottom (dry run only).
 * @returns Self-contained HTML document fragment for MailApp.
 */
function formatSummariesAsHTML(
  summaries: EmailSummary[],
  failedCount: number,
  diagnostics?: DailySummaryDiagnostics,
): string {
  const needsYou = summaries.filter(hasActionItem);
  const everythingElse = summaries.filter((summary) => !hasActionItem(summary));

  let html = `
    <div style='font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #ddd; border-radius: 8px; overflow: hidden;'>
      <div style='background-color: #f4f4f4; padding: 20px; text-align: center;'>
        <h2 style='margin: 0; color: #333;'>Daily Email Summary</h2>
      </div>
      <div style='padding: 20px;'>`;

  html += formatNeedsYouBlock(needsYou);
  html += `
        <p style='color: #666; font-size: 13px; margin: 8px 0 16px;'>${formatHandledCountsLine(summaries)}</p>`;

  if (failedCount > 0) {
    html += `
        <p style='background: #f8d7da; padding: 8px; border-radius: 4px;'>⚠️ ${failedCount} email(s) could not be summarized — they stay in your inbox</p>`;
  }

  html += formatSummarySection('Needs you', needsYou);
  html += formatSummarySection('Everything else', everythingElse);

  html += `
        <div style='margin-top: 40px; padding-top: 20px; border-top: 1px solid #eee;'>
          <strong>Categories:</strong><br>`;
  EMAIL_CATEGORIES.forEach((category) => {
    html += `<div style='margin: 8px 0;'>${category.emoji} ${category.name} - ${category.description}</div>`;
  });
  html += `
        </div>
        <p style='margin-top: 40px;'>Regards,<br>Your Automation Script</p>`;

  if (diagnostics) {
    html += formatDiagnosticsAsHTML(diagnostics);
  }

  html += `
      </div>
    </div>`;

  return html;
}

/**
 * Write how many summaries need the owner, with the verb in the matching number.
 * @param count Number of summaries with an action item, 1 or more.
 * @returns Text such as `1 needs you` or `2 need you`.
 */
function formatNeedsYouText(count: number): string {
  return `${count} ${count === 1 ? 'needs' : 'need'} you`;
}

/**
 * Build the phone link to a thread: the Gmail mobile web view, behind Google's redirect.
 * The Gmail mobile web view opens the thread with archive, delete and reply, also after the
 * thread was archived (the `Inbox` path still finds it). Desktop Gmail ignores it and shows its
 * start page, so the digest also keeps the thread permalink for desktop.
 * The Gmail iOS app does nothing on a tap of a direct `mail.google.com` link (only a long press
 * opens it), but it opens a `www.google.com/url` link in the browser. The redirect costs one
 * extra tap on Google's "Redirect Notice" page.
 * @param threadId Gmail thread id (hex), as returned by `GmailThread.getId()`.
 * @returns URL such as `https://www.google.com/url?q=https%3A%2F%2Fmail.google.com%2Fmail%2Fmu%2Fmp%2F%23cv%2FInbox%2F<threadId>`.
 */
function formatPhoneThreadLink(threadId: string): string {
  const mobileWebLink = `https://mail.google.com/mail/mu/mp/#cv/Inbox/${threadId}`;
  return `https://www.google.com/url?q=${encodeURIComponent(mobileWebLink)}`;
}

/**
 * Render the two links to the original email: one for a phone and one for desktop.
 * @param summary Summary whose thread the links open.
 * @returns HTML fragment `📱 Phone → · 💻 Desktop →`.
 */
function formatThreadLinks(summary: EmailSummary): string {
  const linkStyle = "style='color: #0066cc; text-decoration: none; white-space: nowrap;'";
  // One nowrap span keeps the pair on one line, so a phone never splits it.
  return `<span style='white-space: nowrap;'><a href="${formatPhoneThreadLink(summary.threadId)}" ${linkStyle}>📱 Phone →</a><span style='color: #666;'> · </span><a href="${summary.link}" ${linkStyle}>💻 Desktop →</a></span>`;
}

/**
 * Render the top block of the digest: the action items on yellow, or a green all-clear line.
 * @param needsYou Summaries with an action item, in digest order.
 * @returns HTML fragment for the top of the digest body.
 */
function formatNeedsYouBlock(needsYou: EmailSummary[]): string {
  if (needsYou.length === 0) {
    return `
        <div style='background: #d4edda; padding: 12px; border-radius: 4px; font-size: 18px; font-weight: bold;'>✅ Nothing needs you today</div>`;
  }

  const lines = needsYou
    .map(
      (summary) => `
          <div style='font-size: 15px; margin-top: 6px;'><strong>${summary.actionItem}</strong><span style='color: #666;'> · ${summary.from} · </span>${formatThreadLinks(summary)}</div>`,
    )
    .join('');

  return `
        <div style='background: #fff3cd; padding: 12px; border-radius: 4px;'>
          <div style='font-size: 18px; font-weight: bold; margin-bottom: 4px;'>⚠️ ${formatNeedsYouText(needsYou.length)}</div>${lines}
        </div>`;
}

/**
 * Write the counts line: the number of emails in the digest, then each category with its count.
 * Categories are ordered by count, highest first; equal counts follow the `EMAIL_CATEGORIES`
 * order, and a category name that is not in `EMAIL_CATEGORIES` comes after the known ones.
 * @param summaries Summaries shown in the digest.
 * @returns Text such as `8 emails handled: 4 notifications · 3 transactions · 1 marketing`.
 */
function formatHandledCountsLine(summaries: EmailSummary[]): string {
  const total = `${summaries.length} ${summaries.length === 1 ? 'email' : 'emails'} handled`;
  if (summaries.length === 0) {
    return total;
  }

  const counts = new Map<string, number>();
  summaries.forEach((summary) => {
    counts.set(summary.category, (counts.get(summary.category) ?? 0) + 1);
  });
  const categoryRank = (category: string): number => {
    const index = EMAIL_CATEGORIES.findIndex((known) => known.name === category);
    return index === -1 ? EMAIL_CATEGORIES.length : index;
  };
  // The sort is stable, so unknown categories keep their first-seen order.
  const parts = [...counts.entries()]
    .sort(
      ([nameA, countA], [nameB, countB]) =>
        countB - countA || categoryRank(nameA) - categoryRank(nameB),
    )
    .map(([category, count]) => `${count} ${category}`);

  return `${total}: ${parts.join(' · ')}`;
}

/**
 * Render one digest section: a small heading with the item count, then one row per summary.
 * @param heading Section heading text, without the count.
 * @param summaries Summaries of the section, in digest order.
 * @returns HTML fragment, or an empty string when the section has no summaries.
 */
function formatSummarySection(heading: string, summaries: EmailSummary[]): string {
  if (summaries.length === 0) {
    return '';
  }

  return `
        <div style='font-size: 14px; font-weight: bold; color: #333; margin-top: 24px; padding-bottom: 4px; border-bottom: 2px solid #ddd;'>${heading} (${summaries.length})</div>
        <table style='width: 100%; border-collapse: collapse;'>
          <tbody>${summaries.map(formatSummaryRow).join('')}
          </tbody>
        </table>`;
}

/**
 * Render one summary as a table row: summary, subject, sender, category, action item box and
 * the phone and desktop links to the original email.
 * @param summary Summary to render.
 * @returns HTML `<tr>` fragment.
 */
function formatSummaryRow(summary: EmailSummary): string {
  let html = `
            <tr style='border-bottom: 1px solid #eee;'>
              <td style='padding: 15px 0;'>
                <div style='font-size: 16px; font-weight: bold; margin-bottom: 8px;'>${summary.summary}</div>
                <div style='color: #666; font-size: 15px; margin-bottom: 4px;'><strong>Subject:</strong> ${summary.subject}</div>
                <div style='color: #666; font-size: 15px;'><strong>From:</strong> ${summary.from} | <strong>Category:</strong> ${summary.category}</div>`;

  if (hasActionItem(summary)) {
    html += `<div style='background: #fff3cd; padding: 8px; border-radius: 4px; margin-top: 8px;'>
                <span style='font-size: 18px;'>⚠️</span> ${summary.actionItem}
              </div>`;
  }

  html += `<div style='font-size: 13px; margin-top: 8px;'>
                <span style='color: #666;'>Original email: </span>${formatThreadLinks(summary)}
              </div>
              </td>
            </tr>`;

  return html;
}

/**
 * Render the dry-run diagnostics block.
 * @param diagnostics Search and model facts of the run.
 * @returns HTML fragment with one line per diagnostic value.
 */
function formatDiagnosticsAsHTML(diagnostics: DailySummaryDiagnostics): string {
  const { searchWindow } = diagnostics;
  const watermarkSource = searchWindow.fromWatermark
    ? 'stored watermark'
    : 'no watermark stored, first-run window';
  const rows: [string, string][] = [
    ['Search string', diagnostics.searchString],
    [
      'Watermark used',
      `${searchWindow.start.toISOString()} (epoch ${Math.floor(searchWindow.start.getTime() / 1000)}, ${watermarkSource})`,
    ],
    ['Messages found', String(diagnostics.messagesFound)],
    ['Summarized', String(diagnostics.summarized)],
    ['Failed', String(diagnostics.failed)],
    ['Total model time ms', String(diagnostics.modelTimeMs)],
    ['Resolved model', diagnostics.resolvedModel ?? 'unknown (no response named a model)'],
  ];

  return `
        <div style='margin-top: 40px; padding: 12px; border: 1px dashed #999; font-family: monospace; font-size: 13px;'>
          <strong>Dry run diagnostics</strong>${rows
            .map(([label, value]) => `<div>${label}: ${value}</div>`)
            .join('')}
        </div>`;
}
