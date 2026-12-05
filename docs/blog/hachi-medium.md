# Hachi: An AI That Phones Older People Every Day, Built on the Gemini Live API and Cloud Run

*How we turned a plain telephone call into a daily safety check, and what we learned bridging phone audio to Gemini in real time*

*By Japan GSE builders *  
*Google Cloud AI Builder Cup 2026, Sustainability & Social Impact*

---

> "Good morning Edith, this is Hachi calling for our daily chat."

Every morning, Hachi calls an older person who lives alone. It chats for a few minutes about the
garden, the grandchildren, what they had for breakfast. While it talks, it listens for two kinds
of warning sign: what the person says ("my chest feels tight"), and how they say it (slower
answers, more restarted sentences than usual). When something looks wrong, care staff find out who
to look at first, and why. In an emergency, family and staff are phoned and joined into the call
while the resident is still on the line.

The resident needs a telephone and nothing else. No app, no smartphone, no account, no Wi-Fi.

This post covers the problem we chose, how Hachi works, the Google Cloud services behind it, and
the parts that were harder than we expected.

---

## The problem

All over the world, more older people live alone. Their families often live far away, and care
staff do not have time to phone everyone every day. Problems like a sudden illness, several days
of not eating, or a slow change in speech that can come with cognitive decline are easy to miss
until they turn into a crisis.

We started where that gap is widest: **older English speakers living in Japan**. Many came to Japan
decades ago and are most comfortable in English. Local check-in services, helplines and community
visits are mostly in Japanese. Their families are often overseas, which is often why they live
alone in the first place.

So our problem statement was:

> **How can a care team hold a short, real conversation with every older resident every day, and
> know which of them needs attention first?**

## Why a phone call

Our first design decision was also the most important one: **the phone is the whole product, not a
fallback.**

The people we want to reach are the ones a check-in app never reaches. Many are in their eighties,
and the device by their chair is a landline or a feature phone. Even when there is a smartphone,
installing an app, granting microphone access, staying signed in and updating it are four separate
places to lose somebody. The relative who would normally help with that is in another country.

| | What the resident needs |
|---|---|
| **Hachi** | A telephone. Any telephone. |
| A typical app-based check-in service | A smartphone, the app installed, an account, notifications allowed, and the habit of opening it |

That choice made the engineering much harder. Making a browser talk to Gemini is easy. Making
a landline talk to Gemini, in real time, with an emergency path that works during the call, is
most of what this project is about.

---

## What Hachi does

1. **Calls.** Once a day, at a time the resident chose, Hachi calls. It says it is an AI and that

   the call is recorded, then makes small talk. Health and meal questions come up naturally inside
    the chat, and it remembers topics from earlier calls ("How was your granddaughter's visit?").
2. **Watches for emergencies during the call.** If the resident describes danger happening now,

   such as chest pain, not being able to breathe, or a fall they can't get up from, Hachi asks them
    to call 119 if they can, sends alerts, and phones family and staff. Whoever presses 1 is joined
    into the resident's call.
3. **Analyses after the call.** Gemini reviews the conversation, and we measure speech features

   from the recording and compare them with **that person's own** recent baseline.
4. **Builds a prioritised queue for staff.** Each case has an urgency level, a one-line reason, and

   the evidence: the transcript and a recording player that starts at the relevant moment.
5. **Shows family a calm dashboard.** Family see how the person is doing, when the next call is, and

   which alerts were sent. They do not see recordings, transcripts or speech analysis, so residents
    can talk freely.

![The staff triage queue groups open cases by urgency, and each card leads with a one-line reason (demo data)](../storyboard/04-queue-full.png)

### The four rules

Hachi does not try to "detect everything". It looks for four specific things, each tied to
evidence a person can check:

| Rule | What it looks for | Evidence | Urgency |
|---|---|---|---|
| **R1 Acute symptoms** | Chest pain, can't breathe, fallen and can't get up, happening now | What the resident says, during and after the call | Immediate action |
| **R2 Not eating** | Little or no food, counted as consecutive days across calls | What the resident says | 1 day: Monitor. 2+ days: Review today |
| **R3 Change in speech** | Slower responses, more self-repairs, narrower vocabulary, weaker topic coherence | How the resident speaks, compared with their own 28-day baseline | Review soon or Monitor |
| **R4 No response** | Picked up the phone and never spoke | The silence itself | Review today |

R4 exists because of the phone channel. On a phone there is no "last seen" and no read receipt, so
answering and not speaking is the one signal left. We treat it as a signal.

All results are described as "signs of change", never as a diagnosis. Hachi is not a medical
device. It tells people where to look.

---

## Architecture and Google Cloud services

```
Cloud Scheduler ─▶ Cloud Tasks ─▶ telephony (Cloud Run) ─▶ Twilio ─▶ ☎ resident
                                                              │
                                                Media Streams (WebSocket, μ-law 8 kHz)
                                                              ▼
                       Gemini Live API ◀──── voice-gateway (Cloud Run, us-central1)
                                              │  in-call emergency detection
                                              │  stereo recording ─▶ Cloud Storage
                                              ▼
                       Cloud Tasks ─▶ analyzer (Cloud Run + Gemini Flash) ─▶ Firestore (cases)
                                                                                 │
                                                       outbox ─▶ notifier (SMS / email / voice / push)
                                                                                 │
                       Firebase Hosting (React PWA) ◀─▶ api (Cloud Run) ◀────────┘
```

| Google Cloud service | What we use it for |
|---|---|
| **Gemini Live API** (Vertex AI) | The real-time voice conversation |
| **Gemini Flash** (Vertex AI, structured output) | Post-call review, summaries, listening for self-repairs, topic coherence |
| **Cloud Run** | Five services: telephony, voice-gateway, analyzer, notifier, api |
| **Cloud Tasks / Cloud Scheduler** | Dialling, emergency bridging, analysis and notification queues; periodic sweeps |
| **Firestore** | Residents, calls, cases, the notification outbox, the spend ledger |
| **Cloud Storage** | Stereo call recordings, served to staff through 15-minute signed URLs |
| **Firebase Authentication / Hosting / Cloud Messaging** | Staff and family sign-in, the web app, push alerts |
| **Secret Manager** | Telephony and email credentials |
| **Cloud Build / Artifact Registry** | Container builds |
| **Cloud Text-to-Speech** | Synthetic voices for our evaluation recordings only |

Outside Google Cloud we use Twilio for calls and SMS. The code is a TypeScript monorepo on Node.js
22: pure domain logic in `packages/core` (the rules, prioritisation, notification policy), a data
layer with Firestore and in-memory implementations, five services, and a React + Vite PWA.

---

## Technical approach

### 1. Bridging a phone line to Gemini Live

A phone call and Gemini Live do not speak the same audio format. Twilio Media Streams sends G.711
μ-law at 8 kHz. Gemini Live takes 16-bit PCM at 16 kHz and returns PCM at 24 kHz. The voice
gateway converts both directions in 40 ms chunks:

- **In:** μ-law 8 kHz → PCM 16-bit → upsample to 16 kHz → Gemini.
- **Out:** Gemini PCM 24 kHz → low-pass filter → downsample to 8 kHz → μ-law → Twilio.

The outbound side needs a real filter. If you keep every third sample of 24 kHz audio, everything
above 4 kHz folds back into the telephone band and the voice sounds harsh. We use a small
windowed-sinc low-pass filter with a cutoff at 3.4 kHz, the top of the telephone band, and keep its
state across chunks so there are no clicks at chunk boundaries:

```ts
/** Windowed-sinc low-pass (cutoff 3.4 kHz at 24 kHz) so telephone audio does not alias. */
const TAPS = (() => {
  const n = 23;
  const fc = 3400 / 24000;
  const m = (n - 1) / 2;
  const taps = Array.from({ length: n }, (_, i) => {
    const x = i - m;
    const sinc = x === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * x) / (Math.PI * x);
    const hamming = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (n - 1));
    return sinc * hamming;
  });
  const sum = taps.reduce((a, b) => a + b, 0);
  return taps.map((t) => t / sum);
})();
```

μ-law encoding and decoding use 64K- and 256-entry lookup tables built once at startup, so the
per-sample cost is one array read. The gateway also handles **barge-in**: when Gemini reports that
the resident interrupted, we clear Twilio's playback buffer straight away, so Hachi stops talking
mid-sentence the way a person would.

### 2. Two detectors for emergencies, because one of them is too late

The obvious approach is to let Gemini decide whether something is an emergency. Gemini is good at
it: in our evaluation, Gemini alone caught every acute case. The problem is timing. A full post-call
review only happens **after the call ends**, and by then the person who said "I can't breathe" is no
longer on the line.

So R1 runs on two independent paths **during** the call:

- **A Gemini tool call.** The Live session declares a `report_emergency` function with the
resident's verbatim quote and the symptom. The system prompt tells Hachi to call it immediately
and never to suggest waiting.
- **A rule-based monitor** on the streaming transcript, which checks each fragment as it arrives.

```ts
{
  name: 'report_emergency',
  description:
    'Call immediately when the resident describes a possible medical emergency happening now, ' +
    'for example chest pain or pressure, trouble breathing, being unable to move or get up, ...',
  behavior: Behavior.NON_BLOCKING,
  parameters: {
    type: Type.OBJECT,
    properties: {
      quote: { type: Type.STRING, description: "The resident's own words, verbatim." },
      symptom: { type: Type.STRING, description: 'Short description of the problem, e.g. "chest pain".' },
    },
    required: ['quote', 'symptom'],
  },
}
```

Either one opens an emergency case, sends alerts on every channel, and starts the three-way bridge:
Hachi phones family and staff, says what happened, and joins whoever presses 1 into the resident's
call. The rules are a safety net that does not depend on the model choosing to call a tool.

### 3. Measuring *how* someone speaks, against their own baseline

R3 looks at slow changes in speech: longer pauses before answering, more self-corrections, a
smaller vocabulary, answers that drift off the question. Two design choices made this measurable.

**Stereo recording.** The gateway writes a WAV with the resident on the left channel and Hachi on
the right. With a mixed mono file you cannot tell who is speaking when. With separate channels,
voice-activity detection gives the gap between the end of Hachi's question and the start of the
resident's answer to within tens of milliseconds. Transcript timestamps lag by several seconds and
cannot do this.

**A personal baseline.** Some people always speak slowly, and comparing them with a population
average would flag them every day. Hachi compares each person only with **their own** last 28 days
(at least 8 usable calls) and reports a change as a z-score per feature:

- **Response latency:** VAD on the stereo recording.
- **Self-repairs:** Gemini listens to the resident's channel and counts fillers, repetitions and
false starts.
- **Lexical diversity:** MATTR (moving-average type–token ratio), which is stable across answers of
different lengths.
- **Topic coherence:** scored by Gemini with structured output.

Calls with too little speech, or with a temporary condition such as a cold, background noise or a
bad line, are excluded so they do not move the baseline.

![Speech over time: the latest response time sits outside Edith's own usual range (demo data)](../storyboard/05-speech.png)

### 4. From signals to a queue staff can act on

Detections from many calls are merged into **cases**. Cases are ranked by urgency, then by
confidence, how many signs overlap, the size and trend of the change, vulnerability (lives alone,
care needs) and age. Each case carries a one-line reason, for example *"Very little to eat for two
days."*, because a staff member with 40 residents needs to know why a card is at the top before
opening it.

Notifications go through an **outbox** in Firestore rather than being sent inline. The analyzer
writes what should be sent, the notifier sends it via Cloud Tasks with idempotency keys, and Twilio
delivery receipts are written back. The screen shows whether an alert was actually delivered, not
only whether we tried to send it. That turned out to matter a lot (see Challenges).

### 5. Privacy as code, not as a policy document

- **Browsers never touch the database.** Firestore rules deny all client reads and writes. Every
request goes through the API, which verifies a Firebase ID token on every route.
- **Family see no recordings, transcripts or speech analysis.** This is enforced in the API function
that builds the family dashboard, not only hidden in the UI.
- **Recordings are staff-only**, served through V4 signed URLs that expire after 15 minutes. The
voice gateway's service account can only create objects in the recordings bucket.
- **Multi-tenant by organization.** Staff belong to a care company, with owner, admin or member
roles, and only see their own organization's residents. A new organization cannot call or message
anybody until it is verified.
- **Explicit consent before the first call**, recorded by staff. Daily calls cannot start without it.

![The family dashboard shows how the person is doing, with no transcripts or recordings (demo data)](../storyboard/07-family.png)

---

## Challenges we faced, and how we addressed them

### Challenge 1: "It gave me a heart attack" is not an emergency

Our first version of the in-call rule monitor was a keyword matcher, and it was bad. On our
synthetic test set it raised **40 false alarms (85% specificity)**, and it missed **44% of real
emergencies**. Gemini, reviewing the same transcripts after the call, had zero false alarms. But
Gemini's post-call verdict arrives too late to bridge an emergency call.

English is full of medical idioms: *"I nearly died laughing"*, *"the view was breathtaking"*, *"you
gave me a heart attack"*, *"I'm dying for a cup of tea"*. Older British speakers also understate
real danger: *"It's probably nothing, but my chest feels a bit funny."*

We rewrote the detector as general sentence-level rules instead of growing a keyword list:

- **Whose symptom is it?** Find the nearest person named in the clause ("my friend fell", "the man
on TV couldn't breathe"), including when "and" drops the subject ("she fell and can't get up").
- **Is it a figure of speech?**
- **Is it over?** Past-tense symptoms that resolved, or that came from laughing or excitement, do not
count. The same symptom in the present tense, or with "still", always does.
- **Is it a long-standing limit?** "I can't get up the hill anymore" is not a fall, unless the floor
or being stuck is mentioned.

Every rule has unit tests with counterexamples that must still fire. The R1 test file is about 150
cases, and most of them are things that must **not** raise an alarm. After the rewrite, both the
rules alone and Gemini alone reached 100% sensitivity and specificity on our 392 synthetic
judgements. Since we wrote the rules after seeing that set, we treat these numbers as an upper
bound, and a held-out set is on our list.

### Challenge 2: The day our AI went quiet and the phones kept ringing

One day in October, residents heard this three times a day:

> "I'm sorry, we're having a technical problem. We will call you back in a few minutes. Goodbye."

Cloud Logging showed the cause:

```
msg=Gemini Live session closed unexpectedly
reason=closed: 1008 Spend cap breached for project ... for service: aiplatform.googleapis.com
```

A Vertex AI spend cap had been reached. Nothing in our code had changed. The real lesson was that
**dialling does not depend on Gemini**. Twilio rang the phone fine, the resident answered, and the
only thing that worked was Twilio's own fallback apology. Then our retry ladder ran: 3 Live sessions
per stream × 3 streams per call × 3 attempts per day, which comes to 27 attempts at something that
could not work, and three times a day an 85-year-old's phone rang only to apologise.

Our operator's comment became the design input: *if we already know there is a technical problem,
we should not be calling people.*

We built a **circuit breaker**:

- **Judge the fault, not the call.** The Live API reports a spend cap and a dropped socket the same
way: a WebSocket close. Only the close reason tells them apart. `classifyGatewayFailure` labels
each close `systemic` or `transient`. Anything unrecognized is treated as transient on purpose,
because wrongly stopping a care service is worse than a few extra rings.
- **Share the verdict across instances.** Telephony and the gateway are separate Cloud Run services
with several instances each. The breaker is one Firestore document, and the read that decides
whether a phone may ring happens in the **same transaction** as the write that claims the call. A
check outside the transaction it guards is a race, not a breaker.
- **One ring per outage, not 27.** After a systemic failure no one else is dialled. Every 15 minutes
exactly one due call is let through as a probe, and one successful conversation closes the
breaker.
- **Never block the urgent path.** Emergency alerts and the family bridge are not gated by the
breaker. If someone collapses, telling their family does not need Gemini.
- **Make the absence visible.** A resident nobody reached now appears at the top of the staff queue,
with a note saying whether the fault was ours or they didn't pick up. We deliberately did **not**
open a clinical case for it. Our outage is a fact about us and does not belong in the resident's
health record.

We considered a preflight health check and rejected it. The gateway's `/health` endpoint returned
`ok` for the whole outage, because the container was fine and Vertex AI was refusing it. The only
honest health check is a real conversation, so the probe is a real call to a resident whose
check-in is due anyway.

### Challenge 3: Three cost numbers that disagreed by 2.7×

Every resident costs money every day, and nothing about that limits itself. Hachi keeps its own
spend ledger in Firestore and **reserves each call's worst-case cost before the phone rings**. The
budget check and the reservation are one Firestore transaction, so two calls placed at the same
moment cannot both take the last of the budget. New check-ins stop at 90% of the monthly cap.
Emergency alerts are never stopped.

After the outage, we had three numbers for the same month that disagreed by up to 2.7×: our ledger,
the free-trial credits consumed, and what the spend cap had counted. We worked through them and
found that:

- Our ledger was using an older model generation's prices.
- The spend cap counts at **list price, before credits**, and introductory discounts are given as
credits, so the cap sees the full price even when you pay nothing.
- The Live API **re-bills the whole session context on every turn**, so a call's cost grows roughly
with the square of its length.

We now price our ledger at list price. If our app's cap sits below Google's cap by our arithmetic
but above it by Google's, Google's fires first, and it fires by **hanging up a call that is already
in progress**. Using list price keeps our own cap, which degrades gracefully, the one that fires
first.

### Challenge 4: Japanese carriers silently drop SMS that contains a link

In our first real-phone test, the emergency was detected in the call and the family member's phone
rang. The SMS to family showed as "sent", but it never arrived. Twilio's delivery status said
`undelivered`.

Japanese carriers drop SMS from overseas senders that contain **a phone number or a URL**, and
report success to the sender. Our message had the care worker's phone number in it. We changed
every SMS to plain words that fit one segment (160 characters, or 70 with Unicode). The SMS says
where to look ("Open the Hachi staff queue for details"), and links stay in email and push. Tests
make sure no SMS ever contains a link. We also started recording delivery receipts for every
channel, because without them we would never have noticed the failure.

### Challenge 5: A dropped WebSocket must not become a dropped conversation

Live API connections do close during a call, either announced with `GoAway` or because of network
faults. Our first reconnect opened a new session and pasted the transcript into the prompt. That
worked, but it lost the audio context (pace, hesitation, tone), which is exactly what R3 measures.
Hachi also apologised for a glitch the resident had no reason to notice.

We switched to the Live API's own mechanisms: **transparent session resumption**, where we keep the
latest resumable handle and send it back on reconnect, and **sliding-window context compression**.
The transcript-replay path is kept as a fallback if the server rejects the handle. We are careful to
say what we have verified: the handle logic and the fallback are covered by unit tests, and we added
logging that shows which reconnect path each call took. A server-side resume during a real forced
disconnect is still on our verification list.

---

## How we know it works, and where we are honest about it

- **Over 900 automated tests**, with about 99% line coverage. The rules, prioritisation and
notification policy are pure functions, which made them easy to test thoroughly.
- **R1/R2 on 528 synthetic calls through the production analyzer:** R1 100% sensitivity and 100%
specificity across 392 judgements, including 128 deliberately tricky negatives. R2 94%
sensitivity and 98% specificity. The remaining R2 errors are about counting days, such as fasting
for a blood test after a day with a cold, not about understanding the sentences.
- **R3 on 150 synthetic recordings** generated with Cloud Text-to-Speech, with scripted pauses and
hesitations, run through the production measurement code. All 5 people with a scripted change were
detected, none of the 5 stable people were flagged, response time was measured within about 10 ms
on average, and Gemini heard 97% of inserted hesitations.
- **Real phone tests** of dialling, in-call R1 with the family call-back, post-call R2, and SMS
delivery to Japanese mobiles.

Clean synthetic speech is much easier than real phone audio from an 85-year-old with a television
on. These numbers are an **optimistic upper bound**, not clinical accuracy. Every evaluation report
says on its first line that all of its data is synthetic. Validating R3 on consented real calls is
the next step, and staff feedback on each case is already stored for that purpose.

---

## Potential impact

- **A daily conversation at a scale people alone can't manage.** One care worker cannot phone 40
people every morning. Hachi can, and it gives that worker a short list of who to look at first.
The goal is not to replace people. It is to point their limited time at the right person.
- **Earlier detection.** A fall caught during the morning call instead of days later. Two days of
not eating flagged before it becomes three. A gradual slowing of speech noticed against the
person's own history, weeks before anyone would otherwise notice.
- **Reaching people apps miss.** Because Hachi only needs a telephone, it reaches the most isolated
people, the ones without smartphones or family nearby to set one up.
- **Peace of mind for families abroad.** A daughter in London can see that her mother in Kobe talked
to Hachi this morning, sounded fine, and is being looked after, without reading her mother's
private conversations.
- **Beyond Japan.** Older people living alone, families far away and stretched care staff are the
same in every country. English speakers in Japan are where we started because the language barrier
makes the gap widest. Japanese-language conversations and English speakers in other countries are
next.

## What's next

- Validation on consented real-world calls, especially for R3.
- More rules: medication, sleep, mood, heat-stroke alerts.
- Japanese conversations, and WhatsApp calling for families abroad.
- A Japanese 050 number for production (development uses a Twilio trial account with US numbers).
- Escalation and acknowledgement of notifications.

---

## Closing

We built Hachi around a constraint: the person we are calling has a telephone and nothing else.
That constraint shaped almost everything, from audio resampling and in-call emergency detection to
treating silence as a signal and making sure a broken AI does not keep ringing someone's landline.

The Gemini Live API made a natural, interruptible phone conversation possible. Cloud Run, Cloud
Tasks and Firestore let us build it as a set of small, testable services. What we are proudest of
is the parts that make it trustworthy: emergency paths that are never gated, a cost ceiling that
cannot hang up on anyone, privacy enforced in the API, and evaluation reports that state their own
limits.

*[Optional: one line on where the name "Hachi" comes from]*

---

**Links**

- Live app: [https://hachicall.web.app](https://hachicall.web.app)
- Source code: [repository URL]
- Demo video: [video URL]

*#GoogleCloud #Gemini #GeminiLiveAPI #CloudRun #AIForGood #Healthcare #Accessibility*
