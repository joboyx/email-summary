import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { createMockThread } from './support/gas-mocks';
import { gas } from './support/load-source';

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-05-21T12:00:00.000Z'));
});

afterEach(() => {
  jest.useRealTimers();
});

describe('getSearchWindow', () => {
  test('starts at the stored watermark', () => {
    globalThis.gasTestMocks.scriptProperties.EMAIL_SEARCH_WATERMARK = '2026-05-20T22:00:00.000Z';

    const searchWindow = gas().getSearchWindow();

    expect(searchWindow.start.toISOString()).toBe('2026-05-20T22:00:00.000Z');
    expect(searchWindow.fromWatermark).toBe(true);
    expect(globalThis.gasTestMocks.consoleLogs).toContain(
      'watermark: 2026-05-20T22:00:00.000Z (last successful run start)',
    );
  });

  test('falls back to yesterday 00:00 local time when no watermark is stored', () => {
    const searchWindow = gas().getSearchWindow();

    expect(searchWindow.start.getTime()).toBe(new Date(2026, 4, 20, 0, 0, 0, 0).getTime());
    expect(searchWindow.fromWatermark).toBe(false);
  });
});

describe('saveSearchWatermark', () => {
  test('stores the run start as an ISO string', () => {
    gas().saveSearchWatermark(new Date('2026-05-21T05:58:00.000Z'));

    expect(globalThis.gasTestMocks.scriptPropertyWrites).toEqual([
      { key: 'EMAIL_SEARCH_WATERMARK', value: '2026-05-21T05:58:00.000Z' },
    ]);
  });
});

describe('prepareEmailBodyForModel', () => {
  test('drops quoted lines and everything from the reply header onward', () => {
    const body = [
      'Sounds good, see you Friday.',
      '> earlier inline quote',
      'Thanks!',
      '',
      'On Mon, May 18, 2026 at 9:00 AM Sam <sam@example.com> wrote:',
      'Original message text',
      '> Can we meet Friday?',
    ].join('\r\n');

    expect(gas().prepareEmailBodyForModel(body)).toBe('Sounds good, see you Friday.\nThanks!\n');
  });

  test('keeps a body without quotes unchanged', () => {
    expect(gas().prepareEmailBodyForModel('Line one\nLine two')).toBe('Line one\nLine two');
  });

  test('caps the body at 15000 characters', () => {
    expect(gas().prepareEmailBodyForModel('x'.repeat(20000))).toHaveLength(15000);
  });
});

describe('getInboxEmailsSince', () => {
  test('searches the inbox after the window start in epoch seconds, without earlier digests or Apps Script failure notices', () => {
    const result = gas().getInboxEmailsSince(new Date('2026-05-20T22:00:00.000Z'));

    const expected =
      'in:inbox after:1779314400 -subject:"📝 Daily Email Summary" -from:noreply-apps-scripts-notifications@google.com';
    expect(globalThis.gasTestMocks.gmailSearchQueries).toEqual([expected]);
    expect(result.searchString).toBe(expected);
    expect(globalThis.gasTestMocks.consoleLogs).toContain(`searchString:  ${expected}`);
  });

  test('normalizes inbox messages into EmailInput records with the prepared body', () => {
    createMockThread(globalThis.gasTestMocks, {
      id: 'thread-1',
      permalink: 'https://mail.example/thread-1',
      messages: [
        {
          id: 'message-1',
          date: new Date('2026-05-20T15:00:00.000Z'),
          from: 'sender@example.com',
          subject: 'Hello',
          plainBody: 'Plain body\n> quoted',
        },
      ],
    });

    const { emails } = gas().getInboxEmailsSince(new Date('2026-05-20T00:00:00.000Z'));

    expect(emails).toEqual([
      {
        threadId: 'thread-1',
        messageId: 'message-1',
        messageDate: '2026-05-20T15:00:00.000Z',
        from: 'sender@example.com',
        subject: 'Hello',
        content: 'Plain body',
        link: 'https://mail.example/thread-1',
      },
    ]);
  });

  test('keeps messages dated at or after the window start and drops older ones', () => {
    createMockThread(globalThis.gasTestMocks, {
      id: 'thread-1',
      messages: [
        { id: 'before', date: new Date('2026-05-20T21:59:59.999Z') },
        { id: 'at-start', date: new Date('2026-05-20T22:00:00.000Z') },
        { id: 'after', date: new Date('2026-05-21T01:00:00.000Z') },
      ],
    });

    const { emails } = gas().getInboxEmailsSince(new Date('2026-05-20T22:00:00.000Z'));

    expect(emails.map((email) => email.messageId)).toEqual(['at-start', 'after']);
  });
});
