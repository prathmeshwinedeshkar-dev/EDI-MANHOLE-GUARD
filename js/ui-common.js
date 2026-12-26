/**
 * ManholeGuard v2.0 — Shared UI Shell, Accessibility, XSS-Safe Helpers & CSV Export
 */

import { applyTranslations, getLang, setLang, t, translateStatus, translateSeverity } from './i18n.js';
import { getOfflineDrafts, isLiveFirebase, syncAllOfflineDrafts } from './data-service.js';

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
    { id: 'contractors', href: 'contractors.html', i18n: 'navContractors', label: 'Contractor Scorecards' },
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
            <span>Zero Mandatory Citizen PII · Authentic Standards (IS 1726 / EN 124) · WCAG AA Civic Light Theme</span>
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
