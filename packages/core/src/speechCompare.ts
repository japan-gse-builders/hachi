import type { Detection } from './types.js';
import type { FeatureChange, Turn } from './r3.js';
import { screenItem } from './screening.js';
import { responseGaps, speechSegments, type PcmAudio, type ResponseGap, type Segment } from './voice.js';

/**
 * F02: the resident's answer to one set question, located in the call recording so staff can hear
 * it. Only answers to the fixed screening questions get one, so the same question can be compared
 * across calls.
 */
export interface AnswerClip {
  itemId: string;
  /** The option the resident chose, worded as the question offers it. */
  answer: string;
  startMs: number;
  endMs: number;
  /** The resident's words for the answer, as transcribed. */
  quote: string;
}

/** An answer grounded in the transcript: `turn` is the resident turn it came from. */
export interface GroundedAnswer {
  itemId: string;
  option: number;
  turn: number;
}

/** Longest clip staff hear: enough for an answer, short enough to compare several side by side. */
export const CLIP_MAX_MS = 12_000;
/** A pause this short inside one answer does not end the clip. */
const CLIP_PAUSE_MS = 1_500;
/** A moment of the question before the answer, so the answer does not start out of nowhere. */
const LEAD_IN_MS = 1_000;
/**
 * Transcript times lag the recording by several seconds, so the answer is looked for in a window
 * around the time the transcript gives it: up to `ALIGN_EARLIER_MS` before it, and `ALIGN_LATER_MS` after.
 */
const ALIGN_EARLIER_MS = 12_000;
const ALIGN_LATER_MS = 3_000;

/**
 * Finds each grounded answer in the resident's channel of the recording. The answer is the first
 * resident speech after Hachi finishes a turn (the same pairing response time is measured from),
 * chosen as the nearest such point to where the transcript places it. An answer that cannot be
 * found in the recording gets no clip, rather than a guessed one.
 */
export function answerClips(audio: PcmAudio, transcript: Turn[], answers: readonly GroundedAnswer[]): AnswerClip[] {
  const [resident, agent] = audio.channels;
  if (!resident || !agent || answers.length === 0) return [];
  const residentSpeech = speechSegments(resident, audio.sampleRate);
  const agentSpeech = speechSegments(agent, audio.sampleRate);
  const starts = responseGaps(residentSpeech, agentSpeech);
  const recordedMs = (resident.length / audio.sampleRate) * 1000;
  const clips: AnswerClip[] = [];
  for (const a of answers) {
    const turn = transcript[a.turn];
    if (turn?.speaker !== 'resident') continue;
    // A turn past the end of the recording would otherwise be matched to speech near its end.
    if (turn.startMs > recordedMs) continue;
    const gap = nearestStart(starts, turn.startMs);
    const answer = screenItem(a.itemId).options[a.option]?.label;
    if (!gap || answer === undefined) continue;
    clips.push({
      itemId: a.itemId,
      answer,
      startMs: Math.max(0, gap.residentStartMs - LEAD_IN_MS),
      endMs: Math.min(speechRunEnd(residentSpeech, agentSpeech, gap.residentStartMs), gap.residentStartMs + CLIP_MAX_MS),
      quote: turn.text.slice(0, 200),
    });
  }
  return clips;
}

function nearestStart(gaps: ResponseGap[], transcriptMs: number): ResponseGap | undefined {
  let best: ResponseGap | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const g of gaps) {
    const d = g.residentStartMs - transcriptMs;
    if (d < -ALIGN_EARLIER_MS || d > ALIGN_LATER_MS) continue;
    if (Math.abs(d) < bestDistance) {
      best = g;
      bestDistance = Math.abs(d);
    }
  }
  return best;
}

/** Where the resident's answer that starts at `fromMs` stops: at the next long pause, or when Hachi speaks again. */
function speechRunEnd(resident: Segment[], agent: Segment[], fromMs: number): number {
  const nextAgent = agent.find((s) => s.startMs > fromMs)?.startMs ?? Number.POSITIVE_INFINITY;
  let end = fromMs;
  for (const r of resident) {
    if (r.startMs < fromMs) continue;
    if (r.startMs >= nextAgent || r.startMs - end > CLIP_PAUSE_MS) break;
    end = Math.max(end, r.endMs);
  }
  return Math.min(end, nextAgent);
}

/** The call a clip belongs to, with what the comparison needs to know about it. */
export interface ComparableCall {
  callId: string;
  at: string;
  /** Whether the call has a recording to play. */
  hasRecording: boolean;
  /** The organization's retention period has ended for this call, so its recording and clips are gone. */
  expired: boolean;
  clips: AnswerClip[];
}

/**
 * The R3 change being explained: the call it was measured in, and the features that moved.
 * `recentCallIds` are the recent calls whose average was compared with the usual range, oldest
 * first; detections made before they were recorded do not have them.
 */
export interface SpeechChange {
  callId: string;
  contributors: FeatureChange[];
  recentCallIds?: string[];
}

export interface ComparedAnswer {
  callId: string;
  at: string;
  answer: string;
  quote: string;
  startMs: number;
  endMs: number;
}

/** One screening question, answered in an earlier, usual call and in one of the recent calls. */
export interface ComparedQuestion {
  itemId: string;
  /** The question as the resident heard it. */
  question: string;
  usual: ComparedAnswer;
  /** Whether the usual answer comes from the baseline period itself, rather than a later call before the change. */
  usualFromBaseline: boolean;
  recent: ComparedAnswer;
}

/** Why nothing could be compared, in the order the comparison runs into it. */
export type ComparisonGap =
  | 'recent_not_found'
  | 'recent_expired'
  | 'no_recent_answers'
  | 'no_usual_calls'
  | 'usual_expired'
  | 'no_usual_answers'
  | 'no_shared_question';

export interface SpeechComparison {
  callId: string;
  /** When the flagged call was made; null when it is not among the calls given. */
  at: string | null;
  changes: FeatureChange[];
  /** How many recent calls the averages in `changes` are taken over; null when the detection did not record it. */
  averagedOver: number | null;
  /** Recent calls found among the calls given, and how many of them still have a recording to play. */
  recentCalls: number;
  recentRecordings: number;
  /** Earlier calls the usual answers can come from, and how many of them still have a recording to play. */
  usualCalls: number;
  usualRecordings: number;
  questions: ComparedQuestion[];
  gap: ComparisonGap | null;
}

/** Staff can compare this many questions side by side without the page getting long. */
export const MAX_COMPARED_QUESTIONS = 3;

/**
 * F02: lines up answers from the recent calls behind a speech change with the resident's answers to
 * the same questions in earlier calls. The flagged call's answers come first. Usual answers come from
 * calls before the recent ones that no speech change was measured in, from the baseline period when
 * it still has one and otherwise from the latest earlier call: with a retention period or the
 * history limit, the baseline period's recordings are often gone.
 */
export function compareSpeech(
  change: SpeechChange,
  calls: ComparableCall[],
  baseline: { from: string; to: string } | null,
  changedCalls: ReadonlySet<string> = new Set(),
): SpeechComparison {
  const byId = new Map(calls.map((c) => [c.callId, c]));
  const recentIds = change.recentCallIds?.length ? change.recentCallIds : [change.callId];
  const recent = [change.callId, ...[...recentIds].reverse().filter((id) => id !== change.callId)].flatMap((id) => byId.get(id) ?? []);
  const recentFrom = Math.min(...recent.map((c) => Date.parse(c.at)));
  const inBaseline = (c: ComparableCall) =>
    baseline !== null && Date.parse(c.at) >= Date.parse(baseline.from) && Date.parse(c.at) < Date.parse(baseline.to);
  const usual = calls
    .filter((c) => !recentIds.includes(c.callId) && !changedCalls.has(c.callId) && Date.parse(c.at) < recentFrom)
    .sort((a, b) => Number(inBaseline(b)) - Number(inBaseline(a)) || Date.parse(b.at) - Date.parse(a.at));
  const playable = (c: ComparableCall) => c.hasRecording && !c.expired;
  const base = {
    callId: change.callId,
    at: byId.get(change.callId)?.at ?? null,
    changes: change.contributors,
    averagedOver: change.recentCallIds?.length ?? null,
    recentCalls: recent.length,
    recentRecordings: recent.filter(playable).length,
    usualCalls: usual.length,
    usualRecordings: usual.filter(playable).length,
  };
  const none = (gap: ComparisonGap): SpeechComparison => ({ ...base, questions: [], gap });
  const clipsOf = (cs: ComparableCall[]) => cs.filter((c) => !c.expired).flatMap((call) => call.clips.map((clip) => ({ call, clip })));

  if (recent.length === 0) return none('recent_not_found');
  const recentClips = clipsOf(recent);
  if (recentClips.length === 0) return none(recent.every((c) => c.expired) ? 'recent_expired' : 'no_recent_answers');
  if (usual.length === 0) return none('no_usual_calls');
  const usualClips = clipsOf(usual);
  if (usualClips.length === 0) return none(usual.every((c) => c.expired) ? 'usual_expired' : 'no_usual_answers');

  const questions: ComparedQuestion[] = [];
  for (const r of recentClips) {
    if (questions.length >= MAX_COMPARED_QUESTIONS) break;
    if (questions.some((q) => q.itemId === r.clip.itemId)) continue;
    const u = usualClips.find((x) => x.clip.itemId === r.clip.itemId);
    if (!u) continue;
    questions.push({
      itemId: r.clip.itemId,
      question: questionText(r.clip.itemId),
      usual: compared(u.call, u.clip),
      usualFromBaseline: inBaseline(u.call),
      recent: compared(r.call, r.clip),
    });
  }
  return { ...base, questions, gap: questions.length ? null : 'no_shared_question' };
}

function compared(call: ComparableCall, clip: AnswerClip): ComparedAnswer {
  return { callId: call.callId, at: call.at, answer: clip.answer, quote: clip.quote, startMs: clip.startMs, endMs: clip.endMs };
}

/** The question in the words the resident heard, so staff can read it as they heard it. */
export function questionText(itemId: string): string {
  const item = screenItem(itemId);
  return item.recall ? `${item.recall} ${item.text}` : item.text;
}

/**
 * The change behind the case: the most recent R3 detection. Detections made before the change was
 * recorded name their call in their evidence, which is enough to find its answers, though not which
 * features moved.
 */
export function latestSpeechChange(detections: readonly Detection[]): SpeechChange | null {
  let latest: Detection | undefined;
  for (const d of detections) {
    if (!latest || d.detectedAt > latest.detectedAt) latest = d;
  }
  if (!latest) return null;
  if (latest.speechChange) return latest.speechChange;
  const callId = latest.evidence[0]?.callId;
  return callId ? { callId, contributors: [] } : null;
}

/** Every call a speech change was measured in, which cannot stand for the resident's usual speech. */
export function changedCalls(detections: readonly Detection[]): Set<string> {
  return new Set(
    detections.flatMap((d) => (d.speechChange ? [d.speechChange.callId, ...(d.speechChange.recentCallIds ?? [])] : d.evidence.map((e) => e.callId))),
  );
}
