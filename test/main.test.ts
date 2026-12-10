import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { createMockThread, openRouterReply } from './support/gas-mocks';
import { gas, runInFreshSandbox } from './support/load-source';

const RUN_TIME = '2026-05-21T12:00:00.000Z';
const WATERMARK = '2026-05-20T22:00:00.000Z';
const WATERMARK_EPOCH = 1779314400;
const ACTION_REPLY = 'category: jobs\nsummary: 💼 Interview confirmation\nactionItem: Reply today';
const FAILED_REPLY = {
  status: 500,
  body: JSON.stringify({ error: { code: 500, message: 'upstream down' } }),
};
const ACTION_LABEL = '🤖 EmailSummary/⚠️ ActionRequired';

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(RUN_TIME));
});

afterEach(() => {
  jest.useRealTimers();
});

/**
 * Thread 1 holds two messages, thread 2 one; the queued replies follow that order.
 */
function seedTwoThreadsWithMiddleFailure(): void {
  createMockThread(globalThis.gasTestMocks, {
    id: 'thread-1',
    messages: [
      { id: 'm1', date: new Date('2026-05-21T01:00:00.000Z'), subject: 'Interview' },
      { id: 'm2', date: new Date('2026-05-21T02:00:00.000Z'), subject: 'Follow-up' },
    ],
  });
  createMockThread(globalThis.gasTestMocks, {
    id: 'thread-2',
    messages: [{ id: 'm3', date: new Date('2026-05-21T03:00:00.000Z'), subject: 'Offer' }],
  });
  globalThis.gasTestMocks.urlFetchResponses.push(
    openRouterReply(ACTION_REPLY, 'openai/gpt-luna-2026'),
    FAILED_REPLY,
    openRouterReply(ACTION_REPLY, 'openai/gpt-luna-2026'),
  );
}

describe('summarizeAndSendDailyEmail', () => {
  test('sends, archives, labels, then saves the run start as the watermark', () => {
    createMockThread(globalThis.gasTestMocks, {
      id: 'thread-1',
      messages: [{ id: 'message-1', date: new Date('2026-05-20T15:00:00.000Z') }],
    });
    globalThis.gasTestMocks.urlFetchResponses.push(openRouterReply(ACTION_REPLY));

    const result = gas().summarizeAndSendDailyEmail();

    expect(result).toEqual({ success: true, message: 'Email summary processed successfully' });
    expect(globalThis.gasTestMocks.sentEmails).toHaveLength(1);
    expect(globalThis.gasTestMocks.archivedThreadIds).toEqual(['thread-1']);
    expect(globalThis.gasTestMocks.labelAssignments).toEqual([
      { threadId: 'thread-1', labelName: ACTION_LABEL },
    ]);
    expect(globalThis.gasTestMocks.scriptPropertyWrites).toEqual([
      { key: 'EMAIL_SEARCH_WATERMARK', value: RUN_TIME },
    ]);
  });

  test('searches from the stored watermark', () => {
    globalThis.gasTestMocks.scriptProperties.EMAIL_SEARCH_WATERMARK = WATERMARK;
    createMockThread(globalThis.gasTestMocks, {
      id: 'thread-1',
      messages: [
        { id: 'already-covered', date: new Date('2026-05-20T21:00:00.000Z') },
        { id: 'new', date: new Date('2026-05-21T01:00:00.000Z') },
      ],
    });
    globalThis.gasTestMocks.urlFetchResponses.push(openRouterReply(ACTION_REPLY));

    gas().summarizeAndSendDailyEmail();

    expect(globalThis.gasTestMocks.gmailSearchQueries).toEqual([
      `in:inbox after:${WATERMARK_EPOCH} -subject:"📝 Daily Email Summary"`,
    ]);
    expect(globalThis.gasTestMocks.urlFetchCalls).toHaveLength(1);
    expect(globalThis.gasTestMocks.scriptPropertyWrites).toEqual([
      { key: 'EMAIL_SEARCH_WATERMARK', value: RUN_TIME },
    ]);
  });

  test('sends the digest, keeps failed threads in the inbox, then throws without moving the watermark', () => {
    globalThis.gasTestMocks.scriptProperties.EMAIL_SEARCH_WATERMARK = WATERMARK;
    seedTwoThreadsWithMiddleFailure();

    expect(() => gas().summarizeAndSendDailyEmail()).toThrow(
      /1 email\(s\) could not be summarized[\s\S]*- Follow-up \(/,
    );

    expect(globalThis.gasTestMocks.sentEmails).toHaveLength(1);
    expect(globalThis.gasTestMocks.sentEmails[0].htmlBody).toContain(
      '1 email(s) could not be summarized — they stay in your inbox',
    );
    expect(globalThis.gasTestMocks.archivedThreadIds).toEqual(['thread-2']);
    expect(globalThis.gasTestMocks.labelAssignments).toEqual([
      { threadId: 'thread-2', labelName: ACTION_LABEL },
    ]);
    expect(globalThis.gasTestMocks.scriptPropertyWrites).toEqual([]);
    expect(globalThis.gasTestMocks.consoleErrors).toContainEqual(
      expect.stringContaining('Error in summarizeAndSendDailyEmail:'),
    );
  });

  test('rethrows a pipeline error without sending or moving the watermark', () => {
    let sandboxMocks: GasTestMocks | undefined;

    runInFreshSandbox(
      (mocks) => {
        mocks.scriptProperties.OPENROUTER_API_KEY = null;
        sandboxMocks = mocks;
      },
      (api) => {
        expect(() => api.summarizeAndSendDailyEmail()).toThrow(
          'OPENROUTER_API_KEY script property is not set',
        );
      },
    );

    expect(sandboxMocks?.sentEmails).toEqual([]);
    expect(sandboxMocks?.scriptPropertyWrites).toEqual([]);
    expect(sandboxMocks?.consoleErrors).toContainEqual(
      expect.stringContaining('Error in summarizeAndSendDailyEmail:'),
    );
  });
});

describe('dryRunDailySummary', () => {
  test('sends one prefixed digest with diagnostics and changes nothing else', () => {
    globalThis.gasTestMocks.scriptProperties.EMAIL_SEARCH_WATERMARK = WATERMARK;
    seedTwoThreadsWithMiddleFailure();

    gas().dryRunDailySummary();

    const { sentEmails, archivedThreadIds, labelAssignments, scriptPropertyWrites } =
      globalThis.gasTestMocks;
    expect(archivedThreadIds).toEqual([]);
    expect(labelAssignments).toEqual([]);
    expect(scriptPropertyWrites).toEqual([]);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].to).toBe('test@example.com');
    expect(sentEmails[0].subject).toMatch(/^🧪 DRY RUN · 📝 Daily Email Summary for /);

    const html = sentEmails[0].htmlBody ?? '';
    expect(html).toContain('1 email(s) could not be summarized — they stay in your inbox');
    expect(html).toContain(
      `<div>Search string: in:inbox after:${WATERMARK_EPOCH} -subject:"📝 Daily Email Summary"</div>`,
    );
    expect(html).toContain(
      `<div>Watermark used: ${WATERMARK} (epoch ${WATERMARK_EPOCH}, stored watermark)</div>`,
    );
    expect(html).toContain('<div>Messages found: 3</div>');
    expect(html).toContain('<div>Summarized: 2</div>');
    expect(html).toContain('<div>Failed: 1</div>');
    expect(html).toMatch(/<div>Total model time ms: \d+<\/div>/);
    expect(html).toContain('<div>Resolved model: openai/gpt-luna-2026</div>');
  });
});
