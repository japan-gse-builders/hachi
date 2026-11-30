import { checkFollowUpQuestion, discardFollowUp, FOLLOW_UP_UNCONFIRMED_TEXT, markAsked, resolveFollowUp, type FollowUp, type FollowUpReview, type Turn } from '@hachi/core';
import { SYSTEM_ACTOR, type CaseEvent, type StoredCase } from './model.js';
import type { Store } from './types.js';

/** A follow-up, with the case it belongs to. */
export interface FollowUpRef {
  caseId: string;
  followUp: FollowUp;
}

/**
 * Where a question may still be put to the resident: a case someone is still working on, and not an
 * emergency, which is handled by phoning people and has no use for a question about sleep.
 */
export const canAskFollowUp = (c: Pick<StoredCase, 'status' | 'rule'>) => c.status !== 'closed' && c.rule !== 'R1';

const replace = (all: FollowUp[] | undefined, next: FollowUp) => (all ?? []).map((f) => (f.id === next.id ? next : f));

/**
 * The voice gateway's side: finds the approved question for a call that is starting and marks it
 * asked in that call, in one transaction. A second stream of the same call gets the same question
 * back instead of a new one, and a question another call has already taken is never handed out
 * twice. At most one question per call; the rest wait for the next.
 */
export async function claimFollowUp(store: Store, residentId: string, callId: string, now: Date): Promise<FollowUpRef | null> {
  const all = await store.listCasesByResident(residentId);
  // Wherever its case stands now: the question this call was told is the question it keeps. One that
  // has been settled since (answered before the call reconnected) is not a reason to hand out another.
  for (const c of all) {
    const again = c.followUps?.find((f) => f.askedCallId === callId);
    if (again) return again.status === 'asked' ? { caseId: c.id, followUp: again } : null;
  }
  const candidates = all
    .filter(canAskFollowUp)
    .flatMap((c) => (c.followUps ?? []).filter((f) => f.status === 'approved').map((followUp) => ({ caseId: c.id, followUp })))
    // The wording goes straight into the call prompt, so it is checked again here, whatever was stored.
    .filter((x) => checkFollowUpQuestion(x.followUp.question).ok)
    .sort((a, b) => (a.followUp.approvedAt ?? '').localeCompare(b.followUp.approvedAt ?? '') || a.followUp.id.localeCompare(b.followUp.id));
  for (const candidate of candidates) {
    const won: { followUp?: FollowUp } = {};
    await store.mutateCase(candidate.caseId, (current) => {
      // The transaction may run more than once; only the last run's answer counts.
      delete won.followUp;
      const f = current.followUps?.find((x) => x.id === candidate.followUp.id);
      // The other stream of this call got here first: it is the same question, not a reason to take another.
      if (f?.status === 'asked' && f.askedCallId === callId) {
        won.followUp = f;
        return { case: current, events: [] };
      }
      // Staff may have discarded it, or closed the case, since the list was read.
      if (!f || f.status !== 'approved' || !canAskFollowUp(current)) return { case: current, events: [] };
      won.followUp = markAsked(f, callId, now.toISOString());
      return { case: { ...current, followUps: replace(current.followUps, won.followUp) }, events: [] };
    });
    if (won.followUp) return { caseId: candidate.caseId, followUp: won.followUp };
  }
  return null;
}

/** The analyzer's side: the question that was put through this call, wherever its case stands now. */
export async function findAskedFollowUp(store: Store, residentId: string, callId: string): Promise<FollowUpRef | null> {
  for (const c of await store.listCasesByResident(residentId)) {
    const followUp = c.followUps?.find((f) => f.status === 'asked' && f.askedCallId === callId);
    if (followUp) return { caseId: c.id, followUp };
  }
  return null;
}

function settledEvent(c: StoredCase, f: FollowUp, at: string, id: string): CaseEvent | null {
  if (f.status === 'answered') {
    return { id, caseId: c.id, at, actorUid: SYSTEM_ACTOR, type: 'follow_up_answered', autoUrgency: c.autoUrgency, reason: `“${f.question}” ${f.result?.answer ?? ''}`.trim() };
  }
  if (f.status === 'unconfirmed' && f.result && f.result.outcome !== 'answered') {
    return {
      id,
      caseId: c.id,
      at,
      actorUid: SYSTEM_ACTOR,
      type: 'follow_up_unconfirmed',
      autoUrgency: c.autoUrgency,
      reason: `“${f.question}” ${FOLLOW_UP_UNCONFIRMED_TEXT.en[f.result.outcome]}`,
    };
  }
  return null;
}

/**
 * Settles the question after the call has been analysed (`resolveFollowUp`) and appends the answer,
 * with the resident's words, to the same case. Does nothing for a question that is not `asked` in
 * this call, so a call analysed again changes nothing. The case's urgency and rank are not touched:
 * what an answer means is for staff to decide.
 */
export async function settleFollowUp(
  store: Store,
  ref: FollowUpRef,
  callId: string,
  transcript: Turn[],
  review: FollowUpReview | null | undefined,
  now: Date,
  newId: () => string,
  /** The call is over. Until it is, only an answer settles the question; see `resolveFollowUp`. */
  final = true,
): Promise<FollowUp | null> {
  const at = now.toISOString();
  const done: { followUp?: FollowUp } = {};
  await store.mutateCase(ref.caseId, (current) => {
    // The transaction may run more than once; only the last run's answer counts.
    delete done.followUp;
    const f = current.followUps?.find((x) => x.id === ref.followUp.id);
    if (!f) return { case: current, events: [] };
    let next = resolveFollowUp(f, callId, transcript, review, at, final);
    if (next === f) return { case: current, events: [] };
    // Back to waiting for another call is for a case still being worked on; one closed meanwhile does not ask again.
    if (next.status === 'approved' && !canAskFollowUp(current)) next = discardFollowUp(next, at);
    done.followUp = next;
    const event = settledEvent(current, next, at, newId());
    return { case: { ...current, followUps: replace(current.followUps, next) }, events: event ? [event] : [] };
  });
  return done.followUp ?? null;
}
