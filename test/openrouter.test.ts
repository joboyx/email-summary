import { describe, expect, test } from '@jest/globals';
import { openRouterReply } from './support/gas-mocks';
import { gas, runInFreshSandbox } from './support/load-source';

function emailInput(id: string, overrides: Partial<EmailInput> = {}): EmailInput {
  return {
    threadId: `t-${id}`,
    messageId: id,
    messageDate: '2026-05-20T10:00:00.000Z',
    from: `${id}@example.com`,
    subject: `Subject ${id}`,
    content: `Body ${id}`,
    link: `https://mail.example/t-${id}`,
    ...overrides,
  };
}

function chatPayload(content: string): OpenRouterChatCompletionRequest {
  return {
    model: 'test-model',
    messages: [{ role: 'user', content }],
    max_completion_tokens: 100,
  };
}

function contentOf(result: OpenRouterCallResult): string | undefined {
  if (!result.ok) {
    throw new Error(`Expected a successful result, got: ${result.error.message}`);
  }
  return result.response.choices?.[0]?.message?.content;
}

function errorOf(result: OpenRouterCallResult): { message: string; retryable: boolean } {
  if (result.ok) {
    throw new Error('Expected a failed result');
  }
  return { message: result.error.message, retryable: result.retryable };
}

function sentMessageContents(): string[] {
  return globalThis.gasTestMocks.urlFetchCalls.map(
    (call) =>
      (JSON.parse(call.options.payload as string) as OpenRouterChatCompletionRequest).messages[0]
        .content,
  );
}

describe('parseSummaryLine', () => {
  test('extracts value after prefix including colon', () => {
    const lines = ['category: personal', 'summary: 👥 Reply from friend', 'actionItem: None'];

    expect(gas().parseSummaryLine(lines, 'category:')).toBe('personal');
    expect(gas().parseSummaryLine(lines, 'summary:')).toBe('👥 Reply from friend');
    expect(gas().parseSummaryLine(lines, 'actionItem:')).toBe('None');
  });

  test('matches the prefix after leading whitespace and without regard to case', () => {
    const lines = ['  Category: Personal', '\tSUMMARY: 👥 Reply from friend', 'ActionItem: None'];

    expect(gas().parseSummaryLine(lines, 'category:')).toBe('Personal');
    expect(gas().parseSummaryLine(lines, 'summary:')).toBe('👥 Reply from friend');
    expect(gas().parseSummaryLine(lines, 'actionItem:')).toBe('None');
  });

  test('throws when prefix line is missing', () => {
    expect(() => gas().parseSummaryLine(['summary: ok'], 'category:')).toThrow(
      'OpenRouter response missing line starting with "category:"',
    );
  });
});

describe('fetchOpenRouterChatCompletions', () => {
  test('sends all requests in one parallel fetch and returns results in payload order', () => {
    globalThis.gasTestMocks.urlFetchResponses.push(
      openRouterReply('reply a'),
      openRouterReply('reply b'),
    );

    const results = gas().fetchOpenRouterChatCompletions([chatPayload('a'), chatPayload('b')]);

    expect(globalThis.gasTestMocks.urlFetchAllBatchSizes).toEqual([2]);
    expect(sentMessageContents()).toEqual(['a', 'b']);
    expect(results.map(contentOf)).toEqual(['reply a', 'reply b']);
  });

  test('retries only the rate-limited requests', () => {
    globalThis.gasTestMocks.urlFetchResponses.push(
      openRouterReply('reply a'),
      { status: 429, body: 'rate limited' },
      openRouterReply('reply c'),
      openRouterReply('reply b'),
    );

    const results = gas().fetchOpenRouterChatCompletions([
      chatPayload('a'),
      chatPayload('b'),
      chatPayload('c'),
    ]);

    expect(globalThis.gasTestMocks.urlFetchAllBatchSizes).toEqual([3, 1]);
    expect(sentMessageContents()).toEqual(['a', 'b', 'c', 'b']);
    expect(globalThis.gasTestMocks.sleepCalls).toEqual([2000]);
    expect(results.map(contentOf)).toEqual(['reply a', 'reply b', 'reply c']);
  });

  test('returns a rate-limit error after the attempt limit', () => {
    const rateLimited = {
      status: 429,
      body: JSON.stringify({ error: { code: 429, message: 'slow down' } }),
    };
    globalThis.gasTestMocks.urlFetchResponses.push(rateLimited, rateLimited, rateLimited);

    const [result] = gas().fetchOpenRouterChatCompletions([chatPayload('a')]);

    expect(globalThis.gasTestMocks.urlFetchCalls).toHaveLength(3);
    expect(globalThis.gasTestMocks.sleepCalls).toEqual([2000, 2000]);
    expect(errorOf(result)).toEqual({
      message: 'OpenRouter rate limited: slow down',
      retryable: true,
    });
  });

  test('retries server errors (5xx) like rate limits', () => {
    globalThis.gasTestMocks.urlFetchResponses.push(
      { status: 502, body: '<html>Bad Gateway</html>' },
      { status: 503, body: JSON.stringify({ error: { code: 503, message: 'overloaded' } }) },
      openRouterReply('reply a'),
    );

    const [result] = gas().fetchOpenRouterChatCompletions([chatPayload('a')]);

    expect(globalThis.gasTestMocks.urlFetchCalls).toHaveLength(3);
    expect(globalThis.gasTestMocks.sleepCalls).toEqual([2000, 2000]);
    expect(contentOf(result)).toBe('reply a');
    expect(globalThis.gasTestMocks.consoleWarnings).toHaveLength(2);
    expect(globalThis.gasTestMocks.consoleWarnings.join('\n')).not.toContain('429');
  });

  test('returns a server error after the attempt limit', () => {
    const serverError = {
      status: 500,
      body: JSON.stringify({ error: { code: 500, message: 'upstream down' } }),
    };
    globalThis.gasTestMocks.urlFetchResponses.push(serverError, serverError, serverError);

    const [result] = gas().fetchOpenRouterChatCompletions([chatPayload('a')]);

    expect(globalThis.gasTestMocks.urlFetchCalls).toHaveLength(3);
    expect(errorOf(result)).toEqual({
      message: 'OpenRouter error 500: upstream down',
      retryable: true,
    });
  });

  test('returns an error payload without retrying', () => {
    globalThis.gasTestMocks.urlFetchResponses.push({
      status: 400,
      body: JSON.stringify({ error: { code: 400, message: 'bad request' } }),
    });

    const [result] = gas().fetchOpenRouterChatCompletions([chatPayload('a')]);

    expect(globalThis.gasTestMocks.urlFetchCalls).toHaveLength(1);
    expect(globalThis.gasTestMocks.sleepCalls).toEqual([]);
    expect(errorOf(result)).toEqual({
      message: 'OpenRouter error 400: bad request',
      retryable: false,
    });
  });
});

describe('summarizeEmails', () => {
  test('sends the low-effort request with the capped completion budget', () => {
    globalThis.gasTestMocks.urlFetchResponses.push(
      openRouterReply('category: jobs\nsummary: 💼 Role\nactionItem: None'),
    );

    gas().summarizeEmails([emailInput('m1')]);

    const [call] = globalThis.gasTestMocks.urlFetchCalls;
    const payload = JSON.parse(call.options.payload as string) as OpenRouterChatCompletionRequest;
    expect(call.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(call.options.muteHttpExceptions).toBe(true);
    expect(payload.model).toBe('~openai/gpt-luna-latest');
    expect(payload.max_completion_tokens).toBe(4000);
    expect(payload.reasoning).toEqual({ effort: 'low', exclude: true });
    expect(payload.messages[0].content).toContain('content: Body m1');
  });

  test('sends requests in batches of five and keeps the original email order', () => {
    const ids = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'];
    globalThis.gasTestMocks.urlFetchResponses.push(
      ...ids.map((id) =>
        openRouterReply(`category: newsletter\nsummary: 📰 Digest ${id}\nactionItem: None`),
      ),
    );

    const { summaries, failed } = gas().summarizeEmails(ids.map((id) => emailInput(id)));

    expect(globalThis.gasTestMocks.urlFetchAllBatchSizes).toEqual([5, 2]);
    expect(failed).toEqual([]);
    expect(summaries.map((summary) => [summary.messageId, summary.summary])).toEqual(
      ids.map((id) => [id, `📰 Digest ${id}`]),
    );
    expect(
      globalThis.gasTestMocks.consoleLogs.filter((line) => line.startsWith('OpenRouter batch ')),
    ).toEqual([
      expect.stringMatching(/^OpenRouter batch 1\/2: 5 request\(s\) in \d+ ms$/),
      expect.stringMatching(/^OpenRouter batch 2\/2: 2 request\(s\) in \d+ ms$/),
    ]);
  });

  test('parses OpenRouter lines and sorts by category then date', () => {
    globalThis.gasTestMocks.urlFetchResponses.push(
      openRouterReply('category: personal\nsummary: 👥 Family update\nactionItem: None'),
      openRouterReply('category: jobs\nsummary: 💼 Interview invite\nactionItem: Reply by Friday'),
    );

    const { summaries } = gas().summarizeEmails([
      emailInput('m1', { messageDate: '2026-05-20T12:00:00.000Z' }),
      emailInput('m2', { messageDate: '2026-05-20T10:00:00.000Z' }),
    ]);

    expect(summaries.map((summary) => summary.messageId)).toEqual(['m2', 'm1']);
    expect(summaries[0].category).toBe('jobs');
    expect(summaries[0].actionItem).toBe('Reply by Friday');
  });

  test('stores the model category trimmed and in lower case', () => {
    globalThis.gasTestMocks.urlFetchResponses.push(
      openRouterReply('Category:  Personal \nsummary: 👥 Family update\nactionItem: None'),
    );

    const { summaries } = gas().summarizeEmails([emailInput('m1')]);

    expect(summaries[0].category).toBe('personal');
  });

  test('reports failed emails and keeps summarizing the others', () => {
    globalThis.gasTestMocks.urlFetchResponses.push(
      openRouterReply('category: jobs\nsummary: 💼 Role\nactionItem: None'),
      { status: 400, body: JSON.stringify({ error: { code: 400, message: 'bad request' } }) },
      openRouterReply('no labeled lines'),
    );

    const { summaries, failed } = gas().summarizeEmails([
      emailInput('m1'),
      emailInput('m2'),
      emailInput('m3'),
    ]);

    expect(summaries.map((summary) => summary.messageId)).toEqual(['m1']);
    expect(failed.map((email) => email.messageId)).toEqual(['m2', 'm3']);
    expect(globalThis.gasTestMocks.consoleErrors).toEqual([
      'Failed to summarize email: Subject m2. Error: OpenRouter error 400: bad request',
      'Failed to summarize email: Subject m3. Error: OpenRouter response missing line starting with "summary:"',
    ]);
  });

  test('counts every email of a batch as failed when the parallel fetch throws', () => {
    // No queued responses: the UrlFetchApp mock throws, like a transport timeout.
    const { summaries, failed } = gas().summarizeEmails([emailInput('m1'), emailInput('m2')]);

    expect(summaries).toEqual([]);
    expect(failed.map((email) => email.messageId)).toEqual(['m1', 'm2']);
  });

  test('reports and logs the resolved model id once per run', () => {
    globalThis.gasTestMocks.urlFetchResponses.push(
      openRouterReply('category: jobs\nsummary: 💼 Role\nactionItem: None', 'openai/gpt-luna-2026'),
      openRouterReply('category: jobs\nsummary: 💼 Role\nactionItem: None', 'openai/gpt-luna-2026'),
    );

    const { resolvedModel } = gas().summarizeEmails([emailInput('m1'), emailInput('m2')]);

    expect(resolvedModel).toBe('openai/gpt-luna-2026');
    expect(
      globalThis.gasTestMocks.consoleLogs.filter((line) =>
        line.startsWith('OpenRouter resolved model'),
      ),
    ).toEqual(['OpenRouter resolved model: openai/gpt-luna-2026']);
  });

  test('warns and replaces summary when emoji is invalid', () => {
    globalThis.gasTestMocks.urlFetchResponses.push(
      openRouterReply('category: jobs\nsummary: ??? Bad emoji\nactionItem: None'),
    );

    const { summaries } = gas().summarizeEmails([emailInput('m1')]);

    expect(summaries[0].summary).toBe('⚠️ Invalid emoji detected. Please review.');
    expect(globalThis.gasTestMocks.consoleWarnings.join('\n')).toContain('Invalid emoji detected');
  });

  test('throws when API key is missing', () => {
    runInFreshSandbox(
      (mocks) => {
        mocks.scriptProperties.OPENROUTER_API_KEY = null;
      },
      (api) => {
        expect(() => api.summarizeEmails([])).toThrow(
          'OPENROUTER_API_KEY script property is not set',
        );
      },
    );
  });
});
