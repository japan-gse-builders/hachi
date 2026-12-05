import type { Detection } from './types.js';
import { tokenize, type FeatureChange, type HeardRepair, type RepairKind, type Turn } from './r3.js';
import { screenItem } from './screening.js';
import { AGENT_TURN_GAP_MS, ECHO_GUARD_MS, mergeSegments, speechSegments, type PcmAudio, type Segment } from './voice.js';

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
  /**
   * How long they took to start answering once Hachi stopped; null when they started before Hachi
   * had finished. Clips cut before this was measured do not have it.
   */
  responseMs?: number | null;
  /**
   * The stops and restarts heard in the part of the answer the clip plays, as said: the live
   * transcript in `quote` smooths them away. Absent when nobody listened to the recording.
   */
  repairs?: AnswerRepair[];
}

export interface AnswerRepair {
  kind: RepairKind;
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
/** A moment before the answer, so it does not start out of nowhere. */
const LEAD_IN_MS = 1_000;
/** The end of Hachi's question played before the pause, so staff hear how long the answer took. */
const QUESTION_TAIL_MS = 1_000;
/** A pause longer than this is not played in full; the clip starts just before the answer instead. */
const MAX_PLAYED_PAUSE_MS = 8_000;
/**
 * Speech that starts while Hachi is talking is surely a reply when it goes on this long after Hachi
 * stops: echo of Hachi's own voice, or a "mm" under it, stops with Hachi.
 */
const BARGE_IN_OUTLASTS_MS = 300;
/**
 * The live transcript stamps a resident turn when its text arrives, which is when they have finished
 * and Hachi starts to reply: well after they started, for a long answer. So a reply is matched to
 * speech that ends up to `ALIGN_AFTER_END_MS` before the time the transcript gives it, and starts no
 * more than `ALIGN_LATER_MS` after. Hachi's turns bound it more tightly than this.
 */
const ALIGN_AFTER_END_MS = 12_000;
const ALIGN_LATER_MS = 3_000;
/** Speech found after the transcript time is less likely to be the reply than speech before it. */
const LATE_MATCH_COST = 4;
/** Hachi's turns are stamped as they are generated, which is when they are heard. */
const AGENT_ALIGN_MS = 2_000;
/** Taking speech that barely outlasts Hachi as the reply costs as much as being this far off. */
const UNSURE_REPLY_COST = 20_000;
/** Sound on its own shorter than this is more likely a click or a breath than a reply. */
const MIN_REPLY_MS = 300;
/** A moment of Hachi's voice shorter than this may be Hachi starting to speak and stopping. */
const FALSE_START_MS = 1_000;
/**
 * The model places what it hears only roughly: on synthetic calls a fifth of its repairs were more
 * than 5 s from the reply they were said in (`eval:f02-repairs`), so their words decide which answer.
 */
const REPAIR_PLACED_WITHIN_MS = 5_000;

/** Where one of the resident's replies starts in the recording. */
interface ReplyStart {
  startMs: number;
  /** When Hachi's turn before it ended. */
  agentEndMs: number | null;
  /** Null when the reply started before Hachi stopped. */
  responseMs: number | null;
  /** Where the reply stops: at the next long pause, or when Hachi speaks again. */
  endMs: number;
  /** It may be echo or a click rather than a reply: see `replyStarts`. */
  unsure: boolean;
}

/**
 * Finds each grounded answer in the resident's channel of the recording. The live transcript and the
 * recording have the same turns in the same order, so the two are matched in order: Hachi's turns,
 * which the transcript times about when they are heard, pin down which reply is which, and the
 * resident's, which it times seconds late, only have to fall between them. Each reply in the
 * recording is used at most once. A reply that starts over the end of Hachi's question counts. An
 * answer that cannot be matched gets no clip, rather than a guessed one. `heard` are the repairs
 * heard when the recording was listened to; each clip gets those near it whose words are in its answer.
 */
export function answerClips(audio: PcmAudio, transcript: Turn[], answers: readonly GroundedAnswer[], heard?: readonly HeardRepair[]): AnswerClip[] {
  const [resident, agent] = audio.channels;
  if (!resident || !agent || answers.length === 0) return [];
  const residentSpeech = speechSegments(resident, audio.sampleRate);
  const recordedMs = (resident.length / audio.sampleRate) * 1000;
  const agentTurns = hachiTurns(mergeSegments(speechSegments(agent, audio.sampleRate), AGENT_TURN_GAP_MS), residentSpeech, transcript);
  const matched = matchReplies(transcript, agentTurns, replyStarts(residentSpeech, agentTurns), recordedMs);
  const clips: AnswerClip[] = [];
  for (const a of answers) {
    const turn = transcript[a.turn];
    const reply = matched.get(a.turn);
    const answer = screenItem(a.itemId).options[a.option]?.label;
    if (turn?.speaker !== 'resident' || !reply || answer === undefined) continue;
    const pauseIsPlayed = reply.agentEndMs !== null && reply.responseMs !== null && reply.responseMs <= MAX_PLAYED_PAUSE_MS;
    const endMs = Math.min(reply.endMs, reply.startMs + CLIP_MAX_MS);
    clips.push({
      itemId: a.itemId,
      answer,
      startMs: Math.max(0, pauseIsPlayed ? reply.agentEndMs! - QUESTION_TAIL_MS : reply.startMs - LEAD_IN_MS),
      endMs,
      quote: turn.text.slice(0, 200),
      responseMs: reply.responseMs,
      ...(heard ? { repairs: repairsIn(heard, reply.startMs, endMs, turn.text) } : {}),
    });
  }
  return clips;
}

/** The repairs heard near the answer whose words are in it: where the model places them is too rough on its own. */
function repairsIn(heard: readonly HeardRepair[], fromMs: number, toMs: number, text: string): AnswerRepair[] {
  return heard
    .filter((r) => r.startMs >= fromMs - REPAIR_PLACED_WITHIN_MS && r.startMs <= toMs + REPAIR_PLACED_WITHIN_MS && saidIn(r.quote, text))
    .map(({ kind, quote }) => ({ kind, quote }));
}

const FILLERS = new Set(['um', 'uh', 'er', 'erm', 'hmm', 'mm', 'ah']);

/** The words of what was said, without the hesitation: cut-off words and fillers dropped, a repeated word said once. */
function fluentWords(s: string): string[] {
  const words = tokenize(s.split(/\s+/).filter((w) => !/-$/.test(w)).join(' ')).filter((w) => !FILLERS.has(w));
  return words.filter((w, i) => w !== words[i - 1]);
}

/** Whether the words around a repair are in this reply as transcribed, where the hesitation itself is smoothed away. */
function saidIn(quote: string, text: string): boolean {
  const q = fluentWords(quote);
  const t = fluentWords(text);
  const need = Math.min(2, q.length);
  if (need === 0) return false;
  for (let i = 0; i + need <= q.length; i++) {
    const run = q.slice(i, i + need);
    for (let j = 0; j + need <= t.length; j++) if (run.every((w, k) => t[j + k] === w)) return true;
  }
  return false;
}

/**
 * Hachi's turns in the recording, less the false starts: a moment of Hachi's voice that the
 * transcript has no turn for and that the resident talks over is Hachi starting to speak as they
 * did, not a new question to answer.
 */
function hachiTurns(heard: Segment[], resident: Segment[], transcript: Turn[]): Segment[] {
  const said = new Set(align(transcript.flatMap((t, i) => (t.speaker === 'agent' ? [i] : [])), heard, (ti, hj) => agentCost(transcript[ti]!, heard[hj]!)).values());
  return heard.filter((a, j) => said.has(j) || a.endMs - a.startMs >= FALSE_START_MS || !resident.some((r) => r.startMs < a.endMs && r.endMs > a.startMs));
}

/**
 * The start of each reply in the recording, at most one per turn of Hachi's: the first resident
 * speech after Hachi starts the turn that is still going when Hachi stops. Speech under Hachi that
 * stops before Hachi does is echo, or a "mm"; so is speech in the first moment after. Speech that
 * barely outlasts Hachi, or a moment of sound on its own, is the reply only if nothing else is.
 */
function replyStarts(resident: Segment[], agentTurns: Segment[]): ReplyStart[] {
  const starts: ReplyStart[] = [];
  const first = resident[0];
  if (first && (!agentTurns[0] || first.startMs < agentTurns[0].startMs)) {
    starts.push({ startMs: first.startMs, agentEndMs: null, responseMs: null, endMs: speechRunEnd(resident, agentTurns, first.startMs), unsure: false });
  }
  for (const [k, a] of agentTurns.entries()) {
    const nextMs = agentTurns[k + 1]?.startMs ?? Number.POSITIVE_INFINITY;
    const at = (r: Segment, unsure: boolean): ReplyStart => ({
      startMs: r.startMs,
      agentEndMs: a.endMs,
      responseMs: r.startMs >= a.endMs ? r.startMs - a.endMs : null,
      endMs: speechRunEnd(resident, agentTurns, r.startMs),
      unsure,
    });
    let found: ReplyStart | undefined;
    let fallback: ReplyStart | undefined;
    for (const [i, r] of resident.entries()) {
      if (r.startMs < a.startMs) continue;
      if (r.startMs >= nextMs) break;
      if (r.endMs <= a.endMs) continue;
      const clear = r.startMs >= a.endMs + ECHO_GUARD_MS || r.endMs >= a.endMs + BARGE_IN_OUTLASTS_MS;
      const alone = r.endMs - r.startMs < MIN_REPLY_MS && !(resident[i + 1] && resident[i + 1]!.startMs - r.endMs <= CLIP_PAUSE_MS);
      if (clear && !alone) {
        found = at(r, false);
        break;
      }
      fallback ??= at(r, true);
    }
    const reply = found ?? fallback;
    if (reply) starts.push(reply);
  }
  return starts;
}

function agentCost(t: Turn, heard: Segment): number | null {
  const d = Math.abs(t.startMs - heard.startMs);
  return d <= AGENT_ALIGN_MS ? d : null;
}

/** Matches the transcript's turns to turns in the recording, both in order, as many as fit inside the alignment windows. */
function matchReplies(transcript: Turn[], agentTurns: Segment[], starts: ReplyStart[], recordedMs: number): Map<number, ReplyStart> {
  // A turn past the end of the recording would otherwise be matched to speech near its end.
  const turns = transcript.flatMap((t, i) => (t.startMs <= recordedMs ? [i] : []));
  const heard = [
    ...agentTurns.map((a) => ({ segment: a, reply: null })),
    ...starts.map((s) => ({ segment: { startMs: s.startMs, endMs: s.startMs }, reply: s })),
  ].sort((a, b) => a.segment.startMs - b.segment.startMs || (a.reply ? 1 : -1));
  const pairs = align(turns, heard, (ti, hj) => {
    const t = transcript[ti]!;
    const { segment, reply } = heard[hj]!;
    if (t.speaker === 'agent') return reply ? null : agentCost(t, segment);
    if (!reply) return null;
    const d = t.startMs - reply.startMs;
    if (t.startMs - reply.endMs > ALIGN_AFTER_END_MS || d < -ALIGN_LATER_MS) return null;
    return (d >= 0 ? d : -d * LATE_MATCH_COST) + (reply.unsure ? UNSURE_REPLY_COST : 0);
  });
  const out = new Map<number, ReplyStart>();
  for (const [ti, hj] of pairs) {
    const reply = heard[hj]!.reply;
    if (reply) out.set(ti, reply);
  }
  return out;
}

/**
 * Pairs transcript turns with turns heard in the recording, keeping both in order: as many pairs as
 * `cost` allows, then the least total cost. Returns transcript index to heard index.
 */
function align(turns: number[], heard: readonly unknown[], cost: (turn: number, heard: number) => number | null): Map<number, number> {
  const n = turns.length;
  const m = heard.length;
  type Score = { matches: number; cost: number };
  const better = (a: Score, b: Score) => a.matches > b.matches || (a.matches === b.matches && a.cost < b.cost);
  const best: Score[][] = Array.from({ length: n + 1 }, () => Array.from({ length: m + 1 }, () => ({ matches: 0, cost: 0 })));
  const pairCost = (i: number, j: number) => cost(turns[i - 1]!, j - 1);
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      let pick = better(best[i - 1]![j]!, best[i]![j - 1]!) ? best[i - 1]![j]! : best[i]![j - 1]!;
      const c = pairCost(i, j);
      if (c !== null) {
        const via = { matches: best[i - 1]![j - 1]!.matches + 1, cost: best[i - 1]![j - 1]!.cost + c };
        if (better(via, pick)) pick = via;
      }
      best[i]![j] = pick;
    }
  }
  const out = new Map<number, number>();
  for (let i = n, j = m; i > 0 && j > 0; ) {
    const here = best[i]![j]!;
    const c = pairCost(i, j);
    if (c !== null && here.matches === best[i - 1]![j - 1]!.matches + 1 && here.cost === best[i - 1]![j - 1]!.cost + c) {
      out.set(turns[i - 1]!, j - 1);
      i--;
      j--;
    } else if (here.matches === best[i - 1]![j]!.matches && here.cost === best[i - 1]![j]!.cost) i--;
    else j--;
  }
  return out;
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
  /** As in `AnswerClip`: absent for a clip cut before it was measured. */
  responseMs?: number | null;
  /** As in `AnswerClip`: absent when nobody listened, or for a clip cut before they were counted. */
  repairs?: AnswerRepair[];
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
  return {
    callId: call.callId,
    at: call.at,
    answer: clip.answer,
    quote: clip.quote,
    startMs: clip.startMs,
    endMs: clip.endMs,
    ...(clip.responseMs !== undefined ? { responseMs: clip.responseMs } : {}),
    ...(clip.repairs ? { repairs: clip.repairs } : {}),
  };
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
