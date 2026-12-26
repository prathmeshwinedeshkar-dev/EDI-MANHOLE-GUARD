/**
 * ManholeGuard v2.0 — Unified Data & Offline-First Persistence Service
 *
 * Dual-mode architecture (Firebase Spark / Free Plan friendly):
 *  - Live Mode: Modular Firebase v13.5.1 (Anonymous Auth, Email/Password Auth,
 *    Cloud Firestore collections: reports, manholes, contractors, tenders, admin_logs).
 *    Compressed evidence photos are stored directly in Firestore as base64 Data URLs
 *    (`media.photoUrl` / `repairProof.photoUrl`) so Firebase Storage (Blaze plan)
 *    is NOT required. Video uploads are gracefully skipped when Storage is disabled.
 *  - Demo Mode: Full-fidelity localStorage store + IndexedDB offline draft queue
 *    so every feature works seamlessly before Firebase keys are supplied.
 */

import { fb } from './firebase-config.js';
import {
  SEED_CONTRACTORS,
  SEED_TENDERS,
  SEED_MANHOLES,
  SEED_REPORTS,
  SEED_ADMIN_LOGS
} from './seed-data.js';
import {
  detectWardByCoords,
  findDuplicateReport,
  findNearestManhole,
  isWithinDlp
} from './geo-utils.js';
import { computeDynamicSlaHours, getSlaDeadlineIso, getSlaTierLabel } from './scoring.js';
import { dispatchCriticalAlert } from './alerts.js';

const STORAGE_KEYS = {
  reports: 'mg_v5_reports',
  manholes: 'mg_v5_manholes',
  contractors: 'mg_v5_contractors',
  tenders: 'mg_v5_tenders',
  logs: 'mg_v5_admin_logs',
  drafts: 'mg_v5_offline_drafts',
  seq: 'mg_v5_ticket_seq'
};

const IDB_NAME = 'manholeguard_offline_v2';
const IDB_STORE = 'draft_queue';

// Set to true only if Firebase Storage (Blaze billing plan) is enabled.
const FIREBASE_STORAGE_ENABLED = false;
// Safe cap for base64 Data URLs inside a Firestore document (Firestore max = 1 MiB).
const MAX_FIRESTORE_DATA_URL_LEN = 650000;
// Safe cap for direct Spark-plan MP4/WebM clip Data URL (~700 KB binary => ~950 KB base64 max).
const MAX_FIRESTORE_VIDEO_BYTES = 700 * 1024;
const MAX_FIRESTORE_COMBINED_LEN = 995000;
// Separate conservative cap when caching into browser localStorage (~5 MB quota).
const MAX_LOCAL_DATA_URL_LEN = 220000;

function readLocal(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('[ManholeGuard] localStorage quota warning:', err);
  }
}

function ensureSeeded() {
  if (!localStorage.getItem(STORAGE_KEYS.contractors)) writeLocal(STORAGE_KEYS.contractors, SEED_CONTRACTORS);
  if (!localStorage.getItem(STORAGE_KEYS.tenders)) writeLocal(STORAGE_KEYS.tenders, SEED_TENDERS);
  if (!localStorage.getItem(STORAGE_KEYS.manholes)) writeLocal(STORAGE_KEYS.manholes, SEED_MANHOLES);
  if (!localStorage.getItem(STORAGE_KEYS.reports)) writeLocal(STORAGE_KEYS.reports, SEED_REPORTS);
  if (!localStorage.getItem(STORAGE_KEYS.logs)) writeLocal(STORAGE_KEYS.logs, SEED_ADMIN_LOGS);
  if (!localStorage.getItem(STORAGE_KEYS.seq)) writeLocal(STORAGE_KEYS.seq, 2005);
}

ensureSeeded();

export function isLiveFirebase() {
  return Boolean(fb.configured && fb.db);
}

export async function ensureAnonymousAuth() {
  if (!isLiveFirebase() || !fb.auth) return { uid: 'demo-anon-citizen', mode: 'demo' };
  if (fb.auth.currentUser) return fb.auth.currentUser;
  const cred = await fb.signInAnonymously(fb.auth);
  return cred.user;
}

export function generateTicketId(cityCode = 'PUNE') {
  const year = new Date().getFullYear();
  let seq = Number(readLocal(STORAGE_KEYS.seq, 2005)) + 1;
  writeLocal(STORAGE_KEYS.seq, seq);
  const suffix = String(seq).padStart(4, '0');
  const code = String(cityCode || 'PUNE').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4) || 'PUNE';
  return code === 'PUNE' ? `MG-PUNE-${year}-${suffix}` : `MG-IN-${code}-${year}-${suffix}`;
}

export async function getAllData() {
  if (isLiveFirebase()) {
    try {
      const [repSnap, mhSnap, conSnap, tndSnap, logSnap] = await Promise.all([
        fb.getDocs(fb.collection(fb.db, 'reports')),
        fb.getDocs(fb.collection(fb.db, 'manholes')),
        fb.getDocs(fb.collection(fb.db, 'contractors')),
        fb.getDocs(fb.collection(fb.db, 'tenders')),
        fb.getDocs(fb.query(fb.collection(fb.db, 'admin_logs'), fb.orderBy('timestamp', 'desc'), fb.limit(100)))
      ]);
      const toArr = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      return {
        reports: toArr(repSnap).length ? toArr(repSnap) : readLocal(STORAGE_KEYS.reports, SEED_REPORTS),
        manholes: toArr(mhSnap).length ? toArr(mhSnap) : readLocal(STORAGE_KEYS.manholes, SEED_MANHOLES),
        contractors: toArr(conSnap).length ? toArr(conSnap) : readLocal(STORAGE_KEYS.contractors, SEED_CONTRACTORS),
        tenders: toArr(tndSnap).length ? toArr(tndSnap) : readLocal(STORAGE_KEYS.tenders, SEED_TENDERS),
        logs: toArr(logSnap).length ? toArr(logSnap) : readLocal(STORAGE_KEYS.logs, SEED_ADMIN_LOGS)
      };
    } catch (err) {
      console.warn('[ManholeGuard] Firestore read failed, using local fallback:', err);
    }
  }
  return {
    reports: readLocal(STORAGE_KEYS.reports, SEED_REPORTS),
    manholes: readLocal(STORAGE_KEYS.manholes, SEED_MANHOLES),
    contractors: readLocal(STORAGE_KEYS.contractors, SEED_CONTRACTORS),
    tenders: readLocal(STORAGE_KEYS.tenders, SEED_TENDERS),
    logs: readLocal(STORAGE_KEYS.logs, SEED_ADMIN_LOGS)
  };
}

export async function getReports() {
  return (await getAllData()).reports;
}
export async function getManholes() {
  return (await getAllData()).manholes;
}
export async function getContractors() {
  return (await getAllData()).contractors;
}
export async function getTenders() {
  return (await getAllData()).tenders;
}
export async function getAdminLogs() {
  return (await getAllData()).logs;
}

export async function appendAdminLog({ actorRole, action, ticketId = '-', details = '' }) {
  const entry = {
    id: `LOG-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
    timestamp: new Date().toISOString(),
    actorRole,
    action,
    ticketId,
    details
  };
  const logs = readLocal(STORAGE_KEYS.logs, SEED_ADMIN_LOGS);
  logs.unshift(entry);
  writeLocal(STORAGE_KEYS.logs, logs);

  if (isLiveFirebase()) {
    try {
      await ensureAnonymousAuth();
      await fb.addDoc(fb.collection(fb.db, 'admin_logs'), entry);
    } catch (err) {
      console.warn('[ManholeGuard] Firestore admin_log write failed:', err);
    }
  }
  return entry;
}

/**
 * Convert a Blob/File into a base64 Data URL.
 */
function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Failed to encode photo as base64 Data URL.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Re-compress a base64 JPEG Data URL if needed so it safely fits inside
 * Cloud Firestore's 1 MiB document size limit.
 */
async function ensureFirestoreSafeDataUrl(dataUrl, maxLen = MAX_FIRESTORE_DATA_URL_LEN) {
  if (!dataUrl || dataUrl.length <= maxLen) return dataUrl;
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not load image for resizing.'));
    el.src = dataUrl;
  });

  const steps = [
    { maxDim: 960, quality: 0.62 },
    { maxDim: 720, quality: 0.50 },
    { maxDim: 560, quality: 0.42 }
  ];

  let current = dataUrl;
  for (const step of steps) {
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (w > step.maxDim || h > step.maxDim) {
      const scale = Math.min(step.maxDim / w, step.maxDim / h);
      w = Math.round(w * scale);
      h = Math.round(h * scale);
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    current = canvas.toDataURL('image/jpeg', step.quality);
    if (current.length <= maxLen) return current;
  }
  return current.length <= maxLen ? current : null;
}

/**
 * Process media evidence WITHOUT Firebase Storage (Spark/free-plan safe):
 *  - Images: converts the compressed Blob/File to a base64 Data URL (`photoUrl`).
 *  - Videos: accepts MP4/WebM clips up to ~700 KB and encodes as base64 Data URL (`videoUrl`).
 */
export async function uploadMediaWithProgress({ fileOrBlob, path, contentType, onProgress }) {
  if (!fileOrBlob) return null;

  const isVideo = String(contentType || fileOrBlob.type || '').startsWith('video/');
  if (isVideo) {
    if (fileOrBlob.size > MAX_FIRESTORE_VIDEO_BYTES) {
      throw new Error('Video clip exceeds ~700 KB free Spark-plan limit. Please use a shorter MP4/WebM clip.');
    }
    if (onProgress) onProgress(30);
    const dataUrl = await blobToDataUrl(fileOrBlob);
    if (onProgress) onProgress(100);
    return {
      url: dataUrl,
      path,
      storage: isLiveFirebase() ? 'firestore-base64-video' : 'demo-local'
    };
  }

  // Image path: convert compressed photo directly to a Firestore-safe base64 Data URL
  if (onProgress) onProgress(25);
  let dataUrl = await blobToDataUrl(fileOrBlob);
  if (onProgress) onProgress(65);
  dataUrl = await ensureFirestoreSafeDataUrl(dataUrl);
  if (onProgress) onProgress(100);

  return {
    url: dataUrl,
    path,
    storage: isLiveFirebase() ? 'firestore-base64' : 'demo-local'
  };
}

/**
 * Submit a new citizen hazard report with:
 * - Automatic 20m Haversine duplicate clustering & upvote merge
 * - Automatic manhole matching & Warranty / DLP auto-check
 * - Ward auto-routing to responsible officer
 * - Photo + Video upload progress
 * - Instant critical alert dispatch hook
 */
export async function submitCitizenReport(input, onProgress) {
  const { reports, manholes } = await getAllData();
  const lat = Number(input.lat);
  const lng = Number(input.lng);

  // 1) 20-Meter Radius Duplicate Clustering
  if (!input.forceSeparate) {
    const dup = findDuplicateReport(lat, lng, reports);
    if (dup) {
      const target = dup.report;
      target.upvoteCount = Number(target.upvoteCount || 1) + 1;
      target.duplicateReports = Array.isArray(target.duplicateReports) ? target.duplicateReports : [];
      target.duplicateReports.push({
        note: input.description || 'Additional citizen confirmation merged via 20m cluster.',
        timestamp: new Date().toISOString()
      });
      target.updatedAt = new Date().toISOString();

      await persistReportUpdate(target);
      await appendAdminLog({
        actorRole: 'System (Haversine Cluster)',
        action: 'DUPLICATE_MERGED',
        ticketId: target.ticketId,
        details: `Report within ${dup.distanceMeters}m merged into ${target.ticketId}. Upvotes now ${target.upvoteCount}.`
      });

      return { clustered: true, distanceMeters: dup.distanceMeters, report: target };
    }
  }

  // 2) Generate Ticket ID & Ward / City Auto-Routing across India
  const detected = detectWardByCoords(lat, lng);
  const wardInfo = input.ward ? { ...detected, name: input.ward } : detected;
  const ticketId = generateTicketId(detected.isPunePilot ? 'PUNE' : detected.code);
  const nowIso = new Date().toISOString();

  // 3) Automatic DLP Liability Routing:
  //    Match nearest registered manhole first; if none within 35m, check active ward tender/DLP!
  const { contractors, tenders } = await getAllData();
  const nearestMh = findNearestManhole(lat, lng, manholes);
  let manholeId = null;
  let tenderId = null;
  let contractorId = null;
  let assignedOfficer = wardInfo.officer;
  let isDlpReopen = false;
  let freeDlpRepair = false;
  let dlpWarrantyYears = null;

  const matchedTender = nearestMh?.manhole?.tenderId
    ? tenders.find((t) => t.id === nearestMh.manhole.tenderId)
    : tenders.find((t) => String(t.ward || '').toLowerCase() === String(wardInfo.name || '').toLowerCase() && isWithinDlp(t.dlpExpiryDate));

  if (nearestMh) {
    manholeId = nearestMh.manhole.id;
    tenderId = nearestMh.manhole.tenderId || matchedTender?.id || null;
    contractorId = nearestMh.manhole.contractorId || matchedTender?.contractorId || null;
    isDlpReopen = isWithinDlp(nearestMh.manhole.dlpExpiryDate || matchedTender?.dlpExpiryDate);
  } else if (matchedTender) {
    tenderId = matchedTender.id;
    contractorId = matchedTender.contractorId;
    isDlpReopen = isWithinDlp(matchedTender.dlpExpiryDate);
  }

  const assignedCon = contractors.find((c) => c.id === contractorId);
  if (matchedTender && isWithinDlp(matchedTender.dlpExpiryDate)) {
    freeDlpRepair = true;
    dlpWarrantyYears = matchedTender.dlpYears || assignedCon?.dlpYears || 5;
    assignedOfficer = matchedTender.engineerInCharge || assignedCon?.engineerInCharge || wardInfo.officer;
  } else if (assignedCon) {
    assignedOfficer = assignedCon.engineerInCharge || wardInfo.officer;
  }

  // 4) Process Photo (base64 Data URL in Firestore) & skip Video if Storage disabled
  const media = { hasPhoto: false, hasVideo: false };
  if (input.photo) {
    const res = await uploadMediaWithProgress({
      fileOrBlob: input.photo.blob || null,
      path: `reports/${ticketId}/${input.photo.fileName}`,
      contentType: input.photo.contentType || 'image/jpeg',
      onProgress: (p) => onProgress && onProgress(p, 'photo')
    });
    const finalPhotoUrl =
      res?.url ||
      (input.photo.dataUrl ? await ensureFirestoreSafeDataUrl(input.photo.dataUrl) : null);

    media.hasPhoto = Boolean(finalPhotoUrl);
    media.photoLabel = input.photo.fileName;
    media.photoUrl = finalPhotoUrl;
    if (!finalPhotoUrl) {
      media.photoNote = 'Photo exceeded safe Firestore document size (1 MiB limit).';
    }
  }
  if (input.video) {
    const res = await uploadMediaWithProgress({
      fileOrBlob: input.video.file || null,
      path: `reports/${ticketId}/${input.video.fileName}`,
      contentType: input.video.contentType || 'video/mp4',
      onProgress: (p) => onProgress && onProgress(p, 'video')
    });
    let videoUrl = res?.url || input.video.dataUrl || null;
    const photoLen = media.photoUrl ? media.photoUrl.length : 0;
    if (videoUrl && photoLen + videoUrl.length > MAX_FIRESTORE_COMBINED_LEN) {
      throw new Error(
        'Combined photo + video size exceeds Firestore’s ~1 MB document limit. Please use a smaller clip or omit the photo.'
      );
    }
    media.hasVideo = Boolean(videoUrl);
    media.videoLabel = input.video.fileName;
    media.videoDuration = input.video.duration;
    media.videoUrl = videoUrl;
  }

  const initialSlaHours = computeDynamicSlaHours(input.severity, 1);
  const report = {
    ticketId,
    severity: input.severity,
    status: contractorId ? 'Assigned' : 'Open',
    ward: wardInfo.name,
    landmark: input.landmark || `${wardInfo.name} Ward, Pune`,
    description: input.description,
    lat,
    lng,
    manholeId,
    tenderId,
    contractorId,
    assignedOfficer,
    isDlpReopen,
    freeDlpRepair,
    municipalCostINR: freeDlpRepair ? 0 : null,
    dlpWarrantyYears,
    reopenCount: 0,
    priority: input.severity === 'Missing Cover' ? 'Critical' : input.severity === 'Broken Lid' || input.severity === 'Overflow' ? 'High' : 'Medium',
    upvotes: 1,
    upvoteCount: 1,
    slaTierHours: initialSlaHours,
    photoUrl: media.photoUrl || null,
    afterPhotoUrl: null,
    videoUrl: media.videoUrl || null,
    slaPaused: null,
    duplicateReports: [],
    createdAt: nowIso,
    updatedAt: nowIso,
    slaDeadline: getSlaDeadlineIso(nowIso, input.severity, 1),
    media,
    repairProof: null,
    citizenVerification: null,
    dispute: null
  };

  // Full report (with Firestore-safe base64 photoUrl) is written to Cloud Firestore;
  // localStorage copy trims very large base64 strings only if needed to avoid browser quota errors.
  const localReport =
    report.photoUrl && report.photoUrl.length > MAX_LOCAL_DATA_URL_LEN
      ? {
          ...report,
          photoUrl: null,
          media: {
            ...report.media,
            photoUrl: null,
            photoNote: 'Saved in Firestore as base64 Data URL (omitted from localStorage cache to save quota).'
          }
        }
      : report;

  const updated = readLocal(STORAGE_KEYS.reports, SEED_REPORTS);
  updated.unshift(localReport);
  writeLocal(STORAGE_KEYS.reports, updated);

  if (isLiveFirebase()) {
    try {
      await ensureAnonymousAuth();
      await fb.setDoc(fb.doc(fb.db, 'reports', ticketId), report);
    } catch (err) {
      console.warn('[ManholeGuard] Firestore create failed (saved locally):', err);
    }
  }

  await appendAdminLog({
    actorRole: 'Citizen (Anonymous)',
    action: isDlpReopen ? 'REPORT_CREATED_DLP_WARRANTY' : 'REPORT_CREATED',
    ticketId,
    details: `${report.severity} reported in ${report.ward}. ${isDlpReopen ? `Matched ${manholeId} inside active DLP — auto-linked to contractor ${contractorId}.` : `Routed to ${wardInfo.officer}.`}`
  });

  if (report.severity === 'Missing Cover' || isDlpReopen) {
    await dispatchCriticalAlert({
      eventType: isDlpReopen ? 'DLP_WARRANTY_REOPEN' : 'CRITICAL_HAZARD',
      report,
      note: isDlpReopen ? `Warranty auto-check triggered for ${manholeId}` : '24-hour critical SLA timer started.'
    });
  }

  return { clustered: false, report, nearestManhole: nearestMh };
}

export async function persistReportUpdate(report) {
  const reports = readLocal(STORAGE_KEYS.reports, SEED_REPORTS);
  const idx = reports.findIndex((r) => r.ticketId === report.ticketId);
  if (idx >= 0) reports[idx] = report;
  else reports.unshift(report);
  writeLocal(STORAGE_KEYS.reports, reports);

  if (isLiveFirebase()) {
    try {
      await fb.setDoc(fb.doc(fb.db, 'reports', report.ticketId), report, { merge: true });
    } catch (err) {
      console.warn('[ManholeGuard] Firestore update fallback:', err);
    }
  }
  return report;
}

/**
 * Citizen Post-Repair Verification Loop (Confirmed Safe vs Still Hazardous / Poor Work)
 */
export async function submitCitizenVerification(ticketId, { verdict, rating, comment }) {
  const reports = readLocal(STORAGE_KEYS.reports, SEED_REPORTS);
  const target = reports.find((r) => r.ticketId === ticketId);
  if (!target) throw new Error('Ticket not found.');

  const isConfirmed = verdict === 'Confirmed Safe';
  target.citizenVerification = {
    verdict,
    rating: Number(rating),
    comment: String(comment || '').trim(),
    verifiedAt: new Date().toISOString()
  };
  target.updatedAt = new Date().toISOString();

  if (isConfirmed) {
    target.status = 'Resolved';
    target.resolvedAt = target.citizenVerification.verifiedAt;
  } else {
    target.status = 'Open';
    target.isDlpReopen = true; // Re-opened after failed repair — affects contractor DLP trust score!
  }

  await persistReportUpdate(target);
  await appendAdminLog({
    actorRole: 'Citizen (Anonymous)',
    action: isConfirmed ? 'REPAIR_VERIFIED' : 'REPAIR_REJECTED_REOPENED',
    ticketId,
    details: `${verdict} (${rating}/5 stars). ${comment || 'No extra note.'}`
  });

  if (!isConfirmed) {
    await dispatchCriticalAlert({
      eventType: 'REPAIR_REJECTED_REOPEN',
      report: target,
      note: `Citizen rated repair ${rating}/5 and flagged hazard persists.`
    });
  }
  return target;
}

/**
 * Contractor submits Geo-Tagged Repair Proof (after-repair photo/video).
 */
export async function submitContractorRepairProof(ticketId, payload, onProgress) {
  const reports = readLocal(STORAGE_KEYS.reports, SEED_REPORTS);
  const target = reports.find((r) => r.ticketId === ticketId);
  if (!target) throw new Error('Ticket not found.');

  let photoLabel = null;
  let photoUrl = null;
  let videoLabel = null;
  let videoUrl = null;
  if (payload.photo) {
    const res = await uploadMediaWithProgress({
      fileOrBlob: payload.photo.blob || null,
      path: `repairs/${ticketId}/${payload.photo.fileName}`,
      contentType: payload.photo.contentType || 'image/jpeg',
      onProgress: (p) => onProgress && onProgress(p, 'photo')
    });
    photoLabel = payload.photo.fileName;
    photoUrl =
      res?.url ||
      (payload.photo.dataUrl ? await ensureFirestoreSafeDataUrl(payload.photo.dataUrl) : null);
  }
  if (payload.video) {
    const res = await uploadMediaWithProgress({
      fileOrBlob: payload.video.file || null,
      path: `repairs/${ticketId}/${payload.video.fileName}`,
      contentType: payload.video.contentType || 'video/mp4',
      onProgress: (p) => onProgress && onProgress(p, 'video')
    });
    videoLabel = payload.video.fileName;
    videoUrl = res?.url || payload.video.dataUrl || null;
  }

  target.status = payload.nextStatus || 'Ready for Officer Verification';
  target.updatedAt = new Date().toISOString();
  target.afterPhotoUrl = photoUrl || null;
  if (videoUrl) target.videoUrl = target.videoUrl || videoUrl;
  target.repairProof = {
    note: payload.note,
    submittedAt: target.updatedAt,
    hasPhoto: Boolean(photoUrl || photoLabel),
    photoLabel,
    photoUrl,
    afterPhotoUrl: photoUrl,
    hasVideo: Boolean(videoUrl),
    videoLabel,
    videoUrl,
    contractorLat: payload.contractorLat,
    contractorLng: payload.contractorLng,
    distanceMeters: payload.distanceMeters,
    geoVerified: Boolean(payload.geoVerified),
    demoOverride: Boolean(payload.demoOverride)
  };

  await persistReportUpdate(target);
  await appendAdminLog({
    actorRole: `Contractor (${target.contractorId || 'Unassigned'})`,
    action: 'REPAIR_PROOF_SUBMITTED',
    ticketId,
    details: `${payload.geoVerified ? `GPS verified (${payload.distanceMeters}m)` : 'Desktop Demo Override enabled'} · Photo: ${photoLabel || 'none'} · Video: ${videoLabel || 'none'}.`
  });
  return target;
}

/**
 * Contractor Dispute / "Wrong Department / Utility Transfer" workflow.
 */
export async function submitContractorDispute(ticketId, { department, reason, proofLabel }) {
  const reports = readLocal(STORAGE_KEYS.reports, SEED_REPORTS);
  const target = reports.find((r) => r.ticketId === ticketId);
  if (!target) throw new Error('Ticket not found.');

  target.status = 'Disputed';
  target.updatedAt = new Date().toISOString();
  target.dispute = {
    department,
    reason,
    proofLabel: proofLabel || 'utility_dispute_photo.jpg',
    filedAt: target.updatedAt,
    status: 'Pending Municipal Triage'
  };

  await persistReportUpdate(target);
  await appendAdminLog({
    actorRole: `Contractor (${target.contractorId || 'Unassigned'})`,
    action: 'JURISDICTION_DISPUTE_FILED',
    ticketId,
    details: `Requested transfer to ${department}. Reason: ${reason}`
  });
  return target;
}

/**
 * Municipal Admin updates status / contractor / officer assignment.
 */
export async function adminUpdateTicket(ticketId, patch, actorName = 'Municipal Admin') {
  const reports = readLocal(STORAGE_KEYS.reports, SEED_REPORTS);
  const target = reports.find((r) => r.ticketId === ticketId);
  if (!target) throw new Error('Ticket not found.');

  if (patch.status === 'Resolved') {
    const hasAfterProof = Boolean(target.afterPhotoUrl || target.repairProof?.photoUrl || target.repairProof?.afterPhotoUrl || patch.afterPhotoUrl);
    if ((target.freeDlpRepair || target.isDlpReopen) && !hasAfterProof) {
      throw new Error('FREE DLP REPAIR Lock: Mandatory after-repair evidence photo (afterPhotoUrl) must be uploaded and verified before marking this ticket Resolved.');
    }
    if (!target.resolvedAt) target.resolvedAt = new Date().toISOString();
  }

  Object.assign(target, patch, { updatedAt: new Date().toISOString() });

  await persistReportUpdate(target);
  await appendAdminLog({
    actorRole: actorName,
    action: 'ADMIN_TICKET_UPDATED',
    ticketId,
    details: `Updated fields: ${Object.keys(patch).join(', ')} (Status: ${target.status}, Contractor: ${target.contractorId || '—'}).`
  });
  return target;
}

/**
 * Bulk CSV Manhole Asset Upload with Ward Auto-Routing.
 */
export async function importManholesBulk(rows, actorName = 'Municipal Admin') {
  const current = readLocal(STORAGE_KEYS.manholes, SEED_MANHOLES);
  const existingIds = new Set(current.map((m) => m.id));
  let added = 0;
  let updated = 0;

  for (const row of rows) {
    const lat = Number(row.lat);
    const lng = Number(row.lng);
    if (!row.id || Number.isNaN(lat) || Number.isNaN(lng)) continue;
    const wardInfo = row.ward ? { name: row.ward } : detectWardByCoords(lat, lng);
    const item = {
      id: String(row.id).trim(),
      ward: wardInfo.name,
      road: String(row.road || `${wardInfo.name} Road Segment`).trim(),
      lat,
      lng,
      type: String(row.type || 'Stormwater').trim(),
      coverMaterial: String(row.coverMaterial || 'Ductile Iron D400').trim(),
      tenderId: String(row.tenderId || '').trim(),
      contractorId: String(row.contractorId || '').trim(),
      dlpExpiryDate: String(row.dlpExpiryDate || '').trim()
    };

    if (existingIds.has(item.id)) {
      const idx = current.findIndex((m) => m.id === item.id);
      if (idx >= 0) current[idx] = item;
      updated++;
    } else {
      current.push(item);
      existingIds.add(item.id);
      added++;
    }
  }

  writeLocal(STORAGE_KEYS.manholes, current);
  if (isLiveFirebase()) {
    for (const item of current.slice(-added)) {
      try {
        await fb.setDoc(fb.doc(fb.db, 'manholes', item.id), item, { merge: true });
      } catch { /* fallback already saved */ }
    }
  }

  await appendAdminLog({
    actorRole: actorName,
    action: 'BULK_CSV_ASSET_IMPORT',
    ticketId: '-',
    details: `Imported ${added} new manhole assets, updated ${updated} existing assets.`
  });
  return { added, updated, total: current.length };
}

/* --------------------------------------------------------------------------
   Offline-First Draft Queue (IndexedDB with localStorage fallback)
   -------------------------------------------------------------------------- */
function openDraftDb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'draftId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveOfflineDraft(draft) {
  const entry = {
    draftId: `DRAFT-${Date.now()}`,
    savedAt: new Date().toISOString(),
    ...draft
  };
  try {
    const db = await openDraftDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const list = readLocal(STORAGE_KEYS.drafts, []);
    list.push({ ...entry, photo: null, video: null });
    writeLocal(STORAGE_KEYS.drafts, list);
  }
  window.dispatchEvent(new CustomEvent('mg:drafts-updated'));
  return entry;
}

export async function getOfflineDrafts() {
  try {
    const db = await openDraftDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return readLocal(STORAGE_KEYS.drafts, []);
  }
}

export async function deleteOfflineDraft(draftId) {
  try {
    const db = await openDraftDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(draftId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const list = readLocal(STORAGE_KEYS.drafts, []).filter((d) => d.draftId !== draftId);
    writeLocal(STORAGE_KEYS.drafts, list);
  }
  window.dispatchEvent(new CustomEvent('mg:drafts-updated'));
}

export async function syncAllOfflineDrafts() {
  const drafts = await getOfflineDrafts();
  let synced = 0;
  for (const d of drafts) {
    await submitCitizenReport(d);
    await deleteOfflineDraft(d.draftId);
    synced++;
  }
  return synced;
}

export function resetDemoData() {
  Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
  ensureSeeded();
}

/**
 * Duplicate "+1 Confirm" Community Upvote with Auto-Priority Escalation.
 */
export async function confirmUpvoteDuplicate(ticketId, note = 'Citizen confirmed hazard via +1 Confirm.') {
  const reports = readLocal(STORAGE_KEYS.reports, SEED_REPORTS);
  const target = reports.find((r) => r.ticketId === ticketId);
  if (!target) throw new Error('Ticket not found.');

  const prevHours = Number(target.slaTierHours || computeDynamicSlaHours(target.severity, target.upvotes || target.upvoteCount || 1));
  const nextVotes = Math.max(Number(target.upvotes || 0), Number(target.upvoteCount || 1)) + 1;
  const nextHours = computeDynamicSlaHours(target.severity, nextVotes);
  target.upvotes = nextVotes;
  target.upvoteCount = nextVotes;
  target.duplicateReports = Array.isArray(target.duplicateReports) ? target.duplicateReports : [];
  target.duplicateReports.push({ note, timestamp: new Date().toISOString() });

  let escalated = false;
  if (nextHours < prevHours) {
    target.slaTierHours = nextHours;
    target.slaDeadline = getSlaDeadlineIso(target.createdAt, target.severity, nextVotes);
    target.priority = nextHours <= 24 ? 'Critical — Escalated' : nextHours <= 48 ? 'High — Escalated' : target.priority;
    escalated = true;
  } else if (nextVotes >= 5) {
    target.priority = 'Critical — Escalated';
  }
  target.updatedAt = new Date().toISOString();

  await persistReportUpdate(target);
  await appendAdminLog({
    actorRole: escalated ? 'System (Dynamic SLA Engine)' : 'Citizen (+1 Confirm)',
    action: escalated ? 'SLA_DYNAMIC_ESCALATED' : 'UPVOTE_CONFIRMED',
    ticketId,
    details: escalated
      ? `Upvotes reached ${nextVotes} — SLA automatically shortened from ${getSlaTierLabel(prevHours)} to ${getSlaTierLabel(nextHours)}.`
      : `Community confirmations now ${nextVotes}. SLA tier: ${getSlaTierLabel(nextHours)}.`
  });
  return target;
}

/**
 * 7-Day Citizen "Not Fixed — Re-open Ticket" Challenge Loop.
 * Attaches fresh base64 photo, increments contractor DLP re-open count, logs audit entry.
 */
export async function reopenResolvedTicket(ticketId, { note, photo }) {
  const reports = readLocal(STORAGE_KEYS.reports, SEED_REPORTS);
  const target = reports.find((r) => r.ticketId === ticketId);
  if (!target) throw new Error('Ticket not found.');

  let reopenPhotoUrl = null;
  if (photo) {
    const res = await uploadMediaWithProgress({
      fileOrBlob: photo.blob || null,
      path: `reopens/${ticketId}/${photo.fileName}`,
      contentType: photo.contentType || 'image/jpeg'
    });
    reopenPhotoUrl = res?.url || (photo.dataUrl ? await ensureFirestoreSafeDataUrl(photo.dataUrl) : null);
  }

  target.status = 'Open';
  target.isDlpReopen = true;
  target.reopenCount = Number(target.reopenCount || 0) + 1;
  target.priority = 'Critical — Re-opened';
  target.resolvedAt = null;
  target.slaPaused = null;
  target.updatedAt = new Date().toISOString();
  target.reopenHistory = Array.isArray(target.reopenHistory) ? target.reopenHistory : [];
  target.reopenHistory.unshift({
    timestamp: target.updatedAt,
    note: String(note || 'Citizen reported hazard still persists.').trim(),
    photoUrl: reopenPhotoUrl
  });
  if (reopenPhotoUrl) {
    target.reopenPhotoUrl = reopenPhotoUrl;
  }

  await persistReportUpdate(target);
  await appendAdminLog({
    actorRole: 'Citizen (Re-open Challenge)',
    action: 'CITIZEN_REOPEN_CHALLENGE',
    ticketId,
    details: `Ticket challenged within 7-day window (DLP Re-open #${target.reopenCount}). Note: ${note || 'Not fixed.'}`
  });

  await dispatchCriticalAlert({
    eventType: 'CITIZEN_REOPEN_CHALLENGE',
    report: target,
    note: `Resolved ticket challenged by citizen (DLP re-open #${target.reopenCount}).`
  });
  return target;
}

/**
 * Supervised SLA Pause (Admin only) with Mandatory Reason Code.
 */
export async function pauseTicketSla(ticketId, { reason, details = '', actorName = 'Municipal Admin' }) {
  const validReason = String(reason || '').trim();
  if (!validReason) throw new Error('Mandatory SLA pause reason code is required.');

  const reports = readLocal(STORAGE_KEYS.reports, SEED_REPORTS);
  const target = reports.find((r) => r.ticketId === ticketId);
  if (!target) throw new Error('Ticket not found.');

  target.slaPaused = {
    reason: validReason,
    details: String(details || '').trim(),
    pausedBy: actorName,
    pausedAt: new Date().toISOString()
  };
  target.updatedAt = target.slaPaused.pausedAt;

  await persistReportUpdate(target);
  await appendAdminLog({
    actorRole: actorName,
    action: 'SLA_PAUSED',
    ticketId,
    details: `Reason: ${validReason}${details ? ` — ${details}` : ''}`
  });
  return target;
}

export async function resumeTicketSla(ticketId, actorName = 'Municipal Admin') {
  const reports = readLocal(STORAGE_KEYS.reports, SEED_REPORTS);
  const target = reports.find((r) => r.ticketId === ticketId);
  if (!target) throw new Error('Ticket not found.');

  const prevReason = target.slaPaused?.reason || 'Previous Hold';
  target.slaPaused = null;
  target.updatedAt = new Date().toISOString();

  await persistReportUpdate(target);
  await appendAdminLog({
    actorRole: actorName,
    action: 'SLA_RESUMED',
    ticketId,
    details: `SLA timer resumed (cleared hold: ${prevReason}).`
  });
  return target;
}
