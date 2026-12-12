'use client';
// Lightweight translations for the account & marketplace screens. Keys are the English text; Telugu/Hindi fall back to English.
// ponytail: flat dictionary, no ICU plurals. Move to message catalogues if copy grows much further.
import { useStore } from './store';

const D: Record<string, [te: string, hi: string]> = {
  // navigation & common
  Home: ['హోమ్', 'होम'], Discover: ['కనుగొనండి', 'खोजें'], Voice: ['వాయిస్', 'आवाज़'], Bookings: ['ఏర్పాట్లు', 'बुकिंग'], Profile: ['ప్రొఫైల్', 'प्रोफ़ाइल'],
  'Find work': ['పని వెతకండి', 'काम खोजें'], 'My availability': ['నా లభ్యత', 'मेरी उपलब्धता'], Invitations: ['ఆహ్వానాలు', 'निमंत्रण'],
  'Invitations & applications': ['ఆహ్వానాలు & దరఖాస్తులు', 'निमंत्रण और आवेदन'], Applications: ['దరఖాస్తులు', 'आवेदन'], 'My agreements': ['నా ఒప్పందాలు', 'मेरे समझौते'],
  'Map & directions': ['మ్యాప్ & దారులు', 'नक्शा और रास्ता'], 'Welfare & support': ['ప్రభుత్వ పథకాలు', 'कल्याण और सहायता'], 'Log today’s work': ['ఈరోజు పని నమోదు', 'आज का काम दर्ज करें'],
  'My earnings': ['నా సంపాదన', 'मेरी कमाई'], 'Work history': ['నా పని చరిత్ర', 'काम का इतिहास'], 'Ask KaamSakshi': ['KaamSakshi ని అడగండి', 'KaamSakshi से पूछें'],
  New: ['కొత్త', 'नया'], 'View all': ['అన్నీ చూడండి', 'सभी देखें'], Retry: ['మళ్లీ ప్రయత్నించండి', 'फिर कोशिश करें'], Back: ['వెనుకకు', 'वापस'], Close: ['మూసివేయండి', 'बंद करें'],
  Cancel: ['రద్దు', 'रद्द करें'], Continue: ['కొనసాగించండి', 'आगे बढ़ें'], Save: ['సేవ్', 'सहेजें'], Edit: ['మార్చండి', 'बदलें'], or: ['లేదా', 'या'], All: ['అన్నీ', 'सभी'],
  List: ['జాబితా', 'सूची'], Map: ['మ్యాప్', 'नक्शा'], 'per month': ['నెలకు', 'प्रति माह'], '/month': ['/ నెల', '/ माह'], '/day': ['/ రోజు', '/ दिन'], '/hour': ['/ గంట', '/ घंटा'], '/visit': ['/ సారి', '/ बार'],
  // services
  Cooking: ['వంట', 'खाना बनाना'], Cleaning: ['శుభ్రత', 'सफ़ाई'], 'Elder care': ['వృద్ధుల సంరక్షణ', 'बुज़ुर्गों की देखभाल'], 'Child care': ['పిల్లల సంరక్షణ', 'बच्चों की देखभाल'],
  Gardening: ['తోట పని', 'बागवानी'], Washing: ['బట్టలు ఉతకడం', 'कपड़े धोना'], Other: ['ఇతర', 'अन्य'],
  // auth & onboarding
  'Work, People and Homes': ['పని, మనుషులు, ఇళ్లు', 'काम, लोग और घर'], Connected: ['అనుసంధానం', 'जुड़े हुए'],
  'A voice-first platform for domestic and care work.': ['ఇంటి పని, సంరక్షణ పనుల కోసం వాయిస్‌తో పనిచేసే వేదిక.', 'घरेलू और देखभाल काम के लिए आवाज़ से चलने वाला मंच.'],
  'Find & manage work': ['పని వెతకండి & నిర్వహించండి', 'काम खोजें और संभालें'], 'Find & hire trusted help': ['నమ్మకమైన సహాయం కనుగొనండి', 'भरोसेमंद मदद खोजें'],
  'Talk naturally (voice-first)': ['సహజంగా మాట్లాడండి', 'स्वाभाविक रूप से बोलें'], 'Manage work & schedules': ['పని & సమయాలు నిర్వహించండి', 'काम और समय संभालें'], 'Simple, safe & private': ['సులభం, సురక్షితం, గోప్యం', 'आसान, सुरक्षित और निजी'],
  'Get Started': ['ప్రారంభించండి', 'शुरू करें'], Login: ['లాగిన్', 'लॉगिन'], 'Sign Up': ['సైన్ అప్', 'साइन अप'], 'Try demo (explore the app)': ['డెమో చూడండి', 'डेमो देखें'],
  'Welcome back!': ['మళ్లీ స్వాగతం!', 'फिर से स्वागत है!'], 'Create your KaamSakshi account': ['మీ KaamSakshi ఖాతా సృష్టించండి', 'अपना KaamSakshi खाता बनाएं'],
  'Enter your mobile number': ['మీ మొబైల్ నంబర్ ఇవ్వండి', 'अपना मोबाइल नंबर डालें'], 'Send OTP': ['OTP పంపండి', 'OTP भेजें'], 'Verify OTP': ['OTP ధృవీకరించండి', 'OTP सत्यापित करें'],
  'Your number is kept private and secure.': ['మీ నంబర్ గోప్యంగా ఉంటుంది.', 'आपका नंबर निजी और सुरक्षित रहता है.'], 'Full name': ['పూర్తి పేరు', 'पूरा नाम'],
  'Create Account': ['ఖాతా సృష్టించండి', 'खाता बनाएं'], 'Choose Role': ['పాత్ర ఎంచుకోండి', 'भूमिका चुनें'], 'Set Up Profile': ['ప్రొఫైల్ సెటప్', 'प्रोफ़ाइल बनाएं'],
  'Choose your experience': ['మీ అనుభవాన్ని ఎంచుకోండి', 'अपना अनुभव चुनें'], 'I’m a Household': ['నేను ఇంటి యజమాని', 'मैं घरवाला/घरवाली हूँ'], 'I’m a Worker': ['నేను కార్మికురాలిని', 'मैं कामगार हूँ'],
  'Find, hire and manage trusted help for your home and family.': ['మీ ఇంటి కోసం నమ్మకమైన సహాయం కనుగొనండి, నిర్వహించండి.', 'अपने घर के लिए भरोसेमंद मदद खोजें और संभालें.'],
  'Find work, set your availability, track earnings and build your work identity.': ['పని వెతకండి, లభ్యత తెలపండి, సంపాదన చూడండి, మీ పని గుర్తింపు నిర్మించండి.', 'काम खोजें, उपलब्धता बताएं, कमाई देखें और अपनी काम की पहचान बनाएं.'],
  // worker marketplace
  'Tell households when you are free.': ['మీరు ఎప్పుడు పనికి అందుబాటులో ఉన్నారో చెప్పండి.', 'बताएं कि आप कब काम के लिए खाली हैं.'], 'Create availability': ['లభ్యతను సృష్టించండి', 'उपलब्धता बनाएं'],
  'My availabilities': ['నా లభ్యతలు', 'मेरी उपलब्धताएं'], 'Speak your availability': ['మాట్లాడి లభ్యతను నమోదు చేయండి', 'बोलकर उपलब्धता दर्ज करें'], 'Fill in details': ['వివరాలను నమోదు చేయండి', 'विवरण भरें'],
  'Type of work': ['పని రకం', 'काम का प्रकार'], 'Availability type': ['లభ్యత రకం', 'उपलब्धता का प्रकार'], 'One-time (temporary)': ['ఒకసారి (తాత్కాలిక)', 'एक बार (अस्थायी)'], 'Repeats weekly': ['పునరావృతం (ప్రతివారం)', 'हर हफ़्ते'],
  Date: ['తేదీ', 'तारीख'], Time: ['సమయం', 'समय'], Area: ['ప్రాంతం', 'क्षेत्र'], 'Expected pay (optional)': ['అంచనా పారితోషికం (ఐచ్ఛికం)', 'अपेक्षित वेतन (वैकल्पिक)'],
  'Publish availability': ['లభ్యతను ప్రచురించండి', 'उपलब्धता प्रकाशित करें'], 'Review your availability': ['నా లభ్యత – సమీక్ష', 'अपनी उपलब्धता देखें'],
  'Find suitable household work near you.': ['మీకు సరిపోయే ఇంటి పనులు కనుగొనండి.', 'अपने पास का सही घरेलू काम खोजें.'], 'Work near you': ['మీ ప్రాంతంలో ఉన్న పనులు', 'आपके पास का काम'],
  'I’m interested': ['ఆసక్తి చూపండి', 'मुझे रुचि है'], Discuss: ['చర్చించండి', 'बात करें'], Accept: ['అంగీకరించండి', 'स्वीकार करें'], Decline: ['తిరస్కరించండి', 'मना करें'],
  'Work days': ['పని రోజులు', 'काम के दिन'], 'Work time': ['పని సమయం', 'काम का समय'], Duties: ['పనులు', 'काम'], Pay: ['వేతనం', 'वेतन'], 'Start date': ['ప్రారంభ తేదీ', 'शुरू की तारीख'],
  Invite: ['ఆహ్వానం', 'निमंत्रण'], Agree: ['అంగీకారం', 'सहमति'], Confirm: ['నిర్ధారణ', 'पुष्टि'], Chat: ['చాట్', 'बातचीत'], Terms: ['నిబంధనలు', 'शर्तें'], Agreement: ['ఒప్పందం', 'समझौता'],
  'Arrangement confirmed!': ['పని ఒప్పందం సిద్ధమైంది!', 'व्यवस्था पक्की हो गई!'], 'Type a message…': ['సందేశం టైప్ చేయండి…', 'संदेश लिखें…'], Send: ['పంపండి', 'भेजें'],
  'Listening…': ['వింటున్నాను…', 'सुन रहे हैं…'], 'Tap to speak': ['మాట్లాడడానికి నొక్కండి', 'बोलने के लिए दबाएं'], 'Stop recording': ['రికార్డింగ్ ఆపండి', 'रिकॉर्डिंग रोकें'],
  'You can say:': ['మీరు ఇలా చెప్పవచ్చు:', 'आप ऐसे कह सकते हैं:'], 'Processing…': ['ప్రాసెస్ చేస్తోంది…', 'प्रोसेस हो रहा है…'],
  Notifications: ['నోటిఫికేషన్లు', 'सूचनाएं'], Reviews: ['సమీక్షలు', 'समीक्षाएं'], 'Sign out': ['లాగ్ అవుట్', 'लॉग आउट'], 'Help & support': ['సహాయం', 'सहायता'],
};
const IDX = { te: 0, hi: 1 } as const;

export function tx(lang: 'te' | 'hi' | 'en', s: string) {
  return lang === 'en' ? s : D[s]?.[IDX[lang]] ?? s;
}
export function useTx() {
  const { lang } = useStore();
  return (s: string) => tx(lang, s);
}
