'use client';
import { useState } from 'react';
import { Icon, type IconName } from '@/components/Icon';
import { PageTitle, Screen, Sheet } from '@/components/ui';
import { useStore } from '@/lib/store';
import type { Lang } from '@/lib/data';

type L3 = Record<Lang, string>;
type Cat = 'schemes' | 'health' | 'insurance' | 'pension' | 'skills' | 'helplines';
interface Resource { id: string; cat: Cat; icon: IconName; title: L3; summary: L3; benefits: L3[]; eligibility: L3[]; url?: string; phone?: string }

const CATS: { id: Cat; icon: IconName; label: L3 }[] = [
  { id: 'schemes', icon: 'bank', label: { te: 'ప్రభుత్వ పథకాలు', hi: 'सरकारी योजनाएं', en: 'Govt schemes' } },
  { id: 'health', icon: 'heart', label: { te: 'ఆరోగ్య సేవలు', hi: 'स्वास्थ्य सेवाएं', en: 'Health' } },
  { id: 'insurance', icon: 'shield', label: { te: 'బీమా', hi: 'बीमा', en: 'Insurance' } },
  { id: 'pension', icon: 'coins', label: { te: 'పెన్షన్', hi: 'पेंशन', en: 'Pension' } },
  { id: 'skills', icon: 'grad', label: { te: 'నైపుణ్య శిక్షణ', hi: 'कौशल प्रशिक्षण', en: 'Skills' } },
  { id: 'helplines', icon: 'phone', label: { te: 'సహాయ నంబర్లు', hi: 'हेल्पलाइन', en: 'Helplines' } },
];

// ponytail: static content; official URLs/numbers only where well-established. Summaries are informational, not eligibility decisions.
const RES: Resource[] = [
  { id: 'eshram', cat: 'schemes', icon: 'users', url: 'https://eshram.gov.in',
    title: { te: 'ఈ-శ్రమ్ (e-Shram)', hi: 'ई-श्रम (e-Shram)', en: 'e-Shram' },
    summary: { te: 'అసంఘటిత కార్మికుల జాతీయ నమోదు పోర్టల్.', hi: 'असंगठित कामगारों का राष्ट्रीय पंजीकरण पोर्टल.', en: 'National registration portal for unorganised workers.' },
    benefits: [{ te: 'ఉచిత నమోదు, UAN కార్డు', hi: 'मुफ़्त पंजीकरण, UAN कार्ड', en: 'Free registration and UAN card' }, { te: 'సామాజిక భద్రతా పథకాలకు అనుసంధానం', hi: 'सामाजिक सुरक्षा योजनाओं से जुड़ाव', en: 'Helps link to social security schemes' }],
    eligibility: [{ te: '16–59 సంవత్సరాల వయస్సు', hi: '16–59 वर्ष आयु', en: 'Age 16–59' }, { te: 'అసంఘటిత రంగ కార్మికులు (ఉదా: ఇంటి పని కార్మికులు)', hi: 'असंगठित क्षेत्र के कामगार (जैसे घरेलू कामगार)', en: 'Unorganised sector workers (e.g. domestic workers)' }] },
  { id: 'pmjay', cat: 'health', icon: 'heart', url: 'https://pmjay.gov.in',
    title: { te: 'ఆయుష్మాన్ భారత్ PM-JAY', hi: 'आयुष्मान भारत PM-JAY', en: 'Ayushman Bharat PM-JAY' },
    summary: { te: 'అర్హత ఉన్న కుటుంబాలకు ఆసుపత్రి చికిత్స కవరేజ్.', hi: 'पात्र परिवारों के लिए अस्पताल इलाज कवरेज.', en: 'Hospital treatment cover for eligible families.' },
    benefits: [{ te: 'కుటుంబానికి సంవత్సరానికి ₹5 లక్షల వరకు', hi: 'प्रति परिवार प्रति वर्ष ₹5 लाख तक', en: 'Up to ₹5 lakh per family per year' }],
    eligibility: [{ te: 'అర్హత జాబితా ఆధారంగా — వెబ్‌సైట్‌లో తనిఖీ చేయండి', hi: 'पात्रता सूची के आधार पर — वेबसाइट पर जाँचें', en: 'Based on eligibility lists — check on the website' }] },
  { id: 'pmjjby', cat: 'insurance', icon: 'shield', url: 'https://jansuraksha.gov.in',
    title: { te: 'ప్రధాన మంత్రి జీవన్ జ్యోతి బీమా', hi: 'प्रधानमंत्री जीवन ज्योति बीमा', en: 'PM Jeevan Jyoti Bima (PMJJBY)' },
    summary: { te: 'తక్కువ ప్రీమియంతో జీవిత బీమా.', hi: 'कम प्रीमियम पर जीवन बीमा.', en: 'Low-premium life insurance.' },
    benefits: [{ te: '₹2 లక్షల జీవిత బీమా', hi: '₹2 लाख जीवन बीमा', en: '₹2 lakh life cover' }],
    eligibility: [{ te: '18–50 సంవత్సరాలు, బ్యాంక్ ఖాతా', hi: '18–50 वर्ष, बैंक खाता', en: 'Age 18–50 with a bank account' }] },
  { id: 'pmsby', cat: 'insurance', icon: 'shield', url: 'https://jansuraksha.gov.in',
    title: { te: 'ప్రధాన మంత్రి సురక్షా బీమా', hi: 'प्रधानमंत्री सुरक्षा बीमा', en: 'PM Suraksha Bima (PMSBY)' },
    summary: { te: 'ప్రమాద బీమా రక్షణ.', hi: 'दुर्घटना बीमा सुरक्षा.', en: 'Accident insurance cover.' },
    benefits: [{ te: '₹2 లక్షల వరకు ప్రమాద బీమా', hi: '₹2 लाख तक दुर्घटना बीमा', en: 'Accident cover up to ₹2 lakh' }],
    eligibility: [{ te: '18–70 సంవత్సరాలు, బ్యాంక్ ఖాతా', hi: '18–70 वर्ष, बैंक खाता', en: 'Age 18–70 with a bank account' }] },
  { id: 'apy', cat: 'pension', icon: 'coins', url: 'https://jansuraksha.gov.in',
    title: { te: 'అటల్ పెన్షన్ యోజన', hi: 'अटल पेंशन योजना', en: 'Atal Pension Yojana (APY)' },
    summary: { te: '60 ఏళ్ల తర్వాత నెలవారీ పెన్షన్ కోసం పొదుపు.', hi: '60 वर्ष के बाद मासिक पेंशन के लिए बचत.', en: 'Save now for a monthly pension after 60.' },
    benefits: [{ te: 'నెలకు ₹1,000–₹5,000 పెన్షన్ (చందా ఆధారంగా)', hi: '₹1,000–₹5,000 मासिक पेंशन (योगदान के अनुसार)', en: '₹1,000–₹5,000 monthly pension (based on contribution)' }],
    eligibility: [{ te: '18–40 సంవత్సరాలు, బ్యాంక్ ఖాతా', hi: '18–40 वर्ष, बैंक खाता', en: 'Age 18–40 with a bank account' }] },
  { id: 'skill', cat: 'skills', icon: 'grad', url: 'https://www.skillindiadigital.gov.in',
    title: { te: 'స్కిల్ ఇండియా డిజిటల్', hi: 'स्किल इंडिया डिजिटल', en: 'Skill India Digital' },
    summary: { te: 'ఉచిత/తక్కువ ఖర్చు నైపుణ్య కోర్సులు (ఉదా: సంరక్షణ, వంట).', hi: 'मुफ़्त/कम लागत कौशल कोर्स (जैसे देखभाल, खाना बनाना).', en: 'Free or low-cost skill courses (e.g. caregiving, cooking).' },
    benefits: [{ te: 'సర్టిఫికేట్ కోర్సులు', hi: 'प्रमाणपत्र कोर्स', en: 'Certificate courses' }],
    eligibility: [{ te: 'అందరికీ — కోర్సు ఆధారంగా', hi: 'सभी के लिए — कोर्स अनुसार', en: 'Open to all — varies by course' }] },
  { id: 'h181', cat: 'helplines', icon: 'phone', phone: '181',
    title: { te: 'మహిళా హెల్ప్‌లైన్ 181', hi: 'महिला हेल्पलाइन 181', en: 'Women Helpline 181' },
    summary: { te: 'హింస, వేధింపులు లేదా అత్యవసర సహాయం కోసం.', hi: 'हिंसा, उत्पीड़न या आपात सहायता के लिए.', en: 'For violence, harassment or urgent support.' }, benefits: [], eligibility: [] },
  { id: 'h112', cat: 'helplines', icon: 'phone', phone: '112',
    title: { te: 'అత్యవసర సేవలు 112', hi: 'आपातकालीन सेवा 112', en: 'Emergency 112' },
    summary: { te: 'పోలీసు, అగ్నిమాపక, అంబులెన్స్.', hi: 'पुलिस, फ़ायर, एम्बुलेंस.', en: 'Police, fire and ambulance.' }, benefits: [], eligibility: [] },
  { id: 'h15100', cat: 'helplines', icon: 'phone', phone: '15100',
    title: { te: 'ఉచిత న్యాయ సహాయం (NALSA) 15100', hi: 'मुफ़्त कानूनी सहायता (NALSA) 15100', en: 'Free legal aid (NALSA) 15100' },
    summary: { te: 'జీతం ఎగవేత వంటి సమస్యలకు ఉచిత న్యాయ సలహా.', hi: 'वेतन न मिलने जैसी समस्याओं पर मुफ़्त कानूनी सलाह.', en: 'Free legal advice, e.g. for unpaid wages.' }, benefits: [], eligibility: [] },
  { id: 'h1098', cat: 'helplines', icon: 'phone', phone: '1098',
    title: { te: 'చైల్డ్‌లైన్ 1098', hi: 'चाइल्डलाइन 1098', en: 'Childline 1098' },
    summary: { te: 'పిల్లల రక్షణ కోసం.', hi: 'बच्चों की सुरक्षा के लिए.', en: 'For child protection.' }, benefits: [], eligibility: [] },
];

export default function Welfare() {
  const { t, lang } = useStore();
  const [cat, setCat] = useState<Cat | ''>('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Resource | null>(null);
  const list = RES.filter((r) => (!cat || r.cat === cat) && (!q.trim() || [r.title[lang], r.title.en, r.summary[lang]].join(' ').toLowerCase().includes(q.trim().toLowerCase())));

  return (
    <Screen>
      <PageTitle title={t('resources')} sub={t('welfareSub')} art="heart" />
      <label className="search">
        <Icon name="search" size={20} />
        <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} aria-label={t('search')} />
      </label>
      <div className="grid-3 mt">
        {CATS.map((c) => (
          <button key={c.id} className="cat" aria-pressed={cat === c.id} onClick={() => setCat(cat === c.id ? '' : c.id)}>
            <span className="ic"><Icon name={c.icon} /></span>
            <span>{c.label[lang]}</span>
          </button>
        ))}
      </div>
      <p className="disclaimer mt"><Icon name="info" size={18} />{t('sampleInfo')}</p>
      <div className="mt">
        {list.length === 0 && <p className="empty">{t('noRecords')}</p>}
        {list.map((r) => (
          <button key={r.id} className="list-card" onClick={() => setOpen(r)}>
            <span className="ic"><Icon name={r.icon} /></span>
            <span className="grow">
              <span className="title">{r.title[lang]}</span>
              <span className="meta">{r.summary[lang]}</span>
            </span>
            <Icon name="right" className="chev" />
          </button>
        ))}
      </div>
      {open && (
        <Sheet title={open.title[lang]} onClose={() => setOpen(null)}>
          <p>{open.summary[lang]}</p>
          {open.benefits.length > 0 && (
            <div className="card tint mt"><b className="green"><Icon name="shield" size={16} /> {t('benefits')}</b>
              <ul className="ticks">{open.benefits.map((b, i) => <li key={i}><Icon name="check" size={16} className="green" />{b[lang]}</li>)}</ul>
            </div>
          )}
          {open.eligibility.length > 0 && (
            <div className="card mt"><b><Icon name="user" size={16} /> {t('eligibility')}</b>
              <ul className="ticks">{open.eligibility.map((b, i) => <li key={i}>• {b[lang]}</li>)}</ul>
            </div>
          )}
          <p className="disclaimer mt"><Icon name="info" size={18} />{t('sampleInfo')}</p>
          {open.url && <a className="btn btn-primary block mt" href={open.url} target="_blank" rel="noopener noreferrer"><Icon name="external" />{t('officialSite')}</a>}
          {open.phone && <a className="btn btn-primary block mt" href={`tel:${open.phone}`}><Icon name="phone" />{t('call')} {open.phone}</a>}
        </Sheet>
      )}
      <style>{`
        .cat { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 14px 6px; min-height: 104px; border-radius: 18px; background: var(--ivory); border: 1.5px solid var(--line); box-shadow: var(--shadow); font-weight: 600; font-size: .85em; text-align: center; line-height: 1.3; }
        .cat[aria-pressed='true'] { border-color: var(--forest); background: var(--sage-50); }
        .ticks { list-style: none; padding: 0; margin: 8px 0 0; display: grid; gap: 6px; }
        .ticks li { display: flex; gap: 8px; align-items: flex-start; }
      `}</style>
    </Screen>
  );
}
