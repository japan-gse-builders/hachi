import {
  assessNoResponse,
  assessR2,
  assessSpeechChange,
  buildBaseline,
  describeFeatureChange,
  describeTrend,
  detectR1,
  extractSpeechSample,
  exhaustedPromptDetection,
  localDate,
  matchAnswer,
  normalizeUtterance,
  parseSpokenNumber,
  screenItem,
  answerClips,
  type AnalysisGap,
  type AnswerClip,
  type CallSpeechSample,
  type ContactRequest,
  type Detection,
  type Evidence,
  type GroundedAnswer,
  type IntakeObservation,
  type ItemAnswer,
  type PcmAudio,
  type SpeechExample,
  type TimingSource,
  type Turn,
} from '@hachi/core';
import type { CallAnalysis, CallMemory, CallRecord, Resident } from '@hachi/store';
import type { ModelReview } from './model.js';
import { wellbeingFrom } from './wellbeing.js';

export interface AnalysisInput {
  resident: Resident;
  call: CallRecord;
  transcript: Turn[];
  /** The resident's other calls. */
  history: CallRecord[];
  /** Null when the model could not be used; the rule-based checks still run. */
  review: ModelReview | null;
  /** Response time and self-repairs from the recording (SPK-01); defaults to the transcript. */
  timing?: TimingSource;
  /** 0..1 line quality heard in the recording (SPK-04). */
  audioQuality?: number;
  /** The decoded recording, when it could be read: F02 finds each set-question answer in it. */
  audio?: PcmAudio;
  model?: string;
  modelError?: string;
  voiceError?: string;
  /** What could not be done and why; recorded so staff see the call as not fully checked. */
  incomplete?: AnalysisGap[];
  now: Date;
}

export interface AnalysisResult {
  detections: Detection[];
  update: Pick<CallRecord, 'summary' | 'familySummary' | 'wellbeing' | 'speech'> & { analysis: CallAnalysis };
}

const R2_HISTORY_DAYS = 7;
const R4_HISTORY_DAYS = 7;
const MEAL_WORDS = /\b(eat|eaten|ate|eating|food|meal|meals|breakfast|lunch|dinner|hungry|appetite|rice|bread|biscuits?|snacks?|soup|cook|cooked)\b/i;
const EMPTY_MEMORY: CallMemory = { topics: [], plans: [], likes: [] };

const loose = (s: string) => normalizeUtterance(s).replace(/[^a-z0-9' ]/g, '').replace(/\s+/g, ' ').trim();

function evidence(callId: string, t: Turn, quote = t.text): Evidence {
  return { callId, quote: quote.trim().slice(0, 400), startMs: t.startMs, endMs: t.endMs };
}

/**
 * The model must point at a resident turn; a quote that is not in that turn is replaced by the
 * turn itself, so evidence is always the resident's real words (DET-06).
 */
export function groundEmergencies(review: ModelReview, transcript: Turn[], callId: string) {
  const out: { evidence: Evidence; symptom: string; confidence: number }[] = [];
  for (const e of review.emergencies) {
    let t: Turn | undefined = transcript[e.turn];
    if (t?.speaker !== 'resident') {
      const q = loose(e.quote);
      t = q ? transcript.find((x) => x.speaker === 'resident' && loose(x.text).includes(q)) : undefined;
    }
    if (!t) continue;
    const quote = loose(e.quote) && loose(t.text).includes(loose(e.quote)) ? e.quote : t.text;
    out.push({ evidence: evidence(callId, t, quote), symptom: e.symptom, confidence: e.confidence });
  }
  return out;
}

function r1Detection(input: AnalysisInput): Detection | null {
  const { call, transcript, review, resident, now } = input;
  // Raised during the call; family and staff were already called.
  if (call.emergency) return null;
  const found: { evidence: Evidence; confidence: number; symptom?: string }[] = [];
  for (const t of transcript) {
    if (t.speaker !== 'resident') continue;
    const signals = detectR1(t.text, resident.language);
    if (signals.length) found.push({ evidence: evidence(call.id, t), confidence: Math.max(...signals.map((s) => s.confidence)) });
  }
  if (review) found.push(...groundEmergencies(review, transcript, call.id));
  if (!found.length) return null;

  const merged = new Map<string, (typeof found)[number]>();
  for (const f of found) {
    const key = `${f.evidence.startMs}:${loose(f.evidence.quote)}`;
    const prev = merged.get(key);
    merged.set(key, prev ? { ...prev, confidence: Math.max(prev.confidence, f.confidence), symptom: prev.symptom ?? f.symptom } : f);
  }
  const unique = [...merged.values()];
  const symptom = unique.find((f) => f.symptom)?.symptom?.slice(0, 80);
  return {
    residentId: resident.id,
    rule: 'R1',
    urgency: 'emergency',
    confidence: Math.max(...unique.map((f) => f.confidence)),
    summary: symptom ? `Possible emergency found when reviewing the call (${symptom})` : 'Possible emergency found when reviewing the call',
    evidence: unique.slice(0, 5).map((f) => f.evidence),
    detectedAt: now.toISOString(),
  };
}

/**
 * Screening answers as the model read them off the transcript, keeping only what the resident
 * could actually have said: a known item, one of that item's own options, and a resident turn
 * behind it. The rest is discarded, because a wrong answer here would be scored as if it were real.
 */
export function groundAnswers(review: ModelReview, transcript: Turn[], date: string): ItemAnswer[] {
  return groundAnswerTurns(review, transcript).map(({ itemId, option }) => ({ date, itemId, option }));
}

/** As `groundAnswers`, but keeps the resident turn each answer came from, which F02 needs to find it in the recording. */
export function groundAnswerTurns(review: ModelReview, transcript: Turn[]): GroundedAnswer[] {
  const out = new Map<string, GroundedAnswer>();
  for (const a of review.answers) {
    if (transcript[a.turn]?.speaker !== 'resident') continue;
    let item;
    try {
      item = screenItem(a.itemId);
    } catch {
      continue;
    }
    const option = matchAnswer(item, a.answer);
    if (option === null) continue;
    out.set(item.id, { itemId: item.id, option, turn: a.turn });
  }
  return [...out.values()];
}

/**
 * The resident's request for a phone call, with the number read back out of their own turn rather
 * than taken from the model. The model reports that a number was agreed; the digits come from the
 * transcript, so a model that retypes one digit cannot redirect the message to a stranger.
 */
export function groundContactRequest(review: ModelReview, transcript: Turn[]): ContactRequest | null {
  const r = review.contactRequest;
  if (!r?.who.trim()) return null;
  const turn = transcript[r.turn];
  if (turn?.speaker !== 'resident') return null;
  const number = r.confirmed ? parseSpokenNumber(turn.text) : null;
  return {
    who: r.who.trim(),
    ...(number ? { number } : {}),
    // Without a number we have read out of their own words, nothing was confirmed.
    confirmed: Boolean(number),
    turn: r.turn,
  };
}

function intakeFor(input: AnalysisInput): IntakeObservation {
  const date = input.call.localDate ?? localDate(new Date(input.call.startedAt), input.resident.timeZone);
  const i = input.review?.intake;
  if (!i) return { date, status: 'unknown' };
  return {
    date,
    status: i.status,
    ...(i.fluids !== 'unknown' ? { fluids: i.fluids } : {}),
    ...(i.reportedPoorDays > 0 ? { reportedPoorDays: i.reportedPoorDays } : {}),
  };
}

function mealEvidence(input: AnalysisInput): Evidence[] {
  const { transcript, call, review } = input;
  const cited = (review?.intake.evidenceTurns ?? []).map((i) => transcript[i]).filter((t): t is Turn => t?.speaker === 'resident');
  const aboutFood = (t: Turn, i: number) =>
    t.speaker === 'resident' && (MEAL_WORDS.test(t.text) || (transcript[i - 1]?.speaker === 'agent' && MEAL_WORDS.test(transcript[i - 1]!.text)));
  const turns = cited.length ? cited : transcript.filter(aboutFood);
  return turns.slice(0, 3).map((t) => evidence(call.id, t));
}

function days(n: number): string {
  return n >= 2 ? ` for ${n} days` : '';
}

/** Reads to staff as the two separate worries they are, because the action differs. */
function r2Summary(a: { poorIntakeDays: number; poorFluidDays: number }): string {
  const parts: string[] = [];
  if (a.poorIntakeDays > 0) parts.push(`has not been eating enough${days(a.poorIntakeDays)}`);
  if (a.poorFluidDays > 0) parts.push(`has not been drinking enough${days(a.poorFluidDays)}`);
  const text = parts.join(' and ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** DET-04: counts poor-intake days together with the earlier calls. */
function r2Detection(input: AnalysisInput, intake: IntakeObservation): Detection | null {
  if (intake.status !== 'poor' && intake.fluids !== 'poor') return null;
  const since = Date.parse(input.call.startedAt) - R2_HISTORY_DAYS * 86_400_000;
  const observations = input.history
    .filter((c) => c.analysis?.intake && Date.parse(c.startedAt) >= since && c.startedAt <= input.call.startedAt)
    .map((c) => c.analysis!.intake);
  const a = assessR2([...observations, intake]);
  if (!a.urgency) return null;
  return {
    residentId: input.resident.id,
    rule: 'R2',
    urgency: a.urgency,
    confidence: 0.8,
    poorIntakeDays: a.poorIntakeDays,
    summary: r2Summary(a),
    evidence: mealEvidence(input),
    detectedAt: input.now.toISOString(),
  };
}

/** SPK-02 / SPK-03: only this call's assessment against the resident's own baseline. */
function r3Detection(input: AnalysisInput, sample: CallSpeechSample): Detection | null {
  if (!sample.usable) return null;
  const samples = [sample, ...input.history.map((c) => c.speech).filter((s): s is CallSpeechSample => !!s && s.callId !== sample.callId)];
  const baseline = buildBaseline(samples, input.resident.serviceStartedAt);
  const a = assessSpeechChange(samples, baseline);
  if (a.status !== 'assessed' || !a.urgency || !a.recentCallIds.includes(sample.callId)) return null;
  const changed = new Set(a.contributors.map((c) => c.feature));
  const fromRecording = (sample.examples ?? []).filter((e: SpeechExample) =>
    e.kind === 'slow_response' ? changed.has('responseLatencyMs') : changed.has('repairRate'),
  );
  const longest = input.transcript
    .filter((t) => t.speaker === 'resident')
    .sort((x, y) => y.text.length - x.text.length)
    .slice(0, 2)
    .map((t) => evidence(input.call.id, t));
  const examples = [
    ...fromRecording.slice(0, 3).map((e) => ({ callId: input.call.id, quote: e.quote, ...(e.startMs !== undefined ? { startMs: e.startMs } : {}) })),
    ...(fromRecording.length ? [] : longest),
  ];
  const changes = a.contributors.map((c) => describeFeatureChange(c, 'en')).join('; ') || 'Speech differs from usual';
  const trend = describeTrend(a.trend, 'en');
  return {
    residentId: input.resident.id,
    rule: 'R3',
    urgency: a.urgency,
    confidence: Math.min(0.9, 0.5 + a.magnitude / 8),
    changeMagnitude: a.magnitude,
    trend: a.trend,
    speechChange: { callId: input.call.id, contributors: a.contributors, recentCallIds: a.recentCallIds },
    summary: trend ? `${changes}; ${trend}` : changes,
    evidence: examples,
    detectedAt: input.now.toISOString(),
  };
}

/** R4: the call where nobody said anything. The other three rules all need words to work on. */
function r4Detection(input: AnalysisInput): Detection | null {
  const { call, resident, history, now } = input;
  const ended = call.conversation?.endedBy;
  if (ended !== 'silent_after_greeting' && ended !== 'stopped_responding') return null;
  // Issue #15's latest policy: exhausted prompts are an R1 flag. This records the observed
  // silence, without fabricating symptoms or a quote. Older calls retain their R4 assessment.
  if (call.conversation?.noResponseEscalated) {
    if (call.emergency || call.conversation.noResponseCaseId) return null;
    return exhaustedPromptDetection(resident.id, ended, call.conversation.at);
  }
  const since = Date.parse(call.startedAt) - R4_HISTORY_DAYS * 86_400_000;
  const same = history.filter(
    (c) => c.id !== call.id && c.conversation?.endedBy === ended && Date.parse(c.startedAt) >= since && c.startedAt <= call.startedAt,
  );
  const a = assessNoResponse(ended, same.length + 1);
  if (!a.urgency) return null;
  return {
    residentId: resident.id,
    rule: 'R4',
    urgency: a.urgency,
    // Nothing was interpreted here: either the line carried words or it did not.
    confidence: 1,
    noResponse: ended,
    summary: a.summary,
    // The silence is the finding, so there is no quote to show; the recording stands in for it.
    evidence: [],
    detectedAt: now.toISOString(),
  };
}

export function analyse(input: AnalysisInput): AnalysisResult {
  const { review, call, transcript } = input;
  const intake = intakeFor(input);
  const grounded = review ? groundAnswerTurns(review, transcript) : [];
  const answers: ItemAnswer[] = grounded.map(({ itemId, option }) => ({ date: intake.date, itemId, option }));
  // Only a call with a recording has clips; the answers themselves are kept either way. After a
  // reconnect, turn times run on from the first stream's last turn, not from the time in its
  // recording, so no answer in such a call can be placed reliably.
  const reconnected = (call.streams ?? 1) > 1 || Boolean(call.extraAudioUris?.length);
  const heard = typeof input.timing === 'object' ? input.timing.repairs : undefined;
  const clips: AnswerClip[] = input.audio && call.source !== 'imported' && !reconnected ? answerClips(input.audio, transcript, grounded, heard) : [];
  const contactRequest = review ? groundContactRequest(review, transcript) : null;
  const speech = extractSpeechSample(
    call.id,
    call.startedAt,
    transcript,
    review?.topicCoherence ?? null,
    {
      ...(review ? { noisy: review.noisy, temporaryCondition: review.temporaryCondition } : {}),
      ...(input.audioQuality !== undefined ? { audioQuality: input.audioQuality } : {}),
    },
    input.timing ?? 'transcript',
  );
  // Imported history only builds the baseline and memory; it must not raise alerts about the past.
  const detections =
    call.source === 'imported'
      ? []
      : [r1Detection(input), r2Detection(input, intake), r3Detection(input, speech), r4Detection(input)].filter((d): d is Detection => d !== null);

  return {
    detections,
    update: {
      ...(review ? { summary: review.staffSummary, familySummary: review.familySummary, wellbeing: wellbeingFrom(review, transcript) } : {}),
      speech,
      analysis: {
        at: input.now.toISOString(),
        ...(input.model && review ? { model: input.model } : {}),
        turns: transcript.length,
        intake,
        memory: review?.memory ?? EMPTY_MEMORY,
        ...(answers.length ? { answers } : {}),
        ...(clips.length ? { clips } : {}),
        ...(contactRequest ? { contactRequest } : {}),
        ...(input.incomplete?.length ? { incomplete: input.incomplete } : {}),
        ...(input.modelError ? { error: input.modelError } : {}),
        ...(input.voiceError ? { voiceError: input.voiceError } : {}),
      },
    },
  };
}
