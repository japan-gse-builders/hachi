import { dateLocale, getLang, t } from './i18n';
import type { Severity } from './signals';
import type { DomainState, FamilyDashboard, FamilyGlance, LifeDomain, StaffTag, TagTrend } from './types';

/** Getters, so the label is read in the language of the moment rather than the one at load. */
const domain = (key: LifeDomain, en: string, ja: string) => ({ key, get label() { return t(en, ja); } });

export const LIFE_DOMAINS: { key: LifeDomain; label: string }[] = [
  domain('body', 'Body', '体調'),
  domain('food', 'Food', '食事'),
  domain('sleep', 'Sleep', '睡眠'),
  domain('mood', 'Mood', '気分'),
  domain('social', 'Social', '交流'),
  domain('activity', 'Activity', '活動'),
];

/**
 * `nodata`: the call connected but was analysed before tags existed. `notes`: it connected and
 * Hachi's notes are not ready, which is on our side. `missed`: tried, did not get through.
 * `nocall`: nothing was tried. `notyet`: today's call has not been made. None of them reads as good.
 */
export type CellState = DomainState | 'nodata' | 'notes' | 'missed' | 'nocall' | 'notyet' | 'notshared';

/**
 * Colour is never the only signal: every state has a symbol and a word. `sev` picks the colour, and
 * a state with a staff indicator uses that indicator's symbol (`SEVERITY`), so `?` is always ours.
 */
const state = (symbol: string, en: string, ja: string, tone: string, sev: Severity) => ({ symbol, get word() { return t(en, ja); }, tone, sev });

export const STATES: Record<CellState, { symbol: string; word: string; tone: string; sev: Severity }> = {
  good: state('✓', 'Good', '良好', 'good', 'good'),
  mixed: state('~', 'Some concern', '少し気がかり', 'mixed', 'soon'),
  concern: state('!', 'Worth a call', '連絡をおすすめ', 'concern', 'today'),
  unmentioned: state('–', 'Not talked about', '話に出なかった', 'quiet', 'none'),
  nodata: state('–', 'No details', '詳細なし', 'quiet', 'none'),
  notes: state('?', 'Notes not ready', 'メモ準備中', 'notes', 'system'),
  missed: state('×', "Didn't get through", 'つながらなかった', 'missed', 'none'),
  nocall: state('·', 'No call', '電話なし', 'nocall', 'none'),
  notyet: state('○', 'Not called yet', 'まだ電話前', 'notyet', 'none'),
  notshared: state('–', 'Not shared', '共有なし', 'quiet', 'none'),
};

export const LEGEND: CellState[] = ['good', 'mixed', 'concern', 'unmentioned', 'notes', 'missed', 'nocall', 'notyet'];

const JAPAN = 'Asia/Tokyo';
export function familyDate(d: Date, timeZone = JAPAN): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const { year, month, day } = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${year}-${month}-${day}`;
}
export const familyTime = (d: Date, timeZone = JAPAN) => new Intl.DateTimeFormat(dateLocale(), { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
const DAY = 86_400_000;

/** `date` is a resident-local YYYY-MM-DD. */
export function dayLabel(date: string): string {
  return new Intl.DateTimeFormat(dateLocale(), { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${date}T00:00:00Z`));
}

export function dayOfMonth(date: string): string {
  return String(Number(date.slice(8, 10)));
}

function relativeDay(iso: string, now: Date, timeZone = JAPAN): string {
  const day = familyDate(new Date(iso), timeZone);
  const today = familyDate(now, timeZone);
  const midnight = Date.parse(`${today}T00:00:00Z`);
  if (day === today) return 'today';
  if (day === new Date(midnight - DAY).toISOString().slice(0, 10)) return 'yesterday';
  if (day === new Date(midnight + DAY).toISOString().slice(0, 10)) return 'tomorrow';
  return dayLabel(day);
}

const RELATIVE: Record<string, [string, string]> = {
  today: ['today', '今日'],
  yesterday: ['yesterday', '昨日'],
  tomorrow: ['tomorrow', '明日'],
};

/** `relativeDay` for display; the English keys it returns are compared, so they stay as they are. */
function dayWord(day: string): string {
  const word = RELATIVE[day];
  return word ? t(...word) : day;
}

/** "Today's call, 10:02", "Yesterday's call, 10:02" or "Latest call, 3 Oct, 10:02" (Japan time). */
export function latestCallLabel(startedAt: string, now: Date, timeZone = JAPAN): string {
  const time = familyTime(new Date(startedAt), timeZone);
  const day = relativeDay(startedAt, now, timeZone);
  if (day === 'today') return t(`Today's call, ${time}`, `今日の電話（${time}）`);
  if (day === 'yesterday') return t(`Yesterday's call, ${time}`, `昨日の電話（${time}）`);
  return t(`Latest call, ${day}, ${time}`, `最近の電話（${day} ${time}）`);
}

export function nextCallLabel(nextCallAt: string | null, now: Date, timeZone = JAPAN): string {
  if (!nextCallAt) return t('No upcoming call', '予定されている電話はありません');
  const day = relativeDay(nextCallAt, now, timeZone);
  const zone = timeZone === JAPAN ? t('Japan time', '日本時間') : timeZone.replaceAll('_', ' ');
  const time = familyTime(new Date(nextCallAt), timeZone);
  return t(`${day.charAt(0).toUpperCase() + day.slice(1)}, ${time} (${zone})`, `${dayWord(day)} ${time}（${zone}）`);
}

/** "Today's call is at 10:00." while today's call is still to come; '' otherwise. */
export function todayCallNote(nextCallAt: string | null, now: Date, timeZone = JAPAN): string {
  if (!nextCallAt || Date.parse(nextCallAt) <= now.getTime() || relativeDay(nextCallAt, now, timeZone) !== 'today') return '';
  const time = familyTime(new Date(nextCallAt), timeZone);
  return t(`Today's call is at ${time}.`, `今日の電話は ${time} の予定です。`);
}

/** An older API gives us only finished calls and the schedule. */
export function familyToday(data: FamilyDashboard, now: Date): NonNullable<FamilyDashboard['today']> {
  if (data.today) return data.today;
  const date = familyDate(now, data.timeZone);
  const calls = data.calls.filter((c) => Date.parse(c.startedAt) <= now.getTime() && familyDate(new Date(c.startedAt), data.timeZone) === date);
  const talked = calls.find((c) => c.connected);
  if (talked) return { status: 'talked', at: talked.startedAt };
  if (calls[0]) return { status: 'interrupted', at: calls[0].startedAt };
  if (!data.nextCallAt) return { status: 'paused', at: null };
  return { status: todayCallNote(data.nextCallAt, now, data.timeZone) ? 'before_call' : 'waiting', at: null };
}

const TITLES = /(?:^|\s)(?:Mr|Mrs|Ms|Dr|St|Mt)\.$/;

/** The first sentence of generated text, so the headline stays one line of news. */
export function firstSentence(text: string | null | undefined): string {
  const s = (text ?? '').trim();
  const fullStop = s.search(/[。！？](?=.)/);
  if (fullStop >= 0) return s.slice(0, fullStop + 1);
  for (const m of s.matchAll(/[.!?](?=\s+["'(A-Z])/g)) {
    const end = m.index + 1;
    if (!TITLES.test(s.slice(0, end))) return s.slice(0, end);
  }
  return s;
}

type GlanceDay = FamilyGlance['days'][number];
type FamilyCall = FamilyDashboard['calls'][number];

export type DayKind = 'reached' | 'missed' | 'notyet' | 'nocall';

export interface FamilyDay extends GlanceDay {
  kind: DayKind;
  isToday: boolean;
  /** A call connected that day but Hachi's notes on it are not ready. */
  notesPending: boolean;
}

/** History uses the same resident-local date as the daily schedule. */
export function familyDays(days: readonly GlanceDay[], calls: readonly FamilyCall[], now: Date, callsActive: boolean, timeZone = JAPAN): FamilyDay[] {
  const dateOf = (c: FamilyCall) => familyDate(new Date(c.startedAt), timeZone);
  const tried = new Set(calls.filter((c) => !c.connected).map(dateOf));
  const unready = new Set(calls.filter((c) => c.connected && c.notesPending).map(dateOf));
  const today = familyDate(now, timeZone);
  return days.map((d, i) => {
    const isToday = i === days.length - 1 && d.date === today;
    const kind: DayKind = d.domains ? 'reached' : tried.has(d.date) ? 'missed' : isToday && callsActive ? 'notyet' : 'nocall';
    return { ...d, kind, isToday, notesPending: kind === 'reached' && !d.tagged && unready.has(d.date) };
  });
}

export function cellState(day: FamilyDay, key: LifeDomain): CellState {
  if (day.kind !== 'reached') return day.kind;
  if (!day.tagged || !day.domains) return day.notesPending ? 'notes' : 'nodata';
  return day.domains[key] ?? 'unmentioned';
}

/**
 * Days in a row, back from today, whose call was tried and did not get through. Today counts once
 * it has been tried; a day nothing was tried ends the count, as the staff screens count it.
 */
export function missedDays(days: readonly FamilyDay[]): number {
  let n = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    const kind = days[i]!.kind;
    if (kind === 'missed') n++;
    else if (kind !== 'notyet') break;
  }
  return n;
}

export interface FamilyLevel {
  severity: Severity;
  word: string;
  detail: string;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The no-call ladder for families: green, then yellow, then orange. Red is kept for alerts. */
function reachSeverity(missed: number): Severity {
  return missed <= 0 ? 'good' : missed === 1 ? 'soon' : 'today';
}

/** "Talked today, 10:02" while calls get through; "Last talked 3 Oct, 10:02" once they stop. */
export function lastTalkedLevel(lastAt: string | null, missed: number, now: Date, timeZone = JAPAN): FamilyLevel {
  if (!lastAt) {
    return {
      severity: missed > 0 ? 'today' : 'none',
      word: t('No call in two weeks', 'この 2 週間、電話がつながっていません'),
      detail: t('No call has got through in the last two weeks.', 'この 2 週間、電話が一度もつながっていません。'),
    };
  }
  const day = relativeDay(lastAt, now, timeZone);
  const time = familyTime(new Date(lastAt), timeZone);
  const when = t(`${day}, ${time}`, `${dayWord(day)} ${time}`);
  if (missed > 0) {
    return {
      severity: reachSeverity(missed),
      word: t(`Last talked ${when}`, `最後に話したのは ${when} です`),
      detail: t(`No call has got through for ${plural(missed, 'day')}.`, `${missed} 日間、電話がつながっていません。`),
    };
  }
  const recent = ['today', 'yesterday'].includes(day);
  return { severity: recent ? 'good' : 'none', word: t(`Talked ${when}`, `${when} にお話ししました`), detail: '' };
}

const RANK: Severity[] = ['emergency', 'today', 'soon', 'system', 'monitor', 'none', 'good'];
const worse = (a: Severity, b: Severity) => (RANK.indexOf(a) <= RANK.indexOf(b) ? a : b);

function listWords(names: string[]): string {
  if (getLang() === 'ja') return names.join('、');
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

export interface FamilyStatus {
  severity: Severity;
  title: string;
  body: string;
  /** The page leads with the care team's number, rather than keeping it further down. */
  askCareTeam: boolean;
}

export interface FamilyStatusInput {
  name: string;
  latest: FamilyGlance['latest'];
  days: readonly FamilyDay[];
  shareMood: boolean;
  callsActive: boolean;
  /** Any call, connected or not, in the window. */
  anyCalls: boolean;
  latestNotesPending: boolean;
  now: Date;
}

function latestCallStatus(i: FamilyStatusInput): Omit<FamilyStatus, 'askCareTeam'> {
  const latest = i.latest!;
  const headline = firstSentence(latest.headline);
  if (!latest.domains) {
    return i.latestNotesPending
      ? {
          severity: 'system',
          title: t('Notes on the latest call are not ready yet', '最新の電話のメモはまだ準備中です'),
          body: t(`Hachi talked with ${i.name}. What came up will show here once it is ready.`, `Hachi は ${i.name} さんとお話ししました。話した内容は、準備ができしだいここに表示されます。`),
        }
      : { severity: 'none', title: t('No details from the latest call', '最新の電話の詳しい内容はありません'), body: headline };
  }
  const domains = latest.domains;
  const shown = LIFE_DOMAINS.filter((d) => d.key !== 'mood' || i.shareMood);
  const areas = (s: DomainState) => shown.filter((d) => domains[d.key] === s).map((d) => d.label);
  const concern = areas('concern');
  if (concern.length) {
    return {
      severity: 'today',
      title: t('Worth a call', '一度お電話してみてください'),
      body: headline || t(`${listWords(concern)} may be worth asking about.`, `${listWords(concern)}について、聞いてみるとよいかもしれません。`),
    };
  }
  const mixed = areas('mixed');
  if (mixed.length) {
    return {
      severity: 'soon',
      title: t('Mostly well', 'おおむねお元気です'),
      body: headline || t(`A little concern about ${listWords(mixed).toLowerCase()}.`, `${listWords(mixed)}について、少し気になる点があります。`),
    };
  }
  const good = areas('good');
  if (good.length) {
    return {
      severity: 'good',
      title: t('All seemed well', '特に変わりはなさそうです'),
      body: headline || t(`${listWords(good)} sounded fine.`, `${listWords(good)}は問題なさそうでした。`),
    };
  }
  return {
    severity: 'none',
    title: t('Nothing much came up', '特に話題に上ったことはありません'),
    body: headline || t('"Not talked about" does not mean all is well.', '「話に出なかった」は、問題がないという意味ではありません。'),
  };
}

const RECAP: Partial<Record<Severity, [string, string]>> = {
  today: ['something came up worth asking about', '聞いてみたほうがよさそうなことがありました'],
  soon: ['mostly well, with a little to ask about', 'おおむねお元気で、少し聞いてみたいことがありました'],
  good: ['all seemed well', '特に変わりはなさそうでした'],
  system: ['the notes are not ready yet', 'メモはまだ準備中です'],
};

/** One state for "how is she": the latest call, unless calls have stopped getting through since. */
export function familyStatus(i: FamilyStatusInput): FamilyStatus {
  if (!i.latest) {
    if (!i.anyCalls) {
      return i.callsActive
        ? {
            severity: 'none',
            title: t('No calls yet', 'まだ電話はありません'),
            body: t(`How ${i.name} is will show here after the first call.`, `${i.name} さんのご様子は、最初の電話のあとにここに表示されます。`),
            askCareTeam: false,
          }
        : {
            severity: 'none',
            title: t('Daily calls are paused', '毎日の電話はお休み中です'),
            body: t('The care team can tell you when they start again.', '再開の時期は、ケアチームにお問い合わせください。'),
            askCareTeam: false,
          };
    }
    return i.callsActive
      ? {
          severity: 'today',
          title: t(`No call has reached ${i.name} in the last two weeks`, `この 2 週間、${i.name} さんに電話がつながっていません`),
          body: t('Hachi keeps trying each day, and the care team can see this too.', 'Hachi は毎日おかけしています。この状況はケアチームにも伝わっています。'),
          askCareTeam: true,
        }
      : {
          severity: 'none',
          title: t('Daily calls are paused', '毎日の電話はお休み中です'),
          body: t(`No call reached ${i.name} in the last two weeks.`, `この 2 週間、${i.name} さんに電話はつながりませんでした。`),
          askCareTeam: false,
        };
  }
  const call = latestCallStatus(i);
  const missed = missedDays(i.days);
  if (missed === 0) return { ...call, askCareTeam: call.severity === 'today' };
  const severity = worse(reachSeverity(missed), call.severity);
  const today = i.days.at(-1);
  const title =
    missed > 1
      ? t(`No call has reached ${i.name} for ${missed} days`, `${missed} 日間、${i.name} さんに電話がつながっていません`)
      : today?.isToday && today.kind === 'missed'
        ? t(`No call has got through to ${i.name} today`, `今日は ${i.name} さんに電話がつながっていません`)
        : t(`No call reached ${i.name} yesterday`, `昨日は ${i.name} さんに電話がつながりませんでした`);
  const last = relativeDay(i.latest.startedAt, i.now);
  const recap = t(...(RECAP[call.severity] ?? ['nothing much came up', '特に話題に上ったことはありませんでした']));
  return {
    severity,
    title,
    body: t(
      `Last talked ${last}: ${recap}. Hachi will keep trying, and the care team can see this too.`,
      `最後にお話ししたのは${dayWord(last)}で、${recap}。Hachi はこれからもおかけします。この状況はケアチームにも伝わっています。`,
    ),
    askCareTeam: severity === 'today',
  };
}

export interface AreaTile {
  key: LifeDomain;
  label: string;
  state: CellState;
}

/** All six areas from the latest call. Mood without the resident's agreement reads "Not shared". */
export function latestAreas(latest: NonNullable<FamilyGlance['latest']>, shareMood: boolean, notesPending: boolean): AreaTile[] {
  return LIFE_DOMAINS.map((d) => ({
    ...d,
    state: d.key === 'mood' && !shareMood ? 'notshared' : latest.domains ? (latest.domains[d.key] ?? 'unmentioned') : notesPending ? 'notes' : 'nodata',
  }));
}

export function trendCount(trend: TagTrend): string {
  return t(
    `${trend.last} of last ${trend.lastCalls} call${trend.lastCalls === 1 ? '' : 's'}`,
    `直近 ${trend.lastCalls} 回の電話のうち ${trend.last} 回`,
  );
}

export function trendChange(trend: TagTrend): string {
  if (trend.direction === null) return '';
  if (trend.direction === 'same') return t('about the same as before', '以前とほぼ同じ');
  return t(
    `${trend.direction === 'more' ? 'more' : 'less'} often (was ${trend.previous} of ${trend.previousCalls})`,
    `以前より${trend.direction === 'more' ? '増えています' : '減っています'}（以前は ${trend.previousCalls} 回中 ${trend.previous} 回）`,
  );
}

/** A good sign coming up less, or a concern more, is worse news even though the sign itself is good. */
export function trendTurn(trend: TagTrend): 'better' | 'worse' | null {
  if (trend.direction !== 'more' && trend.direction !== 'less') return null;
  return (trend.direction === 'more') === (trend.polarity === 'positive') ? 'better' : 'worse';
}

/** One-offs stay muted; patterns stand out. */
export function isOneOff(trend: TagTrend): boolean {
  return trend.last <= 1;
}

const AUDIENCE: Record<StaffTag['audience'], [string, string] | null> = {
  family: null,
  family_with_consent: ['family only with consent', 'ご家族へは同意がある場合のみ'],
  staff: ['staff only', 'スタッフのみ'],
};

const BASIS: Record<StaffTag['basis'], [string, string]> = {
  said: ['said', '発言'],
  inferred: ['inferred', '推定'],
};

export function staffTagLine(tag: StaffTag): string {
  const audience = AUDIENCE[tag.audience];
  const basis = BASIS[tag.basis] ? t(...BASIS[tag.basis]) : tag.basis;
  return [tag.label, `${basis} ${Math.round(tag.confidence * 100)}%`, t(`turn ${tag.turn}`, `発話 ${tag.turn}`), audience && t(...audience)].filter(Boolean).join(' · ');
}
