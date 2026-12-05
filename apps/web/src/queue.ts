import { t } from './i18n';
import { hasCallConsent } from './privacy';
import { bySeverity, checkedLevel, reachLevel, urgencySeverity, type Level, type ReachInput, type Severity } from './signals';
import type { QueueItem, Resident, ResidentSignals, UnreachedResident } from './types';

const URGENCIES = ['emergency', 'urgent', 'action', 'watch'];
export interface QueueFilters { urgency: string; query: string; includeClosed: boolean }

export function queueFilters(params: URLSearchParams): QueueFilters {
  const urgency = params.get('urgency') ?? '';
  return { urgency: URGENCIES.includes(urgency) ? urgency : '', query: (params.get('q') ?? '').slice(0, 200), includeClosed: params.get('includeClosed') === 'true' };
}

/** Keep the core's priority order; these controls only select which cases are visible. */
export function filterQueue(items: QueueItem[], filters: QueueFilters): QueueItem[] {
  const term = filters.query.trim().normalize('NFKC').toLowerCase();
  return items.filter((item) =>
    (filters.includeClosed || item.status !== 'closed') &&
    (!filters.urgency || item.urgency === filters.urgency) &&
    (!term || `${item.residentName}\n${item.summary}`.normalize('NFKC').toLowerCase().includes(term)),
  );
}

/** Back from a case to the queue as it was left, filters included; a pasted case link gets the plain queue. */
export function queueLink(state: unknown): string {
  const search = (state as { queueSearch?: unknown } | null)?.queueSearch;
  return typeof search === 'string' && search ? `/staff?${search}` : '/staff';
}

export function avatarDetails(id: string, name: string): { initials: string; color: number } {
  const words = name.replace(/\s*\([^)]*\)\s*$/u, '').trim().split(/\s+/u).filter(Boolean);
  const initials = words.length > 1
    ? [words[0], words.at(-1)].map((s) => Array.from(s!)[0]).join('').toUpperCase()
    : Array.from(words[0] ?? '?').slice(0, 2).join('').toUpperCase();
  let hash = 0;
  for (const char of id) hash = (Math.imul(hash, 31) + char.codePointAt(0)!) >>> 0;
  return { initials, color: hash % 4 };
}

/** `null` urgency is the closed lane, which comes last whatever the urgency its cases had. */
export interface QueueLane { key: string; urgency: string | null; severity: Severity; items: QueueItem[] }

/**
 * Keep the core's order within each urgency. A patient can have several cases with different
 * staff handling them, so each case keeps its own card.
 */
export function queueLanes(items: QueueItem[]): QueueLane[] {
  const open = items.filter((i) => i.status !== 'closed');
  const urgencies = [...new Set([...URGENCIES, ...open.map((i) => i.urgency)])];
  const lanes: QueueLane[] = urgencies
    .map((urgency) => ({ key: urgency, urgency, severity: urgencySeverity(urgency), items: open.filter((i) => i.urgency === urgency) }))
    .filter((l) => l.items.length > 0);
  const closed = items.filter((i) => i.status === 'closed');
  if (closed.length) lanes.push({ key: 'closed', urgency: null, severity: 'good', items: closed });
  return lanes;
}

/** Three days or more without a call first; a call that failed on our side comes after the ladder. */
export function sortUnreached(items: UnreachedResident[], now: Date): UnreachedResident[] {
  return [...items].sort((a, b) => bySeverity(reachLevel(a, now).severity, reachLevel(b, now).severity));
}

/** The unreached entry as a `ReachSummary`, which the indicator bar can only take with `missedDays`. */
function unreachedSummary(u: UnreachedResident | undefined) {
  return u?.missedDays === undefined ? undefined : { lastReachedAt: u.lastReachedAt, missedDays: u.missedDays, ourFault: u.ourFault };
}

/**
 * `signals` with what the page knows from elsewhere filled in where the API left it out. Stays
 * undefined without `signals`, so the bar is not drawn as nine "No data" marks.
 */
export function knownSignals(signals: ResidentSignals | undefined, known: { unreached?: UnreachedResident | undefined; unchecked?: number | undefined }): ResidentSignals | undefined {
  if (!signals) return undefined;
  const reach = signals.reach ?? unreachedSummary(known.unreached);
  const unchecked = signals.unchecked ?? known.unchecked;
  return { ...signals, ...(reach && { reach }), ...(unchecked !== undefined && { unchecked }) };
}

export interface ResidentChip extends Level {
  key: 'case' | 'reach' | 'checked' | 'approval' | 'paused';
  /** The case the chip is about, so the card can link to it. */
  caseId?: string;
}

/**
 * What a resident's card says at a glance, as chips in reading order. `cases` is undefined when the
 * queue did not load, so no chip claims there is nothing open; the same goes for `unchecked`.
 */
export function residentChips(
  r: Resident,
  { cases, reach, unchecked }: { cases?: QueueItem[] | undefined; reach?: ReachInput | undefined; unchecked?: number | undefined },
  now: Date,
): ResidentChip[] {
  const chips: ResidentChip[] = [];
  if (cases) {
    const open = cases.filter((c) => c.residentId === r.id && c.status !== 'closed');
    const top = [...open].sort((a, b) => bySeverity(urgencySeverity(a.urgency), urgencySeverity(b.urgency)))[0];
    chips.push(top
      ? { key: 'case', severity: urgencySeverity(top.urgency), word: t(`${top.urgencyLabel} · ${open.length} open ${open.length === 1 ? 'case' : 'cases'}`, `${top.urgencyLabel} · 未完了 ${open.length} 件`), detail: top.summary, caseId: top.caseId }
      : { key: 'case', severity: 'good', word: t('No open cases', '未完了のケースなし'), detail: '' });
  }
  if (reach) chips.push({ key: 'reach', ...reachLevel(reach, now) });
  if (unchecked) chips.push({ key: 'checked', ...checkedLevel(unchecked) });
  if (!hasCallConsent(r.callConsent)) chips.push({
    key: 'approval', severity: 'system', word: r.callConsent?.lastWithdrawal ? t('Call consent withdrawn', '電話の同意が撤回されました') : t('Approval needed', '同意が必要'),
    detail: t('Daily calls wait until the patient agrees.', '利用者が同意するまで毎日の電話は始まりません。'),
  });
  if (!r.active) chips.push({ key: 'paused', severity: 'none', word: t('Calls paused', '電話を一時停止中'), detail: t('No daily calls until they are resumed.', '再開するまで毎日の電話はかかりません。') });
  return chips;
}

/** A severity that asks somebody to do something, as opposed to keeping an eye or nothing at all. */
export function needsAttention(s: Severity): boolean {
  return s === 'emergency' || s === 'today' || s === 'soon' || s === 'system';
}
