import { dayLabel, latestCallLabel, LIFE_DOMAINS, STATES } from './glance';
import { dateLocale, getLang, t } from './i18n';
import { speechCharts } from './speech';
import type {
  CaseDetail,
  DomainState,
  DomainStates,
  IncompleteAnalyses,
  LifeDomain,
  ReachSummary,
  ResidentSignals,
  SpeechStatus,
} from './types';

/**
 * One meaning per colour. Red, orange, yellow and gray say how worried to be; green is good or done;
 * `system` (blue, dashed) is a problem on our side rather than a finding about the resident; `none`
 * is no data or not talked about, and is never drawn as good.
 */
export type Severity = 'emergency' | 'today' | 'soon' | 'monitor' | 'good' | 'system' | 'none';

/** The word is read when it is used, so it is always in the current language. */
const sev = (symbol: string, en: string, ja: string) => ({
  symbol,
  get label() {
    return t(en, ja);
  },
});

/** Colour is never the only signal: every severity has a symbol and a word. Listed in key order. */
export const SEVERITY: Record<Severity, { readonly symbol: string; readonly label: string }> = {
  emergency: sev('!!', 'Act now', '緊急'),
  today: sev('!', 'Review today', '至急'),
  soon: sev('~', 'Review soon', '要対応'),
  monitor: sev('•', 'Monitor', '経過観察'),
  good: sev('✓', 'Good', '良好'),
  system: sev('?', 'Not checked', '未確認'),
  none: sev('–', 'No data', 'データなし'),
};

export const SEVERITIES = Object.keys(SEVERITY) as Severity[];

/** Most worrying first. Unknowns outrank good, so a resident nobody knows about never sorts with the fine ones. */
export const SEVERITY_RANK: readonly Severity[] = ['emergency', 'today', 'soon', 'system', 'monitor', 'none', 'good'];

/** Most worrying first, for `Array.prototype.sort`, which keeps equals in the order they came. */
export function bySeverity(a: Severity, b: Severity): number {
  return SEVERITY_RANK.indexOf(a) - SEVERITY_RANK.indexOf(b);
}

export function worstSeverity(list: readonly Severity[]): Severity {
  return list.reduce<Severity>((a, s) => (bySeverity(s, a) < 0 ? s : a), list.length ? 'good' : 'none');
}

/** A severity with the word shown beside it and a sentence for the tooltip ('' when there is none). */
export interface Level {
  severity: Severity;
  word: string;
  detail: string;
}

const own = <T>(table: Record<string, T>, key: string | null | undefined): T | undefined =>
  key != null && Object.hasOwn(table, key) ? table[key] : undefined;

const URGENCY: Record<string, Severity> = { emergency: 'emergency', urgent: 'today', action: 'soon', watch: 'monitor' };

/** Case urgency as the API sends it; the API's `urgencyLabel` stays the word. */
export function urgencySeverity(urgency: string | null | undefined): Severity {
  return own(URGENCY, urgency) ?? 'none';
}

const DOMAIN: Record<DomainState, Severity> = { good: 'good', mixed: 'soon', concern: 'today', unmentioned: 'none' };

export function domainLevel(state: DomainState | undefined, detail = ''): Level {
  const s = state ?? 'unmentioned';
  return { severity: DOMAIN[s], word: STATES[s].word, detail };
}

const SPEECH: Record<SpeechStatus, { severity: Severity; word: [string, string]; detail: [string, string] }> = {
  usual: { severity: 'good', word: ['As usual', 'いつもどおり'], detail: ['Within their usual range.', 'いつもの範囲内です。'] },
  slight_change: {
    severity: 'monitor',
    word: ['Slight change', 'わずかな変化'],
    detail: ['A slight change from how they usually speak.', 'いつもの話し方からわずかに変化しています。'],
  },
  clear_change: {
    severity: 'soon',
    word: ['Clear change', 'はっきりした変化'],
    detail: ['A clear change from how they usually speak.', 'いつもの話し方からはっきり変化しています。'],
  },
  no_baseline: {
    severity: 'none',
    word: ['No usual range yet', 'いつもの範囲は未設定'],
    detail: ['Their usual range is set from the first 4 weeks of calls.', 'いつもの範囲は、最初の 4 週間の通話から決まります。'],
  },
  insufficient_recent: {
    severity: 'none',
    word: ['Too few calls', '通話が不足'],
    detail: ['Too few recent calls could be measured to compare.', '最近の通話のうち測定できたものが少なく、比較できません。'],
  },
};

export function speechLevel(status: SpeechStatus | undefined): Level {
  const s = own(SPEECH, status);
  return s ? { severity: s.severity, word: t(...s.word), detail: t(...s.detail) } : { severity: 'none', word: t('No data', 'データなし'), detail: '' };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** `unchecked` as `ResidentSignals.unchecked`; undefined when nobody has said. */
export function checkedLevel(unchecked: number | undefined): Level {
  if (unchecked === undefined) return { severity: 'none', word: t('Not known', '不明'), detail: '' };
  if (unchecked <= 0) {
    return { severity: 'good', word: t('All checked', 'すべて確認済み'), detail: t('Hachi finished checking every recent call.', 'Hachi は最近の通話をすべて確認しました。') };
  }
  return {
    severity: 'system',
    word: t(`${unchecked} not checked`, `未確認 ${unchecked} 件`),
    detail: t(
      `${plural(unchecked, 'recent call')} not fully checked. That is not the same as nothing wrong.`,
      `最近の通話 ${unchecked} 件の確認が終わっていません。問題がないという意味ではありません。`,
    ),
  };
}

const TZ = 'Asia/Tokyo';
const DAY = 86_400_000;
const localDate = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
const clock = (d: Date) => new Intl.DateTimeFormat(dateLocale(), { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
const dayMs = (date: string) => Date.parse(`${date}T00:00:00Z`);
const shiftDate = (date: string, days: number) => new Date(dayMs(date) + days * DAY).toISOString().slice(0, 10);

/** Whole Japan-time calendar days from `iso` to `now`. */
function daysSince(iso: string, now: Date): number {
  return Math.round((dayMs(localDate(now)) - dayMs(localDate(new Date(iso)))) / DAY);
}

function reachedOn(iso: string, now: Date): string {
  const days = daysSince(iso, now);
  return days <= 0 ? t('today', '今日') : days === 1 ? t('yesterday', '昨日') : dayLabel(localDate(new Date(iso)));
}

/** `ReachSummary`, or an `UnreachedResident`, whose `missedDays` older servers leave out. */
export type ReachInput = Pick<ReachSummary, 'lastReachedAt' | 'ourFault'> & { missedDays?: number };

/**
 * The no-call ladder: reached = green, 1 day = yellow, 2 = orange, 3+ = red, and blue whenever the
 * latest miss was our fault. Without `missedDays` the days since `lastReachedAt` stand in, which
 * counts today before today's call is due.
 */
export function reachLevel(reach: ReachInput | undefined, now: Date): Level {
  if (!reach) return { severity: 'none', word: t('No call data', '通話データなし'), detail: '' };
  const last = reach.lastReachedAt;
  const missed = reach.missedDays ?? (last ? daysSince(last, now) : null);
  const detail = last
    ? t(`Last reached ${reachedOn(last, now)} at ${clock(new Date(last))}.`, `最後につながったのは ${reachedOn(last, now)} ${clock(new Date(last))} です。`)
    : t('No call has connected recently.', '最近つながった通話はありません。');
  if (reach.ourFault && missed !== 0) {
    return {
      severity: 'system',
      word: t('Call failed (our side)', '通話失敗（システム側）'),
      detail: t(
        `The last check-in failed on our side, so nothing is known about them. ${detail}`,
        `直近の電話はシステム側の不具合で失敗したため、ご様子はわかっていません。${detail}`,
      ),
    };
  }
  if (missed === null) return { severity: 'none', word: t('Not reached', '未接続'), detail };
  if (missed <= 0) {
    return last
      ? { severity: 'good', word: t(`Reached ${reachedOn(last, now)}`, `通話済み（${reachedOn(last, now)}）`), detail }
      : { severity: 'none', word: t('No calls yet', 'まだ通話なし'), detail };
  }
  return {
    severity: missed === 1 ? 'soon' : missed === 2 ? 'today' : 'emergency',
    word: t(`No call for ${plural(missed, 'day')}`, `${missed} 日間通話なし`),
    detail,
  };
}

export type IndicatorKey = LifeDomain | 'speech' | 'calls' | 'checked';

const WHAT: Record<IndicatorKey, [string, string]> = {
  body: ['Pain, tired, unwell, a fall', '痛み、疲れ、体調不良、転倒'],
  food: ['Ate little, skipped meals, not drinking', '食が細い、食事を抜いた、水分が少ない'],
  sleep: ['Slept badly, up at night', '眠れない、夜中に起きる'],
  mood: ['Low, worried, lonely', '落ち込み、不安、寂しさ'],
  social: ['Contact with family or friends', '家族や友人との交流'],
  activity: ['Went out, hobbies, chores', '外出、趣味、家事'],
  speech: ['How they answer, against their usual', '受け答えの様子（いつもと比べて）'],
  calls: ['When a call last got through', '最後に電話がつながった日時'],
  checked: ['Whether Hachi finished checking recent calls', 'Hachi が最近の通話を確認し終えたか'],
};

const OWN_NAMES: Partial<Record<IndicatorKey, [string, string]>> = {
  speech: ['Speech', '話し方'],
  calls: ['Calls', '通話'],
  checked: ['Checked', '確認'],
};

const KEYS: IndicatorKey[] = [...LIFE_DOMAINS.map((d) => d.key), 'speech', 'calls', 'checked'];

/** The nine indicators, in the one order every screen uses. Words are read when used, so they follow the language. */
export const INDICATORS: readonly { readonly key: IndicatorKey; readonly label: string; readonly what: string }[] = KEYS.map((key) => ({
  key,
  get label() {
    const own = OWN_NAMES[key];
    return own ? t(...own) : (LIFE_DOMAINS.find((d) => d.key === key)?.label ?? key);
  },
  get what() {
    return t(...WHAT[key]);
  },
}));

export interface Indicator extends Level {
  key: IndicatorKey;
  label: string;
}

function lifeLevel(s: ResidentSignals, key: LifeDomain, now: Date, shareMood: boolean): Level {
  if (key === 'mood' && !shareMood) {
    return { severity: 'none', word: t('Not shared', '共有なし'), detail: t('Mood is shown only with their agreement.', '気分は、ご本人の同意がある場合のみ表示します。') };
  }
  if (s.latestCallAt === null) return { severity: 'none', word: t('No call', '通話なし'), detail: t('No call has connected recently.', '最近つながった通話はありません。') };
  const from = s.latestCallAt ? `${latestCallLabel(s.latestCallAt, now)}${t('.', '。')}` : '';
  if (s.domains) return domainLevel(s.domains[key], from);
  return s.domains === null ? { severity: 'none', word: STATES.nodata.word, detail: from } : { severity: 'none', word: t('No data', 'データなし'), detail: '' };
}

/**
 * The nine indicators for one resident. Anything `signals` leaves out reads as no data. Pass
 * `shareMood: false` wherever mood needs the resident's agreement, as on the family screens.
 */
export function buildIndicators(signals: ResidentSignals | undefined, now: Date, { shareMood = true }: { shareMood?: boolean } = {}): Indicator[] {
  const s = signals ?? {};
  const level = (key: IndicatorKey): Level => {
    if (key === 'speech') return speechLevel(s.speech);
    if (key === 'calls') return reachLevel(s.reach, now);
    if (key === 'checked') return checkedLevel(s.unchecked);
    return lifeLevel(s, key, now, shareMood);
  };
  return INDICATORS.map((d) => ({ key: d.key, label: d.label, ...level(d.key) }));
}

/** For narrow spaces: the indicators worth a look, and one line for the rest. */
export function compactIndicators(list: readonly Indicator[]): { attention: Indicator[]; summary: { text: string; detail: string } | null } {
  const fine = list.filter((i) => i.severity === 'good');
  const unknown = list.filter((i) => i.severity === 'none');
  const names = (l: Indicator[]) => l.map((i) => i.label).join(t(', ', '、'));
  const ja = getLang() === 'ja';
  const parts = ja
    ? [fine.length && `良好 ${fine.length}`, unknown.length && `データなし ${unknown.length}`].filter(Boolean)
    : [fine.length && `${fine.length} fine`, unknown.length && `${unknown.length} no data`].filter(Boolean);
  const detail = ja
    ? [fine.length && `良好：${names(fine)}。`, unknown.length && `データなし：${names(unknown)}。`].filter(Boolean)
    : [fine.length && `Fine: ${names(fine)}.`, unknown.length && `No data: ${names(unknown)}.`].filter(Boolean);
  return {
    attention: list.filter((i) => i.severity !== 'good' && i.severity !== 'none'),
    summary: parts.length ? { text: parts.join(' · '), detail: detail.join(ja ? '' : ' ') } : null,
  };
}

/** Calls in the incomplete-analyses list for one resident; undefined when the list did not load. */
export function uncheckedFor(incomplete: IncompleteAnalyses | undefined, residentId: string): number | undefined {
  return incomplete?.items.filter((i) => i.residentId === residentId).length;
}

type CaseCall = CaseDetail['calls'][number];

function pickDomains(domains: Record<string, DomainState>): DomainStates {
  return Object.fromEntries(LIFE_DOMAINS.map((d) => [d.key, own(domains, d.key) ?? 'unmentioned'])) as DomainStates;
}

/**
 * As the API's unreached list counts, from the calls on the page. A day without any finished attempt
 * ends the count, except today, whose call may not be due yet. Staff-requested calls count only
 * when they connected. A connected call that broke on our side reads as reached: the page does not say.
 */
function caseReach(calls: readonly CaseCall[], now: Date): ReachSummary {
  const daily = calls.filter((c) => c.trigger !== 'staff' || c.status === 'completed');
  const lastReachedAt = daily.filter((c) => c.status === 'completed').map((c) => c.startedAt).sort().at(-1) ?? null;
  const today = localDate(now);
  let missedDays = 0;
  let ourFault = false;
  for (let back = 0; ; back++) {
    const onDay = daily.filter((c) => localDate(new Date(c.startedAt)) === shiftDate(today, -back));
    if (onDay.some((c) => c.status === 'completed')) break;
    const missed = onDay.filter((c) => c.status === 'no_answer' || c.status === 'failed').sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    if (!missed.length) {
      if (back === 0) continue;
      break;
    }
    if (missedDays === 0) ourFault = missed.at(-1)!.status === 'failed';
    missedDays++;
  }
  return { lastReachedAt, missedDays, ourFault };
}

/** An open R3 case is R3's own reading; otherwise the page's speech chart stands in for it. */
function caseSpeech(d: CaseDetail): SpeechStatus | undefined {
  if (d.case.rule === 'R3' && d.case.status !== 'closed') return d.case.autoUrgency === 'action' ? 'clear_change' : 'slight_change';
  if (d.speechBaseline === undefined) return undefined;
  if (d.speechBaseline === null) return 'no_baseline';
  const charts = speechCharts(d.speechTrend, d.speechBaseline);
  if (!charts.some((c) => c.points.some((p) => p.counted))) return 'insufficient_recent';
  return charts.some((c) => c.outsideNow) ? 'slight_change' : 'usual';
}

/**
 * The case page's indicator inputs: whatever the API sent in `resident.signals`, with the rest read
 * from the page. `unchecked` is not on the page; add it from `uncheckedFor`.
 */
export function caseSignals(d: CaseDetail, now: Date): ResidentSignals {
  const latest = [...d.calls].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).find((c) => c.status === 'completed');
  const derived: ResidentSignals = {
    latestCallAt: latest?.startedAt ?? null,
    domains: latest?.wellbeing ? pickDomains(latest.wellbeing.domains) : null,
    reach: caseReach(d.calls, now),
  };
  const speech = caseSpeech(d);
  if (speech) derived.speech = speech;
  return { ...derived, ...d.resident.signals };
}
