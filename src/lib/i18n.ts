import type { LanguageCode } from "@shared/contracts";

export interface LearnerCopy {
  joinTitle: string;
  joinSubtitle: string;
  invitePrefilled: string;
  showManualFields: string;
  hideManualFields: string;
  roomIdLabel: string;
  inviteTokenLabel: string;
  inviteTokenPlaceholder: string;
  yourNameLabel: string;
  yourNamePlaceholder: string;
  chooseLanguage: string;
  captionsOnlyLabel: string;
  captionsOnlyHint: string;
  consentLabel: string;
  enterClassroom: string;
  leaveClassroom: string;
  connected: string;
  reconnecting: string;
  enableAudio: string;
  audioHint: string;
  muteAudio: string;
  unmuteAudio: string;
  captionsOnlyOn: string;
  captionsOnlyBtn: string;
  liveCaptions: string;
  waitingSpeech: string;
  activeLesson: string;
  approvedExplanation: string;
  approvedCorrection: string;
  baselineQuiz: string;
  followupQuiz: string;
  submittedBadge: string;
  answerSaved: string;
}

export const LEARNER_COPY: Record<LanguageCode, LearnerCopy> = {
  en: {
    joinTitle: "Join a classroom",
    joinSubtitle: "Choose your language and enter with your teacher's invitation.",
    invitePrefilled: "Invitation link loaded automatically — just enter your name and choose a language.",
    showManualFields: "Edit classroom ID or invite code",
    hideManualFields: "Hide classroom ID & invite code",
    roomIdLabel: "Classroom ID",
    inviteTokenLabel: "Invitation code",
    inviteTokenPlaceholder: "Paste invite code from your teacher",
    yourNameLabel: "Your name",
    yourNamePlaceholder: "e.g. Priya or Karthik",
    chooseLanguage: "Choose your language",
    captionsOnlyLabel: "Captions only (saves mobile data)",
    captionsOnlyHint: "Read live translated text without playing audio.",
    consentLabel: "I confirm I am an adult learner consenting to join this session.",
    enterClassroom: "Enter classroom",
    leaveClassroom: "Leave",
    connected: "Connected",
    reconnecting: "Reconnecting…",
    enableAudio: "Turn on live audio",
    audioHint: "Tap once so your phone can play classroom audio.",
    muteAudio: "Mute audio",
    unmuteAudio: "Unmute audio",
    captionsOnlyOn: "Captions only ON",
    captionsOnlyBtn: "Captions only",
    liveCaptions: "Live captions",
    waitingSpeech: "Waiting for your teacher to begin speaking…",
    activeLesson: "Active lesson",
    approvedExplanation: "Teacher-approved explanation",
    approvedCorrection: "Teacher-approved correction",
    baselineQuiz: "Check understanding (Q1)",
    followupQuiz: "Follow-up check (Q2)",
    submittedBadge: "Answer saved",
    answerSaved: "Your choice has been recorded.",
  },
  hi: {
    joinTitle: "कक्षा में शामिल हों",
    joinSubtitle: "अपनी भाषा चुनें और शिक्षक के निमंत्रण से जुड़ें।",
    invitePrefilled: "निमंत्रण लिंक अपने-आप जुड़ गया है — बस अपना नाम लिखें और भाषा चुनें।",
    showManualFields: "क्लासरूम आईडी या कोड बदलें",
    hideManualFields: "क्लासरूम आईडी और कोड छिपाएँ",
    roomIdLabel: "क्लासरूम आईडी",
    inviteTokenLabel: "निमंत्रण कोड",
    inviteTokenPlaceholder: "शिक्षक से मिला कोड पेस्ट करें",
    yourNameLabel: "आपका नाम",
    yourNamePlaceholder: "उदा. प्रिया या कार्तिक",
    chooseLanguage: "अपनी भाषा चुनें",
    captionsOnlyLabel: "केवल कैप्शन (डेटा बचाता है)",
    captionsOnlyHint: "बिना ऑडियो चलाए लाइव अनुवादित टेक्स्ट पढ़ें।",
    consentLabel: "मैं पुष्टि करता/करती हूँ कि मैं एक वयस्क शिक्षार्थी हूँ और इस सत्र में शामिल होने के लिए सहमत हूँ।",
    enterClassroom: "कक्षा में प्रवेश करें",
    leaveClassroom: "बाहर निकलें",
    connected: "जुड़ा हुआ",
    reconnecting: "पुनः जुड़ रहा है…",
    enableAudio: "लाइव ऑडियो चालू करें",
    audioHint: "कक्षा का ऑडियो सुनने के लिए एक बार टैप करें।",
    muteAudio: "ऑडियो म्यूट करें",
    unmuteAudio: "ऑडियो चालू करें",
    captionsOnlyOn: "केवल कैप्शन चालू",
    captionsOnlyBtn: "केवल कैप्शन",
    liveCaptions: "लाइव कैप्शन",
    waitingSpeech: "शिक्षक के बोलना शुरू करने की प्रतीक्षा है…",
    activeLesson: "सक्रिय पाठ",
    approvedExplanation: "शिक्षक-स्वीकृत व्याख्या",
    approvedCorrection: "शिक्षक-स्वीकृत सुधार",
    baselineQuiz: "समझ की जाँच (Q1)",
    followupQuiz: "अगली जाँच (Q2)",
    submittedBadge: "उत्तर सहेजा गया",
    answerSaved: "आपका चयन दर्ज कर लिया गया है।",
  },
  ta: {
    joinTitle: "வகுப்பில் இணையவும்",
    joinSubtitle: "உங்கள் மொழியைத் தேர்ந்தெடுத்து ஆசிரியர் அழைப்பின் மூலம் இணையவும்.",
    invitePrefilled: "அழைப்பு இணைப்பு தானாக ஏற்றப்பட்டது — உங்கள் பெயரை உள்ளிட்டு மொழியைத் தேர்வு செய்க.",
    showManualFields: "வகுப்பு ஐடி அல்லது குறியீட்டை மாற்றவும்",
    hideManualFields: "வகுப்பு ஐடி மற்றும் குறியீட்டை மறைக்கவும்",
    roomIdLabel: "வகுப்பு ஐடி",
    inviteTokenLabel: "அழைப்பு குறியீடு",
    inviteTokenPlaceholder: "ஆசிரியர் வழங்கிய குறியீட்டை ஒட்டவும்",
    yourNameLabel: "உங்கள் பெயர்",
    yourNamePlaceholder: "எ.கா. பிரியா அல்லது கார்த்திக்",
    chooseLanguage: "உங்கள் மொழியைத் தேர்ந்தெடுக்கவும்",
    captionsOnlyLabel: "எழுத்து வடிவம் மட்டும் (டேட்டா சேமிப்பு)",
    captionsOnlyHint: "ஆடியோ இன்றி நேரடி மொழிபெயர்ப்பு வரிகளைப் படிக்கவும்.",
    consentLabel: "நான் ஒரு வயது வந்த கற்பவர் மற்றும் இந்த அமர்வில் சேர சம்மதிக்கிறேன்.",
    enterClassroom: "வகுப்பிற்குள் நுழையவும்",
    leaveClassroom: "வெளியேறு",
    connected: "இணைக்கப்பட்டது",
    reconnecting: "மீண்டும் இணைக்கிறது…",
    enableAudio: "நேரடி ஆடியோவை இயக்கவும்",
    audioHint: "வகுப்பு ஒலியைக் கேட்க ஒருமுறை தட்டவும்.",
    muteAudio: "ஒலியை நிறுத்து",
    unmuteAudio: "ஒலியை இயக்கு",
    captionsOnlyOn: "வரிகள் மட்டும் ON",
    captionsOnlyBtn: "வரிகள் மட்டும்",
    liveCaptions: "நேரடி வரிகள்",
    waitingSpeech: "ஆசிரியர் பேசத் தொடங்குவதற்காகக் காத்திருக்கிறது…",
    activeLesson: "தற்போதைய பாடம்",
    approvedExplanation: "ஆசிரியர் ஒப்புதல் விளக்கம்",
    approvedCorrection: "ஆசிரியர் ஒப்புதல் திருத்தம்",
    baselineQuiz: "புரிதல் சரிபார்ப்பு (Q1)",
    followupQuiz: "தொடர் சரிபார்ப்பு (Q2)",
    submittedBadge: "பதில் சேமிக்கப்பட்டது",
    answerSaved: "உங்கள் தேர்வு பதிவு செய்யப்பட்டது.",
  },
};
