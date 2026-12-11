import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { createMockThread, openRouterReply } from './support/gas-mocks';
import { gas, runInFreshSandbox } from './support/load-source';

const RUN_TIME = '2026-05-21T12:00:00.000Z';
const WATERMARK = '2026-05-20T22:00:00.000Z';
const WATERMARK_EPOCH = 1779314400;
const SEARCH_STRING = `in:inbox after:${WATERMARK_EPOCH} -subject:"📝 Daily Email Summary" -from:noreply-apps-scripts-notifications@google.com`;
const ACTION_REPLY = 'category: jobs\nsummary: 💼 Interview confirmation\nactionItem: Reply today';
// A 4xx answer is not retried, so one queued reply fails one email.
const FAILED_REPLY = {
  status: 400,
  body: JSON.stringify({ error: { code: 400, message: 'bad request' } }),
};
const ACTION_LABEL = '🤖 EmailSummary/⚠️ ActionRequired';
const HEARTBEAT_URL = 'https://monitor.example/ping/run-check';
const HEARTBEAT_OK = { status: 200, body: 'OK' };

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

/**
 * One thread with one message whose model reply is the given content.
 */
function seedOneEmail(mocks: GasTestMocks, reply: string): void {
  createMockThread(mocks, {
    id: 'thread-1',
    messages: [{ id: 'message-1', date: new Date('2026-05-20T15:00:00.000Z'), subject: 'Lunch' }],
  });
  mocks.urlFetchResponses.push(openRouterReply(reply));
}

/**
 * URLs of the heartbeat requests, in send order.
 */
function heartbeatUrls(mocks: GasTestMocks = globalThis.gasTestMocks): string[] {
  return mocks.urlFetchCalls
    .filter((call) => call.url.startsWith(HEARTBEAT_URL))
    .map((call) => call.url);
}

describe('summarizeAndSendDailyEmail', () => {
  test('sends, labels, archives, then saves the run start as the watermark', () => {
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

  test('with archive, label and watermark off, only sends the digest', () => {
    let sandboxMocks: GasTestMocks | undefined;

    const result = runInFreshSandbox(
      (mocks) => {
        mocks.scriptProperties.OPENROUTER_API_KEY = 'test-api-key';
        seedOneEmail(mocks, ACTION_REPLY);
        sandboxMocks = mocks;
      },
      (api) => api.summarizeAndSendDailyEmail(),
      { EMAIL_ARCHIVE_ENABLED: false, EMAIL_LABEL_ENABLED: false, EMAIL_WATERMARK_ENABLED: false },
    );

    expect(result).toEqual({ success: true, message: 'Email summary processed successfully' });
    expect(sandboxMocks?.sentEmails).toHaveLength(1);
    expect(sandboxMocks?.archivedThreadIds).toEqual([]);
    expect(sandboxMocks?.labelAssignments).toEqual([]);
    expect(sandboxMocks?.scriptPropertyWrites).toEqual([]);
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

    expect(globalThis.gasTestMocks.gmailSearchQueries).toEqual([SEARCH_STRING]);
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

  test('labels a thread before it archives it, so an archive error leaves the label in place', () => {
    let sandboxMocks: GasTestMocks | undefined;

    runInFreshSandbox(
      (mocks) => {
        seedOneEmail(mocks, ACTION_REPLY);
        sandboxMocks = mocks;
      },
      (api) => {
        const gmail = (api as unknown as { GmailApp: { moveThreadToArchive: () => void } })
          .GmailApp;
        gmail.moveThreadToArchive = () => {
          throw new Error('Gmail service unavailable');
        };

        expect(() => api.summarizeAndSendDailyEmail()).toThrow('Gmail service unavailable');
      },
    );

    expect(sandboxMocks?.labelAssignments).toEqual([
      { threadId: 'thread-1', labelName: ACTION_LABEL },
    ]);
    expect(sandboxMocks?.scriptPropertyWrites).toEqual([]);
  });

  test('keeps a personal email in the inbox when the model writes the category in another case', () => {
    seedOneEmail(
      globalThis.gasTestMocks,
      'Category: Personal\nsummary: 👥 Lunch on Saturday\nactionItem: None',
    );

    gas().summarizeAndSendDailyEmail();

    expect(globalThis.gasTestMocks.archivedThreadIds).toEqual([]);
  });

  test('shows an unknown category in the digest but does not archive or label its thread', () => {
    seedOneEmail(
      globalThis.gasTestMocks,
      'category: personal.\nsummary: 👥 Lunch on Saturday\nactionItem: Reply today',
    );

    const result = gas().summarizeAndSendDailyEmail();

    expect(result.success).toBe(true);
    expect(globalThis.gasTestMocks.sentEmails[0].htmlBody).toContain('👥 Lunch on Saturday');
    expect(globalThis.gasTestMocks.archivedThreadIds).toEqual([]);
    expect(globalThis.gasTestMocks.labelAssignments).toEqual([]);
    expect(globalThis.gasTestMocks.consoleWarnings).toEqual([
      expect.stringContaining('Unknown category, not archived or labelled: threadId[thread-1]'),
    ]);
  });
});

describe('run heartbeat', () => {
  test('pings start, then success, as plain GET requests', () => {
    globalThis.gasTestMocks.scriptProperties.HEARTBEAT_URL = HEARTBEAT_URL;
    globalThis.gasTestMocks.urlFetchResponses.push(HEARTBEAT_OK);
    seedOneEmail(globalThis.gasTestMocks, ACTION_REPLY);
    globalThis.gasTestMocks.urlFetchResponses.push(HEARTBEAT_OK);

    gas().summarizeAndSendDailyEmail();

    const calls = globalThis.gasTestMocks.urlFetchCalls;
    expect(calls.map((call) => call.url)).toEqual([
      `${HEARTBEAT_URL}/start`,
      'https://openrouter.ai/api/v1/chat/completions',
      HEARTBEAT_URL,
    ]);
    // No body and no query string: the run's error text must not leave the mailbox.
    expect(calls[0].options).toEqual({ method: 'get', muteHttpExceptions: true });
    expect(calls[2].options).toEqual({ method: 'get', muteHttpExceptions: true });
  });

  test('does not double the slash when the stored URL ends with one', () => {
    globalThis.gasTestMocks.scriptProperties.HEARTBEAT_URL = `${HEARTBEAT_URL}/`;
    globalThis.gasTestMocks.urlFetchResponses.push(HEARTBEAT_OK);
    seedOneEmail(globalThis.gasTestMocks, ACTION_REPLY);
    globalThis.gasTestMocks.urlFetchResponses.push(HEARTBEAT_OK);

    gas().summarizeAndSendDailyEmail();

    expect(heartbeatUrls()).toEqual([`${HEARTBEAT_URL}/start`, HEARTBEAT_URL]);
  });

  test('pings fail when some emails could not be summarized, and still throws', () => {
    globalThis.gasTestMocks.scriptProperties.HEARTBEAT_URL = HEARTBEAT_URL;
    globalThis.gasTestMocks.urlFetchResponses.push(HEARTBEAT_OK);
    seedTwoThreadsWithMiddleFailure();
    globalThis.gasTestMocks.urlFetchResponses.push(HEARTBEAT_OK);

    expect(() => gas().summarizeAndSendDailyEmail()).toThrow(
      /1 email\(s\) could not be summarized/,
    );

    expect(heartbeatUrls()).toEqual([`${HEARTBEAT_URL}/start`, `${HEARTBEAT_URL}/fail`]);
  });

  test('pings fail when the run throws, and rethrows the original error', () => {
    let sandboxMocks: GasTestMocks | undefined;

    runInFreshSandbox(
      (mocks) => {
        mocks.scriptProperties.OPENROUTER_API_KEY = null;
        mocks.scriptProperties.HEARTBEAT_URL = HEARTBEAT_URL;
        mocks.urlFetchResponses.push(HEARTBEAT_OK, HEARTBEAT_OK);
        sandboxMocks = mocks;
      },
      (api) => {
        expect(() => api.summarizeAndSendDailyEmail()).toThrow(
          'OPENROUTER_API_KEY script property is not set',
        );
      },
    );

    expect(heartbeatUrls(sandboxMocks)).toEqual([
      `${HEARTBEAT_URL}/start`,
      `${HEARTBEAT_URL}/fail`,
    ]);
  });

  test('sends no heartbeat and logs one line when the URL is not set', () => {
    seedOneEmail(globalThis.gasTestMocks, ACTION_REPLY);

    const result = gas().summarizeAndSendDailyEmail();

    expect(result.success).toBe(true);
    expect(globalThis.gasTestMocks.urlFetchCalls.map((call) => call.url)).toEqual([
      'https://openrouter.ai/api/v1/chat/completions',
    ]);
    expect(
      globalThis.gasTestMocks.consoleLogs.filter((line) => line.startsWith('heartbeat')),
    ).toEqual(['heartbeat: off (script property HEARTBEAT_URL is not set)']);
  });

  test('a heartbeat that answers with an error or throws does not change the run', () => {
    globalThis.gasTestMocks.scriptProperties.HEARTBEAT_URL = HEARTBEAT_URL;
    // No emails: the start ping gets HTTP 503, and the success ping finds no queued response and throws.
    globalThis.gasTestMocks.urlFetchResponses.push({ status: 503, body: 'unavailable' });

    const result = gas().summarizeAndSendDailyEmail();

    expect(result).toEqual({ success: true, message: 'Email summary processed successfully' });
    expect(globalThis.gasTestMocks.sentEmails).toHaveLength(1);
    expect(globalThis.gasTestMocks.scriptPropertyWrites).toEqual([
      { key: 'EMAIL_SEARCH_WATERMARK', value: RUN_TIME },
    ]);
    expect(heartbeatUrls()).toEqual([`${HEARTBEAT_URL}/start`, HEARTBEAT_URL]);
    expect(globalThis.gasTestMocks.consoleErrors).toEqual([
      'heartbeat start: HTTP 503',
      expect.stringContaining('heartbeat success: request failed:'),
    ]);
  });
});

describe('dry run heartbeat', () => {
  test('pings start before the work and success after the digest, and still changes nothing else', () => {
    globalThis.gasTestMocks.scriptProperties.HEARTBEAT_URL = HEARTBEAT_URL;
    globalThis.gasTestMocks.urlFetchResponses.push(HEARTBEAT_OK);
    seedOneEmail(globalThis.gasTestMocks, ACTION_REPLY);
    globalThis.gasTestMocks.urlFetchResponses.push(HEARTBEAT_OK);

    const result = gas().dryRunDailySummary();

    expect(result).toEqual({
      success: true,
      message: 'Dry run digest sent; 0 email(s) could not be summarized',
    });
    expect(globalThis.gasTestMocks.urlFetchCalls.map((call) => call.url)).toEqual([
      `${HEARTBEAT_URL}/start`,
      'https://openrouter.ai/api/v1/chat/completions',
      HEARTBEAT_URL,
    ]);
    const { sentEmails, archivedThreadIds, labelAssignments, scriptPropertyWrites } =
      globalThis.gasTestMocks;
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].subject).toMatch(/^🧪 DRY RUN · /);
    expect(archivedThreadIds).toEqual([]);
    expect(labelAssignments).toEqual([]);
    expect(scriptPropertyWrites).toEqual([]);
  });

  test('pings fail when the dry run throws, and rethrows the original error', () => {
    let sandboxMocks: GasTestMocks | undefined;

    runInFreshSandbox(
      (mocks) => {
        mocks.scriptProperties.OPENROUTER_API_KEY = null;
        mocks.scriptProperties.HEARTBEAT_URL = HEARTBEAT_URL;
        mocks.urlFetchResponses.push(HEARTBEAT_OK, HEARTBEAT_OK);
        sandboxMocks = mocks;
      },
      (api) => {
        expect(() => api.dryRunDailySummary()).toThrow(
          'OPENROUTER_API_KEY script property is not set',
        );
      },
    );

    expect(heartbeatUrls(sandboxMocks)).toEqual([
      `${HEARTBEAT_URL}/start`,
      `${HEARTBEAT_URL}/fail`,
    ]);
    expect(sandboxMocks?.sentEmails).toEqual([]);
    expect(sandboxMocks?.scriptPropertyWrites).toEqual([]);
  });

  test('sends no ping and logs one line when the URL is not set', () => {
    seedOneEmail(globalThis.gasTestMocks, ACTION_REPLY);

    gas().dryRunDailySummary();

    expect(globalThis.gasTestMocks.urlFetchCalls.map((call) => call.url)).toEqual([
      'https://openrouter.ai/api/v1/chat/completions',
    ]);
    expect(
      globalThis.gasTestMocks.consoleLogs.filter((line) => line.startsWith('heartbeat')),
    ).toEqual(['heartbeat: off (script property HEARTBEAT_URL is not set)']);
    expect(globalThis.gasTestMocks.sentEmails).toHaveLength(1);
  });
});

const NO_ACTION_REPLY = 'category: newsletter\nsummary: 📰 Weekly roundup\nactionItem: None';

/**
 * One thread per model reply, each with one message; the replies are queued in thread order.
 */
function seedEmails(mocks: GasTestMocks, replies: string[]): void {
  replies.forEach((reply, index) => {
    createMockThread(mocks, {
      id: `thread-${index + 1}`,
      messages: [{ id: `message-${index + 1}`, date: new Date('2026-05-21T01:00:00.000Z') }],
    });
    mocks.urlFetchResponses.push(openRouterReply(reply));
  });
}

/**
 * Subject of the one digest a run sends. The sandbox loads the source under the fake clock,
 * so the date in the subject is the run date.
 */
function sentSubject(replies: string[], run: (api: GasTestGlobals) => void): string {
  let sandboxMocks: GasTestMocks | undefined;
  runInFreshSandbox((mocks) => {
    seedEmails(mocks, replies);
    sandboxMocks = mocks;
  }, run);
  expect(sandboxMocks?.sentEmails).toHaveLength(1);
  return sandboxMocks?.sentEmails[0].subject ?? '';
}

describe('digest subject', () => {
  test.each([
    {
      name: 'no action item',
      replies: [NO_ACTION_REPLY],
      live: '📝 Daily Email Summary for 2026-05-21 · nothing needs you',
      dryRun: '🧪 DRY RUN · 📝 Daily Email Summary for 2026-05-21 · nothing needs you',
    },
    {
      name: 'one action item',
      replies: [ACTION_REPLY, NO_ACTION_REPLY],
      live: '📝 Daily Email Summary for 2026-05-21 · 1 needs you',
      dryRun: '🧪 DRY RUN · 📝 Daily Email Summary for 2026-05-21 · 1 needs you',
    },
    {
      name: 'two action items',
      replies: [ACTION_REPLY, NO_ACTION_REPLY, ACTION_REPLY],
      live: '📝 Daily Email Summary for 2026-05-21 · 2 need you',
      dryRun: '🧪 DRY RUN · 📝 Daily Email Summary for 2026-05-21 · 2 need you',
    },
  ])(
    'ends with the answer for $name, in the live run and the dry run',
    ({ replies, live, dryRun }) => {
      expect(sentSubject(replies, (api) => api.summarizeAndSendDailyEmail())).toBe(live);
      expect(sentSubject(replies, (api) => api.dryRunDailySummary())).toBe(dryRun);
    },
  );

  test('still starts with the text the inbox search excludes', () => {
    let sandboxMocks: GasTestMocks | undefined;
    runInFreshSandbox(
      (mocks) => {
        seedEmails(mocks, [ACTION_REPLY, ACTION_REPLY]);
        sandboxMocks = mocks;
      },
      (api) => {
        api.summarizeAndSendDailyEmail();
      },
    );

    const excludedSubject = /-subject:"([^"]+)"/.exec(sandboxMocks?.gmailSearchQueries[0] ?? '');
    expect(excludedSubject?.[1]).toBe('📝 Daily Email Summary');
    expect(sandboxMocks?.sentEmails[0].subject).toBe(
      '📝 Daily Email Summary for 2026-05-21 · 2 need you',
    );
    expect(sandboxMocks?.sentEmails[0].subject?.startsWith('📝 Daily Email Summary')).toBe(true);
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
    expect(html).toContain(`<div>Search string: ${SEARCH_STRING}</div>`);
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
