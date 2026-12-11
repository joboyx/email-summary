# OpenRouter Integration

## Endpoint

- URL: `https://openrouter.ai/api/v1/chat/completions`
- Method: `POST`
- Auth: Bearer token from `OPENROUTER_API_KEY` script property.
- Headers: `HTTP-Referer` and `X-Title` identify the app per OpenRouter quickstart guidance.

## Model

- Model: `~openai/gpt-luna-latest` (OpenRouter alias for the latest GPT Luna, low reasoning effort)
- The alias can move to a new model. The run logs `OpenRouter resolved model: <id>` from the first response, so a change is visible in the logs; monitor usage after a model or pricing change.

## Request Structure

```json
{
  "model": "~openai/gpt-luna-latest",
  "messages": [
    {
      "role": "user",
      "content": "... see prompt template ..."
    }
  ],
  "max_completion_tokens": 4000,
  "reasoning": {
    "effort": "low",
    "exclude": true
  }
}
```

- `messages[0].content` embeds email metadata and a YAML-formatted list of categories with emoji and descriptions.
- `reasoning.effort: "low"` allocates roughly 20% of completion tokens to internal reasoning while keeping latency and cost reasonable for per-email summarization.
- `reasoning.exclude: true` omits reasoning tokens from `message.content` so existing newline parsing (`category:` / `summary:` / `actionItem:`) stays valid.
- Prompt guidelines emphasize:
  - Focus on new content in replies.
  - Choose category strictly from the provided list.
  - Prefix summary with the category emoji.
  - Emit `actionItem: None` when no critical action is required.

## Response Handling

- The code expects the completion to contain newline-separated `category: ...`, `summary: ...`, and `actionItem: ...` lines in `choices[0].message.content`.
- `summarizeEmails` splits the text by newline and extracts values by prefix matching. The match ignores leading whitespace and letter case, and the category is lower-cased.
- Emoji validation ensures the summary begins with one of the configured emojis; otherwise the summary is replaced with `⚠️ Invalid emoji detected. Please review.`

## Error Handling

- Missing `OPENROUTER_API_KEY` throws before any API calls with a message pointing to script properties.
- `fetchOpenRouterChatCompletions` sends a batch of `OPENROUTER_BATCH_SIZE` (5) requests in parallel with `UrlFetchApp.fetchAll` and `muteHttpExceptions`, and validates each response before parsing `choices`. Each batch logs its elapsed ms.
- HTTP 429, HTTP 5xx, and `{ error: { code: 429 } }` or a 5xx error code in the body retry up to 3 attempts with a 2s delay; only those requests are sent again. Other 4xx responses are not retried.
- Other API errors become a failed result with the OpenRouter message instead of failing on undefined `choices`.
- Per-email failures log `Failed to summarize email: <subject>. Error: <message>`; processing continues for remaining messages, and the failed emails are reported to the entry point (see `docs/email-pipeline.md`).

## Token Management

- `EMAIL_MAX_CONTENT_LENGTH` (`15_000`) caps the message body after quoted reply text is removed.
- `OPENROUTER_MAX_TOKENS` (`4_000`) caps completion size via `max_completion_tokens`.

## Migration from OpenAI Direct

1. Create an OpenRouter API key at [openrouter.ai/keys](https://openrouter.ai/keys).
2. In Apps Script → Project Settings → Script properties, add `OPENROUTER_API_KEY`.
3. Remove the legacy `OPENAI_API_KEY` property.
4. Deploy updated code before the next scheduled run.

## Future Enhancements

- Capture structured JSON by requesting `response_format`. This would remove reliance on string parsing.
- Batch multiple emails per request to reduce API calls, if latency or cost becomes an issue.
