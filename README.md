# ManholeGuard™ v2.0

**Design and Development of a Web-Based Manhole Safety Reporting, Monitoring, and Incident Management System**
*VIT Pune · ENTC-D · Group ET-D_5 · Internal Guide: Prof. Ashish Fulchand Deokar*
*Pilot Jurisdiction: Pune Municipal Corporation (PMC) — Kondhwa, Bibwewadi, Shivajinagar, Kothrud*

---

## Quick Start (Local Run)

Because this portal uses standard ES Modules (`<script type="module">`) and modular Firebase v13.5.1 CDN imports, serve the folder over HTTP (do not double-click `index.html` via `file://`):

```bash
# Option A: Python built-in server
python -m http.server 8080

# Option B: Node.js static server
npx serve .
```

Then open `http://localhost:8080/index.html`.

Without modifying any config, the app automatically runs in **Local Demo Mode** (full `localStorage` + IndexedDB offline draft queue) with rich Pune pilot seed data, live SLA countdowns, and simulated upload progress bars.

---

## Demo Credentials & Quick Evaluation Shortcuts

- **Municipal Admin Dashboard (`admin.html`)**
  - Email: `pmc.admin@manholeguard.gov.in`
  - Passcode: `PMC@2026` *(or click **Enter Demo Officer Session**)*
- **Test 20m Duplicate Clustering (`index.html`)**
  - Click **Test 20m Cluster (Kondhwa)** to place a pin within 20m of `MG-PUNE-2026-1001` and see instant upvote merge detection.
- **Test Warranty / DLP Auto-Check (`index.html`)**
  - Click **Test DLP Asset (FC Road)** to match an asset inside its active Defect Liability Period.
- **Test Citizen Post-Repair Verification (`index.html`)**
  - Under **Track Ticket & Verify Repair**, click **`MG-PUNE-2026-1005 (Verify Repair)`** to rate a completed contractor repair (1–5 stars, `Confirmed Safe` vs. `Still Hazardous / Poor Work`).
- **Test Contractor Portal (`contractors.html`)**
  - Open the **Contractor Action Portal** tab to submit geo-tagged repair proof (50m GPS lock with explicit **Desktop Demo Override** checkbox) or file a **Wrong Department / Utility Transfer** dispute.

---

## Live Firebase Deployment (v13.5.1)

1. Create a Firebase project (recommended region: `asia-south1`, Mumbai).
2. Enable:
   - **Authentication**: *Anonymous* (citizens) + *Email/Password* (municipal officers / contractors).
   - **Cloud Firestore**: create database in production mode.
   - **Firebase Storage**: enable default bucket.
3. Paste your web app config object into `js/firebase-config.js` (`FIREBASE_CONFIG`).
4. Deploy the included security rules:
   ```bash
   firebase deploy --only firestore:rules,storage
   ```
5. For production custom-role claims (`admin: true`, `contractor: true`, `contractorId`), assign claims via the Firebase Admin SDK.
6. Never commit Telegram bot tokens, SMTP credentials, or service-account private keys to frontend files. Route live Telegram/email calls through Firebase Cloud Functions in production.

---

## Architecture Alignment: SQLite &harr; Cloud Firestore

| EDI 1 SQLite Table | v2.0 Firestore Collection | Notes |
| --- | --- | --- |
| `reports` | `reports` | Keyed by `MG-PUNE-YYYY-XXXX`; includes `upvoteCount`, `isDlpReopen`, `repairProof`, `citizenVerification`, `dispute` |
| `manholes` | `manholes` | Linked to `tenderId`, `contractorId`, and `dlpExpiryDate` |
| `admin_logs` | `admin_logs` | Append-only immutable audit log (`update`/`delete` denied in `firestore.rules`) |
| *(v2.0 extension)* | `contractors` | Empaneled contractor profiles & baseline history for live trust scoring |
| *(v2.0 extension)* | `tenders` | Work orders, INR contract values, Engineers-in-Charge & DLP expiry dates |

---

## File Structure

- `index.html` / `js/page-index.js` — Zero-login citizen reporting, GPS + map picker, reverse geocoding, 20m clustering, compressed photo + <=15s/15MB video upload, offline draft queue, ticket lookup & citizen post-repair verification.
- `map.html` / `js/page-map.js` — Leaflet.js + OpenStreetMap incident & manhole asset registry map with filters, SLA breach escalations, DLP badges, and CSV export.
- `contractors.html` / `js/page-contractors.js` — Public Contractor Leaderboard & Scorecard Directory + Contractor Field Action Portal (50m geo-tagged repair proof & utility dispute workflow).
- `admin.html` / `js/page-admin.js` — Role-gated Municipal Admin & SLA Dashboard, live SLA timers, Chart.js 4 analytics, Tender Eligibility Matrix, Bulk CSV manhole asset uploader with ward auto-routing, Alert Hook config panel, immutable `admin_logs` viewer, CSV export & print-ready PDF report.
- `ip-licensing.html` — Formal IP notices (Copyright Act 1957, `ManholeGuard™`, Provisional Patent roadmap under Indian Patents Act 1970), B2G/B2B licensing tiers, DPDP Act 2023 alignment, and 8-study literature review mapping.
- `css/styles.css` — GOV.UK / Singapore GovTech / Digital India civic light design system (WCAG AA, responsive, print stylesheet).
- `js/firebase-config.js`, `js/data-service.js`, `js/geo-utils.js`, `js/media-utils.js`, `js/scoring.js`, `js/i18n.js`, `js/alerts.js`, `js/seed-data.js`, `js/ui-common.js` — Modular ES6 core engine.
- `firestore.rules`, `storage.rules` — Ready-to-deploy Firebase security rules.
