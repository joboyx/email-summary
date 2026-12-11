/**
 * Shared type contracts for the email-summary pipeline (global scope, no exports).
 */

interface EmailCategory {
  name: string;
  emoji: string;
  description: string;
}

interface EmailInput {
  threadId: string;
  messageId: string;
  messageDate: string;
  from: string;
  subject: string;
  content: string;
  link: string;
}

interface EmailSummary extends EmailInput {
  summary: string;
  category: string;
  actionItem: string;
}

interface OpenRouterChatMessage {
  role: string;
  content: string;
}

interface OpenRouterReasoningConfig {
  effort: string;
  exclude: boolean;
}

interface OpenRouterChatCompletionRequest {
  model: string;
  messages: OpenRouterChatMessage[];
  max_completion_tokens: number;
  reasoning?: OpenRouterReasoningConfig;
}

interface OpenRouterErrorBody {
  code?: number;
  message?: string;
}

interface OpenRouterChatCompletionResponse {
  /**
   * Model id that OpenRouter resolved the requested model or alias to.
   */
  model?: string;
  choices?: { message?: { content?: string } }[];
  error?: OpenRouterErrorBody;
}

/**
 * Outcome of one OpenRouter request: a valid response, or an error that says whether a retry can help.
 */
type OpenRouterCallResult =
  | { ok: true; response: OpenRouterChatCompletionResponse }
  | { ok: false; error: Error; retryable: boolean };

/**
 * Run state reported to the heartbeat monitoring service.
 */
type HeartbeatSignal = 'start' | 'success' | 'fail';

interface SearchWindow {
  /**
   * Earliest message date included in the run.
   */
  start: Date;
  /**
   * True when `start` is the stored watermark; false on the first-run fallback window.
   */
  fromWatermark: boolean;
}

interface InboxSearchResult {
  searchString: string;
  emails: EmailInput[];
}

interface SummarizeEmailsResult {
  /**
   * Summaries sorted by category, then newest first.
   */
  summaries: EmailSummary[];
  /**
   * Emails the model call or the response parse failed for, in search order.
   */
  failed: EmailInput[];
  /**
   * Total wall-clock time of all OpenRouter batches.
   */
  modelTimeMs: number;
  /**
   * Model id from the first OpenRouter response that names one, or null when none did.
   */
  resolvedModel: string | null;
}

interface DailySummaryDiagnostics {
  searchString: string;
  searchWindow: SearchWindow;
  messagesFound: number;
  summarized: number;
  failed: number;
  modelTimeMs: number;
  resolvedModel: string | null;
}

interface DailySummaryRun {
  /**
   * Time the run started; saved as the next watermark after a fully successful live run.
   */
  runStart: Date;
  /**
   * Emails that could not be summarized; they stay in the inbox.
   */
  failed: EmailInput[];
}

interface DailySummaryResult {
  success: boolean;
  message: string;
}
