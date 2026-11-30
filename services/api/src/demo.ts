/** Pure fictional fixtures shared by the local preview and the operator-only seed script.
 * Nothing imports this module from the production server; generating it performs no writes.
 */
import { domainStates, localDate, PRIVACY_NOTICE, zonedTimeToUtc, type CallTag, type Turn, type Urgency, type WellbeingTagId } from '@hachi/core';
import type { CallRecord, Membership, Organization, Resident, ResidentPortrait, StoredCase } from '@hachi/store';

export const DEMO_SEED = 'hachi-companies-v1';
const DAY = 86_400_000;
const zone = 'Asia/Tokyo';
const companies = [
  { key: 'sakura', name: 'Sakura Home Care', staff: ['Aiko Tanaka', 'Kenji Mori', 'Yuki Sato', 'Emma Wilson'],
    patients: ['Margaret Ellis', 'Arthur Nakamura', 'Dorothy Ishii', 'Harold Brooks', 'Claire Watanabe'],
    times: ['08:30', '10:00', '11:15', '14:30', '17:00'] },
  { key: 'midori', name: 'Midori Community Care', staff: ['Naomi Fujita', 'Daniel Kim', 'Hana Ito', 'Ryo Matsuda'],
    patients: ['Eleanor Park', 'Robert Hughes', 'Keiko Bennett', 'George Sakamoto', 'Patricia Lewis'],
    times: ['09:00', '10:30', '12:00', '15:00', '18:00'] },
  { key: 'harbor', name: 'Harbor Care Partners', staff: ['Sophie Chen', 'Daichi Yamamoto', 'Maya Patel', 'Oliver Reed'],
    patients: ['Helen Foster', 'David Mori', 'Grace Yamashita', 'Peter Collins', 'Rose Takeda'],
    times: ['08:45', '09:45', '11:30', '16:00', '18:30'] },
] as const;

/** One answer in a demo call: what the patient says, what the analysis would have found, and the summary. */
interface Line { say: string; tags: WellbeingTagId[]; note: string; gist: string }
interface Topic extends Line { ask: string; topic: string }
/** Per patient position, the same across companies (positions share sex, household and notes). */
interface Talk { feeling: Line[]; meals: Line[]; topics: Topic[] }

const line = (say: string, tags: WellbeingTagId[], note: string, gist: string): Line => ({ say, tags, note, gist });
const topic = (ask: string, say: string, tags: WellbeingTagId[], name: string, gist: string): Topic => ({ ask, say, tags, note: '', topic: name, gist });

const talks: Talk[] = [
  { // Lives alone; gardens and chats with a neighbor. Eats little in the last two calls.
    feeling: [
      line('I am well, thank you. I slept nicely last night.', ['body.feeling_well', 'sleep.slept_well'], 'Feels well and slept nicely.', 'feels well'),
      line('Quite well, thank you. I had my tea on the balcony this morning.', ['body.feeling_well'], 'Feels well.', 'feels well'),
      line('A little tired today, but nothing to worry about.', ['body.tired'], 'A little tired, otherwise fine.', 'is a little tired'),
    ],
    meals: [
      line('I had toast and an egg for breakfast, and I will make some soup for lunch.', ['food.ate_well'], 'Toast and an egg for breakfast; soup planned for lunch.', 'ate well'),
      line('I cooked grilled fish and rice last night, and there is some left for lunch.', ['food.cooked'], 'Cooked fish and rice last night.', 'cooked herself dinner'),
      line('Porridge this morning, the same as most days, and a banana.', ['food.ate_well'], 'Porridge and a banana for breakfast.', 'ate well'),
    ],
    topics: [
      topic('How is your balcony garden doing?', 'The tomatoes are nearly finished, so I have planted some herbs for the winter.', ['activity.gardening'], 'Balcony garden', 'planted winter herbs'),
      topic('Have you seen anyone this week?', 'Mrs Ono from next door came round for a chat yesterday afternoon.', ['social.had_visitor'], 'A chat with her neighbor', 'had a visit from her neighbor'),
      topic('Have you heard from your family?', 'My daughter phoned on Sunday. She is coming to see me next month.', ['social.family_contact'], 'A call from her daughter', 'heard from her daughter'),
      topic('Did you go out at all yesterday?', 'I walked to the flower shop and bought a new pot for the basil.', ['activity.went_out'], 'A walk to the flower shop', 'walked to the flower shop'),
    ],
  },
  { // Lives with his wife and needs care; reads the paper after breakfast. Answers slowly in recent calls.
    feeling: [
      line('I am fine, thank you. I have just finished the morning paper.', ['body.feeling_well'], 'Feels fine.', 'feels fine'),
      line('Not too bad. I slept well for a change.', ['sleep.slept_well'], 'Slept well.', 'slept well'),
      line('A bit tired. I woke up early and could not get back to sleep.', ['sleep.slept_badly'], 'Woke early and could not get back to sleep.', 'slept badly'),
    ],
    meals: [
      line('My wife made miso soup and rice for breakfast.', ['food.ate_well'], 'Miso soup and rice for breakfast.', 'ate well'),
      line('We had udon last night, and I finished the whole bowl.', ['food.ate_well'], 'Finished a bowl of udon last night.', 'ate well'),
      line('Toast and coffee with the paper, the same as always.', ['food.ate_well'], 'Toast and coffee for breakfast.', 'ate as usual'),
    ],
    topics: [
      topic('Was there anything interesting in the paper?', 'There was a piece about the new library near the station. I might go and have a look.', ['activity.hobby'], 'The new library', 'read about the new library'),
      topic('Have you been out this week?', 'My wife and I took a taxi to the clinic on Tuesday for my check-up.', ['activity.went_out'], 'A clinic check-up', 'went to the clinic with his wife'),
      topic('Has your family been in touch?', 'Our son rang last night. He is busy with work, but he sounded well.', ['social.family_contact'], 'A call from his son', 'heard from his son'),
      topic('Have you been watching anything good?', 'The baseball is on tonight. I always watch it with my wife.', ['activity.hobby'], 'Baseball on television', 'is looking forward to the baseball'),
    ],
  },
  { // Lives alone; goes to the community center on Wednesdays. A small breakfast in the latest call.
    feeling: [
      line('I am well, thank you. The weather is lovely today.', ['body.feeling_well'], 'Feels well.', 'feels well'),
      line('Quite good. I slept right through the night.', ['sleep.slept_well'], 'Slept through the night.', 'slept well'),
      line('Very well, thank you. My knees feel better this week.', ['body.feeling_well'], 'Feels well; knees better this week.', 'feels well'),
    ],
    meals: [
      line('I had rice, miso soup and a little fish for breakfast.', ['food.ate_well'], 'A full breakfast of rice, soup and fish.', 'ate well'),
      line('I made a vegetable stew yesterday, and I will have the rest for lunch.', ['food.cooked'], 'Made a vegetable stew.', 'cooked a stew'),
      line('A boiled egg and toast this morning, and noodles last night.', ['food.ate_well'], 'An egg and toast; noodles last night.', 'ate well'),
    ],
    topics: [
      topic('How was the community center this week?', 'We did chair exercises and then had tea. I sat with my friend Mrs Abe.', ['social.saw_friends'], 'The community center', 'saw her friends at the community center'),
      topic('Have you been out today?', 'I walked to the supermarket and back. It took me about half an hour.', ['activity.walk'], 'A walk to the supermarket', 'walked to the supermarket'),
      topic('Has anyone been in touch?', 'My niece rang yesterday evening. We talked about her new baby.', ['social.family_contact'], 'A call from her niece', 'heard from her niece'),
      topic('What have you been doing at home?', 'I have been sorting old photographs into an album.', ['activity.hobby'], 'A photo album', 'has been sorting photographs'),
    ],
  },
  { // Lives with his wife; likes books and family visits at the weekend.
    feeling: [
      line('Very well, thank you. I have been reading in the garden.', ['body.feeling_well'], 'Feels well.', 'feels well'),
      line('Good, thank you. I slept well.', ['sleep.slept_well'], 'Slept well.', 'slept well'),
      line('A little tired. The grandchildren were here all weekend.', ['body.tired'], 'A little tired after a busy weekend.', 'is a little tired'),
    ],
    meals: [
      line('My wife made curry rice last night, and there was plenty.', ['food.ate_well'], 'Curry rice for dinner.', 'ate well'),
      line('Toast and marmalade for breakfast, and a sandwich for lunch.', ['food.ate_well'], 'Toast and a sandwich.', 'ate well'),
      line('I cooked an omelette for lunch. I am getting better at it.', ['food.cooked'], 'Cooked an omelette for lunch.', 'cooked lunch'),
    ],
    topics: [
      topic('What are you reading at the moment?', 'A history of the old railways. I am about halfway through.', ['activity.hobby'], 'A book about railways', 'is reading about railways'),
      topic('Is your family visiting this weekend?', 'Yes, my son and the two grandchildren are coming on Saturday.', ['social.family_contact', 'mood.looking_forward'], 'A family visit on Saturday', 'is looking forward to a family visit'),
      topic('Did you go out yesterday?', 'I went to the library to return two books and borrowed three more.', ['activity.went_out'], 'The library', 'went to the library'),
      topic('Have you talked to anyone today?', 'My neighbor and I chatted over the fence about the autumn leaves.', ['social.saw_friends'], 'A chat with his neighbor', 'chatted with his neighbor'),
    ],
  },
  { // Lives alone; calls are paused while she stays with her daughter's family.
    feeling: [
      line('Quite well, thank you.', ['body.feeling_well'], 'Feels well.', 'feels well'),
      line('Good, thank you. I slept well.', ['sleep.slept_well'], 'Slept well.', 'slept well'),
      line('I am well. I am busy getting ready for my trip.', ['body.feeling_well', 'mood.looking_forward'], 'Feels well and looks forward to her trip.', 'feels well'),
    ],
    meals: [
      line('I had soup and bread for lunch.', ['food.ate_well'], 'Soup and bread for lunch.', 'ate well'),
      line('I made rice balls this morning and took some to my friend.', ['food.cooked'], 'Made rice balls.', 'made rice balls'),
      line('A banana and yogurt for breakfast, and noodles at lunch.', ['food.ate_well'], 'A light breakfast and noodles.', 'ate well'),
    ],
    topics: [
      topic('Have you heard from your daughter?', 'She rang last night. We are planning my visit to her family.', ['social.family_contact'], 'Planning a visit to her daughter', 'is planning a visit to her daughter'),
      topic('Did you go out today?', 'I went to the post office and then had tea with my friend.', ['social.saw_friends', 'activity.went_out'], 'Tea with a friend', 'had tea with a friend'),
      topic('What have you been doing at home?', 'I have been knitting a scarf for my granddaughter.', ['activity.hobby'], 'Knitting a scarf', 'is knitting a scarf'),
      topic('Have you been for a walk lately?', 'I walked along the river this afternoon. The leaves are turning red.', ['activity.walk'], 'A walk by the river', 'walked by the river'),
    ],
  },
];

/** Healthy patient 1's meals in the latest two calls, and patient 3's in the latest. */
const poorMeals: Record<string, Line> = {
  '0:0': line('I have had very little to eat for two days. I just do not feel like eating.', ['food.ate_little'], 'Has eaten very little for two days and has no appetite.', 'has hardly eaten'),
  '0:1': line('Not much since yesterday. Some tea and a few crackers. I am not very hungry.', ['food.ate_little'], 'Only tea and crackers since yesterday; not very hungry.', 'has eaten little'),
  '2:0': line('I only had a small breakfast today. I was not very hungry this morning.', ['food.ate_little'], 'Only a small breakfast today.', 'had a small breakfast'),
};
/** The last call before patient 5's pause. */
const awayTopic = topic('Are you still going to stay with your daughter?',
  'Yes, she is picking me up tomorrow morning. I will be with her family for two weeks, so there is no need to call me while I am away.',
  ['social.family_contact', 'mood.looking_forward'], 'Two weeks with her daughter’s family', 'is going to stay with her daughter');

const concernTags = new Set<WellbeingTagId>(['food.ate_little', 'body.tired', 'sleep.slept_badly']);
const ack = (l: Line, day: number) => l.tags.some((t) => concernTags.has(t))
  ? l.tags.includes('food.ate_little') ? 'I am sorry to hear that. I will let your care team know.' : 'I hope you can rest a little today.'
  : ['That is good to hear.', 'That sounds lovely.', 'I am glad to hear it.'][day % 3]!;
const greeting = (callTime: string) => {
  const hour = Number(callTime.slice(0, 2));
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};

/** Speaking time: roughly 2.6 words a second for Hachi, 2.2 for the patient. */
function timed(lines: { speaker: Turn['speaker']; text: string }[], answerGapMs: number): Turn[] {
  let at = 1500;
  return lines.map(({ speaker, text }) => {
    const words = text.split(/\s+/).length;
    const startMs = at + (speaker === 'resident' ? answerGapMs : 700);
    const endMs = startMs + Math.round((words / (speaker === 'resident' ? 2.2 : 2.6)) * 1000);
    at = endMs;
    return { speaker, text, startMs, endMs };
  });
}

/** One demo call: greeting and how they feel, meals, one more topic, goodbye. */
function demoCall(i: number, day: number, first: string, callTime: string, last: boolean) {
  const talk = talks[i]!;
  const feeling = talk.feeling[(day + i) % talk.feeling.length]!;
  const meals = poorMeals[`${i}:${day}`] ?? talk.meals[(day * 2 + i) % talk.meals.length]!;
  const more = last ? awayTopic : talk.topics[day % talk.topics.length]!;
  const goodbye = last
    ? `Thank you, ${first}. I will let your care team know, and we will call again when you are home. Enjoy your stay. Goodbye.`
    : `Thank you, ${first}. I will call again tomorrow at the usual time. Goodbye.`;
  // Patient 2's recent answers come noticeably later than usual (the R3 case).
  const answerGapMs = i === 1 && day < 3 ? 2900 : 1300;
  const transcript = timed([
    { speaker: 'agent', text: `${greeting(callTime)}, ${first}. This is Hachi with your daily call. How are you feeling today?` },
    { speaker: 'resident', text: feeling.say },
    { speaker: 'agent', text: `${ack(feeling, day)} What have you had to eat today?` },
    { speaker: 'resident', text: meals.say },
    { speaker: 'agent', text: `${ack(meals, day + 1)} ${more.ask}` },
    { speaker: 'resident', text: more.say },
    { speaker: 'agent', text: goodbye },
  ], answerGapMs);
  const tags: CallTag[] = [[feeling, 1], [meals, 3], [more, 5]].flatMap(([l, turn]) =>
    (l as Line).tags.map((id) => ({ id, turn: turn as number, basis: 'said' as const, confidence: 0.9 })));
  const gist = [feeling.gist, meals.gist, more.gist];
  const headline = `${first} ${gist.slice(0, -1).join(', ')} and ${gist.at(-1)}.`;
  return { transcript, tags, headline, poorFood: meals.tags.includes('food.ate_little'),
    summary: { health: feeling.note, meals: meals.note, topics: [more.topic] }, mealTurn: transcript[3]! };
}

export interface DemoViewer { uid: string; email: string; name?: string }
export interface DemoData {
  organizations: Organization[]; memberships: Membership[]; residents: Resident[];
  calls: CallRecord[]; cases: StoredCase[];
}

export function buildDemoData(now: Date, viewer?: DemoViewer): DemoData {
  const result: DemoData = { organizations: [], memberships: [], residents: [], calls: [], cases: [] };
  const at = now.toISOString();
  const joined = new Date(now.getTime() - 60 * DAY).toISOString();
  const portraits: ResidentPortrait[] = ['grandmother-2', 'grandfather-1', 'grandmother-1', 'grandfather-4', 'grandmother-4'];
  const roles = ['owner', 'admin', 'member', 'member'] as const;
  for (const [companyIndex, company] of companies.entries()) {
    const orgId = `demo-company-${company.key}`;
    result.organizations.push({ id: orgId, name: company.name, timeZone: zone, status: 'active',
      // Hosted demo organizations deliberately remain unverified: no outbound contact.
      billing: { plan: 'trial', email: `billing@${company.key}.example.invalid`, limits: { residents: 20, members: 10 } },
      createdAt: joined, createdBy: DEMO_SEED, updatedAt: at });
    const members = company.staff.map((name, i): Membership => ({
      orgId, uid: `demo-${company.key}-${i + 1}`, name,
      email: `${name.toLowerCase().replaceAll(' ', '.')}@${company.key}.example.invalid`,
      role: roles[i]!, status: 'active', joinedAt: new Date(Date.parse(joined) + i * DAY).toISOString(), updatedAt: at,
    }));
    result.memberships.push(...members);
    if (viewer && !members.some((m) => m.uid === viewer.uid)) {
      result.memberships.push({ ...viewer, orgId, role: 'admin', status: 'active', joinedAt: joined, updatedAt: at });
    }
    for (const [i, name] of company.patients.entries()) {
      const id = `demo-${company.key}-patient-${i + 1}`;
      const owner = members[i % members.length]!;
      const callTime = company.times[i]!;
      const resident: Resident = {
        id, orgId, name, preferredName: name.split(' ')[0]!, portrait: portraits[i]!, phone: '',
        channel: 'pstn', callTime, timeZone: zone, synthetic: true, active: i !== 4,
        vulnerability: { livesAlone: i % 2 === 0, hasCloseSupporter: i !== 1, needsCare: i === 1, chronicConditions: [] },
        householdNotes: ['Enjoys gardening and chats with a neighbor most afternoons.', 'Prefers a call after breakfast and the morning newspaper.',
          'Visits the community center on Wednesdays.', 'Likes discussing books and weekend family visits.', 'Daily calls are paused while staying with family.'][i]!,
        owner: { uid: owner.uid, name: owner.name!, email: owner.email, since: joined },
        staff: { uid: owner.uid, name: owner.name!, phone: '', email: owner.email },
        familyLookup: [], familyAccess: [],
        callConsent: { accepted: true, noticeVersion: PRIVACY_NOTICE.version, recordedAt: joined, recordedBy: DEMO_SEED },
        consent: { shareMood: true, recordedAt: joined, recordedBy: DEMO_SEED },
        serviceStartedAt: joined, createdAt: joined, updatedAt: at,
      };
      result.residents.push(resident);
      const todayCall = zonedTimeToUtc(localDate(now, zone), callTime, zone);
      // Only completed past calls. History follows each patient's schedule, even before today's slot.
      const latest = new Date(todayCall.getTime() + 240_000 <= now.getTime() ? todayCall.getTime() : todayCall.getTime() - DAY);
      const concern = i < 3;
      const paused = !resident.active;
      let latestMeal: Turn | undefined;
      for (let day = 0; day < 7; day++) {
        // A paused patient's history stops at the call where they said they were going away.
        const startedAt = new Date(latest.getTime() - (day + (paused ? 3 : 0)) * DAY).toISOString();
        const call = demoCall(i, day, resident.preferredName!, callTime, paused && day === 0);
        const durationSec = Math.ceil(call.transcript.at(-1)!.endMs / 1000) + 2;
        const endedAt = new Date(Date.parse(startedAt) + durationSec * 1000).toISOString();
        if (day === 0) latestMeal = call.mealTurn;
        result.calls.push({ id: `demo-call-${day + 1}`, residentId: id, source: 'imported', synthetic: true,
          status: 'completed', channel: 'pstn', startedAt, endedAt, durationSec, createdAt: startedAt,
          localDate: localDate(new Date(startedAt), zone), analysisPending: false,
          summary: call.summary, familySummary: call.summary,
          transcript: call.transcript,
          wellbeing: { tags: call.tags, domains: domainStates(call.tags.map((t) => t.id)), headline: call.headline },
          analysis: { at: endedAt, turns: call.transcript.length, intake: { date: localDate(new Date(startedAt), zone), status: call.poorFood ? 'poor' : 'normal' },
            memory: { topics: call.summary.topics, plans: [], likes: [] } },
        });
      }
      if (concern) {
        const urgency: Urgency = i === 0 ? 'urgent' : i === 1 ? 'action' : 'watch';
        const rule = i === 1 ? 'R3' as const : 'R2' as const;
        const summary = i === 0 ? 'Very little to eat for two days.' : i === 1 ? 'Taking longer to answer than their usual pattern.' : 'A small breakfast; check again at the next call.';
        result.cases.push({ id: `demo-${company.key}-case-${i + 1}`, orgId, residentId: id, rule, autoUrgency: urgency,
          status: i === 0 && companyIndex === 1 ? 'in_progress' : 'open',
          firstDetectedAt: latest.toISOString(), updatedAt: latest.toISOString(), notifications: [],
          detections: [{ residentId: id, rule, urgency, confidence: 0.9, detectedAt: latest.toISOString(), summary,
            evidence: i === 1 ? [] : [{ callId: 'demo-call-1', quote: i === 0 ? 'I have had very little to eat for two days.' : 'I only had a small breakfast today.', startMs: latestMeal!.startMs, endMs: latestMeal!.endMs }] }],
        });
      }
    }
  }
  return result;
}
