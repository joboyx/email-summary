/**
 * OpenRouter API client and email summarization prompt/parse logic.
 */

/**
 * Build one OpenRouter chat/completions request for `UrlFetchApp.fetchAll`.
 * @param payload Chat completion request body for the summarization model.
 * @returns Fetch request with auth headers and muted HTTP exceptions.
 */
function buildOpenRouterRequest(
  payload: OpenRouterChatCompletionRequest,
): GoogleAppsScript.URL_Fetch.URLFetchRequest {
  return {
    url: OPENROUTER_API_URL,
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: {
      Authorization: `Bearer ${OPENROUTER_API_KEY}`,
      'HTTP-Referer': 'https://script.google.com',
      'X-Title': 'email-summary',
    },
    payload: JSON.stringify(payload),
  };
}

/**
 * Tell whether a retry can help for an HTTP status: rate limited (429) or a server error (5xx).
 * @param status HTTP status code, or the error code in the response body.
 * @returns True for 429 and 5xx.
 */
function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/**
 * Validate one OpenRouter HTTP response.
 * @param status HTTP status code.
 * @param text Response body text.
 * @returns The parsed response, or an error flagged as retryable when a retry can help.
 */
function readOpenRouterResponse(status: number, text: string): OpenRouterCallResult {
  let json: OpenRouterChatCompletionResponse;

  try {
    json = JSON.parse(text) as OpenRouterChatCompletionResponse;
  } catch {
    return {
      ok: false,
      error: new Error(`OpenRouter returned non-JSON (HTTP ${status})`),
      retryable: isRetryableStatus(status),
    };
  }

  console.log('llm: ', JSON.stringify(json, undefined, 2));

  if (status === 429 || json.error?.code === 429) {
    return {
      ok: false,
      error: new Error(`OpenRouter rate limited: ${json.error?.message ?? text.substring(0, 200)}`),
      retryable: true,
    };
  }

  if (json.error) {
    const code = json.error.code ?? status;
    return {
      ok: false,
      error: new Error(
        `OpenRouter error ${code}: ${json.error.message ?? JSON.stringify(json.error)}`,
      ),
      retryable: isRetryableStatus(code),
    };
  }

  if (status < 200 || status >= 300) {
    return {
      ok: false,
      error: new Error(`OpenRouter HTTP ${status}: ${text.substring(0, 200)}`),
      retryable: isRetryableStatus(status),
    };
  }

  if (!json.choices?.[0]?.message?.content) {
    return {
      ok: false,
      error: new Error('OpenRouter response missing choices[0].message.content'),
      retryable: false,
    };
  }

  return { ok: true, response: json };
}

/**
 * POST several chat/completions requests in parallel; retry only the rate-limited (429)
 * and server-error (5xx) ones.
 * @param payloads Chat completion request bodies, one per email.
 * @returns One result per payload, in payload order.
 */
function fetchOpenRouterChatCompletions(
  payloads: OpenRouterChatCompletionRequest[],
): OpenRouterCallResult[] {
  const results: OpenRouterCallResult[] = [];
  let pending = payloads.map((_, index) => index);

  for (let attempt = 1; pending.length > 0; attempt++) {
    const responses = UrlFetchApp.fetchAll(
      pending.map((index) => buildOpenRouterRequest(payloads[index])),
    );
    const retrying: number[] = [];

    responses.forEach((response, position) => {
      const index = pending[position];
      const result = readOpenRouterResponse(response.getResponseCode(), response.getContentText());

      if (!result.ok && result.retryable && attempt < OPENROUTER_MAX_RETRIES) {
        retrying.push(index);
      } else {
        results[index] = result;
      }
    });

    if (retrying.length > 0) {
      console.warn(
        `OpenRouter rate limit or server error for ${retrying.length} request(s) (attempt ${attempt}/${OPENROUTER_MAX_RETRIES}), retrying in ${OPENROUTER_RETRY_DELAY_MS}ms`,
      );
      Utilities.sleep(OPENROUTER_RETRY_DELAY_MS);
    }

    pending = retrying;
  }

  return results;
}

/**
 * Extract a labeled field from newline-delimited model output.
 * The prefix matches after leading whitespace and without regard to case (`  Category:`).
 * @param lines Response lines split from OpenRouter message content.
 * @param prefix Field prefix to match, e.g. `summary:` or `category:`.
 * @returns Trimmed value after the matched prefix.
 */
function parseSummaryLine(lines: string[], prefix: string): string {
  const lowerPrefix = prefix.toLowerCase();
  const line = lines.map((l) => l.trimStart()).find((l) => l.toLowerCase().startsWith(lowerPrefix));
  if (!line) {
    throw new Error(`OpenRouter response missing line starting with "${prefix}"`);
  }
  return line.slice(prefix.length).trim();
}

/**
 * Build the summarization request for one email.
 * @param email Normalized inbox message.
 * @param categoryList Category definitions rendered as YAML list items.
 * @returns Chat completion request body.
 */
function buildSummaryPayload(
  email: EmailInput,
  categoryList: string,
): OpenRouterChatCompletionRequest {
  return {
    model: OPENROUTER_MODEL,
    messages: [
      {
        role: 'user',
        content: `
            Summarize the following email, categorize it, and determine if there's any action item for the recipient:
              subject: ${email.subject}
              from: ${email.from}
              content: ${email.content}
              category-list: 
                \`\`\`yaml
                ${categoryList}
                \`\`\`
            Guidelines:
              - Content Focus (for emails with quoted/replied content):
                - This email may contain quoted/replied content from previous messages in the thread
                - Focus ONLY on the NEW message from the sender, NOT the quoted/replied portions
                - If this appears to be a reply, summarize what the sender is responding with, not the original message
              - category should be decided based on the content of the email and "category-list.description"
              - category should be one of the categories listed in the "category-list.name"
              - summary should be very concise and can be just phrases
              - summary should have the "category-list.emoji" of the "category-list.name" at the beginning
              - note that user is already familiar with types of emails they receive
              - for actionItem:
                - Only highlight action items if they're essential or time-sensitive:
                  - Impacts work, commitments, or deadlines
                  - Requires urgent follow-up (e.g., support tickets, job interviews)
                  - Important personal actions (e.g., family updates)
                - Skip optional or informational items (e.g., general marketing, social media updates).
                - If reading the summary is enough, no action item is needed.
            Output should be in the following format:
              category: <category-list.name>
              summary: <category-list.emoji> <short summary>
              actionItem: <only if there's a valid action item based on guidelines above; otherwise "None">
            `,
      },
    ],
    max_completion_tokens: OPENROUTER_MAX_TOKENS,
    reasoning: { effort: 'low', exclude: true },
  };
}

/**
 * Parse the three-line model output into a summary for one email.
 * @param email Normalized inbox message the response belongs to.
 * @param json Validated OpenRouter response.
 * @returns Email summary with category, summary text, and action item.
 */
function toEmailSummary(email: EmailInput, json: OpenRouterChatCompletionResponse): EmailSummary {
  const summaryText = json.choices![0].message!.content!.split('\n');

  const summary: EmailSummary = {
    ...email,
    summary: parseSummaryLine(summaryText, 'summary:'),
    // Lower-case once here, so `Personal` matches the category names in config.
    category: parseSummaryLine(summaryText, 'category:').toLowerCase(),
    actionItem: parseSummaryLine(summaryText, 'actionItem:'),
  };

  const emoji = summary.summary.split(' ')[0];
  const validEmojis = EMAIL_CATEGORIES.map((cat) => cat.emoji);
  if (!validEmojis.includes(emoji)) {
    console.warn(
      `Invalid emoji detected in summary: ${summary.summary}. Expected one of: ${validEmojis.join(', ')}`,
    );
    summary.summary = '⚠️ Invalid emoji detected. Please review.';
  }

  return summary;
}

/**
 * Summarize and categorize emails via OpenRouter in parallel batches, then sort by category and date.
 * A failed email is logged and reported in `failed`; it does not stop the other emails.
 * @param emails Normalized inbox messages from Gmail search.
 * @returns Sorted summaries, failed emails, total model time, and the resolved model id.
 */
function summarizeEmails(emails: EmailInput[]): SummarizeEmailsResult {
  if (!OPENROUTER_API_KEY) {
    throw new Error(
      'OPENROUTER_API_KEY script property is not set. Add it in Apps Script > Project Settings > Script properties.',
    );
  }

  const categoryList = EMAIL_CATEGORIES.map(
    (cat) => `  - name: ${cat.name}\n    emoji: ${cat.emoji}\n    description: ${cat.description}`,
  ).join('\n');
  const summaries: EmailSummary[] = [];
  const failed: EmailInput[] = [];
  let modelTimeMs = 0;
  let resolvedModel: string | null = null;
  const batchCount = Math.ceil(emails.length / OPENROUTER_BATCH_SIZE);

  for (let batchIndex = 0; batchIndex < batchCount; batchIndex++) {
    const batch = emails.slice(
      batchIndex * OPENROUTER_BATCH_SIZE,
      (batchIndex + 1) * OPENROUTER_BATCH_SIZE,
    );
    const batchStartMs = Date.now();
    let results: OpenRouterCallResult[];

    try {
      results = fetchOpenRouterChatCompletions(
        batch.map((email) => buildSummaryPayload(email, categoryList)),
      );
    } catch (error) {
      // A transport failure (timeout, DNS) fails the whole fetchAll: count every email of the batch as failed.
      const batchError = error instanceof Error ? error : new Error(String(error));
      results = batch.map(() => ({ ok: false, error: batchError, retryable: false }));
    }

    const elapsedMs = Date.now() - batchStartMs;
    modelTimeMs += elapsedMs;
    console.log(
      `OpenRouter batch ${batchIndex + 1}/${batchCount}: ${batch.length} request(s) in ${elapsedMs} ms`,
    );

    batch.forEach((email, position) => {
      const result = results[position];

      try {
        if (!result.ok) {
          throw result.error;
        }

        if (resolvedModel === null && result.response.model) {
          resolvedModel = result.response.model;
          console.log(`OpenRouter resolved model: ${resolvedModel}`);
        }

        summaries.push(toEmailSummary(email, result.response));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`Failed to summarize email: ${email.subject}. Error: ${message}`);
        failed.push(email);
      }
    });
  }

  summaries.sort((a, b) => {
    const categoryComparison = a.category.localeCompare(b.category);

    if (categoryComparison === 0) {
      return new Date(b.messageDate).getTime() - new Date(a.messageDate).getTime();
    }

    return categoryComparison;
  });

  console.log('summaries: ', JSON.stringify(summaries, undefined, 2));

  return { summaries, failed, modelTimeMs, resolvedModel };
}
