/**
 * ManholeGuard v2.0 — Instant Alert Hook Module
 * Aligned with Review 1 Paper #7 (Mendes & Silva, 2023): Automated emergency alert dispatch.
 *
 * SECURITY DESIGN:
 * - Zero secrets are hardcoded in source control.
 * - Admin configures endpoints/tokens at runtime (stored in session/localStorage
 *   for pilot demo; in production move token-bearing calls to Firebase Cloud Functions).
 */

const ALERT_CONFIG_KEY = 'mg_alert_config_v2';
const ALERT_LOG_KEY = 'mg_alert_dispatches_v2';

export function getAlertConfig() {
  try {
    const raw = localStorage.getItem(ALERT_CONFIG_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return {
    enabled: true,
    webhookUrl: '',
    telegramBotToken: '',
    telegramChatId: '',
    emailEndpoint: '',
    emailRecipients: '',
    liveNetworkCalls: false
  };
}

export function saveAlertConfig(cfg) {
  const sanitized = {
    enabled: Boolean(cfg.enabled),
    webhookUrl: String(cfg.webhookUrl || '').trim(),
    telegramBotToken: String(cfg.telegramBotToken || '').trim(),
    telegramChatId: String(cfg.telegramChatId || '').trim(),
    emailEndpoint: String(cfg.emailEndpoint || '').trim(),
    emailRecipients: String(cfg.emailRecipients || '').trim(),
    liveNetworkCalls: Boolean(cfg.liveNetworkCalls)
  };
  localStorage.setItem(ALERT_CONFIG_KEY, JSON.stringify(sanitized));
  return sanitized;
}

export function getAlertHistory() {
  try {
    const raw = localStorage.getItem(ALERT_LOG_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function recordDispatch(entry) {
  const list = getAlertHistory();
  list.unshift(entry);
  localStorage.setItem(ALERT_LOG_KEY, JSON.stringify(list.slice(0, 40)));
}

/**
 * Dispatch a structured critical hazard alert payload.
 * When liveNetworkCalls is false or endpoints are blank, operates as a safe
 * verified stub so demo & hackathon runs never fail or expose credentials.
 */
export async function dispatchCriticalAlert({ eventType, report, note = '' }) {
  const cfg = getAlertConfig();
  if (!cfg.enabled) {
    return { dispatched: false, mode: 'disabled', message: 'Alert hooks are disabled.' };
  }

  const payload = {
    source: 'ManholeGuard-v2.0',
    eventType,
    ticketId: report.ticketId,
    severity: report.severity,
    ward: report.ward,
    landmark: report.landmark,
    coordinates: { lat: report.lat, lng: report.lng },
    slaDeadline: report.slaDeadline,
    isDlpReopen: Boolean(report.isDlpReopen),
    assignedOfficer: report.assignedOfficer || 'Ward Control Room',
    note,
    timestamp: new Date().toISOString()
  };

  const results = [];

  if (cfg.liveNetworkCalls && cfg.webhookUrl) {
    try {
      const res = await fetch(cfg.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      results.push(`Webhook HTTP ${res.status}`);
    } catch {
      results.push('Webhook failed (CORS/network)');
    }
  } else {
    results.push('Webhook stub queued');
  }

  if (cfg.liveNetworkCalls && cfg.telegramBotToken && cfg.telegramChatId) {
    try {
      const text = [
        `🚨 *ManholeGuard Alert* (${eventType})`,
        `Ticket: \`${report.ticketId}\``,
        `Severity: ${report.severity}`,
        `Ward: ${report.ward}`,
        `Location: ${report.landmark}`,
        `Coords: ${Number(report.lat).toFixed(5)}, ${Number(report.lng).toFixed(5)}`
      ].join('\n');
      const url = `https://api.telegram.org/bot${encodeURIComponent(cfg.telegramBotToken)}/sendMessage`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: cfg.telegramChatId, text, parse_mode: 'Markdown' })
      });
      results.push(`Telegram HTTP ${res.status}`);
    } catch {
      results.push('Telegram call failed (use server proxy in prod)');
    }
  } else {
    results.push('Telegram stub queued');
  }

  if (cfg.emailRecipients) {
    results.push(`Email stub -> ${cfg.emailRecipients}`);
  }

  const record = {
    id: `ALT-${Date.now()}`,
    timestamp: payload.timestamp,
    eventType,
    ticketId: report.ticketId,
    ward: report.ward,
    channels: results.join(' | '),
    mode: cfg.liveNetworkCalls ? 'Live Attempt' : 'Safe Stub',
    payload
  };
  recordDispatch(record);

  return { dispatched: true, mode: record.mode, record };
}
