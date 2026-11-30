import type { Turn } from './r3.js';
import type { Locale } from './types.js';

/**
 * F03: a question staff ask Hachi to put to a resident on their next scheduled call.
 *
 * Staff choose what to check from a closed list, Gemini words one question for it, a person
 * approves that exact wording, and Hachi asks it once. Nothing the resident or the model wrote can
 * reach the call without passing the checks here and a person's approval.
 */

export const FOLLOW_UP_TOPICS = [
  { id: 'sleep', label: { en: 'Sleep', ja: '睡眠' }, guide: 'how they have been sleeping lately' },
  { id: 'meals', label: { en: 'Meals and drinks', ja: '食事・水分' }, guide: 'what they have eaten and drunk today or yesterday' },
  {
    id: 'today_condition',
    label: { en: 'How they feel today', ja: '今日の体調' },
    guide: 'anything temporary that could affect them today, such as a cold, a sore throat, dentures or being tired',
  },
  { id: 'recent_events', label: { en: 'Recent events', ja: '最近の出来事' }, guide: 'anything that happened in the last few days, such as a visit or some news' },
  { id: 'going_out', label: { en: 'Going out', ja: '外出' }, guide: 'whether they have been out of the house lately, and where' },
  { id: 'hearing_line', label: { en: 'Hearing on the phone', ja: '通話の聞こえ方' }, guide: 'whether they can hear Hachi clearly on the phone' },
] as const;

export type FollowUpTopic = (typeof FOLLOW_UP_TOPICS)[number]['id'];
export const FOLLOW_UP_TOPIC_IDS = FOLLOW_UP_TOPICS.map((t) => t.id) as [FollowUpTopic, ...FollowUpTopic[]];

/** Few enough that one short question can still cover them. */
export const MAX_FOLLOW_UP_TOPICS = 3;

/**
 * How many calls Hachi may put one approved question through. A call that never reached it (the
 * resident hung up early, or the conversation went elsewhere) leaves it for the next call, once.
 */
export const MAX_FOLLOW_UP_ATTEMPTS = 2;

export type FollowUpStatus = 'proposed' | 'approved' | 'asked' | 'answered' | 'unconfirmed' | 'discarded';

/** Open means it still needs a person or a call to settle it: only one at a time per case. */
export const OPEN_FOLLOW_UP_STATUSES: readonly FollowUpStatus[] = ['proposed', 'approved', 'asked'];

export const FOLLOW_UP_STATUS_LABELS: Record<Locale, Record<FollowUpStatus, string>> = {
  en: {
    proposed: 'Waiting for your approval',
    approved: 'Will be asked on the next call',
    asked: 'Asked, waiting for the call to be reviewed',
    answered: 'Answered',
    unconfirmed: 'Not confirmed (未確認)',
    discarded: 'Discarded',
  },
  ja: {
    proposed: '承認待ち',
    approved: '次回の通話で確認します',
    asked: '質問済み・通話の分析待ち',
    answered: '回答あり',
    unconfirmed: '未確認',
    discarded: '破棄',
  },
};

export type FollowUpOutcome = 'answered' | 'no_answer' | 'not_reached' | 'not_reviewed';

export const FOLLOW_UP_UNCONFIRMED_TEXT: Record<Locale, Record<Exclude<FollowUpOutcome, 'answered'>, string>> = {
  en: {
    no_answer: 'Hachi asked, but the resident did not answer it.',
    not_reached: 'The question was not reached on the calls it was tried on.',
    not_reviewed: 'The call could not be reviewed, so it is not known whether this was answered.',
  },
  ja: {
    no_answer: 'Hachi は質問しましたが、利用者からの回答はありませんでした。',
    not_reached: '試みた通話では、質問まで至りませんでした。',
    not_reviewed: '通話を分析できなかったため、回答があったかどうかは不明です。',
  },
};

export interface FollowUpActor {
  uid: string;
  name: string;
}

export interface FollowUpResult {
  at: string;
  outcome: FollowUpOutcome;
  /** The call the answer (or the missing answer) was found in. */
  callId?: string;
  /** What the resident said, in a sentence, as the model put it; the quote below is what they actually said. */
  answer?: string;
  quote?: string;
  startMs?: number;
  endMs?: number;
}

export interface FollowUp {
  id: string;
  topics: FollowUpTopic[];
  /** The exact words Hachi says, in English. Fixed once approved. */
  question: string;
  /** For staff, in their own language: what the question is for. Never said on the call. */
  summary: string;
  status: FollowUpStatus;
  createdAt: string;
  createdBy: FollowUpActor;
  approvedAt?: string;
  approvedBy?: FollowUpActor;
  /** Calls this question has been put through so far. */
  attempts: number;
  askedCallId?: string;
  askedAt?: string;
  result?: FollowUpResult;
  discardedAt?: string;
}

// ---- The question itself ----

export const FOLLOW_UP_QUESTION_MIN = 12;
export const FOLLOW_UP_QUESTION_MAX = 160;

/**
 * Words that would turn a friendly question into something else: a diagnosis, medical advice, or a
 * hint that the resident is being measured. The question is spoken to someone who was not told any
 * of that, and what Hachi must never do is worry them with it.
 */
const FORBIDDEN =
  /\b(dementia|alzheimer\w*|diagnos\w*|disease|disorder|illness|symptoms?|medic\w*|pills?|prescri\w*|dose|doctor|hospital|speech|speak\w*|voice|memory|forget\w*|recorded|record|analy[sz]\w*|score\w*|test\w*|monitor\w*|care team|staff|worried|concern\w*|hang up|end (the|this|our) call|good-?bye|emergency|ambulance|police|bank|money|cash|password|pin number)\b/i;

/** Letters, spaces and a little punctuation only: no digits, links, quotes or anything that reads as an instruction. */
const ALLOWED = /^[A-Za-z][A-Za-z ,'-]*\?$/;

export type QuestionCheck = { ok: true; question: string } | { ok: false; reason: string };

/**
 * What a drafted question must be before a person is even shown it. The model's wording goes
 * straight into the call prompt after approval, so this is as much a safety check as a style one.
 */
export function checkFollowUpQuestion(raw: string): QuestionCheck {
  const question = raw.replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
  if (question.length < FOLLOW_UP_QUESTION_MIN) return { ok: false, reason: 'too short' };
  if (question.length > FOLLOW_UP_QUESTION_MAX) return { ok: false, reason: 'too long' };
  if (!ALLOWED.test(question)) return { ok: false, reason: 'must be one plain question' };
  if ((question.match(/\?/g) ?? []).length !== 1) return { ok: false, reason: 'must be one question' };
  if (FORBIDDEN.test(question)) return { ok: false, reason: 'uses words a friendly check-in must not' };
  return { ok: true, question };
}

/** The staff-facing line is shown on the page, so it is kept short and plain too. */
export function cleanFollowUpSummary(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 240);
}

export function validTopics(input: readonly string[]): FollowUpTopic[] | null {
  const ids = [...new Set(input)];
  if (ids.length === 0 || ids.length > MAX_FOLLOW_UP_TOPICS) return null;
  return ids.every((i): i is FollowUpTopic => (FOLLOW_UP_TOPIC_IDS as readonly string[]).includes(i)) ? ids : null;
}

// ---- Moving a follow-up along ----

export const isOpenFollowUp = (f: FollowUp) => OPEN_FOLLOW_UP_STATUSES.includes(f.status);

/**
 * A question still `asked` a day after the call it was put on has been missed by the analysis (the
 * call never finished saving, say). Staff may then discard it, so it does not block the case for good.
 */
export const STALE_ASKED_MS = 24 * 60 * 60 * 1000;

export const isStaleAsked = (f: FollowUp, now: Date) => f.status === 'asked' && !!f.askedAt && now.getTime() - Date.parse(f.askedAt) >= STALE_ASKED_MS;

export function approveFollowUp(f: FollowUp, by: FollowUpActor, now: string): FollowUp {
  return { ...f, status: 'approved', approvedAt: now, approvedBy: by };
}

export function discardFollowUp(f: FollowUp, now: string): FollowUp {
  return { ...f, status: 'discarded', discardedAt: now };
}

/** The call is about to put the question: counted now, so a dropped and redelivered call cannot ask a third time. */
export function markAsked(f: FollowUp, callId: string, now: string): FollowUp {
  return { ...f, status: 'asked', attempts: f.attempts + 1, askedCallId: callId, askedAt: now };
}

// ---- Settling it after the call ----

/** What the model said about the follow-up in one call; turn numbers are checked against the transcript. */
export interface FollowUpReview {
  asked: boolean;
  askedTurn: number;
  answerTurn: number | null;
  summary: string;
}

const RESULT_TEXT_MAX = 300;
const STOP = new Set(['the', 'and', 'you', 'your', 'have', 'been', 'how', 'did', 'does', 'any', 'for', 'with', 'that', 'this', 'are', 'was', 'were', 'today', 'lately']);

const words = (s: string) => s.toLowerCase().match(/[a-z']{3,}/g)?.filter((w) => !STOP.has(w)) ?? [];

/**
 * Whether Hachi's turn is really the question. The model says which turn it was; this checks that
 * the turn shares most of the question's words, so a claim that points at some other turn is not
 * taken as "asked".
 */
export function sharesQuestion(turnText: string, question: string): boolean {
  const wanted = new Set(words(question));
  if (wanted.size === 0) return false;
  const said = new Set(words(turnText));
  let hit = 0;
  for (const w of wanted) if (said.has(w)) hit++;
  // A short question has only a word or two to go on, so one shared word is never enough for it.
  return hit >= Math.min(2, wanted.size) && hit / wanted.size >= 0.5;
}

/** The answer comes straight after the question; a turn much later is about something else. */
const ANSWER_WINDOW_TURNS = 6;

/**
 * Settles a question that was put through `callId`, from the call as it stands.
 *
 * - Hachi asked and the resident answered: `answered`, with their words and where they are. This
 *   is settled even while the call is still going: an answer that is there is there.
 * - Everything else (no answer, never reached, could not be reviewed) is settled only when the call
 *   is `final`. Until then the rest of the call may still hold the question or its answer, and a
 *   conversation that reconnects would otherwise be judged from its first half.
 * - Hachi never got to it: back to `approved` for one more call, then `unconfirmed`.
 * - The model could not review the call and the resident did speak: `unconfirmed` as not reviewed.
 *   Guessing either way would put a wrong fact on the case.
 *
 * It only ever touches a question that is `asked` in this very call, so analysing a call twice
 * does not change what was settled the first time.
 */
export function resolveFollowUp(f: FollowUp, callId: string, transcript: Turn[], review: FollowUpReview | null | undefined, now: string, final = true): FollowUp {
  if (f.status !== 'asked' || f.askedCallId !== callId) return f;

  const notReached = (): FollowUp => {
    if (f.attempts < MAX_FOLLOW_UP_ATTEMPTS) {
      const { askedCallId: _c, askedAt: _a, ...rest } = f;
      return { ...rest, status: 'approved' };
    }
    return { ...f, status: 'unconfirmed', result: { at: now, outcome: 'not_reached', callId } };
  };
  const unconfirmed = (outcome: 'no_answer' | 'not_reviewed'): FollowUp => ({ ...f, status: 'unconfirmed', result: { at: now, outcome, callId } });

  if (!review) {
    if (!final) return f;
    return transcript.some((t) => t.speaker === 'resident') ? unconfirmed('not_reviewed') : notReached();
  }

  const asked = review.asked && transcript[review.askedTurn]?.speaker === 'agent' && sharesQuestion(transcript[review.askedTurn]!.text, f.question);
  if (!asked) return final ? notReached() : f;

  const answerTurn = review.answerTurn;
  const answer =
    answerTurn !== null && Number.isInteger(answerTurn) && answerTurn > review.askedTurn && answerTurn <= review.askedTurn + ANSWER_WINDOW_TURNS ? transcript[answerTurn] : undefined;
  const summary = cleanFollowUpSummary(review.summary).slice(0, RESULT_TEXT_MAX);
  if (answer?.speaker !== 'resident' || !summary || !answer.text.trim()) return final ? unconfirmed('no_answer') : f;
  return {
    ...f,
    status: 'answered',
    result: {
      at: now,
      outcome: 'answered',
      callId,
      answer: summary,
      quote: answer.text.trim().slice(0, RESULT_TEXT_MAX),
      startMs: answer.startMs,
      endMs: answer.endMs,
    },
  };
}
