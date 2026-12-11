/**
 * Runtime configuration: side-effect flags, search limits, categories, and OpenRouter constants.
 */

/*
 * DEBUG
 */
const EMAIL_SEND_ENABLED = true; // !!! should be `true` by default
const EMAIL_ARCHIVE_ENABLED = true; // !!! should be `true` by default
const EMAIL_LABEL_ENABLED = true; // !!! should be `true` by default
/*
 * Save the search watermark after a successful live run. Set it to `false` together with
 * EMAIL_ARCHIVE_ENABLED and EMAIL_LABEL_ENABLED for a read-only live run on Head: the next
 * scheduled run then still covers the same mail.
 */
const EMAIL_WATERMARK_ENABLED = true; // !!! should be `true` by default
const EMAIL_SEARCH_PREVIOUS_DAYS = 1; // !!! should be `1` by default
const EMAIL_SEARCH_RESULT_LIMIT: number | undefined = undefined; // !!! should be `undefined` by default for limitless, otherwise set to a number

const EMAIL_RECIPIENT = Session.getActiveUser().getEmail();
const EMAIL_SUBJECT = `📝 Daily Email Summary for ${new Date().toISOString().split('T')[0]}`;
const EMAIL_DRY_RUN_SUBJECT_PREFIX = '🧪 DRY RUN · ';
// Max characters of each email body sent to the model, after quoted reply text is removed.
const EMAIL_MAX_CONTENT_LENGTH = 15000;
// Script property that holds the start time (ISO 8601) of the last fully successful run.
const EMAIL_SEARCH_WATERMARK_PROPERTY = 'EMAIL_SEARCH_WATERMARK';
/**
 * Sender of the failure notices that Apps Script mails to the owner when a run fails.
 * The search skips it, so the next run does not summarize and archive the notice about its own failure.
 */
const EMAIL_SEARCH_EXCLUDED_SENDER = 'noreply-apps-scripts-notifications@google.com';
// Optional script property that holds the base ping URL of an outside job-monitoring service.
const HEARTBEAT_URL_PROPERTY = 'HEARTBEAT_URL';
const EMAIL_CATEGORIES_SKIPPED_FOR_ARCHIVE = ['personal'];
const EMAIL_LABEL_ROOT = '🤖 EmailSummary';
const EMAIL_LABEL_ACTION_REQUIRED = `${EMAIL_LABEL_ROOT}/⚠️ ActionRequired`;

const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';
const OPENROUTER_API_KEY =
  PropertiesService.getScriptProperties().getProperty('OPENROUTER_API_KEY');
// OpenRouter alias for the latest GPT Luna; the resolved model id is logged once per run.
const OPENROUTER_MODEL = '~openai/gpt-luna-latest';
const OPENROUTER_MAX_TOKENS = 4000;
// Number of OpenRouter requests sent in parallel with `UrlFetchApp.fetchAll`.
const OPENROUTER_BATCH_SIZE = 5;
const OPENROUTER_MAX_RETRIES = 3;
const OPENROUTER_RETRY_DELAY_MS = 2000;

const EMAIL_CATEGORIES: EmailCategory[] = [
  { name: 'marketing', emoji: '📢', description: 'Promotional content, ads, special offers' },
  {
    name: 'personal',
    emoji: '👥',
    description: 'Messages from family, friends, personal contacts',
  },
  { name: 'social-media', emoji: '📱', description: 'Notifications from social platforms' },
  { name: 'transactions', emoji: '💳', description: 'Purchase receipts, orders, subscriptions' },
  { name: 'jobs', emoji: '💼', description: 'Job postings, recruiter emails' },
  { name: 'spam', emoji: '🚫', description: 'Unwanted or junk emails' },
  { name: 'newsletter', emoji: '📰', description: 'Subscriptions to newsletters and blogs' },
  { name: 'support', emoji: '🛟', description: 'Customer service and helpdesk communications' },
  { name: 'notifications', emoji: '🔔', description: 'System notifications and alerts' },
];
