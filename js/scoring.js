/**
 * ManholeGuard v2.0 — Two-Sided Contractor Accountability & SLA Scoring Engine
 *
 * Calculates objective Contractor Composite Trust Score (1.0 – 5.0 Stars) from:
 *  - On-Time SLA Resolution Rate (%)        [Weight: 30%]
 *  - Citizen Post-Repair Rating (1–5 stars) [Weight: 30%]
 *  - DLP Repeat Failure Penalty (%)         [Weight: 25% — heavy penalty for warranty breaks]
 *  - Evidence Quality Score (%)             [Weight: 15% — before/after photo/video proof]
 */

export const SLA_HOURS_BY_SEVERITY = {
  'Missing Cover': 24,
  'Broken Lid': 48,
  'Overflow': 48,
  'Sinking Ring': 72,
  'Minor Leveling': 168
};

/**
 * Dynamic SLA Engine: combines Hazard Severity + Citizen "+1 Confirm" Upvotes.
 *  - 24h  : Critical / Open Manhole ("Missing Cover") OR >= 5 upvotes
 *  - 48h  : High / Broken or Displaced Cover / Overflow OR 3–4 upvotes
 *  - 72h  : Medium / Sinking Ring / Cracked Slab OR 1–2 upvotes
 *  - 168h : Low / Minor Leveling / 0 upvotes
 */
export function computeDynamicSlaHours(severity, upvotes = 1) {
  const votes = Math.max(0, Number(upvotes || 0));
  const sev = String(severity || '');

  // Base hours from severity
  let sevHours = 168;
  if (sev === 'Missing Cover') sevHours = 24;
  else if (sev === 'Broken Lid' || sev === 'Overflow') sevHours = 48;
  else if (sev === 'Sinking Ring') sevHours = 72;

  // Vote-driven escalation tier
  let voteHours = 168;
  if (votes >= 5) voteHours = 24;
  else if (votes >= 3) voteHours = 48;
  else if (votes >= 1) voteHours = 72;

  return Math.min(sevHours, voteHours);
}

export function getSlaTierLabel(hours) {
  if (hours <= 24) return '24h Critical';
  if (hours <= 48) return '48h High';
  if (hours <= 72) return '72h Medium';
  return '1 Week (168h) Low';
}

export function getSlaHours(severity, upvotes = 1) {
  return computeDynamicSlaHours(severity, upvotes);
}

export function getSlaDeadlineIso(createdAtIso, severity, upvotes = 1) {
  const created = new Date(createdAtIso).getTime();
  const hours = getSlaHours(severity, upvotes);
  return new Date(created + hours * 3600 * 1000).toISOString();
}

export const SLA_PAUSE_REASONS = [
  'Utility NOC Pending',
  'Active Flooding',
  'Traffic Police Clearance',
  'Other — Specify'
];

export const REOPEN_WINDOW_DAYS = 7;

export function isWithinReopenWindow(report, now = new Date()) {
  if (report.status !== 'Resolved') return false;
  const closedTs = new Date(report.resolvedAt || report.updatedAt || report.createdAt).getTime();
  if (Number.isNaN(closedTs)) return false;
  return (now.getTime() - closedTs) <= REOPEN_WINDOW_DAYS * 86400 * 1000;
}

/**
 * Compute live SLA state for a report (respecting Supervised SLA Pause).
 */
export function evaluateSla(report, now = new Date()) {
  const deadline = new Date(report.slaDeadline || getSlaDeadlineIso(report.createdAt, report.severity));
  const resolvedLike = report.status === 'Resolved' || report.status === 'Disputed';

  if (report.slaPaused && !resolvedLike) {
    return {
      isBreached: false,
      isPaused: true,
      pauseReason: report.slaPaused.reason || 'Paused by Officer',
      label: `SLA PAUSED (${report.slaPaused.reason || 'Officer Hold'})`,
      remainingMs: deadline.getTime() - now.getTime(),
      breachHours: 0,
      cssClass: 'sla-paused',
      deadlineIso: deadline.toISOString()
    };
  }

  if (resolvedLike) {
    const closedAt = report.resolvedAt ? new Date(report.resolvedAt) : now;
    const onTime = closedAt.getTime() <= deadline.getTime();
    const breachHours = onTime ? 0 : Math.round(((closedAt.getTime() - deadline.getTime()) / 3600000) * 10) / 10;
    return {
      isBreached: !onTime,
      isPaused: false,
      label: onTime ? 'Closed On-Time' : `Closed Late (+${breachHours}h)`,
      remainingMs: deadline.getTime() - closedAt.getTime(),
      breachHours,
      cssClass: onTime ? 'sla-ok' : 'sla-breach',
      deadlineIso: deadline.toISOString()
    };
  }

  const remainingMs = deadline.getTime() - now.getTime();
  if (remainingMs <= 0) {
    const overdueHrs = Math.abs(remainingMs) / 3600000;
    return {
      isBreached: true,
      isPaused: false,
      label: `BREACHED (+${formatDurationHours(overdueHrs)})`,
      remainingMs,
      breachHours: Math.round(overdueHrs * 10) / 10,
      cssClass: 'sla-breach',
      deadlineIso: deadline.toISOString()
    };
  }

  const remHrs = remainingMs / 3600000;
  return {
    isBreached: false,
    isPaused: false,
    label: `${formatDurationHours(remHrs)} left`,
    remainingMs,
    breachHours: 0,
    cssClass: remHrs <= 6 ? 'sla-warn' : 'sla-ok',
    deadlineIso: deadline.toISOString()
  };
}

function formatDurationHours(hours) {
  if (hours >= 24) {
    const d = Math.floor(hours / 24);
    const h = Math.round(hours % 24);
    return `${d}d ${h}h`;
  }
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return `${h}h ${m}m`;
}

/**
 * Compute live Composite Trust Score (1.0 - 5.0) combining baseline historical
 * metrics with live report outcomes so every citizen verification or DLP breach
 * updates the leaderboard dynamically!
 */
export function computeContractorScorecard(contractor, reports = []) {
  const assigned = reports.filter((r) => r.contractorId === contractor.id);

  // Baseline historical counts (from prior completed tender cycles)
  const baseTotal = contractor.historicalTotalTickets || 0;
  const baseOnTime = contractor.historicalOnTimeTickets || 0;
  const baseRatingSum = contractor.historicalRatingSum || 0;
  const baseRatingCount = contractor.historicalRatingCount || 0;
  const baseDlpReopens = contractor.historicalDlpFailures || 0;
  const baseEvidencePts = contractor.historicalEvidenceScore || 80;

  let liveCompleted = 0;
  let liveOnTime = 0;
  let liveRatingSum = 0;
  let liveRatingCount = 0;
  let liveDlpFailures = 0;
  let liveEvidenceCount = 0;
  let liveProofTotal = 0;
  let activeBreaches = 0;

  for (const r of assigned) {
    const sla = evaluateSla(r);
    if (r.status === 'Resolved' || r.status === 'Repaired' || r.status === 'Ready for Officer Verification') {
      liveCompleted++;
      if (!sla.isBreached) liveOnTime++;
    } else if (r.status !== 'Disputed' && !sla.isPaused && sla.isBreached) {
      activeBreaches++;
    }

    if (r.citizenVerification && typeof r.citizenVerification.rating === 'number') {
      liveRatingSum += r.citizenVerification.rating;
      liveRatingCount++;
    }

    if (r.isDlpReopen) {
      liveDlpFailures += Math.max(1, Number(r.reopenCount || 1));
    }

    if (r.repairProof) {
      liveProofTotal++;
      let pts = 60;
      if (r.repairProof.hasPhoto) pts += 20;
      if (r.repairProof.hasVideo) pts += 12;
      if (r.repairProof.geoVerified) pts += 8;
      liveEvidenceCount += Math.min(100, pts);
    }
  }

  const totalClosed = baseTotal + liveCompleted;
  const onTimeRate = totalClosed > 0
    ? Math.round(((baseOnTime + liveOnTime) / totalClosed) * 100)
    : 85;

  const citizenRating = (baseRatingCount + liveRatingCount) > 0
    ? (baseRatingSum + liveRatingSum) / (baseRatingCount + liveRatingCount)
    : 3.5;

  const dlpTotalDenom = Math.max(1, baseTotal + assigned.length);
  const dlpFailures = baseDlpReopens + liveDlpFailures;
  const repeatFailureRate = Math.min(100, Math.round((dlpFailures / dlpTotalDenom) * 100));

  const evidenceQuality = liveProofTotal > 0
    ? Math.round((baseEvidencePts * 0.65) + ((liveEvidenceCount / liveProofTotal) * 0.35))
    : Math.round(baseEvidencePts);

  // Convert each pillar to a 1.0–5.0 sub-score
  const slaSub = 1 + (Math.min(100, Math.max(0, onTimeRate)) / 100) * 4;
  const citizenSub = Math.min(5, Math.max(1, citizenRating));
  // Heavy penalty for repeat failure inside DLP (each 5% drops ~0.7 pts)
  const dlpSub = Math.max(1, 5 - repeatFailureRate * 0.14);
  const evidenceSub = 1 + (Math.min(100, Math.max(0, evidenceQuality)) / 100) * 4;

  const rawComposite =
    slaSub * 0.30 +
    citizenSub * 0.30 +
    dlpSub * 0.25 +
    evidenceSub * 0.15;

  // Extra penalty for live unaddressed SLA breaches
  const composite = Math.max(1.0, Math.min(5.0, rawComposite - activeBreaches * 0.2));
  const score = Math.round(composite * 10) / 10;

  // Badge & Tender Eligibility logic
  const badges = [];
  let eligibility = 'Eligible — Standard';
  let eligibilityTier = 'standard';

  if (score >= 4.2 && repeatFailureRate <= 5 && activeBreaches === 0) {
    badges.push({ label: 'Top Performer — Tender Preferred', css: 'badge-top' });
    eligibility = 'Preferred Bidder (Fast-Track)';
    eligibilityTier = 'preferred';
  }
  if (repeatFailureRate >= 12 || dlpFailures >= 3) {
    badges.push({ label: 'DLP Breach Flag', css: 'badge-warranty' });
    eligibility = 'Restricted — DLP Rectification Required';
    eligibilityTier = 'restricted';
  }
  if (score < 3.0 || onTimeRate < 65 || activeBreaches >= 2) {
    badges.push({ label: 'Probation / High Failure', css: 'badge-probation' });
    eligibility = 'Hold / Probation Review';
    eligibilityTier = 'probation';
  }

  return {
    ...contractor,
    metrics: {
      score,
      onTimeRate,
      citizenRating: Math.round(citizenRating * 10) / 10,
      ratingCount: baseRatingCount + liveRatingCount,
      repeatFailureRate,
      dlpFailures,
      evidenceQuality,
      totalClosed,
      activeAssigned: assigned.filter((r) => ['Open', 'Assigned', 'Under Repair'].includes(r.status)).length,
      activeBreaches,
      disputedCount: assigned.filter((r) => r.status === 'Disputed').length
    },
    badges,
    eligibility,
    eligibilityTier
  };
}

/**
 * Rank all contractors objectively for Automated Tender Eligibility Guidance.
 */
export function rankContractorsForTender(contractors, reports) {
  return contractors
    .map((c) => computeContractorScorecard(c, reports))
    .sort((a, b) => {
      if (b.metrics.score !== a.metrics.score) return b.metrics.score - a.metrics.score;
      return a.metrics.repeatFailureRate - b.metrics.repeatFailureRate;
    });
}

export function renderStarsText(score) {
  const full = Math.round(Math.max(0, Math.min(5, score)));
  return '★'.repeat(full) + '☆'.repeat(5 - full);
}

export function formatINR(amount) {
  const n = Number(amount || 0);
  if (n >= 10000000) return `₹${(n / 10000000).toFixed(2)} Cr`;
  if (n >= 100000) return `₹${(n / 100000).toFixed(2)} L`;
  return `₹${n.toLocaleString('en-IN')}`;
}
