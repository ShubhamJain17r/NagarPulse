import type { CityCode, CivicCategory, IncidentStatus, SeverityLevel } from '@/engine/types';

export type CitizenLang = 'hi' | 'en';

export interface CategoryCopy {
  id: CivicCategory;
  title: string;
  hint: string;
  defaultTitle: string;
}

export interface CitizenDictionary {
  langCode: CitizenLang;
  toggleLabel: string;
  appTitle: string;
  appTagline: string;
  operatorPortal: string;
  demoNotice: string;
  onlineStatus: string;
  offlineStatus: string;
  offlineBannerText: string;
  stepsNavLabel: string;
  step1Short: string;
  step2Short: string;
  step3Short: string;
  step1Heading: string;
  step1Subheading: string;
  step2Heading: string;
  step2Subheading: string;
  step3Heading: string;
  step3Subheading: string;
  nextStep: string;
  prevStep: string;
  submitReport: string;
  submittingReport: string;
  cityLabel: string;
  areaTypeLabel: string;
  urbanLabel: string;
  ruralLabel: string;
  wardLabel: string;
  districtLabel: string;
  blockLabel: string;
  gramPanchayatLabel: string;
  villageLabel: string;
  landmarkLabel: string;
  gpsButton: string;
  gpsLocating: string;
  gpsSuccess: string;
  gpsError: string;
  gpsUnsupported: string;
  pinPickerHeading: string;
  pinPickerHelp: string;
  selectedPinLabel: string;
  privacyToggleTitle: string;
  privacyToggleHelp: string;
  titleFieldLabel: string;
  titleFieldPlaceholder: string;
  descriptionFieldLabel: string;
  descriptionFieldPlaceholder: string;
  voiceStart: string;
  voiceStop: string;
  voiceListening: string;
  voiceUnsupported: string;
  voiceRerecord: string;
  clearDescription: string;
  photoLabel: string;
  photoHint: string;
  photoChooseButton: string;
  photoTooLarge: string;
  photoInvalidType: string;
  photoRemove: string;
  reporterNameLabel: string;
  reporterNamePlaceholder: string;
  reporterPhoneLabel: string;
  reporterPhonePlaceholder: string;
  validationTitleRequired: string;
  validationDescRequired: string;
  validationAddressRequired: string;
  successHeading: string;
  successSubheading: string;
  referenceCodeLabel: string;
  copyRefCode: string;
  copiedRefCode: string;
  savedOfflineHeading: string;
  savedOfflineSubheading: string;
  triageAutoNotice: string;
  triageFallbackNotice: string;
  duplicateNotice: string;
  reportAnother: string;
  draftsHeading: string;
  draftsEmpty: string;
  draftRetry: string;
  draftEdit: string;
  draftRemove: string;
  draftStatusPending: string;
  draftStatusRetrying: string;
  draftStatusNeedsEdit: string;
  lookupHeading: string;
  lookupSubheading: string;
  lookupPlaceholder: string;
  lookupButton: string;
  lookupSearching: string;
  lookupInvalidFormat: string;
  lookupNotFound: string;
  lookupPrivateNotice: string;
  lookupDemoBadge: string;
  lookupResolutionLabel: string;
  lookupUpdatedLabel: string;
  categories: CategoryCopy[];
  cities: Record<CityCode, string>;
  statuses: Record<IncidentStatus, string>;
  severities: Record<SeverityLevel, string>;
}

const HI_DICT: CitizenDictionary = {
  langCode: 'hi',
  toggleLabel: 'English',
  appTitle: 'नगरपल्स यूपी',
  appTagline: 'सड़क, पानी, कचरा और बिजली की समस्या सीधे नगर निगम या पंचायत तक पहुँचाएँ',
  operatorPortal: 'कंट्रोल रूम लॉगिन',
  demoNotice: 'सिम्युलेटेड / डेमो डेटा — यह नागरिक सेवा का प्रदर्शन संस्करण है',
  onlineStatus: 'ऑनलाइन',
  offlineStatus: 'ऑफ़लाइन मोड',
  offlineBannerText:
    'अभी इंटरनेट बंद है। आप शिकायत लिख सकते हैं — यह फ़ोन में सुरक्षित रहेगी और इंटरनेट आते ही अपने आप भेज दी जाएगी।',
  stepsNavLabel: 'शिकायत दर्ज करने के चरण',
  step1Short: '1. समस्या चुनें',
  step2Short: '2. जगह बताएं',
  step3Short: '3. जानकारी दें',
  step1Heading: 'समस्या चुनें',
  step1Subheading: 'नीचे दी गई श्रेणियों में से अपनी समस्या चुनें',
  step2Heading: 'जगह बताएं',
  step2Subheading: 'शहर, वार्ड या गाँव चुनें और नक्शे पर जगह पक्की करें',
  step3Heading: 'जानकारी दें',
  step3Subheading: 'समस्या का विवरण लिखें या बोलें, और चाहें तो फ़ोटो जोड़ें',
  nextStep: 'आगे बढ़ें',
  prevStep: 'पीछे जाएँ',
  submitReport: 'शिकायत भेजें',
  submittingReport: 'भेजा जा रहा है...',
  cityLabel: 'शहर / जिला चुनें',
  areaTypeLabel: 'क्षेत्र का प्रकार',
  urbanLabel: 'शहरी वार्ड (नगर निगम)',
  ruralLabel: 'ग्रामीण क्षेत्र (ब्लॉक / पंचायत)',
  wardLabel: 'वार्ड चुनें',
  districtLabel: 'जिला',
  blockLabel: 'ब्लॉक / विकासखंड',
  gramPanchayatLabel: 'ग्राम पंचायत',
  villageLabel: 'गाँव',
  landmarkLabel: 'नज़दीकी पहचान / मुख्य स्थान',
  gpsButton: 'मेरी मौजूदा लोकेशन लें',
  gpsLocating: 'लोकेशन खोजी जा रही है...',
  gpsSuccess: 'आपकी मौजूदा लोकेशन जुड़ गई है',
  gpsError: 'लोकेशन नहीं मिल सकी — कृपया नीचे से जगह चुनें',
  gpsUnsupported: 'इस ब्राउज़र में लोकेशन सेवा उपलब्ध नहीं है',
  pinPickerHeading: 'वार्ड / गाँव पिन चुनें (क्लिक करें)',
  pinPickerHelp: 'नज़दीकी पिन पर टैप या क्लिक करके सटीक जगह चुनें',
  selectedPinLabel: 'चुनी गई जगह',
  privacyToggleTitle: 'मेरी शिकायत गोपनीय रखें',
  privacyToggleHelp:
    'चालू करने पर सार्वजनिक खोज में आपका पता या विवरण नहीं दिखेगा, केवल स्थिति दिखाई देगी।',
  titleFieldLabel: 'समस्या का संक्षिप्त शीर्षक',
  titleFieldPlaceholder: 'जैसे: मुख्य मार्ग पर बड़ा गड्ढा',
  descriptionFieldLabel: 'पूरी जानकारी लिखें',
  descriptionFieldPlaceholder: 'कब से समस्या है, कितनी गंभीर है और कहाँ है — सरल शब्दों में लिखें...',
  voiceStart: 'बोलकर लिखें',
  voiceStop: 'सुनना बंद करें',
  voiceListening: 'सुन रहे हैं... साफ़ बोलें',
  voiceUnsupported: 'इस डिवाइस पर आवाज़ से लिखने की सुविधा उपलब्ध नहीं है',
  voiceRerecord: 'दोबारा बोलें',
  clearDescription: 'मिटाएँ',
  photoLabel: 'फ़ोटो जोड़ें (वैकल्पिक, अधिकतम 2 MB)',
  photoHint: 'केवल JPG, PNG या WebP फ़ोटो स्वीकार हैं',
  photoChooseButton: 'फ़ोटो चुनें या यहाँ टैप करें',
  photoTooLarge: 'फ़ोटो 2 MB से बड़ी है। कृपया छोटी फ़ोटो चुनें।',
  photoInvalidType: 'केवल JPG, PNG या WebP फ़ोटो ही अपलोड करें।',
  photoRemove: 'फ़ोटो हटाएँ',
  reporterNameLabel: 'आपका नाम (वैकल्पिक)',
  reporterNamePlaceholder: 'जैसे: अमित वर्मा',
  reporterPhoneLabel: 'मोबाइल नंबर (वैकल्पिक)',
  reporterPhonePlaceholder: '10 अंकों का नंबर',
  validationTitleRequired: 'कृपया समस्या का छोटा शीर्षक लिखें (कम से कम 3 अक्षर)।',
  validationDescRequired: 'कृपया समस्या का विवरण लिखें (कम से कम 5 अक्षर)।',
  validationAddressRequired: 'कृपया जगह / पहचान चुनें या लिखें।',
  successHeading: 'आपकी शिकायत दर्ज हो गई है!',
  successSubheading: 'स्थिति जांचने के लिए नीचे दिया गया शिकायत नंबर सुरक्षित रखें।',
  referenceCodeLabel: 'शिकायत नंबर',
  copyRefCode: 'नंबर कॉपी करें',
  copiedRefCode: 'कॉपी हो गया',
  savedOfflineHeading: 'शिकायत फ़ोन में सुरक्षित कर ली गई है',
  savedOfflineSubheading:
    'इंटरनेट जुड़ते ही यह शिकायत अपने आप कंट्रोल रूम को भेज दी जाएगी।',
  triageAutoNotice: 'त्वरित जाँच द्वारा श्रेणी और प्राथमिकता तय की गई है।',
  triageFallbackNotice: 'ऑफ़लाइन-सक्षम स्थानीय नियमों से श्रेणी और प्राथमिकता तय की गई है।',
  duplicateNotice: 'यह शिकायत पहले ही दर्ज हो चुकी थी — वही नंबर दिखाया जा रहा है।',
  reportAnother: 'नई शिकायत दर्ज करें',
  draftsHeading: 'फ़ोन में सुरक्षित ड्राफ़्ट',
  draftsEmpty: 'कोई लंबित ड्राफ़्ट नहीं है।',
  draftRetry: 'अभी भेजें',
  draftEdit: 'सुधारें',
  draftRemove: 'हटाएँ',
  draftStatusPending: 'इंटरनेट का इंतज़ार',
  draftStatusRetrying: 'भेजा जा रहा है...',
  draftStatusNeedsEdit: 'सुधार ज़रूरी है',
  lookupHeading: 'अपनी शिकायत की स्थिति जांचें',
  lookupSubheading: 'अपना शिकायत नंबर डालकर ताज़ा स्थिति देखें (बिना निजी जानकारी दिखाए)',
  lookupPlaceholder: 'जैसे: NP-LKO-7F3K9M',
  lookupButton: 'स्थिति देखें',
  lookupSearching: 'खोज रहे हैं...',
  lookupInvalidFormat: 'सही शिकायत नंबर लिखें (जैसे NP-LKO-7F3K9M)',
  lookupNotFound: 'इस नंबर की कोई शिकायत नहीं मिली।',
  lookupPrivateNotice: 'यह शिकायत गोपनीय रखी गई है — सुरक्षा के लिए केवल वर्तमान स्थिति दिख रही है।',
  lookupDemoBadge: 'DEMO DATA / नमूना रिकॉर्ड',
  lookupResolutionLabel: 'समाधान टिप्पणी',
  lookupUpdatedLabel: 'अंतिम अपडेट',
  categories: [
    {
      id: 'pothole',
      title: 'सड़क और गड्ढे',
      hint: 'टूटी सड़क, गहरा गड्ढा या धँसा हुआ रास्ता',
      defaultTitle: 'सड़क पर बड़ा गड्ढा और टूटी सतह',
    },
    {
      id: 'garbage',
      title: 'कचरा और गंदगी',
      hint: 'कूड़े का ढेर, सफाई न होना या भरा डस्टबिन',
      defaultTitle: 'सड़क किनारे कचरे का ढेर',
    },
    {
      id: 'drainage',
      title: 'नाली और जलभराव',
      hint: 'बंद नाली, गंदा पानी भरना या सीवर ओवरफ़्लो',
      defaultTitle: 'नाली जाम होने से जलभराव',
    },
    {
      id: 'streetlight',
      title: 'स्ट्रीट लाइट',
      hint: 'खंभे की लाइट बंद होना या अंधेरा इलाका',
      defaultTitle: 'सड़क की स्ट्रीट लाइट खराब है',
    },
    {
      id: 'water_supply',
      title: 'पेयजल और पाइपलाइन',
      hint: 'पानी न आना, गंदा पानी या टूटी पाइपलाइन',
      defaultTitle: 'पेयजल पाइपलाइन रिसाव / पानी की कमी',
    },
    {
      id: 'hazard',
      title: 'आपातकालीन खतरा',
      hint: 'खुला मैनहोल, लटका बिजली का तार या गिरा पेड़',
      defaultTitle: 'रास्ते में खुला मैनहोल / तुरंत खतरा',
    },
  ],
  cities: {
    LKO: 'लखनऊ (LKO)',
    VNS: 'वाराणसी (VNS)',
    KNU: 'कानपुर (KNU)',
  },
  statuses: {
    reported: 'दर्ज हुई',
    triaged: 'जाँच पूरी',
    dispatched: 'टीम भेजी गई',
    in_progress: 'काम चल रहा है',
    resolved: 'समस्या हल हो गई',
  },
  severities: {
    low: 'सामान्य',
    medium: 'मध्यम',
    high: 'गंभीर',
    critical: 'अति गंभीर',
  },
};

const EN_DICT: CitizenDictionary = {
  langCode: 'en',
  toggleLabel: 'हिंदी',
  appTitle: 'NagarPulse UP',
  appTagline: 'Report road, sanitation, drainage, water, and streetlight issues directly to your local body',
  operatorPortal: 'Control Room Sign In',
  demoNotice: 'DEMO DATA — Simulated civic reporting portal for Uttar Pradesh',
  onlineStatus: 'Online',
  offlineStatus: 'Offline Mode',
  offlineBannerText:
    'You are currently offline. You can still complete your report — it will stay safely on this device and send automatically once internet returns.',
  stepsNavLabel: 'Report steps',
  step1Short: '1. Choose Issue',
  step2Short: '2. Pin Location',
  step3Short: '3. Add Details',
  step1Heading: 'Choose Problem Type',
  step1Subheading: 'Select the category that best matches what you see',
  step2Heading: 'Share Location',
  step2Subheading: 'Pick city, urban ward or rural village, and confirm the pin',
  step3Heading: 'Add Details',
  step3Subheading: 'Describe the problem in your own words and optionally attach a photo',
  nextStep: 'Continue',
  prevStep: 'Back',
  submitReport: 'Submit Report',
  submittingReport: 'Sending report...',
  cityLabel: 'Select City / District',
  areaTypeLabel: 'Area Type',
  urbanLabel: 'Urban Ward (Nagar Nigam)',
  ruralLabel: 'Rural Area (Block / Gram Panchayat)',
  wardLabel: 'Select Ward',
  districtLabel: 'District',
  blockLabel: 'Block',
  gramPanchayatLabel: 'Gram Panchayat',
  villageLabel: 'Village',
  landmarkLabel: 'Nearest Landmark',
  gpsButton: 'Use My Current GPS',
  gpsLocating: 'Finding location...',
  gpsSuccess: 'Current GPS location attached',
  gpsError: 'Could not read GPS — please pick a ward or village pin below',
  gpsUnsupported: 'GPS location is unavailable in this browser',
  pinPickerHeading: 'Interactive Ward / Village Pin Selector',
  pinPickerHelp: 'Tap any nearby location pin to set the exact coordinates',
  selectedPinLabel: 'Selected spot',
  privacyToggleTitle: 'Keep report details private',
  privacyToggleHelp:
    'When enabled, public status lookup hides the description and location details and shows status only.',
  titleFieldLabel: 'Short Problem Title',
  titleFieldPlaceholder: 'e.g., Deep pothole near bus stop',
  descriptionFieldLabel: 'Problem Description',
  descriptionFieldPlaceholder: 'Share how long it has been there and how it affects commuters or residents...',
  voiceStart: 'Speak to Type',
  voiceStop: 'Stop Listening',
  voiceListening: 'Listening... speak clearly',
  voiceUnsupported: 'Voice typing is not supported on this browser',
  voiceRerecord: 'Re-record',
  clearDescription: 'Clear',
  photoLabel: 'Attach Photo (optional, max 2 MB)',
  photoHint: 'Accepted formats: JPG, PNG, or WebP',
  photoChooseButton: 'Choose Photo or Tap Here',
  photoTooLarge: 'Photo exceeds 2 MB. Please choose a smaller image.',
  photoInvalidType: 'Please upload a valid JPG, PNG, or WebP image.',
  photoRemove: 'Remove photo',
  reporterNameLabel: 'Your Name (optional)',
  reporterNamePlaceholder: 'e.g., Amit Verma',
  reporterPhoneLabel: 'Phone Number (optional)',
  reporterPhonePlaceholder: '10-digit mobile number',
  validationTitleRequired: 'Please enter a short title (at least 3 characters).',
  validationDescRequired: 'Please enter a description (at least 5 characters).',
  validationAddressRequired: 'Please select or enter a location landmark.',
  successHeading: 'Your report has been received!',
  successSubheading: 'Save your tracking number below to check progress anytime.',
  referenceCodeLabel: 'Reference Number',
  copyRefCode: 'Copy Number',
  copiedRefCode: 'Copied',
  savedOfflineHeading: 'Report saved safely offline',
  savedOfflineSubheading:
    'It will be sent automatically as soon as your connection returns.',
  triageAutoNotice: 'Category and urgency were checked automatically.',
  triageFallbackNotice: 'Category and urgency were checked using offline-ready local rules.',
  duplicateNotice: 'This report was already submitted — showing your existing reference number.',
  reportAnother: 'Submit Another Report',
  draftsHeading: 'Saved Offline Drafts',
  draftsEmpty: 'No pending drafts.',
  draftRetry: 'Retry Now',
  draftEdit: 'Edit',
  draftRemove: 'Remove',
  draftStatusPending: 'Waiting for internet',
  draftStatusRetrying: 'Sending...',
  draftStatusNeedsEdit: 'Needs edit',
  lookupHeading: 'Check Report Status',
  lookupSubheading: 'Enter your reference number to view live progress (personal details remain hidden)',
  lookupPlaceholder: 'e.g., NP-LKO-7F3K9M',
  lookupButton: 'Check Status',
  lookupSearching: 'Checking...',
  lookupInvalidFormat: 'Enter a valid reference number (e.g., NP-LKO-7F3K9M)',
  lookupNotFound: 'No report found for that reference number.',
  lookupPrivateNotice: 'This report was marked private — only current progress status is shown.',
  lookupDemoBadge: 'DEMO DATA',
  lookupResolutionLabel: 'Resolution Note',
  lookupUpdatedLabel: 'Last Updated',
  categories: [
    {
      id: 'pothole',
      title: 'Road & Potholes',
      hint: 'Damaged road surface, deep craters, or sunken lane',
      defaultTitle: 'Deep pothole and damaged road surface',
    },
    {
      id: 'garbage',
      title: 'Garbage & Sanitation',
      hint: 'Uncollected waste pile, overflowing bin, or litter',
      defaultTitle: 'Uncollected garbage pile on roadside',
    },
    {
      id: 'drainage',
      title: 'Drainage & Waterlogging',
      hint: 'Blocked drain, sewage overflow, or flooded street',
      defaultTitle: 'Blocked drain causing waterlogging',
    },
    {
      id: 'streetlight',
      title: 'Streetlights',
      hint: 'Non-working pole light or dark street stretch',
      defaultTitle: 'Streetlight outage in locality',
    },
    {
      id: 'water_supply',
      title: 'Drinking Water & Pipes',
      hint: 'No water supply, burst pipe, or contaminated water',
      defaultTitle: 'Water pipeline leak or supply disruption',
    },
    {
      id: 'hazard',
      title: 'Urgent Safety Hazard',
      hint: 'Open manhole, fallen electric wire, or blocked road',
      defaultTitle: 'Open manhole or urgent public safety hazard',
    },
  ],
  cities: {
    LKO: 'Lucknow (LKO)',
    VNS: 'Varanasi (VNS)',
    KNU: 'Kanpur (KNU)',
  },
  statuses: {
    reported: 'Reported',
    triaged: 'Verified & Queued',
    dispatched: 'Crew Dispatched',
    in_progress: 'Work In Progress',
    resolved: 'Resolved',
  },
  severities: {
    low: 'Low',
    medium: 'Medium',
    high: 'High',
    critical: 'Critical',
  },
};

export function getCitizenDictionary(lang: CitizenLang): CitizenDictionary {
  return lang === 'en' ? EN_DICT : HI_DICT;
}
