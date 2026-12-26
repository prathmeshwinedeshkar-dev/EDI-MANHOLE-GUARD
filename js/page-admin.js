/**
 * ManholeGuard v2.0 — Municipal Admin, SLA Engine, Analytics & Bulk CSV Import
 */

import { fb } from './firebase-config.js';
import {
  getAllData,
  adminUpdateTicket,
  pauseTicketSla,
  resumeTicketSla,
  importManholesBulk,
  isLiveFirebase,
  resetDemoData
} from './data-service.js';
import { detectWardByCoords } from './geo-utils.js';
import {
  evaluateSla,
  rankContractorsForTender,
  formatINR,
  renderStarsText
} from './scoring.js';
import {
  getAlertConfig,
  saveAlertConfig,
  getAlertHistory,
  dispatchCriticalAlert
} from './alerts.js';
import {
  initChrome,
  escapeHtml,
  statusBadgeHtml,
  severityBadgeHtml,
  renderSlaBadgeHtml,
  renderDlpCostBadgeHtml,
  renderThumbnailsHtml,
  renderBeforeAfterHtml,
  openRtiBriefModal,
  formatDateTime,
  showToast,
  openModal,
  closeModal,
  exportToCsv
} from './ui-common.js';

initChrome('admin');

const SESSION_KEY = 'mg_admin_session';
let appData = { reports: [], manholes: [], contractors: [], tenders: [], logs: [] };
let charts = {};
let pendingCsvRows = [];
let slaInterval = null;

function getSession() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
  } catch {
    return null;
  }
}

function setSession(userObj) {
  if (userObj) sessionStorage.setItem(SESSION_KEY, JSON.stringify(userObj));
  else sessionStorage.removeItem(SESSION_KEY);
}

async function enterDashboard(userObj) {
  setSession(userObj);
  document.getElementById('admin-auth-gate').style.display = 'none';
  document.getElementById('admin-dashboard-shell').style.display = 'block';
  document.getElementById('admin-actor-label').textContent = userObj.name || userObj.email;
  await refreshAll();
  loadAlertForm();
  if (slaInterval) clearInterval(slaInterval);
  slaInterval = setInterval(renderQueue, 30000);
}

// Login Handlers
document.getElementById('admin-login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('admin-email').value.trim();
  const pass = document.getElementById('admin-password').value;
  const errEl = document.getElementById('admin-auth-error');
  errEl.textContent = '';

  if (isLiveFirebase() && fb.auth) {
    try {
      const cred = await fb.signInWithEmailAndPassword(fb.auth, email, pass);
      await enterDashboard({ email: cred.user.email, name: cred.user.email, role: 'Municipal Admin (Firebase)' });
      return;
    } catch (err) {
      errEl.textContent = `Firebase Auth failed: ${err.message}`;
      return;
    }
  }

  if (email.toLowerCase() === 'pmc.admin@manholeguard.gov.in' && pass === 'PMC@2026') {
    await enterDashboard({ email, name: 'Ward Officer — PMC Admin (Demo)', role: 'Municipal Admin' });
  } else {
    errEl.textContent = 'Invalid credentials. Demo login: pmc.admin@manholeguard.gov.in / PMC@2026';
  }
});

document.getElementById('btn-demo-login').addEventListener('click', async () => {
  await enterDashboard({ email: 'pmc.admin@manholeguard.gov.in', name: 'Ward Officer — PMC Admin (Demo)', role: 'Municipal Admin' });
});

document.getElementById('btn-admin-logout').addEventListener('click', async () => {
  if (isLiveFirebase() && fb.auth) {
    try { await fb.signOut(fb.auth); } catch { /* ignore */ }
  }
  setSession(null);
  if (slaInterval) clearInterval(slaInterval);
  document.getElementById('admin-dashboard-shell').style.display = 'none';
  document.getElementById('admin-auth-gate').style.display = 'block';
});

async function refreshAll() {
  appData = await getAllData();
  renderKpis();
  renderQueue();
  renderCharts();
  renderTenders();
  renderLogs();
  renderAlertHistory();
}

function renderKpis() {
  const reports = appData.reports;
  const breached = reports.filter((r) => !['Resolved', 'Disputed'].includes(r.status) && evaluateSla(r).isBreached).length;
  const dlp = reports.filter((r) => r.isDlpReopen).length;
  const disputes = reports.filter((r) => r.status === 'Disputed').length;
  const ranked = rankContractorsForTender(appData.contractors, reports);
  const avgScore = ranked.length
    ? (ranked.reduce((s, c) => s + c.metrics.score, 0) / ranked.length).toFixed(2)
    : '—';

  document.getElementById('adm-kpi-breach').textContent = breached;
  document.getElementById('adm-kpi-dlp').textContent = dlp;
  document.getElementById('adm-kpi-disputes').textContent = disputes;
  document.getElementById('adm-kpi-avgscore').textContent = avgScore !== '—' ? `${avgScore}★` : '—';
}

function renderQueue() {
  const ward = document.getElementById('adm-flt-ward').value;
  const status = document.getElementById('adm-flt-status').value;
  const conMap = new Map(appData.contractors.map((c) => [c.id, c]));

  const rows = appData.reports.filter((r) => {
    if (ward !== 'ALL' && r.ward !== ward) return false;
    if (status !== 'ALL' && r.status !== status) return false;
    return true;
  });

  const tbody = document.getElementById('adm-queue-tbody');
  tbody.innerHTML = rows.map((r) => {
    const sla = evaluateSla(r);
    const breached = sla.isBreached && !['Resolved', 'Disputed'].includes(r.status);
    const con = conMap.get(r.contractorId);
    return `
      <tr>
        <td>
          <strong class="mono">${escapeHtml(r.ticketId)}</strong><br />
          <span class="text-small text-muted">${escapeHtml(r.ward)} · ${escapeHtml(r.landmark)}</span>
        </td>
        <td>
          ${severityBadgeHtml(r.severity)}
          <div class="mt-1">${renderSlaBadgeHtml(r)}</div>
        </td>
        <td>
          ${statusBadgeHtml(r.status)}
          ${r.isDlpReopen ? '<div class="mt-1"><span class="badge badge-warranty">DLP Warranty</span></div>' : ''}
          ${r.freeDlpRepair ? `<div class="mt-1">${renderDlpCostBadgeHtml(r)}</div>` : ''}
        </td>
        <td>
          ${escapeHtml(con ? con.name : 'Unassigned')}<br />
          <span class="text-small text-muted">${escapeHtml(r.assignedOfficer || '—')}</span>
        </td>
        <td>
          ${renderThumbnailsHtml(r)}
        </td>
        <td class="no-print">
          <div class="btn-group">
            <button type="button" class="btn btn-outline btn-sm" data-manage-id="${escapeHtml(r.ticketId)}">Verify / Assign</button>
            <button type="button" class="btn btn-navy btn-sm" data-adm-rti="${escapeHtml(r.ticketId)}">Brief (PDF)</button>
          </div>
        </td>
      </tr>
    `;
  }).join('') || '<tr><td colspan="6" class="text-muted">No tickets match selected filters.</td></tr>';

  tbody.querySelectorAll('[data-manage-id]').forEach((btn) => {
    btn.addEventListener('click', () => openManageModal(btn.getAttribute('data-manage-id')));
  });
  tbody.querySelectorAll('[data-adm-rti]').forEach((btn) => {
    btn.addEventListener('click', () => openRtiBriefModal(btn.getAttribute('data-adm-rti')));
  });
}

function openManageModal(ticketId) {
  const r = appData.reports.find((x) => x.ticketId === ticketId);
  if (!r) return;
  document.getElementById('mng-ticket-id').value = ticketId;
  document.getElementById('manage-modal-title').textContent = `Manage ${ticketId}`;
  document.getElementById('mng-summary').innerHTML = `
    <strong>${escapeHtml(r.ward)}</strong> — ${escapeHtml(r.landmark)} (${escapeHtml(r.severity)})<br />
    Upvotes: <strong>${r.upvotes || r.upvoteCount || 1}</strong> · Manhole: <span class="mono">${escapeHtml(r.manholeId || '—')}</span> · Tender: <span class="mono">${escapeHtml(r.tenderId || '—')}</span>
    ${r.freeDlpRepair || r.isDlpReopen ? `<div class="mt-1">${renderDlpCostBadgeHtml(r)}</div>` : ''}
    ${r.dispute ? `<br /><strong>Dispute Filed:</strong> ${escapeHtml(r.dispute.department)} — ${escapeHtml(r.dispute.reason)}` : ''}
  `;
  document.getElementById('mng-status').value = r.status;
  const conSel = document.getElementById('mng-contractor');
  conSel.innerHTML = `<option value="">— Unassigned —</option>` +
    appData.contractors.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('');
  conSel.value = r.contractorId || '';
  document.getElementById('mng-officer').value = r.assignedOfficer || '';
  document.getElementById('mng-before-after').innerHTML = renderBeforeAfterHtml(r);
  const pauseStateEl = document.getElementById('mng-pause-state');
  const resumeBtn = document.getElementById('btn-mng-resume-sla');
  const pauseBtn = document.getElementById('btn-mng-pause-sla');
  if (r.slaPaused) {
    pauseStateEl.innerHTML = `<span class="badge badge-sla-paused">SLA PAUSED</span> Reason: <strong>${escapeHtml(r.slaPaused.reason)}</strong> ${escapeHtml(r.slaPaused.details || '')} — paused by ${escapeHtml(r.slaPaused.pausedBy)} at ${formatDateTime(r.slaPaused.pausedAt)}`;
    resumeBtn.style.display = 'inline-flex';
    pauseBtn.style.display = 'none';
  } else {
    pauseStateEl.textContent = 'SLA timer is currently active. Pausing requires a mandatory reason code logged to admin_logs.';
    resumeBtn.style.display = 'none';
    pauseBtn.style.display = 'inline-flex';
  }
  document.getElementById('mng-pause-reason').value = '';
  document.getElementById('mng-pause-details').value = '';
  openModal('manage-ticket-modal');
}

document.getElementById('btn-mng-pause-sla').addEventListener('click', async () => {
  const ticketId = document.getElementById('mng-ticket-id').value;
  const reason = document.getElementById('mng-pause-reason').value;
  const details = document.getElementById('mng-pause-details').value.trim();
  if (!reason) {
    showToast('Select a mandatory SLA pause reason code first.', 'warning');
    return;
  }
  if (reason === 'Other — Specify' && !details) {
    showToast('Please specify the reason details when choosing "Other — Specify".', 'warning');
    return;
  }
  const session = getSession();
  await pauseTicketSla(ticketId, { reason, details, actorName: session?.name || 'Municipal Admin' });
  closeModal('manage-ticket-modal');
  showToast(`SLA paused on ${ticketId} (${reason}) and logged to immutable audit trail.`, 'info', 4800);
  await refreshAll();
});

document.getElementById('btn-mng-resume-sla').addEventListener('click', async () => {
  const ticketId = document.getElementById('mng-ticket-id').value;
  const session = getSession();
  await resumeTicketSla(ticketId, session?.name || 'Municipal Admin');
  closeModal('manage-ticket-modal');
  showToast(`SLA timer resumed for ${ticketId}.`, 'success');
  await refreshAll();
});

document.getElementById('btn-mng-rti').addEventListener('click', () => {
  const ticketId = document.getElementById('mng-ticket-id').value;
  closeModal('manage-ticket-modal');
  openRtiBriefModal(ticketId);
});

document.getElementById('manage-ticket-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const ticketId = document.getElementById('mng-ticket-id').value;
  const session = getSession();
  try {
    await adminUpdateTicket(
      ticketId,
      {
        status: document.getElementById('mng-status').value,
        contractorId: document.getElementById('mng-contractor').value || null,
        assignedOfficer: document.getElementById('mng-officer').value.trim()
      },
      session?.name || 'Municipal Admin'
    );
    closeModal('manage-ticket-modal');
    showToast(`Updated ${ticketId} and recorded immutable audit log entry.`, 'success');
    await refreshAll();
  } catch (err) {
    showToast(err.message, 'error', 6500);
  }
});

function renderCharts() {
  if (typeof Chart === 'undefined') return;
  const wards = ['Kondhwa', 'Shivajinagar', 'Bibwewadi', 'Hadapsar', 'Katraj', 'Mumbai', 'New Delhi'];
  const wardTotals = wards.map((w) => appData.reports.filter((r) => r.ward === w).length);
  const wardBreached = wards.map((w) =>
    appData.reports.filter((r) => r.ward === w && !['Resolved', 'Disputed'].includes(r.status) && evaluateSla(r).isBreached).length
  );

  const sevs = ['Missing Cover', 'Broken Lid', 'Overflow', 'Sinking Ring'];
  const sevCounts = sevs.map((s) => appData.reports.filter((r) => r.severity === s).length);

  const ranked = rankContractorsForTender(appData.contractors, appData.reports);

  Object.values(charts).forEach((ch) => ch.destroy());

  charts.wards = new Chart(document.getElementById('chart-wards'), {
    type: 'bar',
    data: {
      labels: wards,
      datasets: [
        { label: 'Total Tickets', data: wardTotals, backgroundColor: '#1D4ED8' },
        { label: 'SLA Breached', data: wardBreached, backgroundColor: '#B91C1C' }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom' } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
    }
  });

  charts.severity = new Chart(document.getElementById('chart-severity'), {
    type: 'doughnut',
    data: {
      labels: sevs,
      datasets: [{
        data: sevCounts,
        backgroundColor: ['#B91C1C', '#B45309', '#1D4ED8', '#0B2545']
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom' } }
    }
  });

  charts.contractors = new Chart(document.getElementById('chart-contractors'), {
    type: 'bar',
    data: {
      labels: ranked.map((c) => c.name),
      datasets: [{
        label: 'Composite Trust Score (1–5)',
        data: ranked.map((c) => c.metrics.score),
        backgroundColor: ranked.map((c) => c.metrics.score >= 4.2 ? '#15803D' : c.metrics.score < 3.0 ? '#B91C1C' : '#1D4ED8')
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { x: { min: 0, max: 5 } }
    }
  });
}

function renderTenders() {
  const ranked = rankContractorsForTender(appData.contractors, appData.reports);
  const tenderValByCon = (id) =>
    appData.tenders.filter((t) => t.contractorId === id).reduce((s, t) => s + Number(t.contractValueINR || 0), 0);

  document.getElementById('tender-rank-tbody').innerHTML = ranked.map((c, idx) => {
    const cls = c.eligibilityTier === 'preferred'
      ? 'badge-top'
      : c.eligibilityTier === 'probation'
      ? 'badge-probation'
      : c.eligibilityTier === 'restricted'
      ? 'badge-warranty'
      : 'badge-navy';
    return `
      <tr>
        <td><strong>#${idx + 1}</strong></td>
        <td><strong>${escapeHtml(c.name)}</strong><br /><span class="mono text-small text-muted">${escapeHtml(c.regNo)}</span></td>
        <td class="num"><strong>${c.metrics.score.toFixed(1)}</strong> <span class="stars">${renderStarsText(c.metrics.score)}</span></td>
        <td class="num">${c.metrics.onTimeRate}%</td>
        <td class="num">${c.metrics.citizenRating.toFixed(1)}★</td>
        <td class="num" style="color:${c.metrics.repeatFailureRate >= 12 ? 'var(--crimson)' : 'inherit'};">${c.metrics.repeatFailureRate}%</td>
        <td class="num">${formatINR(tenderValByCon(c.id))}</td>
        <td><span class="badge ${cls}">${escapeHtml(c.eligibility)}</span></td>
      </tr>
    `;
  }).join('');

  document.getElementById('tenders-tbody').innerHTML = appData.tenders.map((t) => `
    <tr>
      <td class="mono"><strong>${escapeHtml(t.id)}</strong></td>
      <td>${escapeHtml(t.title)}</td>
      <td>${escapeHtml(t.ward)}</td>
      <td>${escapeHtml(t.engineerInCharge)}</td>
      <td class="num">${formatINR(t.contractValueINR)}</td>
      <td class="mono">${escapeHtml(t.dlpExpiryDate)}</td>
      <td>${t.status === 'Active DLP' ? '<span class="badge badge-warranty">Active DLP</span>' : '<span class="badge badge-disputed">DLP Expired</span>'}</td>
    </tr>
  `).join('');
}

function renderLogs() {
  document.getElementById('logs-tbody').innerHTML = appData.logs.slice(0, 60).map((l) => `
    <tr>
      <td class="mono text-small">${escapeHtml(formatDateTime(l.timestamp))}</td>
      <td>${escapeHtml(l.actorRole)}</td>
      <td><span class="badge badge-navy">${escapeHtml(l.action)}</span></td>
      <td class="mono">${escapeHtml(l.ticketId || '—')}</td>
      <td class="text-small">${escapeHtml(l.details)}</td>
    </tr>
  `).join('');
}

// Bulk CSV Asset Upload
function parseCsvLine(line) {
  const result = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

document.getElementById('btn-download-csv-tpl').addEventListener('click', () => {
  exportToCsv(
    'manholeguard_assets_template.csv',
    ['id', 'road', 'lat', 'lng', 'type', 'coverMaterial', 'tenderId', 'contractorId', 'dlpExpiryDate', 'ward'],
    [
      ['MH-KND-199', 'Salunke Vihar Road Cross', '18.4841', '73.9012', 'Stormwater', 'Ductile Iron D400', 'PMC-TND-2025-KND-014', 'CON-01', '2028-06-30', ''],
      ['MH-KTH-499', 'Chandni Chowk Service Lane', '18.5082', '73.7815', 'Sewerage', 'Precast RCC', 'PMC-TND-2024-KTH-052', 'CON-02', '2027-12-31', '']
    ]
  );
});

document.getElementById('csv-asset-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  const area = document.getElementById('csv-preview-area');
  if (!file) return;
  const text = await file.text();
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) {
    area.innerHTML = '<div class="callout warning">CSV file must contain a header row and at least one asset row.</div>';
    return;
  }
  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  pendingCsvRows = lines.slice(1).map((line) => {
    const vals = parseCsvLine(line);
    const obj = {};
    headers.forEach((h, i) => { obj[h] = vals[i] ?? ''; });
    if (!obj.ward && obj.lat && obj.lng) {
      obj.ward = detectWardByCoords(Number(obj.lat), Number(obj.lng)).name;
      obj._autoWard = true;
    }
    return obj;
  }).filter((r) => r.id && r.lat && r.lng);

  area.innerHTML = `
    <div class="callout info">Parsed <strong>${pendingCsvRows.length}</strong> valid manhole asset row(s). Wards shown with <em>(auto)</em> were assigned automatically via nearest Pune ward centroid.</div>
    <div class="table-wrap mb-2">
      <table>
        <thead><tr><th>Asset ID</th><th>Ward</th><th>Road</th><th>Lat / Lng</th><th>Tender</th><th>DLP Expiry</th></tr></thead>
        <tbody>
          ${pendingCsvRows.slice(0, 15).map((r) => `
            <tr>
              <td class="mono">${escapeHtml(r.id)}</td>
              <td>${escapeHtml(r.ward)}${r._autoWard ? ' <span class="text-small text-muted">(auto)</span>' : ''}</td>
              <td>${escapeHtml(r.road)}</td>
              <td class="mono">${escapeHtml(r.lat)}, ${escapeHtml(r.lng)}</td>
              <td class="mono">${escapeHtml(r.tenderId || '—')}</td>
              <td class="mono">${escapeHtml(r.dlpExpiryDate || '—')}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
    <button type="button" class="btn btn-success" id="btn-confirm-csv-import">Confirm &amp; Import ${pendingCsvRows.length} Asset(s)</button>
  `;

  document.getElementById('btn-confirm-csv-import').addEventListener('click', async () => {
    const session = getSession();
    const res = await importManholesBulk(pendingCsvRows, session?.name || 'Municipal Admin');
    showToast(`Imported ${res.added} new assets (${res.updated} updated). Registry total: ${res.total}.`, 'success');
    area.innerHTML = `<div class="callout success">Import complete: <strong>${res.added}</strong> added, <strong>${res.updated}</strong> updated. View them on the <a href="map.html">Live Incident Map</a>.</div>`;
    await refreshAll();
  });
});

// Alert Hooks Config
function loadAlertForm() {
  const cfg = getAlertConfig();
  document.getElementById('alt-enabled').checked = cfg.enabled;
  document.getElementById('alt-webhook').value = cfg.webhookUrl;
  document.getElementById('alt-tg-token').value = cfg.telegramBotToken;
  document.getElementById('alt-tg-chat').value = cfg.telegramChatId;
  document.getElementById('alt-email').value = cfg.emailRecipients;
  document.getElementById('alt-live').checked = cfg.liveNetworkCalls;
}

function renderAlertHistory() {
  const list = getAlertHistory();
  const mount = document.getElementById('alert-history-list');
  if (!list.length) {
    mount.innerHTML = '<p class="text-muted mb-0">No critical alert dispatches recorded in this session yet.</p>';
    return;
  }
  mount.innerHTML = list.slice(0, 12).map((a) => `
    <div style="padding:0.55rem 0; border-bottom:1px solid var(--border-light);">
      <div class="flex-between">
        <strong>${escapeHtml(a.eventType)}</strong>
        <span class="badge badge-navy">${escapeHtml(a.mode)}</span>
      </div>
      <div class="text-muted"><span class="mono">${escapeHtml(a.ticketId)}</span> · ${escapeHtml(a.ward)} · ${escapeHtml(formatDateTime(a.timestamp))}</div>
      <div class="text-muted">${escapeHtml(a.channels)}</div>
    </div>
  `).join('');
}

document.getElementById('alert-config-form').addEventListener('submit', (e) => {
  e.preventDefault();
  saveAlertConfig({
    enabled: document.getElementById('alt-enabled').checked,
    webhookUrl: document.getElementById('alt-webhook').value,
    telegramBotToken: document.getElementById('alt-tg-token').value,
    telegramChatId: document.getElementById('alt-tg-chat').value,
    emailRecipients: document.getElementById('alt-email').value,
    liveNetworkCalls: document.getElementById('alt-live').checked
  });
  showToast('Alert hook configuration saved locally (no secrets committed to source).', 'success');
});

document.getElementById('btn-test-alert').addEventListener('click', async () => {
  const sample = appData.reports[0] || {
    ticketId: 'MG-PUNE-2026-TEST',
    severity: 'Missing Cover',
    ward: 'Kondhwa',
    landmark: 'Test Dispatch Location',
    lat: 18.4771,
    lng: 73.8907,
    slaDeadline: new Date().toISOString()
  };
  await dispatchCriticalAlert({ eventType: 'ADMIN_TEST_DISPATCH', report: sample, note: 'Manual connectivity test.' });
  renderAlertHistory();
  showToast('Test critical alert dispatched (see history panel).', 'success');
});

// Exports & Print & Reset
document.getElementById('btn-admin-export-csv').addEventListener('click', () => {
  exportToCsv(
    `manholeguard_admin_report_${new Date().toISOString().slice(0, 10)}.csv`,
    ['TicketID', 'Ward', 'Landmark', 'Severity', 'Status', 'SLA', 'DLP_Reopen', 'ContractorID', 'TenderID', 'Upvotes', 'Officer'],
    appData.reports.map((r) => [
      r.ticketId, r.ward, r.landmark, r.severity, r.status,
      evaluateSla(r).label, r.isDlpReopen ? 'YES' : 'NO', r.contractorId || '', r.tenderId || '',
      r.upvoteCount || 1, r.assignedOfficer || ''
    ])
  );
});

document.getElementById('btn-export-tender-csv').addEventListener('click', () => {
  const ranked = rankContractorsForTender(appData.contractors, appData.reports);
  exportToCsv(
    `manholeguard_tender_eligibility_${new Date().toISOString().slice(0, 10)}.csv`,
    ['Rank', 'Contractor', 'RegNo', 'TrustScore', 'OnTimeSLA_%', 'CitizenRating', 'DLP_Fail_%', 'Recommendation'],
    ranked.map((c, i) => [i + 1, c.name, c.regNo, c.metrics.score, c.metrics.onTimeRate, c.metrics.citizenRating, c.metrics.repeatFailureRate, c.eligibility])
  );
});

document.getElementById('btn-admin-print').addEventListener('click', () => window.print());

document.getElementById('btn-reset-demo').addEventListener('click', async () => {
  resetDemoData();
  await refreshAll();
  showToast('Local demo dataset restored to default PMC seed state.', 'info');
});

// Tabs
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.getAttribute('data-tab');
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.toggle('active', b === btn);
      b.setAttribute('aria-selected', String(b === btn));
    });
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.classList.toggle('active', p.id === target);
    });
    if (target === 'tab-analytics') setTimeout(renderCharts, 50);
  });
});

['adm-flt-ward', 'adm-flt-status'].forEach((id) => {
  document.getElementById(id).addEventListener('change', renderQueue);
});

// Auto-resume existing session
const existing = getSession();
if (existing) enterDashboard(existing);
