/**
 * ManholeGuard™ v2.0 — Tier 2 Ward-Scoped Contractor Portal
 */

import { getAllData, submitContractorRepairProof } from './data-service.js';
import { checkRepairProximity, getCurrentPositionAsync, formatCoords } from './geo-utils.js';
import { compressImageFile, validateVideoFile, formatBytes } from './media-utils.js';
import { computeContractorScorecard, renderStarsText } from './scoring.js';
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
  showToast,
  openModal,
  closeModal
} from './ui-common.js';

initChrome('contractor');

const SESSION_KEY = 'mg_contractor_session';
// Demo ward-scoped contractor accounts (Illustrative Pilot Dataset)
const DEMO_ACCOUNTS = {
  'CON-01': { pass: 'KND@2026', ward: 'Kondhwa' },
  'CON-02': { pass: 'SHV@2026', ward: 'Shivajinagar' },
  'CON-03': { pass: 'BBW@2026', ward: 'Bibwewadi' },
  'CON-04': { pass: 'HDP@2026', ward: 'Hadapsar' },
  'CON-05': { pass: 'KTJ@2026', ward: 'Katraj' }
};

let appData = { reports: [], contractors: [], tenders: [] };
let currentSession = null;
let activeTicket = null;
let geoState = { verified: false, lat: null, lng: null, distanceMeters: null };
let afterPhotoObj = null;
let afterVideoObj = null;

function getSession() {
  try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; }
}

function setSession(obj) {
  currentSession = obj;
  if (obj) sessionStorage.setItem(SESSION_KEY, JSON.stringify(obj));
  else sessionStorage.removeItem(SESSION_KEY);
}

// Quick demo autofill buttons
document.querySelectorAll('[data-demo-con]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.getElementById('con-login-id').value = btn.getAttribute('data-demo-con');
    document.getElementById('con-login-pass').value = btn.getAttribute('data-demo-pass');
  });
});

document.getElementById('con-login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('con-login-id').value.trim().toUpperCase();
  const pass = document.getElementById('con-login-pass').value;
  const errEl = document.getElementById('con-auth-error');
  errEl.textContent = '';

  const acct = DEMO_ACCOUNTS[id];
  if (!acct || acct.pass !== pass) {
    errEl.textContent = 'Invalid Contractor ID or password. Use one of the demo ward accounts below.';
    return;
  }
  await enterPortal({ contractorId: id, ward: acct.ward });
});

document.getElementById('btn-cp-logout').addEventListener('click', () => {
  setSession(null);
  document.getElementById('con-portal-shell').style.display = 'none';
  document.getElementById('con-auth-gate').style.display = 'block';
});

async function enterPortal(session) {
  setSession(session);
  document.getElementById('con-auth-gate').style.display = 'none';
  document.getElementById('con-portal-shell').style.display = 'block';
  await refresh();
}

async function refresh() {
  if (!currentSession) return;
  appData = await getAllData();
  const conRaw = appData.contractors.find((c) => c.id === currentSession.contractorId);
  if (!conRaw) return;
  const card = computeContractorScorecard(conRaw, appData.reports);

  // Strictly scoped to this contractor's assigned ward/area
  const wardTickets = appData.reports.filter(
    (r) => String(r.ward || '').toLowerCase() === currentSession.ward.toLowerCase()
  );

  document.getElementById('cp-ward-badge').textContent = currentSession.ward;
  document.getElementById('cp-scope-text').textContent = `${currentSession.ward} Ward`;
  document.getElementById('cp-contractor-name').textContent = card.name;
  document.getElementById('cp-contractor-meta').textContent =
    `License: ${card.regNo} · Tenure: ${card.contractTenure || '—'} · Promised DLP: ${card.dlpYears || 3} Years · Engineer: ${card.engineerInCharge}`;

  document.getElementById('cp-kpi-open').textContent = wardTickets.filter((r) => ['Open', 'Assigned', 'Under Repair'].includes(r.status)).length;
  document.getElementById('cp-kpi-dlp').textContent = card.metrics.dlpFailures;
  document.getElementById('cp-kpi-score').textContent = `${card.metrics.score.toFixed(1)} / 5`;
  document.getElementById('cp-kpi-stars').textContent = renderStarsText(card.metrics.score);
  document.getElementById('cp-kpi-elig').textContent = card.eligibility;
  document.getElementById('cp-ticket-count').textContent = `${wardTickets.length} ticket(s) in ${currentSession.ward}`;

  const mount = document.getElementById('cp-tickets-list');
  if (!wardTickets.length) {
    mount.innerHTML = '<p class="text-muted mb-0">No tickets currently registered in your assigned ward.</p>';
    return;
  }

  mount.innerHTML = wardTickets.map((r) => {
    const canSubmit = ['Open', 'Assigned', 'Under Repair'].includes(r.status);
    return `
      <article class="card mb-2" style="box-shadow:none; border-left:4px solid var(--navy);">
        <div class="flex-between">
          <div>
            <strong class="mono" style="font-size:1rem;">${escapeHtml(r.ticketId)}</strong>
            <div class="text-small text-muted">${escapeHtml(r.landmark)} · <span class="mono">${formatCoords(r.lat, r.lng)}</span></div>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:0.35rem;">
            ${statusBadgeHtml(r.status)}
            ${severityBadgeHtml(r.severity)}
            ${renderSlaBadgeHtml(r)}
            ${r.isDlpReopen ? '<span class="badge badge-warranty">DLP Warranty Re-open</span>' : ''}
            ${renderDlpCostBadgeHtml(r)}
            ${(r.upvotes || r.upvoteCount || 1) >= 3 ? `<span class="badge badge-escalated">${r.upvotes || r.upvoteCount} Upvotes — Escalated</span>` : ''}
          </div>
        </div>
        <p class="text-small mt-1 mb-1">${escapeHtml(r.description)}</p>
        <div class="mb-1">${renderThumbnailsHtml(r)}</div>
        ${renderBeforeAfterHtml(r)}
        <div class="btn-group mt-2">
          ${canSubmit ? `<button type="button" class="btn btn-success btn-sm" data-cp-repair="${escapeHtml(r.ticketId)}">Upload Repair Completed (After)</button>` : ''}
          <button type="button" class="btn btn-outline btn-sm" data-cp-rti="${escapeHtml(r.ticketId)}">Download Official Brief (PDF/Print)</button>
        </div>
      </article>
    `;
  }).join('');

  mount.querySelectorAll('[data-cp-repair]').forEach((b) => {
    b.addEventListener('click', () => openRepairModal(b.getAttribute('data-cp-repair')));
  });
  mount.querySelectorAll('[data-cp-rti]').forEach((b) => {
    b.addEventListener('click', () => openRtiBriefModal(b.getAttribute('data-cp-rti')));
  });
}

function openRepairModal(ticketId) {
  activeTicket = appData.reports.find((r) => r.ticketId === ticketId);
  if (!activeTicket) return;
  geoState = { verified: false, lat: null, lng: null, distanceMeters: null };
  afterPhotoObj = null;
  afterVideoObj = null;
  document.getElementById('cp-repair-form').reset();
  document.getElementById('cp-rep-ticket-id').value = ticketId;
  document.getElementById('cp-rep-error').textContent = '';
  document.getElementById('cp-rep-photo-meta').textContent = 'Target ~100–200 KB · Saved directly under afterPhotoUrl';
  document.getElementById('cp-rep-photo-gps').innerHTML = '';
  document.getElementById('cp-rep-photo-preview').innerHTML = '';
  document.getElementById('cp-rep-video-meta').textContent = 'Direct Spark-plan upload saved as base64 Data URL (videoUrl)';
  document.getElementById('cp-rep-video-preview').innerHTML = '';
  document.getElementById('cp-gps-status').textContent = 'Checks whether your current GPS is within 100 meters of the original hazard pin.';
  document.getElementById('cp-rep-info').innerHTML =
    `<strong class="mono">${escapeHtml(activeTicket.ticketId)}</strong> — ${escapeHtml(activeTicket.landmark)}<br />Original pin: <span class="mono">${formatCoords(activeTicket.lat, activeTicket.lng)}</span>`;
  openModal('cp-repair-modal');
}

document.getElementById('btn-cp-gps').addEventListener('click', async () => {
  if (!activeTicket) return;
  const el = document.getElementById('cp-gps-status');
  el.textContent = 'Acquiring device GPS…';
  try {
    const pos = await getCurrentPositionAsync();
    const check = checkRepairProximity(pos.lat, pos.lng, activeTicket.lat, activeTicket.lng, 100);
    geoState = { verified: check.withinLimit, lat: pos.lat, lng: pos.lng, distanceMeters: check.distanceMeters };
    el.innerHTML = check.withinLimit
      ? `<span class="text-success"><strong>GPS Verified:</strong> ${check.distanceMeters}m from original hazard pin (within 100m).</span>`
      : `<span class="text-danger"><strong>Flagged:</strong> ${check.distanceMeters}m from original pin (&gt; 100m). You may still attach proof with override flagged.</span>`;
  } catch (err) {
    el.innerHTML = `<span class="text-danger">${escapeHtml(err.message)}</span>`;
  }
});

document.getElementById('cp-rep-photo').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  const prev = document.getElementById('cp-rep-photo-preview');
  const gpsBox = document.getElementById('cp-rep-photo-gps');
  prev.innerHTML = '';
  gpsBox.innerHTML = '';
  if (!f) { afterPhotoObj = null; return; }
  try {
    afterPhotoObj = await compressImageFile(f);
    document.getElementById('cp-rep-photo-meta').textContent = `Ready: ${formatBytes(afterPhotoObj.compressedBytes)} (compressed base64)`;
    prev.innerHTML = `
      <div class="media-thumb">
        <img src="${afterPhotoObj.dataUrl}" alt="After-repair photo preview" />
        <div class="media-thumb-meta"><span>${formatBytes(afterPhotoObj.compressedBytes)}</span><span>${afterPhotoObj.width}×${afterPhotoObj.height}</span></div>
      </div>
    `;
    // Auto-capture live GPS coordinates on photo selection
    gpsBox.innerHTML = `<span class="gps-status-pill gps-pill-manual">Checking device GPS…</span>`;
    try {
      const pos = await getCurrentPositionAsync();
      const check = checkRepairProximity(pos.lat, pos.lng, activeTicket.lat, activeTicket.lng, 100);
      geoState = { verified: check.withinLimit, lat: pos.lat, lng: pos.lng, distanceMeters: check.distanceMeters };
      gpsBox.innerHTML = check.withinLimit
        ? `<span class="gps-status-pill gps-pill-verified">GPS Verified</span> <span class="mono text-small">${formatCoords(pos.lat, pos.lng)} (${check.distanceMeters}m from pin)</span>`
        : `<span class="gps-status-pill gps-pill-needed">Manual Pin</span> <span class="mono text-small">${formatCoords(pos.lat, pos.lng)} (${check.distanceMeters}m away &gt; 100m)</span>`;
      document.getElementById('cp-gps-status').innerHTML = check.withinLimit
        ? `<span class="text-success"><strong>GPS Verified:</strong> ${check.distanceMeters}m from original hazard pin.</span>`
        : `<span class="text-danger"><strong>Flagged:</strong> ${check.distanceMeters}m away (&gt; 100m). Use Desktop Override if testing remotely.</span>`;
    } catch {
      gpsBox.innerHTML = `<span class="gps-status-pill gps-pill-needed">Location Permission Needed</span> <span class="text-small text-muted">Enable GPS or check Desktop Override below.</span>`;
    }
  } catch (err) {
    showToast(err.message, 'error');
    e.target.value = '';
  }
});

document.getElementById('cp-rep-video').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  const prev = document.getElementById('cp-rep-video-preview');
  prev.innerHTML = '';
  if (afterVideoObj?.objectUrl) URL.revokeObjectURL(afterVideoObj.objectUrl);
  afterVideoObj = null;
  if (!f) return;
  try {
    afterVideoObj = await validateVideoFile(f);
    document.getElementById('cp-rep-video-meta').textContent = `Ready: ${formatBytes(afterVideoObj.bytes)} (${afterVideoObj.duration}s)`;
    prev.innerHTML = `
      <div class="media-thumb">
        <video src="${afterVideoObj.objectUrl}" controls muted playsinline></video>
        <div class="media-thumb-meta"><span>${formatBytes(afterVideoObj.bytes)}</span><span>${afterVideoObj.duration}s</span></div>
      </div>
    `;
  } catch (err) {
    showToast(err.message, 'error', 6000);
    document.getElementById('cp-rep-video-meta').innerHTML = `<span class="text-danger"><strong>${escapeHtml(err.message)}</strong></span>`;
    e.target.value = '';
  }
});

document.getElementById('cp-repair-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('cp-rep-error');
  errEl.textContent = '';

  const override = document.getElementById('cp-chk-override').checked;
  if (!geoState.verified && !override && geoState.distanceMeters === null) {
    errEl.textContent = 'Please check device GPS proximity or enable Desktop Override (flagged) before submitting.';
    return;
  }
  if (!afterPhotoObj) {
    errEl.textContent = 'After-Repair photo is required.';
    return;
  }

  await submitContractorRepairProof(activeTicket.ticketId, {
    note: document.getElementById('cp-rep-note').value.trim(),
    photo: afterPhotoObj,
    video: afterVideoObj,
    contractorLat: geoState.lat ?? activeTicket.lat,
    contractorLng: geoState.lng ?? activeTicket.lng,
    distanceMeters: geoState.distanceMeters ?? (override ? 0 : null),
    geoVerified: geoState.verified,
    demoOverride: override && !geoState.verified,
    nextStatus: 'Ready for Officer Verification'
  });

  closeModal('cp-repair-modal');
  showToast(`Ticket ${activeTicket.ticketId} marked "Ready for Officer Verification" with After photo saved!`, 'success', 5000);
  await refresh();
});

window.addEventListener('mg:data-changed', refresh);

const existing = getSession();
if (existing && DEMO_ACCOUNTS[existing.contractorId]) {
  enterPortal(existing);
}
