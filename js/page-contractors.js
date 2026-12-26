/**
 * ManholeGuard v2.0 — Contractor Leaderboard, Scorecard Drawer & Field Action Portal
 */

import {
  getAllData,
  submitContractorRepairProof,
  submitContractorDispute
} from './data-service.js';
import {
  checkRepairProximity,
  getCurrentPositionAsync
} from './geo-utils.js';
import { compressImageFile, validateVideoFile, formatBytes } from './media-utils.js';
import {
  rankContractorsForTender,
  evaluateSla,
  renderStarsText,
  formatINR
} from './scoring.js';
import {
  initChrome,
  escapeHtml,
  statusBadgeHtml,
  severityBadgeHtml,
  showToast,
  openModal,
  closeModal,
  exportToCsv
} from './ui-common.js';

initChrome('contractors');

let appData = { reports: [], manholes: [], contractors: [], tenders: [] };
let ranked = [];
let activeRepairTicket = null;
let repairGeoState = { verified: false, lat: null, lng: null, distanceMeters: null };
let repairPhotoObj = null;
let repairVideoObj = null;

async function refresh() {
  appData = await getAllData();
  ranked = rankContractorsForTender(appData.contractors, appData.reports);
  renderLeaderboard();
  renderPortalSelect();
  renderPortalTickets();
}

function barColor(pct) {
  if (pct >= 80) return 'var(--green)';
  if (pct >= 60) return 'var(--amber)';
  return 'var(--crimson)';
}

function renderLeaderboard() {
  const q = document.getElementById('con-search').value.trim().toLowerCase();
  const tier = document.getElementById('con-tier').value;
  const sortKey = document.getElementById('con-sort').value;

  let list = ranked.filter((c) => {
    if (tier !== 'ALL' && c.eligibilityTier !== tier) return false;
    if (q) {
      const hay = `${c.name} ${c.regNo} ${c.wardFocus}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  list = [...list].sort((a, b) => {
    if (sortKey === 'sla') return b.metrics.onTimeRate - a.metrics.onTimeRate;
    if (sortKey === 'citizen') return b.metrics.citizenRating - a.metrics.citizenRating;
    if (sortKey === 'dlp') return a.metrics.repeatFailureRate - b.metrics.repeatFailureRate;
    return b.metrics.score - a.metrics.score;
  });

  const mount = document.getElementById('scorecard-cards');
  mount.innerHTML = list.map((c, idx) => {
    const m = c.metrics;
    const dlpGoodPct = Math.max(0, 100 - m.repeatFailureRate * 3);
    const tierBadge = c.eligibilityTier === 'preferred'
      ? 'badge-top'
      : c.eligibilityTier === 'probation'
      ? 'badge-probation'
      : c.eligibilityTier === 'restricted'
      ? 'badge-warranty'
      : 'badge-navy';

    return `
      <article class="card">
        <div class="flex-between" style="align-items:flex-start;">
          <div>
            <div class="text-small text-muted">Rank #${idx + 1} · <span class="mono">${escapeHtml(c.regNo)}</span></div>
            <h3 style="margin:0.15rem 0;">${escapeHtml(c.name)}</h3>
            <div class="text-small text-muted">License: <span class="mono">${escapeHtml(c.regNo)}</span> · Tenure: ${escapeHtml(c.contractTenure || '—')} · Promised DLP: <strong>${c.dlpYears || 3} yrs</strong></div>
          </div>
          <div style="text-align:right; flex-shrink:0;">
            <div class="tabular" style="font-size:1.65rem; font-weight:700; color:var(--navy); line-height:1;">${m.score.toFixed(1)}<span style="font-size:0.9rem; color:var(--text-muted);"> / 5.0</span></div>
            <div class="stars" aria-label="${m.score} out of 5 stars">${renderStarsText(m.score)}</div>
          </div>
        </div>

        <div class="mt-1" style="display:flex; flex-wrap:wrap; gap:0.35rem;">
          ${c.badges.map((b) => `<span class="badge ${b.css}">${escapeHtml(b.label)}</span>`).join('')}
          <span class="badge ${tierBadge}">${escapeHtml(c.eligibility)}</span>
        </div>

        <div class="grid grid-2 mt-2" style="gap:0.75rem 1.1rem;">
          <div>
            <div class="flex-between text-small"><span>On-Time SLA</span><strong class="tabular">${m.onTimeRate}%</strong></div>
            <div class="score-bar-track"><div class="score-bar-fill" style="width:${m.onTimeRate}%; background:${barColor(m.onTimeRate)};"></div></div>
          </div>
          <div>
            <div class="flex-between text-small"><span>Citizen Rating (${m.ratingCount})</span><strong class="tabular">${m.citizenRating.toFixed(1)}★</strong></div>
            <div class="score-bar-track"><div class="score-bar-fill" style="width:${m.citizenRating * 20}%; background:${barColor(m.citizenRating * 20)};"></div></div>
          </div>
          <div>
            <div class="flex-between text-small"><span>DLP Repeat Failures</span><strong class="tabular" style="color:${m.repeatFailureRate >= 12 ? 'var(--crimson)' : 'inherit'};">${m.repeatFailureRate}% (${m.dlpFailures})</strong></div>
            <div class="score-bar-track"><div class="score-bar-fill" style="width:${dlpGoodPct}%; background:${m.repeatFailureRate >= 12 ? 'var(--crimson)' : 'var(--green)'};"></div></div>
          </div>
          <div>
            <div class="flex-between text-small"><span>Evidence Quality</span><strong class="tabular">${m.evidenceQuality}%</strong></div>
            <div class="score-bar-track"><div class="score-bar-fill" style="width:${m.evidenceQuality}%; background:${barColor(m.evidenceQuality)};"></div></div>
          </div>
        </div>

        <div class="flex-between mt-2" style="padding-top:0.75rem; border-top:1px solid var(--border-light);">
          <span class="text-small text-muted tabular">Closed: <strong>${m.totalClosed}</strong> · Active: <strong>${m.activeAssigned}</strong> · Live SLA Breaches: <strong style="color:${m.activeBreaches ? 'var(--crimson)' : 'inherit'};">${m.activeBreaches}</strong></span>
          <button type="button" class="btn btn-outline btn-sm" data-view-con="${escapeHtml(c.id)}">View Tenders &amp; History</button>
        </div>
      </article>
    `;
  }).join('') || '<div class="card text-muted">No contractors match the selected filters.</div>';

  mount.querySelectorAll('[data-view-con]').forEach((btn) => {
    btn.addEventListener('click', () => openContractorModal(btn.getAttribute('data-view-con')));
  });
}

function openContractorModal(contractorId) {
  const c = ranked.find((x) => x.id === contractorId);
  if (!c) return;
  const tenders = appData.tenders.filter((t) => t.contractorId === contractorId);
  const tickets = appData.reports.filter((r) => r.contractorId === contractorId);

  document.getElementById('con-modal-title').textContent = `${c.name} — Detailed Scorecard`;
  document.getElementById('con-modal-body').innerHTML = `
    <dl class="kv-list mb-2">
      <dt>Registration No.</dt><dd class="mono">${escapeHtml(c.regNo)}</dd>
      <dt>Composite Trust Score</dt><dd><strong>${c.metrics.score.toFixed(1)} / 5.0</strong> <span class="stars">${renderStarsText(c.metrics.score)}</span></dd>
      <dt>Tender Recommendation</dt><dd><strong>${escapeHtml(c.eligibility)}</strong></dd>
      <dt>Contact &amp; Lead</dt><dd>${escapeHtml(c.engineerInCharge)} · ${escapeHtml(c.contactEmail)} · ${escapeHtml(c.phone)}</dd>
      <dt>Specialties</dt><dd>${escapeHtml((c.specialties || []).join(', '))}</dd>
    </dl>

    <h4>Linked Municipal Tenders (${tenders.length})</h4>
    <div class="table-wrap mb-2">
      <table>
        <thead><tr><th>Tender ID</th><th>Title</th><th>Ward</th><th class="num">Value (INR)</th><th>DLP Expiry</th></tr></thead>
        <tbody>
          ${tenders.map((t) => `
            <tr>
              <td class="mono">${escapeHtml(t.id)}</td>
              <td>${escapeHtml(t.title)}</td>
              <td>${escapeHtml(t.ward)}</td>
              <td class="num">${formatINR(t.contractValueINR)}</td>
              <td class="mono">${escapeHtml(t.dlpExpiryDate)}</td>
            </tr>
          `).join('') || '<tr><td colspan="5" class="text-muted">No active tender records.</td></tr>'}
        </tbody>
      </table>
    </div>

    <h4>Live Field Ticket History (${tickets.length})</h4>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Ticket ID</th><th>Landmark</th><th>Status</th><th>DLP</th><th>Citizen Rating</th></tr></thead>
        <tbody>
          ${tickets.map((r) => `
            <tr>
              <td class="mono">${escapeHtml(r.ticketId)}</td>
              <td>${escapeHtml(r.landmark)}</td>
              <td>${statusBadgeHtml(r.status)}</td>
              <td>${r.isDlpReopen ? '<span class="badge badge-warranty">Warranty</span>' : '—'}</td>
              <td>${r.citizenVerification ? `<span class="stars">${renderStarsText(r.citizenVerification.rating)}</span> (${r.citizenVerification.rating}/5)` : '—'}</td>
            </tr>
          `).join('') || '<tr><td colspan="5" class="text-muted">No live tickets assigned.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
  openModal('contractor-modal');
}

function renderPortalSelect() {
  const sel = document.getElementById('portal-contractor-select');
  const prev = sel.value;
  sel.innerHTML = ranked.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} (${c.metrics.score.toFixed(1)}★)</option>`).join('');
  if (prev && ranked.some((c) => c.id === prev)) sel.value = prev;
}

function renderPortalTickets() {
  const conId = document.getElementById('portal-contractor-select').value;
  const con = ranked.find((c) => c.id === conId);
  if (!con) return;

  document.getElementById('portal-contractor-summary').innerHTML =
    `Trust Score: <strong>${con.metrics.score.toFixed(1)}/5.0</strong> · Status: <strong>${escapeHtml(con.eligibility)}</strong>`;

  const tickets = appData.reports.filter((r) => r.contractorId === conId);
  document.getElementById('portal-ticket-count').textContent = `${tickets.length} ticket(s)`;

  const tbody = document.getElementById('portal-tickets-tbody');
  tbody.innerHTML = tickets.map((r) => {
    const sla = evaluateSla(r);
    const canAct = ['Open', 'Assigned', 'Under Repair'].includes(r.status);
    return `
      <tr>
        <td class="mono"><strong>${escapeHtml(r.ticketId)}</strong></td>
        <td><strong>${escapeHtml(r.ward)}</strong><br /><span class="text-small text-muted">${escapeHtml(r.landmark)}</span></td>
        <td>${severityBadgeHtml(r.severity)}<div class="mt-1"><span class="sla-timer ${sla.cssClass}">${escapeHtml(sla.label)}</span></div></td>
        <td>
          ${statusBadgeHtml(r.status)}
          ${r.isDlpReopen ? '<div class="mt-1"><span class="badge badge-warranty">DLP Warranty</span></div>' : ''}
        </td>
        <td>
          ${canAct
            ? `<div class="btn-group">
                 <button type="button" class="btn btn-success btn-sm" data-repair-id="${escapeHtml(r.ticketId)}">Upload Repair Proof</button>
                 <button type="button" class="btn btn-outline btn-sm" data-dispute-id="${escapeHtml(r.ticketId)}">Wrong Dept Dispute</button>
               </div>`
            : `<span class="text-small text-muted">${r.status === 'Repaired' ? 'Awaiting citizen verify' : r.status === 'Disputed' ? `Disputed (${escapeHtml(r.dispute?.department || '')})` : 'Closed'}</span>`
          }
        </td>
      </tr>
    `;
  }).join('') || '<tr><td colspan="5" class="text-muted">No tickets currently assigned to this contractor.</td></tr>';

  tbody.querySelectorAll('[data-repair-id]').forEach((btn) => {
    btn.addEventListener('click', () => openRepairModal(btn.getAttribute('data-repair-id')));
  });
  tbody.querySelectorAll('[data-dispute-id]').forEach((btn) => {
    btn.addEventListener('click', () => openDisputeModal(btn.getAttribute('data-dispute-id')));
  });
}

function openRepairModal(ticketId) {
  activeRepairTicket = appData.reports.find((r) => r.ticketId === ticketId);
  if (!activeRepairTicket) return;
  repairGeoState = { verified: false, lat: null, lng: null, distanceMeters: null };
  repairPhotoObj = null;
  repairVideoObj = null;

  document.getElementById('repair-proof-form').reset();
  document.getElementById('repair-ticket-id').value = ticketId;
  document.getElementById('repair-error').textContent = '';
  document.getElementById('repair-photo-meta').textContent = 'Mandatory proof (compressed)';
  document.getElementById('repair-video-meta').textContent = 'Max 15 sec / 15 MB';
  document.getElementById('repair-gps-status').textContent = 'Click "Verify Current GPS" or enable Desktop Demo Override to test from a workstation.';
  document.getElementById('repair-ticket-info').innerHTML = `
    <strong class="mono">${escapeHtml(activeRepairTicket.ticketId)}</strong> — ${escapeHtml(activeRepairTicket.landmark)} (${escapeHtml(activeRepairTicket.ward)})<br />
    Target Coordinates: <span class="mono">${activeRepairTicket.lat.toFixed(5)}, ${activeRepairTicket.lng.toFixed(5)}</span> (must be within <strong>50m</strong>)
  `;
  openModal('repair-modal');
}

document.getElementById('btn-verify-gps').addEventListener('click', async () => {
  if (!activeRepairTicket) return;
  const statusEl = document.getElementById('repair-gps-status');
  statusEl.textContent = 'Checking browser GPS proximity…';
  try {
    const pos = await getCurrentPositionAsync();
    const check = checkRepairProximity(pos.lat, pos.lng, activeRepairTicket.lat, activeRepairTicket.lng);
    repairGeoState = { verified: check.withinLimit, lat: pos.lat, lng: pos.lng, distanceMeters: check.distanceMeters };
    statusEl.innerHTML = check.withinLimit
      ? `<span class="text-success"><strong>GPS Verified:</strong> You are ${check.distanceMeters}m from the manhole (within 50m lock).</span>`
      : `<span class="text-danger"><strong>Outside 50m Lock:</strong> You are ${check.distanceMeters}m away. Move closer or enable Desktop Demo Override for testing.</span>`;
  } catch (err) {
    statusEl.innerHTML = `<span class="text-danger">${escapeHtml(err.message)}</span>`;
  }
});

document.getElementById('repair-photo').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) { repairPhotoObj = null; return; }
  try {
    repairPhotoObj = await compressImageFile(f);
    document.getElementById('repair-photo-meta').textContent = `Ready: ${formatBytes(repairPhotoObj.compressedBytes)} (compressed)`;
  } catch (err) {
    showToast(err.message, 'error');
    e.target.value = '';
  }
});

document.getElementById('repair-video').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) { repairVideoObj = null; return; }
  try {
    repairVideoObj = await validateVideoFile(f);
    document.getElementById('repair-video-meta').textContent = `Ready: ${repairVideoObj.duration}s (${formatBytes(repairVideoObj.bytes)})`;
  } catch (err) {
    showToast(err.message, 'error');
    e.target.value = '';
  }
});

document.getElementById('repair-proof-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('repair-error');
  errEl.textContent = '';

  const demoOverride = document.getElementById('chk-demo-override').checked;
  if (!repairGeoState.verified && !demoOverride) {
    errEl.textContent = '50m GPS Lock required: verify you are within 50m of the manhole, or check Desktop Demo Override for testing.';
    return;
  }
  if (!repairPhotoObj) {
    errEl.textContent = 'Mandatory after-repair photo proof is required.';
    return;
  }

  const progWrap = document.getElementById('repair-progress-wrap');
  const progFill = document.getElementById('repair-progress-fill');
  const progPct = document.getElementById('repair-progress-pct');
  progWrap.style.display = 'block';

  await submitContractorRepairProof(
    activeRepairTicket.ticketId,
    {
      note: document.getElementById('repair-note').value.trim(),
      photo: repairPhotoObj,
      video: repairVideoObj,
      contractorLat: repairGeoState.lat ?? activeRepairTicket.lat,
      contractorLng: repairGeoState.lng ?? activeRepairTicket.lng,
      distanceMeters: repairGeoState.distanceMeters ?? (demoOverride ? 0 : null),
      geoVerified: repairGeoState.verified,
      demoOverride: demoOverride && !repairGeoState.verified
    },
    (pct) => {
      progFill.style.width = `${pct}%`;
      progPct.textContent = `${pct}%`;
      if (pct >= 100) progFill.classList.add('done');
    }
  );

  progWrap.style.display = 'none';
  closeModal('repair-modal');
  showToast(`Repair proof submitted for ${activeRepairTicket.ticketId}. Now awaiting citizen verification!`, 'success');
  await refresh();
});

function openDisputeModal(ticketId) {
  document.getElementById('dispute-form').reset();
  document.getElementById('dispute-ticket-id').value = ticketId;
  openModal('dispute-modal');
}

document.getElementById('dispute-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const ticketId = document.getElementById('dispute-ticket-id').value;
  const dept = document.getElementById('dispute-dept').value;
  const reason = document.getElementById('dispute-reason').value.trim();
  const proofFile = document.getElementById('dispute-proof').files[0];

  await submitContractorDispute(ticketId, {
    department: dept,
    reason,
    proofLabel: proofFile ? proofFile.name : 'utility_transfer_proof.jpg'
  });

  closeModal('dispute-modal');
  showToast(`Utility transfer dispute filed for ${ticketId} -> ${dept}.`, 'info');
  await refresh();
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
  });
});

// Filters & Export
['con-search', 'con-tier', 'con-sort'].forEach((id) => {
  document.getElementById(id).addEventListener('input', renderLeaderboard);
  document.getElementById(id).addEventListener('change', renderLeaderboard);
});
document.getElementById('portal-contractor-select').addEventListener('change', renderPortalTickets);

document.getElementById('btn-export-scorecards').addEventListener('click', () => {
  exportToCsv(
    `manholeguard_contractor_scorecards_${new Date().toISOString().slice(0, 10)}.csv`,
    ['Rank', 'ContractorID', 'Name', 'RegNo', 'CompositeScore', 'OnTimeSLA_%', 'CitizenRating', 'DLP_RepeatFail_%', 'EvidenceQuality_%', 'Eligibility'],
    ranked.map((c, i) => [
      i + 1, c.id, c.name, c.regNo, c.metrics.score,
      c.metrics.onTimeRate, c.metrics.citizenRating, c.metrics.repeatFailureRate,
      c.metrics.evidenceQuality, c.eligibility
    ])
  );
});

refresh();
