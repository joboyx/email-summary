import { describe, expect, test } from '@jest/globals';
import { createMockThread } from './support/gas-mocks';
import { gas } from './support/load-source';

const sampleSummary: EmailSummary = {
  threadId: 'thread-1',
  messageId: 'message-1',
  messageDate: '2026-05-20T10:00:00.000Z',
  from: 'sender@example.com',
  subject: 'Project update',
  content: 'Body',
  link: 'https://mail.example/thread-1',
  summary: '💼 Project update ready',
  category: 'jobs',
  actionItem: 'Review deck',
};

describe('formatSummariesAsHTML', () => {
  test('renders summary rows, action items, and category legend', () => {
    const html = gas().formatSummariesAsHTML([sampleSummary], 0);

    expect(html).toContain('Daily Email Summary');
    expect(html).toContain('💼 Project update ready');
    expect(html).toContain('<strong>Subject:</strong> Project update');
    expect(html).toContain("<span style='font-size: 18px;'>⚠️</span> Review deck");
    expect(visibleText(html)).toContain('Original email: 📱 Phone → · 💻 Desktop →');
    expect(html).toContain(
      'href="https://www.google.com/url?q=https%3A%2F%2Fmail.google.com%2Fmail%2Fmu%2Fmp%2F%23cv%2FInbox%2Fthread-1"',
    );
    expect(html).toContain('href="https://mail.example/thread-1"');
    expect(html).toContain('marketing - Promotional content');
    expect(html).not.toContain('could not be summarized');
    expect(html).not.toContain('Dry run diagnostics');
  });

  test('omits action item block when actionItem is None', () => {
    const html = gas().formatSummariesAsHTML(
      [
        {
          ...sampleSummary,
          actionItem: 'None',
        },
      ],
      0,
    );

    expect(html).not.toContain('background: #fff3cd');
  });

  test('shows the failed-email count under the top block and above the summaries', () => {
    const html = gas().formatSummariesAsHTML([sampleSummary], 2);

    const notice = '2 email(s) could not be summarized — they stay in your inbox';
    expect(html).toContain(notice);
    expect(html.indexOf('1 email handled')).toBeLessThan(html.indexOf(notice));
    expect(html.indexOf(notice)).toBeLessThan(html.indexOf('💼 Project update ready'));
  });
});

/**
 * Summary that differs from `sampleSummary` only in the given fields.
 */
function summaryWith(overrides: Partial<EmailSummary>): EmailSummary {
  return { ...sampleSummary, ...overrides };
}

/**
 * Text a reader of the digest sees: tags removed, whitespace collapsed to one space.
 */
function visibleText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const invoiceSummary = summaryWith({
  threadId: 'thread-2',
  link: 'https://mail.example/thread-2',
  from: 'billing@example.com',
  subject: 'Invoice due',
  summary: '💳 Invoice due Friday',
  category: 'transactions',
  actionItem: 'Pay invoice by Friday',
});
const shippedSummary = summaryWith({
  threadId: 'thread-3',
  link: 'https://mail.example/thread-3',
  from: 'shop@example.com',
  subject: 'Order shipped',
  summary: '💳 Order shipped',
  category: 'transactions',
  actionItem: 'None',
});
const roundupSummary = summaryWith({
  threadId: 'thread-4',
  link: 'https://mail.example/thread-4',
  from: 'news@example.com',
  subject: 'Weekly roundup',
  summary: '📰 Weekly roundup',
  category: 'newsletter',
  actionItem: 'none',
});

describe('digest top block and sections', () => {
  test('lists two action items on yellow, then the counts line, then both sections', () => {
    const html = gas().formatSummariesAsHTML(
      [shippedSummary, sampleSummary, roundupSummary, invoiceSummary],
      0,
    );
    const text = visibleText(html);

    expect(text).toContain(
      'Daily Email Summary ⚠️ 2 need you Review deck · sender@example.com · 📱 Phone → · 💻 Desktop → Pay invoice by Friday · billing@example.com · 📱 Phone → · 💻 Desktop → 4 emails handled: 2 transactions · 1 jobs · 1 newsletter Needs you (2) 💼 Project update ready',
    );
    expect(html).toContain("<div style='background: #fff3cd; padding: 12px; border-radius: 4px;'>");
    expect(html).toContain(
      `<a href="https://www.google.com/url?q=https%3A%2F%2Fmail.google.com%2Fmail%2Fmu%2Fmp%2F%23cv%2FInbox%2Fthread-2" style='color: #0066cc; text-decoration: none; white-space: nowrap;'>📱 Phone →</a>`,
    );
    expect(html).toContain(
      `<a href="https://mail.example/thread-2" style='color: #0066cc; text-decoration: none; white-space: nowrap;'>💻 Desktop →</a>`,
    );
    expect(text).not.toContain('Nothing needs you today');
    expect(text).not.toContain('Hello,');
    expect(text).not.toContain("Here is your summary of yesterday's emails:");

    const order = [
      'Needs you (2)',
      '💼 Project update ready',
      '💳 Invoice due Friday',
      'Everything else (2)',
      '💳 Order shipped',
      '📰 Weekly roundup',
      'Categories:',
    ].map((part) => text.indexOf(part));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order).not.toContain(-1);
  });

  test('uses the singular for one action item and one email, and shows no empty section', () => {
    const text = visibleText(gas().formatSummariesAsHTML([sampleSummary], 0));

    expect(text).toContain(
      '⚠️ 1 needs you Review deck · sender@example.com · 📱 Phone → · 💻 Desktop → 1 email handled: 1 jobs Needs you (1) 💼 Project update ready',
    );
    expect(text).not.toContain('Everything else (');
  });

  test('shows the green all-clear line and only the everything-else section when no action item exists', () => {
    const html = gas().formatSummariesAsHTML([shippedSummary, roundupSummary], 0);
    const text = visibleText(html);

    expect(text).toContain(
      'Daily Email Summary ✅ Nothing needs you today 2 emails handled: 1 transactions · 1 newsletter Everything else (2) 💳 Order shipped',
    );
    expect(html).toContain('background: #d4edda');
    expect(html).not.toContain('background: #fff3cd');
    expect(text).not.toContain('Needs you (');
  });

  test('shows the all-clear line, zero emails handled and no sections for zero summaries', () => {
    const html = gas().formatSummariesAsHTML([], 0);
    const text = visibleText(html);

    expect(text).toContain(
      'Daily Email Summary ✅ Nothing needs you today 0 emails handled Categories:',
    );
    expect(html).not.toContain('<table');
  });

  test('orders the counts line by count, then by category order, with unknown categories last', () => {
    const categories = [
      'personal.',
      'marketing',
      'notifications',
      'transactions',
      'notifications',
      'transactions',
      'notifications',
      'other',
      'notifications',
      'transactions',
    ];
    const summaries = categories.map((category, index) =>
      summaryWith({ threadId: `thread-${index}`, category, actionItem: 'None' }),
    );

    const text = visibleText(gas().formatSummariesAsHTML(summaries, 0));

    expect(text).toContain(
      '10 emails handled: 4 notifications · 3 transactions · 1 marketing · 1 personal. · 1 other',
    );
  });
});

describe('explainEmail', () => {
  test('includes thread, message, and category details', () => {
    expect(gas().explainEmail(sampleSummary)).toBe(
      'threadId[thread-1] messageId[message-1] link[https://mail.example/thread-1] subject[Project update] category[jobs] actionItem[Review deck]',
    );
  });
});

describe('sendSummaryEmail', () => {
  test('sends HTML mail when enabled', () => {
    gas().sendSummaryEmail('<p>summary</p>', '📝 Daily Email Summary for 2026-05-21 · 1 needs you');

    expect(globalThis.gasTestMocks.sentEmails).toEqual([
      {
        to: 'test@example.com',
        subject: '📝 Daily Email Summary for 2026-05-21 · 1 needs you',
        htmlBody: '<p>summary</p>',
      },
    ]);
  });
});

describe('archiveThreads', () => {
  test('archives non-personal categories when enabled', () => {
    createMockThread(globalThis.gasTestMocks, {
      id: 'thread-1',
      messages: [{ id: 'm1', date: new Date() }],
    });
    createMockThread(globalThis.gasTestMocks, {
      id: 'thread-2',
      messages: [{ id: 'm2', date: new Date() }],
    });

    gas().archiveThreads([
      sampleSummary,
      { ...sampleSummary, threadId: 'thread-2', category: 'personal' },
    ]);

    expect(globalThis.gasTestMocks.archivedThreadIds).toEqual(['thread-1']);
  });
});

describe('addLabels', () => {
  test('adds action-required label for actionable summaries', () => {
    createMockThread(globalThis.gasTestMocks, {
      id: 'thread-1',
      messages: [{ id: 'm1', date: new Date() }],
    });

    gas().addLabels([sampleSummary]);

    expect(globalThis.gasTestMocks.labelAssignments).toEqual([
      { threadId: 'thread-1', labelName: '🤖 EmailSummary/⚠️ ActionRequired' },
    ]);
  });

  test('skips labeling when action item is None', () => {
    createMockThread(globalThis.gasTestMocks, {
      id: 'thread-1',
      messages: [{ id: 'm1', date: new Date() }],
    });

    gas().addLabels([{ ...sampleSummary, actionItem: 'none' }]);

    expect(globalThis.gasTestMocks.labelAssignments).toHaveLength(0);
  });
});

describe('getOrCreateLabel', () => {
  test('creates nested labels and caches them', () => {
    const label = gas().getOrCreateLabel('🤖 EmailSummary/⚠️ ActionRequired');

    expect(label.getName()).toBe('🤖 EmailSummary/⚠️ ActionRequired');
    expect([...globalThis.gasTestMocks.gmailLabels.keys()]).toEqual([
      '🤖 EmailSummary',
      '🤖 EmailSummary/⚠️ ActionRequired',
    ]);

    const cached = gas().getOrCreateLabel('🤖 EmailSummary/⚠️ ActionRequired');
    expect(cached).toBe(label);
    expect(
      globalThis.gasTestMocks.consoleLogs.some((line) => line.includes('Label found in cache')),
    ).toBe(true);
  });
});
