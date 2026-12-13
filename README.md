<div align="center">

<img src="app/icon.png" alt="KaamSakshi logo" width="96" />

# KaamSakshi

### Your Work. Your Voice. Your Identity. Your Opportunities.

**A voice-first platform that gives India's domestic and care workers a record of their work they own, and a fair way to find and agree on it with the households they serve.**

![Next.js](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Postgres-Supabase-3ecf8e?logo=supabase&logoColor=white)
![Gnani AI](https://img.shields.io/badge/Speech-Gnani%20AI-1d5b38)
![Gemini](https://img.shields.io/badge/AI-Gemini-4285f4?logo=googlegemini&logoColor=white)

<img src="docs/screenshots/overview.png" alt="KaamSakshi screens" width="900" />

**🌐 [kaamsakshi.vercel.app](https://kaamsakshi.vercel.app/)**

</div>

---

## Meet Lakshmi

Lakshmi is 42. She cooks and cleans in four homes in Kukatpally, six days a week. She speaks Telugu, reads a little, and has never filled in a form on her phone.

One house pays on the 1st. One pays "when madam remembers". One paid half last month and said the rest would come later. She keeps all of it in her head. When a payment goes missing, it's her memory against theirs, and she usually lets it go.

When she wants more work, she asks around. When a household wants help, they ask their building WhatsApp group. Terms are agreed at the door, then quietly change: *"₹5,000 a month"* becomes *"₹4,200, because of leave days."*

**She doesn't lack skill or honesty. She lacks a record that is hers, in a form anyone will take seriously.**

---

## The problem

India's homes run on domestic and care work. Older official surveys counted around 4.75 million domestic workers, and independent estimates run many times higher. Most are women, and almost all work informally, often for several households at once.

| What goes wrong | Why | What it costs her |
|---|---|---|
| **Pay disputes** | Pay, hours and duties are agreed out loud and change without notice | Lost income, no proof |
| **Unpaid and part-paid work** | Payments across several homes are tracked from memory | Money owed quietly disappears |
| **Invisible experience** | Years of work leave no record or reference | Harder to negotiate, switch homes or access schemes |
| **Finding work by luck** | Work and help travel only by word of mouth | Gaps between jobs; unclear terms from day one |
| **Apps that shut her out** | Built for typing, English and forms | The people who need records most can't use them |

Households have the mirror-image problem: they can't easily find reliable help, terms are vague, and there's no shared record when something goes wrong.

---

## The solution

**KaamSakshi** (*kaam* = work, *sakshi* = witness) is a **work witness that belongs to the worker**, and a **fair meeting place** where households and workers find each other, agree clear terms, and keep one shared record.

> **She talks. KaamSakshi listens, writes it down, and checks with her before anything is saved.**

<table>
<tr>
<td width="25%" valign="top">

### 🎙️ Speak, don't type
Telugu, Hindi, English, or the way people really talk: a mix of all three.

</td>
<td width="25%" valign="top">

### ✅ Never guesses
If something wasn't said clearly, KaamSakshi asks. Nothing is saved, published or agreed without a person confirming it.

</td>
<td width="25%" valign="top">

### 🤝 Agreed together
Both sides confirm the **exact same terms**. Change anything and both confirm again; the old version is kept.

</td>
<td width="25%" valign="top">

### 📈 Records become power
Every confirmed day of work feeds her earnings, what she is owed, her agreements and a work passport she can share.

</td>
</tr>
</table>

---

## Why voice wins here

Voice isn't a feature on top of KaamSakshi. It is what makes it usable for the people it is built for.

- **Literacy and typing aren't required.** *"నిన్న రమ్య గారి ఇంట్లో నాలుగు గంటలు పని చేశాను, ఐదు వందలు రావాలి"* ("Yesterday I worked four hours at Ramya's; ₹500 is still due") becomes a structured record (yesterday's date, Ramya's home, 4 hours, ₹500 pending) in seconds, and KaamSakshi simply asks what work was done, because she didn't say.
- **It matches how she already keeps track:** by talking to herself, her family, her employer.
- **Code-mixed speech is handled.** Telugu and Hindi spoken with English words ("pending", "payment", "salary") are understood, including when speech-to-text writes those English words in Telugu or Hindi script.
- **Answers come back as voice.** *"Naaku pending amounts entha ravali?"* ("How much is still owed to me?") is answered aloud, household by household:
  > *"You should receive ₹6,380 in total:*
  > *• Ananya: ₹4,890 — 12 days of work, 21 Nov – 11 Dec (1 partly paid)*
  > *• Priya: ₹1,360 — 4 days of work, 1 – 10 Dec*
  > *• Ramya: ₹0 (all paid)"*
- **One mic for everything.** The same button understands what she means: a question goes to an answer, *"I'm free tomorrow 9 to 12 near LB Nagar"* goes to her availability, *"find cooking work"* goes to jobs nearby, and anything else becomes a new work record for her to review.

---

## What it does

### For workers
- **Voice work diary:** speak your day; review, correct and confirm hours and amounts before saving.
- **Ask KaamSakshi:** *"Who hasn't paid me?"*, *"How much did I earn this month?"*, *"When was my last payment?"*, answered from her own records and read aloud.
- **My availability:** say when and where you're free; temporary availability expires on its own, recurring availability can be paused.
- **Find work:** household requirements nearby, in a list or on a map of approximate areas.
- **Invitations, negotiation and agreements:** accept, chat, propose terms by voice, and confirm.
- **Earnings, history, payment reminders, work passport and welfare guides:** everything grows from her confirmed records.

### For households
- **Discover workers** by service, language, day, time, distance and pay, seeing only what each worker chooses to share.
- **Post a requirement** by speaking it; review the form KaamSakshi fills in, then publish.
- **Requirements, bookings, visits and payments** in one place, with a clear picture of who's interested, who's hired and what's due.
- **Voice assistant** to find help, prepare a requirement or check payments, in their own language.

### Shared
- **Live across phones:** an invitation, message, proposal or confirmation appears on the other person's phone in about a second.
- **🔊 Hear any message in your language:** a household writes in English, the worker taps the speaker and hears it in Telugu.
- **Reviews only after real work:** once an arrangement is completed, one review per person, with the right to reply.
- **Help, trust and safety:** report or block, honest verification labels, and clear privacy rules.

---

## How it works

```mermaid
flowchart LR
    A[🎙️ She speaks] --> B[Speech → text<br/>Gnani · phone · typing]
    B --> C{What does<br/>she want?}
    C -- a question --> D[Answer from<br/>her own records<br/>🔊 read aloud]
    C -- availability / find work --> E[The right screen,<br/>already filled in]
    C -- a day's work --> F[Structured record<br/>+ questions for gaps]
    F --> G[She reviews & confirms]
    G --> H[(Saved)]
    H --> D
```

```mermaid
sequenceDiagram
    participant H as Household phone
    participant K as KaamSakshi
    participant W as Worker phone
    H->>K: Invite
    K-->>W: "New invitation" (≈1 s)
    W->>K: Accept · chat · propose terms v1
    K-->>H: Proposal appears live
    H->>K: Confirm v1
    W->>K: Confirm v1
    K-->>H: Arrangement confirmed
    K-->>W: Arrangement confirmed
    Note over H,W: Work and payments are recorded against v1.<br/>Any change → v2, and both confirm again.
```

**AI never decides for anyone.** It fills forms and suggests. Accepting, confirming, paying and publishing are always a person's tap, and the server enforces the rules.

---

## What's under the hood

Most of KaamSakshi's value is in the logic around the AI, not in the API calls themselves.

**Every step has a fallback, so it keeps working off-script:**

| Step | First choice | If unavailable |
|---|---|---|
| Speech → text | Gnani (Telugu, Hindi, English, code-mixed) | The phone's own speech recognition, then typing |
| Understanding | Gemini with JSON-schema output | A built-in Telugu/Hindi/English rule engine |
| Text → speech | Gnani voice | The phone's own voice |
| Sign-in | SMS code or password | On-screen code in evaluation builds |
| Records | Cloud Postgres | An account-free diary on the phone |

**Logic that is code, not AI:**
- **Money:** what she is owed is agreed pay minus what was received, per household, including part-paid work. Payments are applied to the oldest unpaid work first, and every total adds up.
- **Agreements:** a state machine (invite → discuss → agree → confirm → active → completed) with versioned terms. Stale or replayed actions are rejected, and no one can confirm on the other's behalf.
- **Schedules:** upcoming visits come only from terms both sides confirmed. Temporary availability expires automatically.
- **Language:** Telugu and Hindi number words (*ఐదు వందలు*, "five hundred"), relative dates (*నిన్న*, *कल*, "yesterday"), "still due" phrasing in three languages, and English words written in Telugu or Hindi script. These are handled by the built-in rule engine even when the AI service is unavailable.
- **Routing:** a deterministic classifier separates questions, availability, job search and new work entries, in three languages and their romanized forms.
- **Live sync:** a lightweight change check scoped to each account, so the other phone updates in about a second without heavy infrastructure.

There's also an in-app **"How KaamSakshi works"** screen that shows which engine is active at each step, live.

---

## Built to be trusted

**Her data, her control**
- Phone numbers are never shown to the other side; contact happens inside the app.
- Only approximate areas are shown in discovery. The exact address is shared only after both sides confirm, and location is read once, on a tap, and matched to an area on the phone itself.
- Export everything or delete the account at any time.

**Honest by design**
- "Phone verified", "identity checked" and "background checked" are separate signals, each shown only if it actually happened. Nothing is inflated into a generic "verified" badge.
- Payments are records only; no money moves through the app. A payment the household records counts in her books only after she acknowledges it.
- The work passport and agreements are clearly labelled as worker-recorded, not official documents.

**Secure by default**
- Passwords are hashed with scrypt and a per-user salt. Sessions use secure, HttpOnly cookies, can run per browser tab, and logout revokes them immediately.
- Every request is authorised on the server: one account can never read another's records, and role-specific actions are role-checked.
- Changes are protected against forged cross-site requests. Public AI and speech endpoints are size-capped and rate-limited; sign-in codes and passwords have attempt limits.
- API keys never reach the browser. Database tables have row-level security with no public access. Logs contain error codes only, never message text, audio or phone numbers.

---

## Tested, not just demoed

- **Automated suites** cover:
  - agreements: the state machine and versioning
  - money: payment allocation and household-wise pending totals
  - schedules and availability expiry
  - language: code-mixed and romanized questions, question-vs-work-log routing
  - location matching
  - security: account isolation, role escalation, CSRF, sessions and logout, OTP and password brute force, rate limits, input validation, and no secrets in client code
- **Voice accuracy benchmark:** 11 work entries and 4 money questions in Telugu, Hindi, English and code-mixed speech, spoken with Gnani's voice, transcribed by Gnani speech-to-text, then extracted. Run clean, with kitchen-style background chatter (10 dB) and with loud noise (5 dB). Every field (household, hours, agreed amount, amount received) was correct in **66 of 66** records, for both the Gemini path and the offline backup engine, and **12 of 12** questions were answered instead of being saved as work. Synthetic voices are not real workers; field testing with real accents is the next step.
- **End-to-end checks in a real browser** with two separate sessions: invite, accept, chat, propose, both confirm, payment, acknowledgement, voice question and review, with the other phone updating live.

---

## The opportunity

**Who it's for first:** women domestic and care workers in Hyderabad, starting with Telugu speakers, and the urban households that employ them. The same model extends to every Indian city and language that speech technology supports.

**Why it can grow**
- **Every confirmed day of work adds to her record.** Earnings, a payment history, confirmed agreements and reviews from completed work build into a work identity she takes from home to home.
- **Both sides have a reason to join.** Workers get their own record and fairer payment follow-up; households get reliable help, clear terms and a shared record.
- **Paths to sustainability:**
  - free for workers, always
  - premium matching and arrangement management for households
  - partnerships with welfare boards, worker collectives and NGOs who need trustworthy work records to reach the people they serve

**Where we stand among existing options**

| | Placement agencies & job apps | WhatsApp groups | **KaamSakshi** |
|---|---|---|---|
| Built around the worker's own record | ✗ | ✗ | ✅ |
| Works by voice, in her language | Rarely | Voice notes only | ✅ Structured, not just audio |
| Terms both sides confirm | ✗ | ✗ | ✅ Versioned |
| Tracks what's owed | ✗ | ✗ | ✅ Per household |
| Commission on the worker | Often | No | **Never** |

**The moat:** a growing, worker-owned history of real, mutually confirmed work, and voice understanding that works for code-mixed Telugu and Hindi speakers. Neither is copied quickly.

---

## Risks, and how we handle them

| Risk | How we handle it |
|---|---|
| **Speech misheard** (noise, accents, code-mixing) | Everything is shown for review before saving; she can correct by voice, tap or typing; three speech fallbacks |
| **AI inventing details** | Unclear fields stay empty and become a question; money and dates are computed by code, never generated |
| **Trust and safety** between strangers | No phone numbers or exact addresses until both confirm; report and block; honest verification labels |
| **One-sided records** | Both sides confirm terms; payments need the worker's acknowledgement; every change is versioned |
| **Privacy and data protection** | Consent-based sharing, minimal data, export and delete, no location tracking; designed with India's data-protection law in mind |
| **SMS rules and cost in India** | Password and OTP sign-in; production SMS planned with DLT-registered templates |
| **Low digital confidence** | Voice-first, Telugu-first, large controls, one mic for everything |
| **Adoption** | Start with worker collectives and residential communities where trust already exists; free for workers |

---

## What's next

- [ ] Push updates (instant, not polling) as the network grows
- [ ] Identity and reference checks through verified partners
- [ ] Offline-first app that syncs when the network returns
- [ ] More Indian languages: Tamil, Kannada, Marathi, Bengali
- [ ] Verified links to state welfare boards and worker unions

---

## Run it yourself

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # all test suites
```

It runs without any keys, using built-in fallbacks.

---

## Acknowledgements

[Gnani AI](https://www.gnani.ai/) for Indic speech · [Google Gemini](https://ai.google.dev/) for structured understanding and translation · [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors for map data · [Lucide](https://lucide.dev/) icon designs · [Noto](https://fonts.google.com/noto) fonts for Telugu and Devanagari.

<div align="center">

**Built for Wispr Flow × Build for Bharat.**

*Because the work was always real. Now there's a witness.*

</div>
