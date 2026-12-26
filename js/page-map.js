/**
 * ManholeGuard v2.0 — Live Incident & Manhole Asset Registry Map
 */

import { getAllData, confirmUpvoteDuplicate } from './data-service.js';
import { INDIA_CENTER, INDIA_CITIES, PUNE_CENTER, isWithinDlp, formatCoords } from './geo-utils.js';
import { evaluateSla, isWithinReopenWindow, computeContractorScorecard, formatINR } from './scoring.js';
import {
  initChrome,
  escapeHtml,
  statusBadgeHtml,
  severityBadgeHtml,
  renderSlaBadgeHtml,
  openRtiBriefModal,
  openReopenModal,
  showToast,
  exportToCsv
} from './ui-common.js';

initChrome('map');

let appData = { reports: [], manholes: [], contractors: [], tenders: [] };
let map = null;
let reportLayer = null;
let assetLayer = null;
let hubLayer = null;

function statusColor(report, sla) {
  if (sla.isBreached && !['Resolved', 'Disputed'].includes(report.status)) return '#7F1D1D';
  switch (report.status) {
    case 'Open': return '#B91C1C';
    case 'Assigned': return '#B45309';
    case 'Under Repair': return '#1D4ED8';
    case 'Repaired': return '#6D28D9';
    case 'Resolved': return '#15803D';
    case 'Disputed': return '#4B5563';
    default: return '#0B2545';
  }
}

function makePinIcon(color, isBreached) {
  const ring = isBreached ? `<circle cx="13" cy="13" r="11" fill="none" stroke="#FCA5A5" stroke-width="2.5"/>` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26">${ring}<circle cx="13" cy="13" r="8" fill="${color}" stroke="#FFFFFF" stroke-width="2.2"/></svg>`;
  return L.divIcon({
    className: 'mg-pin',
    html: svg,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -12]
  });
}

function makeAssetIcon(inDlp) {
  const fill = inDlp ? '#0B2545' : '#6B7280';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><rect x="2" y="2" width="12" height="12" rx="2" fill="${fill}" stroke="#FFFFFF" stroke-width="1.8"/></svg>`;
  return L.divIcon({
    className: 'mg-asset-pin',
    html: svg,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
    popupAnchor: [0, -8]
  });
}

function getFiltered() {
  const ward = document.getElementById('flt-ward').value;
  const status = document.getElementById('flt-status').value;
  const sev = document.getElementById('flt-severity').value;
  const q = document.getElementById('flt-search').value.trim().toLowerCase();

  const reports = appData.reports.filter((r) => {
    if (ward !== 'ALL' && r.ward !== ward) return false;
    if (status !== 'ALL' && r.status !== status) return false;
    if (sev !== 'ALL' && r.severity !== sev) return false;
    if (q) {
      const hay = `${r.ticketId} ${r.landmark} ${r.ward} ${r.manholeId || ''} ${r.tenderId || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const manholes = appData.manholes.filter((m) => {
    if (ward !== 'ALL' && m.ward !== ward) return false;
    if (q) {
      const hay = `${m.id} ${m.road} ${m.ward} ${m.tenderId || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return { reports, manholes };
}

function renderAll() {
  const { reports, manholes } = getFiltered();
  const showAssets = document.getElementById('chk-show-assets').checked;
  const scoreMap = new Map(
    appData.contractors.map((c) => [c.id, computeContractorScorecard(c, appData.reports)])
  );
  const tenderMap = new Map(appData.tenders.map((t) => [t.id, t]));

  reportLayer.clearLayers();
  assetLayer.clearLayers();
  hubLayer.clearLayers();

  // Always plot verified Indian Municipal Corporation hubs across India
  for (const city of INDIA_CITIES) {
    const isPilot = city.code === 'PUNE';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${isPilot ? 22 : 16}" height="${isPilot ? 22 : 16}" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="${isPilot ? '#1D4ED8' : '#0B2545'}" stroke="#FFFFFF" stroke-width="2.5"/></svg>`;
    L.marker([city.lat, city.lng], {
      icon: L.divIcon({ className: 'mg-hub-pin', html: svg, iconSize: [isPilot ? 22 : 16, isPilot ? 22 : 16], iconAnchor: [isPilot ? 11 : 8, isPilot ? 11 : 8] })
    })
      .bindPopup(`
        <div style="min-width:210px;">
          <strong>${escapeHtml(city.city)}, ${escapeHtml(city.state)}</strong><br />
          <span class="text-small">${escapeHtml(city.corporation)}</span><br />
          <span class="text-small"><strong>Official Helpline:</strong> ${escapeHtml(city.helpline)}</span><br />
          <span class="text-small"><a href="${escapeHtml(city.website)}" target="_blank" rel="noopener">${escapeHtml(city.website)}</a></span><br />
          <span class="badge ${isPilot ? 'badge-top' : 'badge-navy'} mt-1">${escapeHtml(city.pilotStatus)}</span>
        </div>
      `)
      .addTo(hubLayer);
  }

  if (showAssets) {
    for (const m of manholes) {
      const inDlp = isWithinDlp(m.dlpExpiryDate);
      const con = scoreMap.get(m.contractorId);
      const tnd = tenderMap.get(m.tenderId);
      L.marker([m.lat, m.lng], { icon: makeAssetIcon(inDlp) })
        .bindPopup(`
          <div>
            <strong>Asset: <span class="mono">${escapeHtml(m.id)}</span></strong><br />
            ${escapeHtml(m.road)} (${escapeHtml(m.ward)})<br />
            Type: ${escapeHtml(m.type)} · ${escapeHtml(m.coverMaterial)}<br />
            Tender: <span class="mono">${escapeHtml(m.tenderId || '—')}</span>${tnd ? ` (${formatINR(tnd.contractValueINR)})` : ''}<br />
            Contractor: <strong>${escapeHtml(con ? con.name : m.contractorId || '—')}</strong>${con ? ` (${con.metrics.score}★)` : ''}<br />
            DLP: ${inDlp ? `<strong style="color:#B45309;">Active until ${escapeHtml(m.dlpExpiryDate)}</strong>` : `Expired (${escapeHtml(m.dlpExpiryDate || '—')})`}
          </div>
        `)
        .addTo(assetLayer);
    }
  }

  for (const r of reports) {
    const sla = evaluateSla(r);
    const breached = sla.isBreached && !sla.isPaused && !['Resolved', 'Disputed'].includes(r.status);
    const con = scoreMap.get(r.contractorId);
    const tnd = tenderMap.get(r.tenderId);
    const reopenOk = isWithinReopenWindow(r);
    const votes = r.upvotes || r.upvoteCount || 1;

    L.marker([r.lat, r.lng], { icon: makePinIcon(statusColor(r, sla), breached) })
      .bindPopup(`
        <div style="min-width:265px;">
          <div style="display:flex; justify-content:space-between; gap:6px; align-items:center;">
            <strong class="mono">${escapeHtml(r.ticketId)}</strong>
            ${statusBadgeHtml(r.status)}
          </div>
          <div style="margin:4px 0; display:flex; flex-wrap:wrap; gap:3px;">
            ${severityBadgeHtml(r.severity)}
            ${renderSlaBadgeHtml(r)}
            ${r.isDlpReopen ? '<span class="badge badge-warranty">Under Warranty</span>' : ''}
            ${votes >= 3 ? `<span class="badge badge-escalated">${votes} Upvotes</span>` : ''}
          </div>
          <div><strong>${escapeHtml(r.ward)}</strong> — ${escapeHtml(r.landmark)}</div>
          <div class="text-small text-muted" style="margin:3px 0;">${escapeHtml(r.description)}</div>
          <div class="text-small" style="border-top:1px solid #E5E7EB; padding-top:4px; margin-top:4px;">
            <strong>Engineer:</strong> ${escapeHtml(tnd?.engineerInCharge || r.assignedOfficer || 'Ward Officer Role')}<br />
            <strong>Contractor:</strong> ${escapeHtml(con ? `${con.name} (${con.metrics.score}★)` : 'Unassigned')}<br />
            <strong>License No.:</strong> <span class="mono">${escapeHtml(con?.regNo || '—')}</span><br />
            <strong>Tenure:</strong> ${escapeHtml(con?.contractTenure || (tnd ? `${tnd.startDate} to ${tnd.dlpExpiryDate}` : '—'))}<br />
            <strong>DLP / Warranty:</strong> ${tnd?.dlpYears || con?.dlpYears ? `${tnd?.dlpYears || con?.dlpYears} Years` : '—'}${tnd ? ` (Exp: ${escapeHtml(tnd.dlpExpiryDate)})` : ''}<br />
            <strong>Confirmations:</strong> ${votes} citizen(s)
          </div>
          <div class="btn-group mt-1">
            ${!['Resolved', 'Disputed'].includes(r.status) ? `<button type="button" class="btn btn-navy btn-sm" data-pop-plus="${escapeHtml(r.ticketId)}">+1 Confirm</button>` : ''}
            ${reopenOk ? `<button type="button" class="btn btn-danger btn-sm" data-pop-reopen="${escapeHtml(r.ticketId)}">Not Fixed — Re-open</button>` : ''}
            <button type="button" class="btn btn-outline btn-sm" data-pop-rti="${escapeHtml(r.ticketId)}">Official Brief (PDF)</button>
          </div>
        </div>
      `)
      .addTo(reportLayer);
  }

  // Update tables
  document.getElementById('count-reports').textContent = reports.length;
  document.getElementById('count-assets').textContent = manholes.length;

  const repBody = document.getElementById('reports-tbody');
  repBody.innerHTML = reports.map((r) => {
    const sla = evaluateSla(r);
    const con = scoreMap.get(r.contractorId);
    const tnd = tenderMap.get(r.tenderId);
    const reopenOk = isWithinReopenWindow(r);
    const votes = r.upvotes || r.upvoteCount || 1;
    return `
      <tr>
        <td class="mono"><strong>${escapeHtml(r.ticketId)}</strong><br /><span class="text-small text-muted">${formatCoords(r.lat, r.lng)}</span></td>
        <td><strong>${escapeHtml(r.ward)}</strong><br /><span class="text-small text-muted">${escapeHtml(r.landmark)}</span></td>
        <td>${severityBadgeHtml(r.severity)}</td>
        <td>
          ${statusBadgeHtml(r.status)}
          ${r.isDlpReopen ? '<div class="mt-1"><span class="badge badge-warranty">Re-opened Under Warranty</span></div>' : ''}
          ${votes >= 3 ? '<div class="mt-1"><span class="badge badge-escalated">Escalated</span></div>' : ''}
        </td>
        <td>${renderSlaBadgeHtml(r)}</td>
        <td>
          ${escapeHtml(con ? con.name : 'Unassigned')}<br />
          <span class="mono text-small text-muted">Lic: ${escapeHtml(con?.regNo || '—')} · DLP: ${tnd?.dlpYears || con?.dlpYears || '—'}y</span>
        </td>
        <td class="num"><strong>${votes}</strong></td>
        <td class="no-print">
          <div class="btn-group">
            ${!['Resolved', 'Disputed'].includes(r.status) ? `<button type="button" class="btn btn-navy btn-sm" data-tbl-plus="${escapeHtml(r.ticketId)}">+1</button>` : ''}
            ${reopenOk ? `<button type="button" class="btn btn-danger btn-sm" data-tbl-reopen="${escapeHtml(r.ticketId)}">Re-open</button>` : ''}
            <button type="button" class="btn btn-outline btn-sm" data-tbl-rti="${escapeHtml(r.ticketId)}">Brief (PDF)</button>
          </div>
        </td>
      </tr>
    `;
  }).join('') || '<tr><td colspan="8" class="text-muted">No incidents match the selected filters.</td></tr>';

  repBody.querySelectorAll('[data-tbl-plus]').forEach((b) => {
    b.addEventListener('click', async () => {
      const id = b.getAttribute('data-tbl-plus');
      const u = await confirmUpvoteDuplicate(id);
      showToast(`Confirmed ${id}! Upvotes now ${u.upvotes}.`, 'success');
      appData = await getAllData();
      renderAll();
    });
  });
  repBody.querySelectorAll('[data-tbl-reopen]').forEach((b) => {
    b.addEventListener('click', () => openReopenModal(b.getAttribute('data-tbl-reopen')));
  });
  repBody.querySelectorAll('[data-tbl-rti]').forEach((b) => {
    b.addEventListener('click', () => openRtiBriefModal(b.getAttribute('data-tbl-rti')));
  });

  const assetBody = document.getElementById('assets-tbody');
  assetBody.innerHTML = manholes.map((m) => {
    const inDlp = isWithinDlp(m.dlpExpiryDate);
    const con = scoreMap.get(m.contractorId);
    return `
      <tr>
        <td class="mono"><strong>${escapeHtml(m.id)}</strong></td>
        <td><strong>${escapeHtml(m.ward)}</strong><br /><span class="text-small text-muted">${escapeHtml(m.road)}</span></td>
        <td>${escapeHtml(m.type)}<br /><span class="text-small text-muted">${escapeHtml(m.coverMaterial)}</span></td>
        <td class="mono">${escapeHtml(m.tenderId || '—')}</td>
        <td>${escapeHtml(con ? con.name : m.contractorId || '—')}</td>
        <td class="mono">${escapeHtml(m.dlpExpiryDate || '—')}</td>
        <td>${inDlp ? '<span class="badge badge-warranty">Active DLP</span>' : '<span class="badge badge-disputed">Expired</span>'}</td>
      </tr>
    `;
  }).join('') || '<tr><td colspan="7" class="text-muted">No manhole assets match the selected filters.</td></tr>';
}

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

// CSV export
document.getElementById('btn-export-map-csv').addEventListener('click', () => {
  const { reports } = getFiltered();
  exportToCsv(
    `manholeguard_incidents_${new Date().toISOString().slice(0, 10)}.csv`,
    ['TicketID', 'Ward', 'Landmark', 'Severity', 'Status', 'Lat', 'Lng', 'ManholeID', 'TenderID', 'ContractorID', 'Upvotes', 'DLP_Reopen', 'SLA_Status'],
    reports.map((r) => [
      r.ticketId, r.ward, r.landmark, r.severity, r.status,
      r.lat, r.lng, r.manholeId || '', r.tenderId || '', r.contractorId || '',
      r.upvoteCount || 1, r.isDlpReopen ? 'YES' : 'NO', evaluateSla(r).label
    ])
  );
});

['flt-ward', 'flt-status', 'flt-severity', 'chk-show-assets'].forEach((id) => {
  document.getElementById(id).addEventListener('change', renderAll);
});
document.getElementById('flt-search').addEventListener('input', renderAll);

function renderCityJumpAndDirectory() {
  const bar = document.getElementById('city-jump-bar');
  bar.innerHTML = [
    `<button type="button" class="btn btn-navy btn-sm" data-fly="INDIA">All India</button>`,
    ...INDIA_CITIES.map((c) =>
      `<button type="button" class="btn ${c.code === 'PUNE' ? 'btn-primary' : 'btn-outline'} btn-sm" data-fly="${escapeHtml(c.code)}">${escapeHtml(c.city)}${c.code === 'PUNE' ? ' (Pilot)' : ''}</button>`
    )
  ].join('');

  bar.querySelectorAll('[data-fly]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const code = btn.getAttribute('data-fly');
      if (code === 'INDIA') {
        map.fitBounds([[8.0, 68.5], [35.5, 97.0]], { padding: [14, 14] });
      } else {
        const city = INDIA_CITIES.find((c) => c.code === code);
        if (city) map.setView([city.lat, city.lng], city.zoom);
      }
    });
  });

  document.getElementById('helplines-tbody').innerHTML = INDIA_CITIES.map((c) => `
    <tr>
      <td><strong>${escapeHtml(c.city)}</strong><br /><span class="text-small text-muted">${escapeHtml(c.state)}</span></td>
      <td>${escapeHtml(c.corporation)}</td>
      <td class="mono"><strong>${escapeHtml(c.helpline)}</strong></td>
      <td><a href="${escapeHtml(c.website)}" target="_blank" rel="noopener">${escapeHtml(c.website.replace(/^https?:\/\//, ''))}</a></td>
      <td><span class="badge ${c.code === 'PUNE' ? 'badge-top' : 'badge-navy'}">${escapeHtml(c.pilotStatus)}</span></td>
    </tr>
  `).join('');
}

(async () => {
  appData = await getAllData();
  map = L.map('registry-map').fitBounds([[8.0, 68.5], [35.5, 97.0]], { padding: [14, 14] });
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19
  }).addTo(map);
  hubLayer = L.layerGroup().addTo(map);
  reportLayer = L.layerGroup().addTo(map);
  assetLayer = L.layerGroup().addTo(map);
  renderCityJumpAndDirectory();
  renderAll();

  // Wire buttons inside dynamically opened Leaflet popups
  map.on('popupopen', (ev) => {
    const el = ev.popup.getElement();
    if (!el) return;
    const plus = el.querySelector('[data-pop-plus]');
    if (plus) {
      plus.addEventListener('click', async () => {
        const id = plus.getAttribute('data-pop-plus');
        const u = await confirmUpvoteDuplicate(id);
        showToast(`Confirmed ${id}! Upvotes now ${u.upvotes}.`, 'success');
        appData = await getAllData();
        renderAll();
      });
    }
    const reop = el.querySelector('[data-pop-reopen]');
    if (reop) {
      reop.addEventListener('click', () => openReopenModal(reop.getAttribute('data-pop-reopen')));
    }
    const rti = el.querySelector('[data-pop-rti]');
    if (rti) {
      rti.addEventListener('click', () => openRtiBriefModal(rti.getAttribute('data-pop-rti')));
    }
  });

  window.addEventListener('mg:data-changed', async () => {
    appData = await getAllData();
    renderAll();
  });
})();
