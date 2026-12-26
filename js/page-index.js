/**
 * ManholeGuard v2.0 — Public Reporting, 20m Clustering & Citizen Verification Page
 */

import {
  getAllData,
  submitCitizenReport,
  submitCitizenVerification,
  confirmUpvoteDuplicate,
  saveOfflineDraft
} from './data-service.js';
import {
  PUNE_CENTER,
  isWithinIndia,
  detectWardByCoords,
  findDuplicateReport,
  findNearestManhole,
  isWithinDlp,
  getCurrentPositionAsync,
  reverseGeocode,
  formatCoords
} from './geo-utils.js';
import {
  compressImageFile,
  validateVideoFile,
  formatBytes
} from './media-utils.js';
import { evaluateSla, isWithinReopenWindow, formatINR, renderStarsText } from './scoring.js';
import {
  initChrome,
  escapeHtml,
  statusBadgeHtml,
  severityBadgeHtml,
  renderSlaBadgeHtml,
  renderDlpCostBadgeHtml,
  renderBeforeAfterHtml,
  openRtiBriefModal,
  openReopenModal,
  formatDateTime,
  showToast,
  openModal
} from './ui-common.js';
import { getLang } from './i18n.js';

initChrome('index');

let appData = { reports: [], manholes: [], contractors: [], tenders: [], logs: [] };
let pickerMap = null;
let pickerMarker = null;
let clusterCircle = null;
let selectedPhoto = null;
let selectedVideo = null;
let activeLookupId = null;

async function loadState() {
  appData = await getAllData();
  renderKpis();
  renderPendingVerifyList();
  if (activeLookupId) renderTicketLookup(activeLookupId);
}

function renderKpis() {
  const reports = appData.reports;
  const openCount = reports.filter((r) => ['Open', 'Assigned', 'Under Repair'].includes(r.status)).length;
  const breachedCount = reports.filter((r) => !['Resolved', 'Disputed'].includes(r.status) && !evaluateSla(r).isPaused && evaluateSla(r).isBreached).length;
  const pendingVerify = reports.filter((r) => r.status === 'Repaired' || r.status === 'Ready for Officer Verification').length;
  const resolvedCount = reports.filter((r) => r.status === 'Resolved').length;

  document.getElementById('kpi-open').textContent = openCount;
  document.getElementById('kpi-breached').textContent = breachedCount;
  document.getElementById('kpi-pending-verify').textContent = pendingVerify;
  document.getElementById('kpi-resolved').textContent = resolvedCount;
  document.getElementById('pending-verify-badge').textContent = pendingVerify;
}

function renderPendingVerifyList() {
  const container = document.getElementById('pending-verify-list');
  const pending = appData.reports.filter((r) => r.status === 'Repaired' || r.status === 'Ready for Officer Verification');
  if (!pending.length) {
    container.innerHTML = '<p class="text-muted mb-0">No repairs are currently awaiting citizen verification.</p>';
    return;
  }
  container.innerHTML = pending.map((r) => `
    <div style="padding:0.65rem 0; border-bottom:1px solid var(--border-light);">
      <div class="flex-between">
        <strong class="mono">${escapeHtml(r.ticketId)}</strong>
        ${severityBadgeHtml(r.severity)}
      </div>
      <div class="text-muted mt-1">${escapeHtml(r.ward)} · ${escapeHtml(r.landmark)}</div>
      <div class="mt-1">
        <button type="button" class="btn btn-primary btn-sm" data-verify-jump="${escapeHtml(r.ticketId)}">Review Proof &amp; Rate</button>
      </div>
    </div>
  `).join('');

  container.querySelectorAll('[data-verify-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-verify-jump');
      document.getElementById('lookup-id').value = id;
      renderTicketLookup(id);
      document.getElementById('ticket-lookup-result').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  });
}

function initPickerMap() {
  pickerMap = L.map('picker-map').setView([PUNE_CENTER.lat, PUNE_CENTER.lng], 12);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19
  }).addTo(pickerMap);

  pickerMap.on('click', async (e) => {
    await applyCoordinates(e.latlng.lat, e.latlng.lng, 'Selected from map pin');
  });

  // Render subtle reference pins for existing active reports so users can visualize 20m clusters
  for (const r of appData.reports) {
    if (['Resolved', 'Disputed'].includes(r.status)) continue;
    L.circleMarker([r.lat, r.lng], {
      radius: 6,
      color: '#B91C1C',
      fillColor: '#EF4444',
      fillOpacity: 0.7,
      weight: 1.5
    })
      .bindTooltip(`${r.ticketId} (${r.severity})`)
      .addTo(pickerMap);
  }
}

function updatePickerMarker(lat, lng) {
  if (!pickerMap) return;
  if (pickerMarker) pickerMap.removeLayer(pickerMarker);
  if (clusterCircle) pickerMap.removeLayer(clusterCircle);

  pickerMarker = L.marker([lat, lng]).addTo(pickerMap);
  clusterCircle = L.circle([lat, lng], {
    radius: 20,
    color: '#1D4ED8',
    fillColor: '#93C5FD',
    fillOpacity: 0.25,
    weight: 1.5
  }).addTo(pickerMap);
  pickerMap.setView([lat, lng], Math.max(pickerMap.getZoom(), 16));
}

async function applyCoordinates(lat, lng, sourceLabel) {
  const latNum = Number(lat.toFixed(6));
  const lngNum = Number(lng.toFixed(6));
  document.getElementById('rep-lat').value = latNum;
  document.getElementById('rep-lng').value = lngNum;

  const wardInfo = detectWardByCoords(latNum, lngNum);
  document.getElementById('rep-ward').value = wardInfo.name;
  updatePickerMarker(latNum, lngNum);
  evaluateGeoPrechecks(latNum, lngNum);

  const statusEl = document.getElementById('geo-status-text');
  statusEl.textContent = `${sourceLabel} (${formatCoords(latNum, lngNum)}) · Routed to ${wardInfo.name} Ward. Looking up road address…`;

  const rev = await reverseGeocode(latNum, lngNum);
  const lmInput = document.getElementById('rep-landmark');
  if (!lmInput.value.trim() || lmInput.dataset.autoFilled === 'true') {
    lmInput.value = rev.address;
    lmInput.dataset.autoFilled = 'true';
  }
  statusEl.textContent = `${sourceLabel} · ${wardInfo.officer}`;
}

function evaluateGeoPrechecks(lat, lng) {
  const area = document.getElementById('geo-alerts-area');
  const html = [];

  const dup = findDuplicateReport(lat, lng, appData.reports);
  if (dup) {
    html.push(`
      <div class="callout warning">
        <strong>This hazard is already reported (Ticket #${escapeHtml(dup.report.ticketId)}) — ${dup.distanceMeters}m away</strong><br />
        Severity: <strong>${escapeHtml(dup.report.severity)}</strong> · Status: ${statusBadgeHtml(dup.report.status)} · Confirmations: <strong>${dup.report.upvotes || dup.report.upvoteCount || 1}</strong><br />
        <div class="btn-group mt-1">
          <button type="button" class="btn btn-navy btn-sm" id="btn-dup-plus-one" data-plus-id="${escapeHtml(dup.report.ticketId)}">+1 Confirm to Boost Urgency</button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-dup-view" data-view-id="${escapeHtml(dup.report.ticketId)}">View Existing Ticket</button>
        </div>
      </div>
    `);
  }

  const nearMh = findNearestManhole(lat, lng, appData.manholes);
  if (nearMh) {
    const mh = nearMh.manhole;
    const inDlp = isWithinDlp(mh.dlpExpiryDate);
    const con = appData.contractors.find((c) => c.id === mh.contractorId);
    html.push(`
      <div class="callout ${inDlp ? 'danger' : 'info'}">
        <strong>Matched Registry Asset: <span class="mono">${escapeHtml(mh.id)}</span> (${nearMh.distanceMeters}m away)</strong><br />
        Tender: <span class="mono">${escapeHtml(mh.tenderId || '—')}</span> · Contractor: <strong>${escapeHtml(con ? con.name : mh.contractorId || 'Unassigned')}</strong><br />
        ${inDlp
          ? `<strong>WARRANTY AUTO-CHECK:</strong> Active Defect Liability Period until <strong>${escapeHtml(mh.dlpExpiryDate)}</strong>. New ticket will be auto-tagged <em>Re-opened Under Warranty</em>.`
          : `Defect Liability Period expired (${escapeHtml(mh.dlpExpiryDate || 'N/A')}).`}
      </div>
    `);
  }

  area.innerHTML = html.join('');

  const plusBtn = area.querySelector('#btn-dup-plus-one');
  if (plusBtn) {
    plusBtn.addEventListener('click', async () => {
      const id = plusBtn.getAttribute('data-plus-id');
      const updated = await confirmUpvoteDuplicate(id, 'Citizen tapped +1 Confirm via 25m duplicate check.');
      showToast(`Confirmed ${id}! Upvotes now ${updated.upvotes}. Priority: ${updated.priority || 'Standard'}.`, 'success', 4800);
      await loadState();
      document.getElementById('lookup-id').value = id;
      renderTicketLookup(id);
      evaluateGeoPrechecks(lat, lng);
    });
  }
  const viewBtn = area.querySelector('#btn-dup-view');
  if (viewBtn) {
    viewBtn.addEventListener('click', () => {
      const id = viewBtn.getAttribute('data-view-id');
      document.getElementById('lookup-id').value = id;
      renderTicketLookup(id);
    });
  }
}

// Media handlers (auto-captures GPS status beside photo preview)
document.getElementById('rep-photo').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  const prev = document.getElementById('photo-preview');
  const gpsEl = document.getElementById('photo-gps-status');
  prev.innerHTML = '';
  if (gpsEl) gpsEl.innerHTML = '';
  selectedPhoto = null;
  if (!file) return;
  try {
    const compressed = await compressImageFile(file);
    selectedPhoto = compressed;
    const savedPct = Math.max(0, Math.round((1 - compressed.compressedBytes / Math.max(1, compressed.originalBytes)) * 100));
    prev.innerHTML = `
      <div class="media-thumb">
        <img src="${compressed.dataUrl}" alt="Compressed hazard photo preview" />
        <div class="media-thumb-meta">
          <span>${formatBytes(compressed.compressedBytes)} (-${savedPct}%)</span>
          <span>${compressed.width}×${compressed.height}</span>
        </div>
      </div>
    `;
    showToast(`Photo compressed (${formatBytes(compressed.originalBytes)} → ${formatBytes(compressed.compressedBytes)}).`, 'success');

    if (gpsEl) {
      gpsEl.innerHTML = `<span class="gps-status-pill gps-pill-manual">Capturing device GPS…</span>`;
      try {
        const pos = await getCurrentPositionAsync();
        await applyCoordinates(pos.lat, pos.lng, `GPS fix (±${pos.accuracy}m)`);
        gpsEl.innerHTML = `<span class="gps-status-pill gps-pill-verified">GPS Verified</span> <span class="mono text-small">${formatCoords(pos.lat, pos.lng)}</span>`;
      } catch {
        const manLat = Number(document.getElementById('rep-lat').value);
        const manLng = Number(document.getElementById('rep-lng').value);
        if (manLat && manLng && isWithinIndia(manLat, manLng)) {
          gpsEl.innerHTML = `<span class="gps-status-pill gps-pill-manual">Manual Pin</span> <span class="mono text-small">${formatCoords(manLat, manLng)}</span>`;
        } else {
          gpsEl.innerHTML = `<span class="gps-status-pill gps-pill-needed">Location Permission Needed</span> <span class="text-small text-muted">Allow GPS or click the map above.</span>`;
        }
      }
    }
  } catch (err) {
    showToast(err.message, 'error');
    e.target.value = '';
  }
});

document.getElementById('rep-video').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  const prev = document.getElementById('video-preview');
  const errEl = document.getElementById('video-error-msg');
  prev.innerHTML = '';
  if (errEl) errEl.textContent = '';
  if (selectedVideo?.objectUrl) URL.revokeObjectURL(selectedVideo.objectUrl);
  selectedVideo = null;
  if (!file) return;
  try {
    const validated = await validateVideoFile(file);
    selectedVideo = validated;
    prev.innerHTML = `
      <div class="media-thumb">
        <video src="${validated.objectUrl}" controls muted playsinline></video>
        <div class="media-thumb-meta">
          <span>${formatBytes(validated.bytes)}</span>
          <span>${validated.duration}s</span>
        </div>
      </div>
    `;
    showToast(`Video clip ready (${formatBytes(validated.bytes)}, ${validated.duration}s).`, 'success');
  } catch (err) {
    if (errEl) errEl.textContent = err.message;
    showToast(err.message, 'error', 6000);
    e.target.value = '';
  }
});

// Clear auto-filled marker when user edits landmark manually
document.getElementById('rep-landmark').addEventListener('input', (e) => {
  e.target.dataset.autoFilled = 'false';
});

// Coordinate manual edits update preview
['rep-lat', 'rep-lng'].forEach((id) => {
  document.getElementById(id).addEventListener('change', () => {
    const lat = Number(document.getElementById('rep-lat').value);
    const lng = Number(document.getElementById('rep-lng').value);
    if (isWithinIndia(lat, lng)) {
      updatePickerMarker(lat, lng);
      evaluateGeoPrechecks(lat, lng);
      document.getElementById('rep-ward').value = detectWardByCoords(lat, lng).name;
    }
  });
});

// GPS Button
document.getElementById('btn-get-gps').addEventListener('click', async () => {
  const btn = document.getElementById('btn-get-gps');
  btn.disabled = true;
  btn.textContent = 'Acquiring GPS…';
  try {
    const pos = await getCurrentPositionAsync();
    await applyCoordinates(pos.lat, pos.lng, `GPS fix (±${pos.accuracy}m)`);
    showToast(`GPS coordinates captured (±${pos.accuracy}m accuracy).`, 'success');
  } catch (err) {
    showToast(err.message, 'warning', 5200);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Use My GPS Location';
  }
});

// Sample buttons for easy hackathon/judge evaluation
document.getElementById('btn-sample-cluster').addEventListener('click', () => {
  document.getElementById('rep-landmark').dataset.autoFilled = 'true';
  applyCoordinates(18.47430, 73.88495, 'Test coordinate near MG-PUNE-2026-1001');
});

document.getElementById('btn-sample-dlp').addEventListener('click', () => {
  document.getElementById('rep-landmark').dataset.autoFilled = 'true';
  applyCoordinates(18.52290, 73.85100, 'Test coordinate near MH-SHV-302 (Active DLP)');
});

// Save Offline Draft
document.getElementById('btn-save-draft').addEventListener('click', async () => {
  const lat = Number(document.getElementById('rep-lat').value);
  const lng = Number(document.getElementById('rep-lng').value);
  const landmark = document.getElementById('rep-landmark').value.trim();
  const description = document.getElementById('rep-description').value.trim();
  if (Number.isNaN(lat) || Number.isNaN(lng) || !lat || !lng) {
    showToast('Please set hazard GPS coordinates before saving a draft.', 'warning');
    return;
  }
  await saveOfflineDraft({
    severity: document.getElementById('rep-severity').value,
    ward: document.getElementById('rep-ward').value,
    lat,
    lng,
    landmark: landmark || 'Saved Offline Location',
    description: description || 'Offline queued manhole hazard report.',
    photo: selectedPhoto ? { ...selectedPhoto, blob: selectedPhoto.blob } : null,
    video: selectedVideo ? { ...selectedVideo, file: selectedVideo.file } : null
  });
  showToast('Draft saved securely on this device. Click "Retry Upload" in the top banner once online.', 'success');
});

// Submit Form
document.getElementById('hazard-report-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('form-error-msg');
  errEl.textContent = '';

  const severity = document.getElementById('rep-severity').value;
  const ward = document.getElementById('rep-ward').value;
  const lat = Number(document.getElementById('rep-lat').value);
  const lng = Number(document.getElementById('rep-lng').value);
  let landmark = document.getElementById('rep-landmark').value.trim();
  let description = document.getElementById('rep-description').value.trim();

  if (!isWithinIndia(lat, lng)) {
    errEl.textContent = 'Please provide valid coordinates within India (Lat 6.5–37.1, Lng 68.1–97.4) using GPS or the map picker.';
    speakGuidance('Please tap Auto GPS Location or click the map to pin the hazard spot.');
    return;
  }
  // Zero-typing support for non-literate citizens
  if (landmark.length < 4) {
    landmark = `${ward} Ward (${formatCoords(lat, lng)})`;
  }
  if (description.length < 5) {
    description = `Reported via quick icon tap: ${severity} at ${landmark}.`;
  }

  const payload = {
    severity, ward, lat, lng, landmark, description,
    photo: selectedPhoto,
    video: selectedVideo
  };

  // Offline-first fallback
  if (!navigator.onLine) {
    await saveOfflineDraft(payload);
    showToast('Offline detected — report saved locally in Pending Sync queue.', 'warning', 5200);
    return;
  }

  const btn = document.getElementById('btn-submit-report');
  const progWrap = document.getElementById('upload-progress-area');
  const progFill = document.getElementById('upload-progress-fill');
  const progPct = document.getElementById('upload-progress-pct');
  const progText = document.getElementById('upload-progress-text');

  btn.disabled = true;
  if (selectedPhoto || selectedVideo) {
    progWrap.style.display = 'block';
    progFill.classList.remove('done');
    progFill.style.width = '5%';
    progPct.textContent = '5%';
  }

  try {
    const result = await submitCitizenReport(payload, (pct, kind) => {
      progFill.style.width = `${pct}%`;
      progPct.textContent = `${pct}%`;
      progText.textContent = `Uploading ${kind} evidence…`;
      if (pct >= 100) progFill.classList.add('done');
    });

    const modalBody = document.getElementById('sub-modal-body');
    if (result.clustered) {
      modalBody.innerHTML = `
        <div class="callout warning">
          <strong>Merged with Existing Master Ticket (20m Haversine Cluster)</strong>
        </div>
        <p>Your report was <strong>${result.distanceMeters} meters</strong> from an active open ticket. To avoid flooding municipal crews with duplicate work orders, your confirmation has been merged and priority increased.</p>
        <dl class="kv-list">
          <dt>Master Ticket ID</dt><dd><strong class="mono">${escapeHtml(result.report.ticketId)}</strong></dd>
          <dt>Total Citizen Reports</dt><dd><strong>${result.report.upvoteCount}</strong> merged confirmations</dd>
          <dt>Current Status</dt><dd>${statusBadgeHtml(result.report.status)}</dd>
          <dt>Ward Officer</dt><dd>${escapeHtml(result.report.assignedOfficer || 'Ward Control Room')}</dd>
        </dl>
      `;
    } else {
      const r = result.report;
      modalBody.innerHTML = `
        <div class="callout success">
          <strong>Hazard Report Registered Successfully</strong>
        </div>
        <p>Save this unique reference ID to track resolution progress and rate the repair quality once completed:</p>
        <div style="background:var(--bg-subtle); border:2px solid var(--navy); border-radius:6px; padding:0.9rem; text-align:center; margin-bottom:1rem;">
          <div class="text-small text-muted">Ticket Reference ID</div>
          <div class="mono" style="font-size:1.45rem; font-weight:700; color:var(--navy);">${escapeHtml(r.ticketId)}</div>
        </div>
        <dl class="kv-list">
          <dt>Severity / SLA</dt><dd>${severityBadgeHtml(r.severity)} · Due ${formatDateTime(r.slaDeadline)}</dd>
          <dt>Ward Auto-Routing</dt><dd>${escapeHtml(r.ward)} — ${escapeHtml(r.assignedOfficer)}</dd>
          <dt>Linked Manhole Asset</dt><dd>${r.manholeId ? `<span class="mono">${escapeHtml(r.manholeId)}</span>` : 'Auto-routed via active ward tender'}</dd>
          <dt>Warranty / DLP Check</dt><dd>${r.freeDlpRepair ? renderDlpCostBadgeHtml(r) : r.isDlpReopen ? '<span class="badge badge-warranty">Re-opened Under Warranty</span>' : 'Outside active DLP / New location'}</dd>
          <dt>Dynamic SLA Tier</dt><dd>${r.slaTierHours || 24} Hours (${escapeHtml(r.priority || 'Standard')})</dd>
          <dt>Critical Alert Hook</dt><dd>${r.severity === 'Missing Cover' || r.isDlpReopen ? 'Triggered (Webhook / Telegram / Email stub)' : 'Standard queue'}</dd>
        </dl>
      `;
      speakGuidance(`Report submitted. Your ticket number is ${r.ticketId}. ${r.freeDlpRepair ? 'Assigned automatically under free warranty repair at zero municipal cost.' : ''}`);
    }

    openModal('submission-modal');
    document.getElementById('hazard-report-form').reset();
    document.getElementById('photo-preview').innerHTML = '';
    document.getElementById('video-preview').innerHTML = '';
    const pgs = document.getElementById('photo-gps-status'); if (pgs) pgs.innerHTML = '';
    const vem = document.getElementById('video-error-msg'); if (vem) vem.textContent = '';
    document.getElementById('geo-alerts-area').innerHTML = '';
    selectedPhoto = null;
    selectedVideo = null;
    await loadState();
    document.getElementById('lookup-id').value = result.report.ticketId;
    renderTicketLookup(result.report.ticketId);
  } catch (err) {
    errEl.textContent = `Could not submit report: ${err.message}`;
  } finally {
    btn.disabled = false;
    setTimeout(() => { progWrap.style.display = 'none'; }, 1000);
  }
});

// Ticket Lookup & Citizen Post-Repair Verification Loop
document.getElementById('ticket-lookup-form').addEventListener('submit', (e) => {
  e.preventDefault();
  renderTicketLookup(document.getElementById('lookup-id').value.trim().toUpperCase());
});

document.querySelectorAll('[data-quick-ticket]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.getAttribute('data-quick-ticket');
    document.getElementById('lookup-id').value = id;
    renderTicketLookup(id);
  });
});

function renderTicketLookup(ticketId) {
  activeLookupId = ticketId;
  const box = document.getElementById('ticket-lookup-result');
  const r = appData.reports.find((x) => x.ticketId.toUpperCase() === ticketId.toUpperCase());
  if (!r) {
    box.innerHTML = `<div class="callout warning mb-0">No ticket found matching <span class="mono">${escapeHtml(ticketId)}</span>.</div>`;
    return;
  }

  const sla = evaluateSla(r);
  const con = appData.contractors.find((c) => c.id === r.contractorId);
  const tnd = appData.tenders.find((t) => t.id === r.tenderId);

  let verifyBlock = '';
  if (r.status === 'Repaired' || r.status === 'Ready for Officer Verification') {
    verifyBlock = `
      <div style="margin-top:1rem; padding:0.9rem; background:#F5F3FF; border:1px solid #C4B5FD; border-radius:6px;">
        <h4 style="color:#4C1D95; margin-bottom:0.35rem;">Citizen Post-Repair Verification</h4>
        <p class="text-small mb-1">Contractor submitted geo-tagged repair proof${r.repairProof?.distanceMeters != null ? ` (<strong>${r.repairProof.distanceMeters}m</strong> from manhole)` : ''}. Please inspect and rate the repair quality:</p>
        ${r.repairProof?.note ? `<p class="text-small"><em>"${escapeHtml(r.repairProof.note)}"</em></p>` : ''}
        <form id="verify-repair-form">
          <div class="form-group mb-1">
            <span class="form-label text-small">Repair Quality Rating</span>
            <div class="star-picker" id="verify-stars" role="radiogroup" aria-label="Star rating">
              ${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-star="${n}" class="${n === 5 ? 'selected' : ''}" aria-pressed="${n === 5}">${n}★</button>`).join('')}
            </div>
          </div>
          <div class="form-group mb-1">
            <textarea id="verify-comment" class="form-control" rows="2" placeholder="Optional note on lid flushness, locking, or safety…"></textarea>
          </div>
          <div class="btn-group">
            <button type="button" class="btn btn-success btn-sm" id="btn-verify-safe">Confirmed Safe</button>
            <button type="button" class="btn btn-danger btn-sm" id="btn-verify-fail">Still Hazardous / Poor Work</button>
          </div>
        </form>
      </div>
    `;
  } else if (r.citizenVerification) {
    verifyBlock = `
      <div class="callout ${r.citizenVerification.verdict === 'Confirmed Safe' ? 'success' : 'danger'} mt-2 mb-0">
        <strong>Citizen Verified: ${escapeHtml(r.citizenVerification.verdict)}</strong><br />
        <span class="stars">${renderStarsText(r.citizenVerification.rating)}</span> (${r.citizenVerification.rating}/5)<br />
        <span class="text-small">${escapeHtml(r.citizenVerification.comment || 'No comment')} · ${formatDateTime(r.citizenVerification.verifiedAt)}</span>
      </div>
    `;
  }

  const reopenEligible = isWithinReopenWindow(r);
  const upvotes = r.upvotes || r.upvoteCount || 1;

  box.innerHTML = `
    <div style="border-top:1px solid var(--border-light); padding-top:0.85rem;">
      <div class="flex-between mb-1">
        <strong class="mono" style="font-size:1rem;">${escapeHtml(r.ticketId)}</strong>
        ${statusBadgeHtml(r.status)}
      </div>
      <div class="mb-1" style="display:flex; flex-wrap:wrap; gap:0.35rem;">
        ${severityBadgeHtml(r.severity)}
        ${renderSlaBadgeHtml(r)}
        ${r.isDlpReopen ? '<span class="badge badge-warranty">Re-opened Under Warranty</span>' : ''}
        ${r.freeDlpRepair ? renderDlpCostBadgeHtml(r) : ''}
        ${upvotes >= 3 ? `<span class="badge badge-escalated">${upvotes} Upvotes — Escalated</span>` : ''}
      </div>
      <dl class="kv-list mt-1">
        <dt>Location</dt><dd>${escapeHtml(r.landmark)} (${escapeHtml(r.ward)})</dd>
        <dt>Coordinates</dt><dd class="mono">${formatCoords(r.lat, r.lng)}</dd>
        <dt>Community Upvotes</dt><dd><strong>${upvotes}</strong> confirmation(s)</dd>
        <dt>Assigned Engineer</dt><dd>${escapeHtml(tnd?.engineerInCharge || r.assignedOfficer || 'Ward Officer Role')}</dd>
        <dt>Contractor / License</dt><dd>${escapeHtml(con ? con.name : 'Pending Assignment')}<br /><span class="mono text-small text-muted">${escapeHtml(con?.regNo || '—')}</span></dd>
        <dt>Contract Tenure</dt><dd>${escapeHtml(con?.contractTenure || (tnd ? `${tnd.startDate} to ${tnd.dlpExpiryDate}` : '—'))}</dd>
        <dt>Promised DLP / Warranty</dt><dd>${tnd?.dlpYears || con?.dlpYears ? `${tnd?.dlpYears || con?.dlpYears} Years` : '—'}${tnd ? ` (Expiry: ${escapeHtml(tnd.dlpExpiryDate)})` : ''}</dd>
        ${tnd ? `<dt>Contract Value</dt><dd>${formatINR(tnd.contractValueINR)}</dd>` : ''}
      </dl>
      ${renderBeforeAfterHtml(r)}
      <div class="btn-group mt-2">
        ${!['Resolved', 'Disputed'].includes(r.status) ? `<button type="button" class="btn btn-navy btn-sm" id="btn-lk-plus-one">+1 Confirm</button>` : ''}
        ${reopenEligible ? `<button type="button" class="btn btn-danger btn-sm" id="btn-lk-reopen">Not Fixed — Re-open Ticket</button>` : ''}
        <button type="button" class="btn btn-outline btn-sm" id="btn-lk-rti">Download Official Brief (PDF/Print)</button>
      </div>
      ${verifyBlock}
    </div>
  `;

  const plusLk = document.getElementById('btn-lk-plus-one');
  if (plusLk) {
    plusLk.addEventListener('click', async () => {
      const updated = await confirmUpvoteDuplicate(r.ticketId);
      showToast(`Confirmed ${r.ticketId}! Upvotes now ${updated.upvotes}.`, 'success');
      await loadState();
    });
  }
  const reopenLk = document.getElementById('btn-lk-reopen');
  if (reopenLk) {
    reopenLk.addEventListener('click', () => openReopenModal(r.ticketId));
  }
  document.getElementById('btn-lk-rti').addEventListener('click', () => openRtiBriefModal(r.ticketId));

  if (r.status === 'Repaired' || r.status === 'Ready for Officer Verification') {
    let selectedStar = 5;
    box.querySelectorAll('[data-star]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedStar = Number(btn.getAttribute('data-star'));
        box.querySelectorAll('[data-star]').forEach((b) => {
          const isSel = Number(b.getAttribute('data-star')) === selectedStar;
          b.classList.toggle('selected', isSel);
          b.setAttribute('aria-pressed', String(isSel));
        });
      });
    });

    const handleVerify = async (verdict) => {
      const comment = document.getElementById('verify-comment').value.trim();
      await submitCitizenVerification(r.ticketId, { verdict, rating: selectedStar, comment });
      showToast(
        verdict === 'Confirmed Safe'
          ? `Thank you! Ticket ${r.ticketId} verified Safe (${selectedStar}/5) and contractor score updated.`
          : `Ticket ${r.ticketId} re-opened under DLP Warranty. Escalated to Ward Officer.`,
        verdict === 'Confirmed Safe' ? 'success' : 'warning',
        5000
      );
      await loadState();
    };

    document.getElementById('btn-verify-safe').addEventListener('click', () => handleVerify('Confirmed Safe'));
    document.getElementById('btn-verify-fail').addEventListener('click', () => handleVerify('Still Hazardous / Poor Work'));
  }
}

window.addEventListener('mg:data-changed', loadState);
window.addEventListener('mg:lang-changed', () => {
  renderPendingVerifyList();
  if (activeLookupId) renderTicketLookup(activeLookupId);
});

(async () => {
  await loadState();
  initPickerMap();
  wireAccessibilityHelpers();
})();

/* --------------------------------------------------------------------------
   Universal Accessibility: 3-Step Guide, Icon Cards & Web Speech Read-Aloud
   -------------------------------------------------------------------------- */
function speakGuidance(text) {
  if (!('speechSynthesis' in window)) {
    showToast('Read-aloud audio is not supported in this browser.', 'info');
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const lang = getLang();
    utter.lang = lang === 'hi' ? 'hi-IN' : lang === 'mr' ? 'mr-IN' : 'en-IN';
    utter.rate = 0.95;
    window.speechSynthesis.speak(utter);
  } catch { /* ignore unsupported voice errors */ }
}

function updateStepProgress() {
  const hasPhoto = Boolean(selectedPhoto);
  const hasGps = Boolean(document.getElementById('rep-lat').value && document.getElementById('rep-lng').value);
  const p1 = document.getElementById('step-pill-1');
  const p2 = document.getElementById('step-pill-2');
  const p3 = document.getElementById('step-pill-3');
  if (!p1 || !p2 || !p3) return;
  p1.classList.toggle('done', hasPhoto);
  p1.classList.toggle('active', !hasPhoto);
  p2.classList.toggle('done', hasGps);
  p2.classList.toggle('active', hasPhoto && !hasGps);
  p3.classList.toggle('active', hasGps);
}

function wireAccessibilityHelpers() {
  // Tap-to-select icon cards synced with #rep-severity select
  const sevSelect = document.getElementById('rep-severity');
  const cards = document.querySelectorAll('.hazard-icon-card');
  const syncCards = (val) => {
    cards.forEach((c) => {
      const sel = c.getAttribute('data-sev') === val;
      c.classList.toggle('selected', sel);
      c.setAttribute('aria-pressed', String(sel));
    });
  };
  cards.forEach((c) => {
    c.addEventListener('click', () => {
      const val = c.getAttribute('data-sev');
      sevSelect.value = val;
      syncCards(val);
    });
  });
  sevSelect.addEventListener('change', () => syncCards(sevSelect.value));

  // Visual 3-step click jumps
  document.querySelectorAll('[data-step-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.getAttribute('data-step-target'));
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });

  // Read-Aloud / Audio Guidance button (100% free browser speechSynthesis)
  const audioBtn = document.getElementById('btn-audio-guide');
  if (audioBtn) {
    audioBtn.addEventListener('click', () => {
      const lang = getLang();
      const msg = lang === 'hi'
        ? 'मैनहोल सुरक्षा रिपोर्ट के तीन आसान चरण। चरण एक: खतरे का चित्र चुनें। चरण दो: ऑटो जीपीएस लोकेशन दबाएं। चरण तीन: बड़ा हरा सबमिट बटन दबाएं।'
        : lang === 'mr'
        ? 'मॅनहोल सुरक्षा तक्रारीचे तीन सोपे टप्पे. टप्पा एक: फोटो निवडा. टप्पा दोन: ऑटो जीपीएस लोकेशन दाबा. टप्पा तीन: मोठे हिरवे सबमिट बटण दाबा.'
        : 'Three easy steps to report a dangerous manhole. Step one: Tap the hazard icon and click a photo. Step two: Tap Auto GPS Location. Step three: Tap the big green Submit Safety Report button.';
      speakGuidance(msg);
    });
  }

  document.getElementById('rep-photo').addEventListener('change', updateStepProgress);
  document.getElementById('rep-lat').addEventListener('change', updateStepProgress);
  document.getElementById('rep-lng').addEventListener('change', updateStepProgress);
  document.getElementById('btn-get-gps').addEventListener('click', () => setTimeout(updateStepProgress, 400));
  document.getElementById('btn-sample-cluster').addEventListener('click', () => setTimeout(updateStepProgress, 100));
  document.getElementById('btn-sample-dlp').addEventListener('click', () => setTimeout(updateStepProgress, 100));
}
