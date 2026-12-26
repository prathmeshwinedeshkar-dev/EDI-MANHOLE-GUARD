/**
 * ManholeGuard v2.0 — Shared UI Shell, Accessibility, XSS-Safe Helpers & CSV Export
 */

import { applyTranslations, getLang, setLang, t, translateStatus, translateSeverity } from './i18n.js';
import {
  getAllData,
  getOfflineDrafts,
  isLiveFirebase,
  reopenResolvedTicket,
  syncAllOfflineDrafts
} from './data-service.js';
import { compressImageFile, formatBytes } from './media-utils.js';
import { evaluateSla, isWithinReopenWindow, formatINR } from './scoring.js';
import { formatCoords } from './geo-utils.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function statusBadgeHtml(status) {
  const clsMap = {
    'Open': 'badge-open',
    'Assigned': 'badge-assigned',
    'Under Repair': 'badge-repair',
    'Repaired': 'badge-repaired',
    'Ready for Officer Verification': 'badge-repaired',
    'Resolved': 'badge-resolved',
    'Disputed': 'badge-disputed'
  };
  return `<span class="badge ${clsMap[status] || 'badge-navy'}">${escapeHtml(translateStatus(status))}</span>`;
}

export function severityBadgeHtml(sev) {
  const cls = sev === 'Missing Cover' ? 'badge-open'
    : sev === 'Broken Lid' ? 'badge-assigned'
    : sev === 'Overflow' ? 'badge-repair'
    : 'badge-navy';
  return `<span class="badge ${cls}">${escapeHtml(translateSeverity(sev))}</span>`;
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

export function showToast(message, type = 'info', durationMs = 4200) {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), durationMs);
}

export function openModal(modalId) {
  const el = document.getElementById(modalId);
  if (!el) return;
  el.classList.add('open');
  el.setAttribute('aria-hidden', 'false');
}

export function closeModal(modalId) {
  const el = document.getElementById(modalId);
  if (!el) return;
  el.classList.remove('open');
  el.setAttribute('aria-hidden', 'true');
}

export function exportToCsv(filename, headers, rows) {
  const escapeCell = (val) => {
    const s = String(val ?? '');
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [headers.map(escapeCell).join(',')];
  for (const r of rows) lines.push(r.map(escapeCell).join(','));
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function initChrome(activePage) {
  const headerMount = document.getElementById('site-chrome-header');
  const footerMount = document.getElementById('site-chrome-footer');
  const live = isLiveFirebase();

  const navItems = [
    { id: 'index', href: 'index.html', i18n: 'navReport', label: 'Report Hazard' },
    { id: 'map', href: 'map.html', i18n: 'navMap', label: 'Live Incident Map' },
    { id: 'contractors', href: 'contractors.html', i18n: 'navContractors', label: 'Scorecards' },
    { id: 'contractor', href: 'contractor.html', i18n: 'navContractorPortal', label: 'Contractor Portal' },
    { id: 'admin', href: 'admin.html', i18n: 'navAdmin', label: 'Municipal Admin' },
    { id: 'ip', href: 'ip-licensing.html', i18n: 'navIp', label: 'IP & Licensing' }
  ];

  if (headerMount) {
    headerMount.innerHTML = `
      <a class="skip-link" href="#main-content">Skip to main content</a>
      <div class="gov-strip">
        <div class="container gov-strip-inner">
          <div class="gov-strip-left">
            <span class="india-flag" aria-label="National Flag of India" title="India" style="display:inline-flex; flex-shrink:0; border-radius:2px; overflow:hidden; border:1px solid rgba(255,255,255,0.35);">
              <svg width="21" height="14" viewBox="0 0 21 14" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="India">
                <rect width="21" height="4.67" y="0" fill="#FF9933"/>
                <rect width="21" height="4.67" y="4.67" fill="#FFFFFF"/>
                <rect width="21" height="4.67" y="9.33" fill="#138808"/>
                <circle cx="10.5" cy="7" r="1.7" fill="none" stroke="#000080" stroke-width="0.45"/>
                <circle cx="10.5" cy="7" r="0.35" fill="#000080"/>
                <g stroke="#000080" stroke-width="0.22">
                  <line x1="10.5" y1="5.3" x2="10.5" y2="8.7"/>
                  <line x1="8.8" y1="7" x2="12.2" y2="7"/>
                  <line x1="9.3" y1="5.8" x2="11.7" y2="8.2"/>
                  <line x1="11.7" y1="5.8" x2="9.3" y2="8.2"/>
                </g>
              </svg>
            </span>
            <span data-i18n="govStripText">All-India Civic Pilot Portal · Pune (PMC) Active Showcase · VIT Pune EDI Group ET-D_5</span>
          </div>
          <div class="gov-strip-right">
            <span class="mode-pill ${live ? 'live' : 'demo'}" title="Data synchronization mode">
              <span class="mode-dot" aria-hidden="true"></span>
              <span data-i18n="${live ? 'modeLive' : 'modeDemo'}">${live ? 'Firebase Live Sync' : 'Local Demo Mode'}</span>
            </span>
            <div class="lang-switcher" role="group" aria-label="Language selector">
              <button type="button" class="lang-btn" data-lang="en">EN</button>
              <button type="button" class="lang-btn" data-lang="mr">मराठी</button>
              <button type="button" class="lang-btn" data-lang="hi">हिंदी</button>
            </div>
          </div>
        </div>
      </div>
      <header class="site-header">
        <div class="container header-main">
          <a href="index.html" class="brand">
            <span class="brand-mark" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="9"/>
                <circle cx="12" cy="12" r="5"/>
                <line x1="12" y1="3" x2="12" y2="7"/>
                <line x1="12" y1="17" x2="12" y2="21"/>
                <line x1="3" y1="12" x2="7" y2="12"/>
                <line x1="17" y1="12" x2="21" y2="12"/>
              </svg>
            </span>
            <span>
              <span class="brand-title">ManholeGuard™ <span class="brand-version">v2.0</span></span>
              <span class="brand-sub" data-i18n="brandSub">Civic Manhole Safety, Contractor Accountability &amp; Tender Transparency Portal</span>
            </span>
          </a>
          <button type="button" class="nav-toggle" id="nav-toggle-btn" aria-expanded="false" aria-controls="primary-nav">Menu</button>
        </div>
        <nav class="site-nav" id="primary-nav" aria-label="Primary navigation">
          <div class="container">
            <ul>
              ${navItems.map((n) => `<li><a href="${n.href}" class="${activePage === n.id ? 'active' : ''}" data-i18n="${n.i18n}">${n.label}</a></li>`).join('')}
            </ul>
          </div>
        </nav>
      </header>
      <div id="offline-banner" class="system-banner danger" style="display:none;" role="status">
        <div class="container system-banner-inner">
          <span data-i18n="offlineBanner">You are currently offline. Reports saved now are queued safely on this device.</span>
        </div>
      </div>
      <div id="pending-sync-banner" class="system-banner" style="display:none;" role="status">
        <div class="container system-banner-inner">
          <span><strong id="pending-sync-count">0</strong> <span data-i18n="pendingSyncBanner">Pending local draft(s) ready to sync with the server.</span></span>
          <button type="button" class="btn btn-sm btn-navy" id="btn-retry-sync" data-i18n="retrySync">Retry Upload</button>
        </div>
      </div>
    `;
  }

  if (footerMount) {
    footerMount.innerHTML = `
      <footer class="site-footer">
        <div class="container">
          <div class="footer-grid">
            <div>
              <h4>ManholeGuard™ v2.0 — Civic Safety Infrastructure</h4>
              <p data-i18n="footerNotice">ManholeGuard™ v2.0 — Academic Pilot &amp; B2G-Ready Reference Architecture. VIT Pune ENTC-D Group ET-D_5 (Guide: Prof. Ashish Fulchand Deokar).</p>
              <p class="text-small" style="color:#94A3B8;">National Emergency (India): <strong style="color:#FFFFFF;">112</strong> · PMC CARE (Pune): <strong style="color:#FFFFFF;">1800-1030-222</strong> · BMC (Mumbai): <strong style="color:#FFFFFF;">1916</strong> · MCD (Delhi): <strong style="color:#FFFFFF;">155305</strong></p>
            </div>
            <div>
              <h4>Portal Modules</h4>
              <ul>
                <li><a href="index.html">Public Hazard Reporting &amp; Tracker</a></li>
                <li><a href="map.html">Incident &amp; Asset Registry Map</a></li>
                <li><a href="contractors.html">Contractor Scorecards &amp; Portal</a></li>
                <li><a href="admin.html">Municipal Admin &amp; SLA Dashboard</a></li>
              </ul>
            </div>
            <div>
              <h4>Governance &amp; Compliance</h4>
              <ul>
                <li><a href="ip-licensing.html">IP, Copyright &amp; Patent Roadmap</a></li>
                <li><a href="ip-licensing.html#licensing">B2G / B2B Licensing Tiers</a></li>
                <li><a href="ip-licensing.html#compliance">DPDP Act, 2023 &amp; Privacy Notice</a></li>
                <li><a href="ip-licensing.html#research">Literature Review (8 Studies)</a></li>
              </ul>
            </div>
          </div>
          <div class="footer-bottom">
            <span>&copy; ${new Date().getFullYear()} ManholeGuard™ — VIT Pune Group ET-D_5. Maps &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors via Leaflet.js.</span>
            <span>Zero Mandatory Citizen PII · Illustrative Pilot Dataset · IS 1726 / EN 124 · WCAG AA</span>
          </div>
        </div>
      </footer>
    `;
  }

  // Mobile nav toggle
  const toggleBtn = document.getElementById('nav-toggle-btn');
  const navEl = document.getElementById('primary-nav');
  if (toggleBtn && navEl) {
    toggleBtn.addEventListener('click', () => {
      const open = navEl.classList.toggle('open');
      toggleBtn.setAttribute('aria-expanded', String(open));
    });
  }

  // Language switcher
  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => setLang(btn.dataset.lang));
  });

  // Modal close handlers
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
  });
  document.querySelectorAll('.modal-backdrop').forEach((bd) => {
    bd.addEventListener('click', (e) => {
      if (e.target === bd) {
        bd.classList.remove('open');
        bd.setAttribute('aria-hidden', 'true');
      }
    });
  });

  // Offline & pending sync banners
  const syncBtn = document.getElementById('btn-retry-sync');
  if (syncBtn) {
    syncBtn.addEventListener('click', async () => {
      if (!navigator.onLine) {
        showToast('Still offline. Drafts remain safely queued.', 'warning');
        return;
      }
      syncBtn.disabled = true;
      try {
        const count = await syncAllOfflineDrafts();
        showToast(`Synced ${count} queued draft report(s) successfully.`, 'success');
        window.dispatchEvent(new CustomEvent('mg:data-changed'));
      } catch (err) {
        showToast(`Sync failed: ${err.message}`, 'error');
      } finally {
        syncBtn.disabled = false;
        refreshConnectivityBanners();
      }
    });
  }

  window.addEventListener('online', refreshConnectivityBanners);
  window.addEventListener('offline', refreshConnectivityBanners);
  window.addEventListener('mg:drafts-updated', refreshConnectivityBanners);

  applyTranslations(getLang());
  refreshConnectivityBanners();
  ensureSharedGovernanceModals();
  ensurePwaManifestAndSw();
}

function ensurePwaManifestAndSw() {
  if (!document.querySelector('link[rel="manifest"]')) {
    const link = document.createElement('link');
    link.rel = 'manifest';
    link.href = 'manifest.json';
    document.head.appendChild(link);
  }
  if (!document.querySelector('meta[name="theme-color"]')) {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = '#0B2545';
    document.head.appendChild(meta);
  }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => null);
  }
}

/**
 * Shared clickable thumbnail row helper (Admin table & Contractor cards).
 */
export function renderThumbnailsHtml(report) {
  const beforeUrl = report.photoUrl || report.media?.photoUrl || null;
  const afterUrl = report.afterPhotoUrl || report.repairProof?.photoUrl || report.repairProof?.afterPhotoUrl || null;
  const videoUrl = report.videoUrl || report.media?.videoUrl || report.repairProof?.videoUrl || null;
  const parts = [];

  if (beforeUrl) {
    parts.push(`<img class="ticket-thumb" src="${escapeHtml(beforeUrl)}" alt="Before hazard photo" title="Click to view full-size Before photo" data-lightbox-src="${escapeHtml(beforeUrl)}" data-lightbox-title="${escapeHtml(report.ticketId)} — Before (Hazard)" onerror="this.outerHTML='<span class=\\'text-small text-muted\\'>No photo attached</span>'" />`);
  }
  if (afterUrl) {
    parts.push(`<img class="ticket-thumb" style="border-color:var(--green);" src="${escapeHtml(afterUrl)}" alt="After repair photo" title="Click to view full-size After photo" data-lightbox-src="${escapeHtml(afterUrl)}" data-lightbox-title="${escapeHtml(report.ticketId)} — After (Repair)" onerror="this.outerHTML='<span class=\\'text-small text-muted\\'>No photo attached</span>'" />`);
  }
  if (!beforeUrl && !afterUrl) {
    parts.push(`<span class="text-small text-muted">No photo attached</span>`);
  }
  if (videoUrl) {
    parts.push(`<span class="badge badge-navy">Video</span>`);
  }
  return `<div class="ticket-thumb-row">${parts.join('')}</div>`;
}

/**
 * Shared Side-by-Side Before / After Proof-of-Resolution Renderer
 * Includes clickable full-size images, safe fallback placeholders,
 * GPS proximity check badge (~100m threshold), and inline <video controls>.
 */
export function renderBeforeAfterHtml(report) {
  const beforeUrl = report.photoUrl || report.media?.photoUrl || null;
  const afterUrl = report.afterPhotoUrl || report.repairProof?.photoUrl || report.repairProof?.afterPhotoUrl || null;
  const citizenVideoUrl = report.videoUrl || report.media?.videoUrl || null;
  const repairVideoUrl = report.repairProof?.videoUrl || null;
  const rp = report.repairProof;

  let gpsBadge = '';
  if (rp) {
    if (rp.geoVerified) {
      gpsBadge = `<span class="badge badge-resolved">GPS Verified (${rp.distanceMeters ?? 0}m from pin)</span>`;
    } else if (rp.demoOverride) {
      gpsBadge = `<span class="badge badge-assigned">Desktop Override / GPS Unverified</span>`;
    } else if (typeof rp.distanceMeters === 'number') {
      gpsBadge = `<span class="badge badge-open">GPS Flagged (${rp.distanceMeters}m away &gt; 100m)</span>`;
    } else {
      gpsBadge = `<span class="badge badge-disputed">GPS Coordinates Unavailable</span>`;
    }
  }

  const videoBlock = (citizenVideoUrl || (repairVideoUrl && repairVideoUrl !== citizenVideoUrl))
    ? `<div class="mt-2">
         ${citizenVideoUrl ? `
           <div class="evidence-frame mb-1">
             <div class="evidence-frame-label">Short Video Evidence (Citizen)</div>
             <video src="${escapeHtml(citizenVideoUrl)}" controls playsinline preload="metadata"></video>
           </div>` : ''}
         ${repairVideoUrl && repairVideoUrl !== citizenVideoUrl ? `
           <div class="evidence-frame">
             <div class="evidence-frame-label after">Short Video Proof (Repair)</div>
             <video src="${escapeHtml(repairVideoUrl)}" controls playsinline preload="metadata"></video>
           </div>` : ''}
       </div>`
    : '';

  return `
    <div class="mt-1">
      ${gpsBadge ? `<div class="mb-1">${gpsBadge}</div>` : ''}
      <div class="before-after-grid">
        <div class="evidence-frame">
          <div class="evidence-frame-label">Before (Original Hazard)</div>
          ${beforeUrl
            ? `<img src="${escapeHtml(beforeUrl)}" alt="Original hazard evidence photo" data-lightbox-src="${escapeHtml(beforeUrl)}" data-lightbox-title="${escapeHtml(report.ticketId)} — Before (Original Hazard)" onerror="this.outerHTML='<div class=\\'evidence-placeholder\\'>No photo attached</div>'" />`
            : `<div class="evidence-placeholder">No photo attached</div>`}
        </div>
        <div class="evidence-frame">
          <div class="evidence-frame-label after">After (Repair Proof)</div>
          ${afterUrl
            ? `<img src="${escapeHtml(afterUrl)}" alt="After-repair proof photo" data-lightbox-src="${escapeHtml(afterUrl)}" data-lightbox-title="${escapeHtml(report.ticketId)} — After (Repair Proof)" onerror="this.outerHTML='<div class=\\'evidence-placeholder\\'>No photo attached</div>'" />`
            : `<div class="evidence-placeholder">No photo attached</div>`}
        </div>
      </div>
      ${videoBlock}
    </div>
  `;
}

/**
 * Shared FREE DLP REPAIR — ₹0 Municipal Cost lock badge helper.
 */
export function renderDlpCostBadgeHtml(report) {
  if (!report.freeDlpRepair && !report.isDlpReopen) return '';
  const yrs = report.dlpWarrantyYears ? ` (${report.dlpWarrantyYears}-Yr Warranty)` : '';
  return `<span class="badge badge-free-dlp" title="Contractor legally obligated to repair at zero municipal cost; officer sign-off locked until afterPhotoUrl is verified.">FREE DLP REPAIR — ₹0 Municipal Cost${escapeHtml(yrs)}</span>`;
}

/**
 * Shared SLA / Escalation / Pause Badge helper
 */
export function renderSlaBadgeHtml(report) {
  const sla = evaluateSla(report);
  if (sla.isPaused) {
    return `<span class="badge badge-sla-paused">SLA PAUSED — ${escapeHtml(sla.pauseReason)}</span>`;
  }
  if (sla.isBreached && !['Resolved', 'Disputed'].includes(report.status)) {
    return `<span class="badge badge-sla-breach">SLA BREACHED (+${sla.breachHours}h) — ESCALATED</span>`;
  }
  return `<span class="sla-timer ${sla.cssClass}">${escapeHtml(sla.label)}</span>`;
}

/**
 * Inject shared RTI Official Brief modal + 7-Day Citizen Re-open modal into DOM once.
 */
function ensureSharedGovernanceModals() {
  if (!document.getElementById('image-lightbox-modal')) {
    const lb = document.createElement('div');
    lb.id = 'image-lightbox-modal';
    lb.className = 'modal-backdrop';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.setAttribute('aria-hidden', 'true');
    lb.innerHTML = `
      <div class="modal-dialog wide">
        <div class="modal-head">
          <h3 id="lightbox-title">Evidence Photo</h3>
          <button type="button" class="modal-close" data-close-modal="image-lightbox-modal" aria-label="Close">&times;</button>
        </div>
        <div class="modal-body" style="text-align:center; background:#111827;">
          <img id="lightbox-img" src="" alt="Full-size evidence photo" style="max-width:100%; max-height:70vh; border-radius:4px;" />
        </div>
      </div>
    `;
    document.body.appendChild(lb);
    lb.querySelector('[data-close-modal="image-lightbox-modal"]').addEventListener('click', () => closeModal('image-lightbox-modal'));
    lb.addEventListener('click', (e) => { if (e.target === lb) closeModal('image-lightbox-modal'); });

    document.addEventListener('click', (e) => {
      const target = e.target.closest('[data-lightbox-src]');
      if (!target) return;
      const src = target.getAttribute('data-lightbox-src');
      const title = target.getAttribute('data-lightbox-title') || 'Evidence Photo';
      if (!src) return;
      document.getElementById('lightbox-img').src = src;
      document.getElementById('lightbox-title').textContent = title;
      openModal('image-lightbox-modal');
    });
  }

  if (!document.getElementById('rti-brief-modal')) {
    const div = document.createElement('div');
    div.id = 'rti-brief-modal';
    div.className = 'modal-backdrop';
    div.setAttribute('role', 'dialog');
    div.setAttribute('aria-modal', 'true');
    div.setAttribute('aria-hidden', 'true');
    div.innerHTML = `
      <div class="modal-dialog wide">
        <div class="modal-head">
          <h3>Official Complaint &amp; Audit Brief (RTI / PMC Care Ready)</h3>
          <button type="button" class="modal-close" data-close-modal="rti-brief-modal" aria-label="Close">&times;</button>
        </div>
        <div class="modal-body" id="rti-brief-body"></div>
        <div class="modal-foot">
          <button type="button" class="btn btn-outline" data-close-modal="rti-brief-modal">Close</button>
          <button type="button" class="btn btn-navy" id="btn-print-rti-brief">Print / Save Official PDF</button>
        </div>
      </div>
    `;
    document.body.appendChild(div);
    div.querySelector('[data-close-modal="rti-brief-modal"]').addEventListener('click', () => closeModal('rti-brief-modal'));
    div.querySelector('#btn-print-rti-brief').addEventListener('click', () => {
      document.body.classList.add('printing-rti');
      window.print();
      setTimeout(() => document.body.classList.remove('printing-rti'), 400);
    });
  }

  if (!document.getElementById('reopen-ticket-modal')) {
    const div = document.createElement('div');
    div.id = 'reopen-ticket-modal';
    div.className = 'modal-backdrop';
    div.setAttribute('role', 'dialog');
    div.setAttribute('aria-modal', 'true');
    div.setAttribute('aria-hidden', 'true');
    div.innerHTML = `
      <div class="modal-dialog">
        <div class="modal-head">
          <h3>Not Fixed — Re-open Ticket (7-Day Challenge)</h3>
          <button type="button" class="modal-close" data-close-modal="reopen-ticket-modal" aria-label="Close">&times;</button>
        </div>
        <form id="shared-reopen-form">
          <div class="modal-body">
            <input type="hidden" id="shared-reopen-id" />
            <div class="callout warning text-small">
              Challenging a closure re-opens the ticket, increments the contractor&rsquo;s <strong>DLP Warranty Re-open</strong> count, adjusts their public trust score, and writes an immutable entry to <code>admin_logs</code>.
            </div>
            <div class="form-group">
              <label class="form-label" for="shared-reopen-note">What is still hazardous? <span class="required-star">*</span></label>
              <textarea id="shared-reopen-note" class="form-control" rows="3" required placeholder="e.g., Cover rattles/cracked again, edge still open, temporary patch washed away."></textarea>
            </div>
            <div class="form-group">
              <label class="form-label" for="shared-reopen-photo">Fresh Evidence Photo (Base64 stored in Firestore)</label>
              <input type="file" id="shared-reopen-photo" class="form-control" accept="image/jpeg,image/png,image/webp" />
              <div id="shared-reopen-photo-meta" class="text-small text-muted mt-1">Compressed client-side to ~100–200 KB</div>
            </div>
          </div>
          <div class="modal-foot">
            <button type="button" class="btn btn-outline" data-close-modal="reopen-ticket-modal">Cancel</button>
            <button type="submit" class="btn btn-danger">Submit Challenge &amp; Re-open</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(div);
    let reopenPhotoObj = null;
    div.querySelector('[data-close-modal="reopen-ticket-modal"]').addEventListener('click', () => closeModal('reopen-ticket-modal'));
    div.querySelector('#shared-reopen-photo').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) { reopenPhotoObj = null; return; }
      try {
        reopenPhotoObj = await compressImageFile(f);
        div.querySelector('#shared-reopen-photo-meta').textContent = `Ready: ${formatBytes(reopenPhotoObj.compressedBytes)} (compressed)`;
      } catch (err) {
        showToast(err.message, 'error');
        e.target.value = '';
      }
    });
    div.querySelector('#shared-reopen-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const ticketId = div.querySelector('#shared-reopen-id').value;
      const note = div.querySelector('#shared-reopen-note').value.trim();
      try {
        await reopenResolvedTicket(ticketId, { note, photo: reopenPhotoObj });
        closeModal('reopen-ticket-modal');
        reopenPhotoObj = null;
        div.querySelector('#shared-reopen-form').reset();
        showToast(`Ticket ${ticketId} re-opened! Contractor DLP re-open counter incremented.`, 'warning', 5200);
        window.dispatchEvent(new CustomEvent('mg:data-changed'));
      } catch (err) {
        showToast(`Failed to re-open: ${err.message}`, 'error');
      }
    });
  }
}

export function openReopenModal(ticketId) {
  ensureSharedGovernanceModals();
  const idInput = document.getElementById('shared-reopen-id');
  const noteInput = document.getElementById('shared-reopen-note');
  const meta = document.getElementById('shared-reopen-photo-meta');
  if (idInput) idInput.value = ticketId;
  if (noteInput) noteInput.value = '';
  if (meta) meta.textContent = 'Compressed client-side to ~100–200 KB';
  openModal('reopen-ticket-modal');
}

export async function openRtiBriefModal(ticketId) {
  ensureSharedGovernanceModals();
  const data = await getAllData();
  const r = data.reports.find((x) => x.ticketId === ticketId);
  if (!r) {
    showToast(`Ticket ${ticketId} not found.`, 'error');
    return;
  }
  const con = data.contractors.find((c) => c.id === r.contractorId);
  const tnd = data.tenders.find((t) => t.id === r.tenderId);
  const sla = evaluateSla(r);
  const body = document.getElementById('rti-brief-body');
  const reopenOk = isWithinReopenWindow(r);

  body.innerHTML = `
    <div class="rti-doc">
      <div class="rti-doc-head">
        <div>
          <div style="font-size:0.75rem; font-weight:700; color:var(--blue); text-transform:uppercase;">ManholeGuard™ v2.0 · Official Civic Audit Brief</div>
          <h2 style="margin:0.15rem 0;">Ticket Reference: <span class="mono">${escapeHtml(r.ticketId)}</span></h2>
          <div class="text-small text-muted">Generated: ${formatDateTime(new Date().toISOString())} · Ready for PMC Care / RTI Act 2005 Attachment</div>
        </div>
        <div style="text-align:right;">
          ${statusBadgeHtml(r.status)}<br />
          <div class="mt-1">${renderSlaBadgeHtml(r)}</div>
        </div>
      </div>

      <dl class="kv-list mb-2">
        <dt>Hazard Severity</dt><dd>${severityBadgeHtml(r.severity)} · Priority: <strong>${escapeHtml(r.priority || 'Standard')}</strong></dd>
        <dt>Location / Ward</dt><dd>${escapeHtml(r.landmark)} (${escapeHtml(r.ward)})</dd>
        <dt>GPS Coordinates</dt><dd class="mono">${formatCoords(r.lat, r.lng)}</dd>
        <dt>Reported At</dt><dd>${formatDateTime(r.createdAt)}</dd>
        <dt>SLA Deadline</dt><dd>${formatDateTime(r.slaDeadline)} ${sla.breachHours ? `<strong class="text-danger">(Breached by ${sla.breachHours} hrs)</strong>` : ''}</dd>
        ${r.slaPaused ? `<dt>SLA Pause Reason</dt><dd><strong>${escapeHtml(r.slaPaused.reason)}</strong> — ${escapeHtml(r.slaPaused.details || 'N/A')} (${escapeHtml(r.slaPaused.pausedBy)}, ${formatDateTime(r.slaPaused.pausedAt)})</dd>` : ''}
        <dt>Community Upvotes</dt><dd><strong>${r.upvotes || r.upvoteCount || 1}</strong> citizen confirmation(s)</dd>
        <dt>DLP Warranty Re-opens</dt><dd><strong>${r.reopenCount || (r.isDlpReopen ? 1 : 0)}</strong> ${r.isDlpReopen ? '<span class="badge badge-warranty">Under Warranty</span>' : ''} ${renderDlpCostBadgeHtml(r)}</dd>
        <dt>Assigned Engineer</dt><dd>${escapeHtml(tnd?.engineerInCharge || r.assignedOfficer || 'Ward Officer Role')}</dd>
        <dt>Contractor Name</dt><dd>${escapeHtml(con ? con.name : 'Pending Assignment')}</dd>
        <dt>License / Reg. No.</dt><dd class="mono">${escapeHtml(con ? con.regNo : '—')}</dd>
        <dt>Contract Tenure</dt><dd>${escapeHtml(con?.contractTenure || (tnd ? `${tnd.startDate} to ${tnd.dlpExpiryDate}` : '—'))}</dd>
        <dt>Promised DLP / Warranty</dt><dd>${tnd?.dlpYears || con?.dlpYears ? `${tnd?.dlpYears || con?.dlpYears} Years` : '—'} ${tnd?.dlpExpiryDate ? `(Expiry: ${escapeHtml(tnd.dlpExpiryDate)})` : ''}</dd>
        ${tnd ? `<dt>Tender ID / Value</dt><dd><span class="mono">${escapeHtml(tnd.id)}</span> · ${formatINR(tnd.contractValueINR)}</dd>` : ''}
        <dt>Citizen Description</dt><dd>${escapeHtml(r.description)}</dd>
      </dl>

      <h4>Before &amp; After Photographic Proof-of-Resolution</h4>
      ${renderBeforeAfterHtml(r)}

      ${r.reopenPhotoUrl ? `
        <div class="mt-2">
          <h4>Latest Citizen Re-open Challenge Photo</h4>
          <img src="${escapeHtml(r.reopenPhotoUrl)}" alt="Citizen re-open challenge evidence" style="max-width:300px; border:1px solid var(--border); border-radius:4px;" />
        </div>
      ` : ''}

      <div class="text-small text-muted mt-2" style="border-top:1px solid var(--border-light); padding-top:0.5rem;">
        <strong>Citizen Rights Note:</strong> Under the 7-day challenge window, resolved tickets may be re-opened if the repair fails (${reopenOk ? 'currently ELIGIBLE for re-open' : 'outside 7-day window or not yet resolved'}). Verify official records with the concerned Municipal Corporation (PMC Care: 1800-1030-222 | National Emergency: 112).
      </div>
    </div>
  `;
  openModal('rti-brief-modal');
}

export async function refreshConnectivityBanners() {
  const offBanner = document.getElementById('offline-banner');
  const pendBanner = document.getElementById('pending-sync-banner');
  const countEl = document.getElementById('pending-sync-count');
  if (offBanner) offBanner.style.display = navigator.onLine ? 'none' : 'block';

  try {
    const drafts = await getOfflineDrafts();
    if (pendBanner && countEl) {
      countEl.textContent = String(drafts.length);
      pendBanner.style.display = drafts.length > 0 && navigator.onLine ? 'block' : 'none';
    }
  } catch { /* ignore */ }
}
