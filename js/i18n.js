/**
 * ManholeGuard v2.0 — Multilingual Dictionary (English / Marathi / Hindi)
 * Lightweight, zero-dependency JSON dictionary for instant DOM switching.
 */

const LANG_KEY = 'mg_lang';

export const TRANSLATIONS = {
  en: {
    govStripText: 'All-India Civic Pilot Portal · Pune (PMC) Active Showcase · VIT Pune EDI Group ET-D_5',
    brandSub: 'Civic Manhole Safety, Contractor Accountability & Tender Transparency Portal',
    navReport: 'Report Hazard',
    navMap: 'Live Incident Map',
    navContractors: 'Scorecards',
    navContractorPortal: 'Contractor Portal',
    navAdmin: 'Municipal Admin',
    navIp: 'IP & Licensing',
    modeLive: 'Firebase Live Sync',
    modeDemo: 'Local Demo Mode',
    offlineBanner: 'You are currently offline. Reports saved now are queued safely on this device.',
    pendingSyncBanner: 'Pending local draft(s) ready to sync with the server.',
    retrySync: 'Retry Upload',
    heroEyebrow: 'Zero-Login Public Safety Service',
    heroTitle: 'Report an Open or Damaged Manhole',
    heroDesc: 'Submit GPS-verified hazard reports in under 60 seconds with no account required. Nearby reports within 20 meters are automatically clustered into a single master ticket to prevent duplication.',
    btnUseGps: 'Use My GPS Location',
    btnSubmitReport: 'Submit Safety Report',
    btnSaveOffline: 'Save Offline Draft',
    lblSeverity: 'Hazard Severity Classification',
    lblWard: 'Ward / Administrative Zone',
    lblLandmark: 'Nearest Landmark / Road Segment',
    lblDescription: 'Observed Hazard Details',
    lblPhoto: 'Evidence Photo (Auto-compressed)',
    lblVideo: 'Short Video Evidence (Optional, max 15 sec / 15 MB)',
    trackTitle: 'Track Ticket & Verify Repair',
    trackPlaceholder: 'Enter Ticket ID (e.g., MG-PUNE-2026-1005)',
    btnTrack: 'Lookup Ticket',
    sevMissing: 'Missing Cover',
    sevBroken: 'Broken Lid',
    sevOverflow: 'Overflow',
    sevSinking: 'Sinking Ring',
    stOpen: 'Open',
    stAssigned: 'Assigned',
    stUnderRepair: 'Under Repair',
    stRepaired: 'Repaired — Pending Verification',
    stReadyVerify: 'Ready for Officer Verification',
    stResolved: 'Resolved / Verified',
    stDisputed: 'Disputed / Utility Transfer',
    slaBreachedBadge: 'SLA BREACHED — ESCALATED TO WARD OFFICER',
    slaPausedBadge: 'SLA PAUSED',
    warrantyBadge: 'Re-opened Under Warranty',
    confirmPlusOne: '+1 Confirm',
    reopenBtn: 'Not Fixed — Re-open Ticket',
    downloadBriefBtn: 'Download Official Brief (PDF/Print)',
    videoDisabledNote: 'Video uploads disabled in Spark-plan pilot mode.',
    contractorPortalTitle: 'Ward-Scoped Contractor Portal',
    contractorPortalDesc: 'Log in with your ward-assigned contractor ID to view and act ONLY on tickets within your assigned area, upload geotagged After-Repair proof, and monitor DLP warranty re-opens.',
    mapTitle: 'Public Incident & Manhole Asset Registry Map',
    mapDesc: 'Interactive OpenStreetMap view displaying live citizen hazard reports, SLA breach escalations, and manhole assets linked to municipal tenders and Defect Liability Periods (DLP).',
    contractorsTitle: 'Contractor Leaderboard & Scorecard Directory',
    contractorsDesc: 'Two-sided transparency directory ranking empaneled contractors by on-time SLA resolution, citizen post-repair ratings, DLP repeat failures, and evidence quality.',
    adminTitle: 'Municipal Admin & SLA Operations Dashboard',
    adminDesc: 'Role-gated workspace for ward officers to verify reports, assign contractors, track SLA countdowns, import manhole assets, evaluate tender readiness, and review immutable audit logs.',
    ipTitle: 'Intellectual Property, Licensing & B2G Procurement',
    ipDesc: 'Formal copyright notice, provisional patent readiness roadmap, B2G/B2B SaaS licensing tiers, DPDP Act 2023 compliance posture, and research backing.',
    footerNotice: 'ManholeGuard™ v2.0 — Academic Pilot & B2G-Ready Reference Architecture. VIT Pune ENTC-D Group ET-D_5 (Guide: Prof. Ashish Fulchand Deokar).'
  },
  mr: {
    govStripText: 'अखिल भारतीय नागरी पायलट पोर्टल · पुणे (PMC) सक्रिय प्रात्यक्षिक · VIT पुणे EDI गट ET-D_5',
    brandSub: 'मॅनहोल सुरक्षा तक्रार, कंत्राटदार उत्तरदायित्व व निविदा पारदर्शकता पोर्टल',
    navReport: 'धोका नोंदवा',
    navMap: 'लाइव्ह नकाशा',
    navContractors: 'कंत्राटदार गुणपत्रिका',
    navContractorPortal: 'कंत्राटदार पोर्टल',
    navAdmin: 'महानगरपालिका प्रशासन',
    navIp: 'IP व परवाना',
    modeLive: 'फायरबेस लाइव्ह सिंक',
    modeDemo: 'स्थानिक डेमो मोड',
    offlineBanner: 'तुम्ही सध्या ऑफलाइन आहात. आत्ता नोंदवलेल्या तक्रारी या डिव्हाइसवर सुरक्षित सेव्ह केल्या जातील.',
    pendingSyncBanner: 'मसुदा तक्रारी सर्व्हरवर पाठवण्यासाठी तयार आहेत.',
    retrySync: 'पुन्हा अपलोड करा',
    heroEyebrow: 'लॉगिनशिवाय सार्वजनिक सुरक्षा सेवा',
    heroTitle: 'उघड्या किंवा खराब मॅनहोलची तक्रार नोंदवा',
    heroDesc: 'कोणत्याही खात्याशिवाय ६० सेकंदात GPS लोकेशनसह तक्रार नोंदवा. २० मीटरमधील जवळच्या तक्रारी आपोआप एका मुख्य तिकिटात एकत्र केल्या जातात.',
    btnUseGps: 'माझे GPS लोकेशन घ्या',
    btnSubmitReport: 'सुरक्षा तक्रार पाठवा',
    btnSaveOffline: 'ऑफलाइन मसुदा सेव्ह करा',
    lblSeverity: 'धोक्याचा प्रकार / तीव्रता',
    lblWard: 'प्रभाग / क्षेत्रीय कार्यालय',
    lblLandmark: 'जवळची खूण / रस्त्याचे नाव',
    lblDescription: 'धोक्याचा तपशील',
    lblPhoto: 'पुराव्याचा फोटो (स्वयंचलित कॉम्प्रेशन)',
    lblVideo: 'लहान व्हिडिओ (ऐच्छिक, कमाल १५ सेकंद / १५ MB)',
    trackTitle: 'तिकीट तपासा व दुरुस्तीची पडताळणी करा',
    trackPlaceholder: 'तिकीट क्रमांक टाका (उदा. MG-PUNE-2026-1005)',
    btnTrack: 'तिकीट शोधा',
    sevMissing: 'झाकण गायब',
    sevBroken: 'तुटलेले झाकण',
    sevOverflow: 'ओव्हरफ्लो',
    sevSinking: 'खचलेली रिंग',
    stOpen: 'खुली',
    stAssigned: 'नियुक्त',
    stUnderRepair: 'दुरुस्ती सुरू',
    stRepaired: 'दुरुस्त — पडताळणी प्रलंबित',
    stReadyVerify: 'अधिकारी पडताळणीसाठी सज्ज',
    stResolved: 'निराकरण / प्रमाणित',
    stDisputed: 'विभाग हस्तांतरण / विवादित',
    slaBreachedBadge: 'SLA उल्लंघन — प्रभाग अधिकाऱ्यांकडे वर्ग',
    slaPausedBadge: 'SLA स्थगित',
    warrantyBadge: 'वॉरंटीमध्ये पुन्हा उघडले',
    confirmPlusOne: '+१ पुष्टी करा',
    reopenBtn: 'दुरुस्त झाले नाही — पुन्हा उघडा',
    downloadBriefBtn: 'अधिकृत अहवाल डाउनलोड (PDF/प्रिंट)',
    videoDisabledNote: 'स्पार्क-प्लॅन पायलट मोडमध्ये व्हिडिओ अपलोड बंद आहेत.',
    contractorPortalTitle: 'प्रभाग-स्तरीय कंत्राटदार पोर्टल',
    contractorPortalDesc: 'फक्त तुमच्या नियुक्त प्रभागातील तक्रारी पाहण्यासाठी, दुरुस्तीनंतरचा फोटो अपलोड करण्यासाठी आणि DLP वॉरंटी तपासण्यासाठी लॉगिन करा.',
    mapTitle: 'सार्वजनिक घटना व मॅनहोल मालमत्ता नोंदणी नकाशा',
    mapDesc: 'ओपनस्ट्रीटमॅपवर थेट नागरिक तक्रारी, SLA उल्लंघन इशारे आणि निविदा/DLP शी जोडलेले मॅनहोल मालमत्ता तपशील.',
    contractorsTitle: 'कंत्राटदार गुणपत्रिका व पारदर्शकता निर्देशिका',
    contractorsDesc: 'वेळेवर SLA पूर्तता, नागरिक रेटिंग, वॉरंटीमधील पुनरावृत्ती दोष आणि पुराव्याच्या गुणवत्तेनुसार कंत्राटदारांची रँकिंग.',
    adminTitle: 'महानगरपालिका प्रशासन व SLA डॅशबोर्ड',
    adminDesc: 'प्रभाग अधिकाऱ्यांसाठी तक्रार पडताळणी, कंत्राटदार नियुक्ती, SLA काउंटडाउन, CSV आयात आणि ऑडिट लॉग डॅशबोर्ड.',
    ipTitle: 'बौद्धिक संपदा (IP), परवाना व B2G खरेदी',
    ipDesc: 'कॉपीराइट सूचना, तात्पुरते पेटंट रोडमॅप, B2G/B2B परवाना योजना, DPDP कायदा २०२३ अनुपालन आणि संशोधन संदर्भ.',
    footerNotice: 'ManholeGuard™ v2.0 — शैक्षणिक पायलट व B2G-सज्ज आर्किटेक्चर. VIT पुणे ENTC-D गट ET-D_5.'
  },
  hi: {
    govStripText: 'अखिल भारतीय नागरिक पायलट पोर्टल · पुणे (PMC) सक्रिय प्रदर्शन · VIT पुणे EDI समूह ET-D_5',
    brandSub: 'मैनहोल सुरक्षा रिपोर्टिंग, ठेकेदार जवाबदेही और निविदा पारदर्शिता पोर्टल',
    navReport: 'खतरा दर्ज करें',
    navMap: 'लाइव नक्शा',
    navContractors: 'ठेकेदार स्कोरकार्ड',
    navContractorPortal: 'ठेकेदार पोर्टल',
    navAdmin: 'नगर निगम प्रशासन',
    navIp: 'IP व लाइसेंस',
    modeLive: 'फायरबेस लाइव सिंक',
    modeDemo: 'लोकल डेमो मोड',
    offlineBanner: 'आप अभी ऑफ़लाइन हैं। अभी दर्ज रिपोर्ट इस डिवाइस पर सुरक्षित सहेजी जाएंगी।',
    pendingSyncBanner: 'ड्राफ्ट रिपोर्ट सर्वर पर सिंक के लिए तैयार हैं।',
    retrySync: 'पुनः अपलोड करें',
    heroEyebrow: 'बिना लॉगिन सार्वजनिक सुरक्षा सेवा',
    heroTitle: 'खुले या क्षतिग्रस्त मैनहोल की शिकायत दर्ज करें',
    heroDesc: 'बिना किसी खाते के 60 सेकंड में GPS लोकेशन के साथ रिपोर्ट भेजें। 20 मीटर के भीतर की रिपोर्ट स्वतः एक मास्टर टिकट में जोड़ी जाती हैं।',
    btnUseGps: 'मेरा GPS लोकेशन लें',
    btnSubmitReport: 'सुरक्षा रिपोर्ट जमा करें',
    btnSaveOffline: 'ऑफ़लाइन ड्राफ्ट सहेजें',
    lblSeverity: 'खतरे की श्रेणी / गंभीरता',
    lblWard: 'वार्ड / प्रशासनिक क्षेत्र',
    lblLandmark: 'निकटतम लैंडमार्क / सड़क खंड',
    lblDescription: 'देखे गए खतरे का विवरण',
    lblPhoto: 'साक्ष्य फ़ोटो (ऑटो-कंप्रेस्ड)',
    lblVideo: 'छोटा वीडियो (वैकल्पिक, अधिकतम 15 सेकंड / 15 MB)',
    trackTitle: 'टिकट ट्रैक करें व मरम्मत सत्यापित करें',
    trackPlaceholder: 'टिकट आईडी दर्ज करें (जैसे MG-PUNE-2026-1005)',
    btnTrack: 'टिकट खोजें',
    sevMissing: 'ढक्कन गायब',
    sevBroken: 'टूटा ढक्कन',
    sevOverflow: 'ओवरफ़्लो',
    sevSinking: 'धंसी हुई रिंग',
    stOpen: 'खुला',
    stAssigned: 'आवंटित',
    stUnderRepair: 'मरम्मत जारी',
    stRepaired: 'मरम्मत पूर्ण — सत्यापन लंबित',
    stReadyVerify: 'अधिकारी सत्यापन के लिए तैयार',
    stResolved: 'सत्यापित / पूर्ण',
    stDisputed: 'विभाग स्थानांतरण / विवादित',
    slaBreachedBadge: 'SLA उल्लंघन — वार्ड अधिकारी को अग्रेषित',
    slaPausedBadge: 'SLA रोका गया',
    warrantyBadge: 'वारंटी के तहत पुनः खुला',
    confirmPlusOne: '+1 पुष्टि करें',
    reopenBtn: 'ठीक नहीं हुआ — टिकट पुनः खोलें',
    downloadBriefBtn: 'आधिकारिक संक्षिप्त (PDF/प्रिंट)',
    videoDisabledNote: 'स्पार्क-प्लान पायलट मोड में वीडियो अपलोड बंद हैं।',
    contractorPortalTitle: 'वार्ड-स्तरीय ठेकेदार पोर्टल',
    contractorPortalDesc: 'केवल अपने आवंटित वार्ड के टिकट देखने, जियोटैग मरम्मत के बाद की फ़ोटो अपलोड करने और DLP वारंटी स्थिति देखने के लिए लॉगिन करें।',
    mapTitle: 'सार्वजनिक घटना व मैनहोल संपत्ति पंजीकरण नक्शा',
    mapDesc: 'ओपनस्ट्रीटमैप पर लाइव नागरिक रिपोर्ट, SLA उल्लंघन अलर्ट और निविदा व DLP से जुड़े मैनहोल डेटा।',
    contractorsTitle: 'ठेकेदार लीडरबोर्ड एवं स्कोरकार्ड निर्देशिका',
    contractorsDesc: 'समय पर SLA समाधान, नागरिक पोस्ट-रिपेयर रेटिंग, वारंटी विफलता दर और साक्ष्य गुणवत्ता के आधार पर रैंकिंग।',
    adminTitle: 'नगर निगम प्रशासन एवं SLA डैशबोर्ड',
    adminDesc: 'वार्ड अधिकारियों के लिए रिपोर्ट सत्यापन, ठेकेदार आवंटन, SLA टाइमर, निविदा पात्रता मूल्यांकन और ऑडिट लॉग।',
    ipTitle: 'बौद्धिक संपदा (IP), लाइसेंसिंग एवं B2G खरीद',
    ipDesc: 'कॉपीराइट सूचना, अनंतिम पेटेंट रोडमैप, B2G/B2B लाइसेंस स्तर, DPDP अधिनियम 2023 अनुपालन एवं शोध संदर्भ।',
    footerNotice: 'ManholeGuard™ v2.0 — शैक्षणिक पायलट एवं B2G-तैयार आर्किटेक्चर। VIT पुणे ENTC-D समूह ET-D_5।'
  }
};

export function getLang() {
  const saved = localStorage.getItem(LANG_KEY);
  return saved && TRANSLATIONS[saved] ? saved : 'en';
}

export function setLang(lang) {
  if (!TRANSLATIONS[lang]) return;
  localStorage.setItem(LANG_KEY, lang);
  applyTranslations(lang);
  window.dispatchEvent(new CustomEvent('mg:lang-changed', { detail: { lang } }));
}

export function t(key, lang = getLang()) {
  return (TRANSLATIONS[lang] && TRANSLATIONS[lang][key]) || TRANSLATIONS.en[key] || key;
}

export function translateStatus(status, lang = getLang()) {
  const map = {
    'Open': 'stOpen',
    'Assigned': 'stAssigned',
    'Under Repair': 'stUnderRepair',
    'Repaired': 'stRepaired',
    'Ready for Officer Verification': 'stReadyVerify',
    'Resolved': 'stResolved',
    'Disputed': 'stDisputed'
  };
  return map[status] ? t(map[status], lang) : status;
}

export function translateSeverity(sev, lang = getLang()) {
  const map = {
    'Missing Cover': 'sevMissing',
    'Broken Lid': 'sevBroken',
    'Overflow': 'sevOverflow',
    'Sinking Ring': 'sevSinking'
  };
  return map[sev] ? t(map[sev], lang) : sev;
}

export function applyTranslations(lang = getLang()) {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    const val = t(key, lang);
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      el.setAttribute('placeholder', val);
    } else {
      el.textContent = val;
    }
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder'), lang));
  });
  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.lang === lang);
    btn.setAttribute('aria-pressed', String(btn.dataset.lang === lang));
  });
}
