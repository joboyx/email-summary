/**
 * Optional run heartbeat for an outside job-monitoring service ("dead man's switch" ping URLs).
 */

/**
 * Read the heartbeat base URL from the script properties.
 * Logs one line when the property is not set, because the heartbeat is then off.
 * @returns Base ping URL, or null when the heartbeat is off.
 */
function getHeartbeatUrl(): string | null {
  const url = PropertiesService.getScriptProperties().getProperty(HEARTBEAT_URL_PROPERTY);

  if (!url) {
    console.log(`heartbeat: off (script property ${HEARTBEAT_URL_PROPERTY} is not set)`);
    return null;
  }

  return url;
}

/**
 * Build the ping URL for one signal: `<url>/start`, `<url>` on success, `<url>/fail`.
 * @param baseUrl Base ping URL from the script property.
 * @param signal Run state to report.
 * @returns Ping URL without a trailing slash before the signal path.
 */
function buildHeartbeatUrl(baseUrl: string, signal: HeartbeatSignal): string {
  const base = baseUrl.replace(/\/+$/, '');
  return signal === 'success' ? base : `${base}/${signal}`;
}

/**
 * Send one heartbeat ping as a GET without a body or query string.
 * The error text can hold email subjects, so nothing about the run leaves the mailbox.
 * A failed ping is logged and never changes the run.
 * @param baseUrl Base ping URL, or null when the heartbeat is off.
 * @param signal Run state to report.
 */
function sendHeartbeat(baseUrl: string | null, signal: HeartbeatSignal): void {
  if (!baseUrl) {
    return;
  }

  try {
    const response = UrlFetchApp.fetch(buildHeartbeatUrl(baseUrl, signal), {
      method: 'get',
      muteHttpExceptions: true,
    });
    const status = response.getResponseCode();

    if (status < 200 || status >= 300) {
      console.error(`heartbeat ${signal}: HTTP ${status}`);
    } else {
      console.log(`heartbeat ${signal}: sent`);
    }
  } catch (error) {
    // The monitoring service alerts on its own when a ping does not arrive, so the run must not die on it.
    console.error(`heartbeat ${signal}: request failed:`, error);
  }
}
