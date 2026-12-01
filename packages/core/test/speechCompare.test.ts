import { describe, expect, it } from 'vitest';
import {
  answerClips,
  changedCalls,
  CLIP_MAX_MS,
  compareSpeech,
  latestSpeechChange,
  MAX_COMPARED_QUESTIONS,
  questionText,
  type ComparableCall,
  type Detection,
  type HeardRepair,
  type PcmAudio,
  type Segment,
  type Turn,
} from '../src/index.js';

const RATE = 8000;

/** A quiet line with "speech" (a 300 Hz tone) during the given segments. */
function channel(durationMs: number, speech: Segment[]): Int16Array {
  const out = new Int16Array((durationMs * RATE) / 1000);
  for (let i = 0; i < out.length; i++) out[i] = i % 2 ? 20 : -20;
  for (const s of speech) {
    for (let i = (s.startMs * RATE) / 1000; i < (s.endMs * RATE) / 1000 && i < out.length; i++) {
      out[i] = Math.round(8000 * Math.sin((2 * Math.PI * 300 * i) / RATE));
    }
  }
  return out;
}

/** Channel 0 is the resident, channel 1 is Hachi, as in the recordings. */
function audio(resident: Segment[], agent: Segment[], durationMs = 40_000): PcmAudio {
  return { sampleRate: RATE, channels: [channel(durationMs, resident), channel(durationMs, agent)] };
}

const turn = (speaker: Turn['speaker'], startMs: number, endMs: number, text = 'Often I suppose.'): Turn => ({ speaker, text, startMs, endMs });

describe('answerClips (F02)', () => {
  // Hachi asks the question from 0 to 2 s. The resident answers from 2.5 s, but the transcript
  // places the answer 3 s later, as it does in practice.
  const question: Segment[] = [{ startMs: 0, endMs: 2000 }];
  const transcript: Turn[] = [turn('agent', 0, 2000, 'How often do you feel left out?'), turn('resident', 5500, 8000)];
  const answer = [{ itemId: 'uls3.left_out', option: 2, turn: 1 }];

  it('finds the answer despite the transcript lag, from the end of the question so the pause can be heard', () => {
    const clips = answerClips(audio([{ startMs: 2500, endMs: 4000 }], question), transcript, answer);
    expect(clips).toEqual([{ itemId: 'uls3.left_out', answer: 'Often', startMs: 1000, endMs: 4000, quote: 'Often I suppose.', responseMs: 500 }]);
  });

  it('keeps a short pause inside one answer, and stops where Hachi speaks again', () => {
    const resident = [
      { startMs: 2500, endMs: 3000 },
      { startMs: 4000, endMs: 5000 },
    ];
    const agentAgain = [...question, { startMs: 6000, endMs: 7000 }];
    expect(answerClips(audio(resident, agentAgain), transcript, answer)[0]).toMatchObject({ endMs: 5000 });
    const overlapped = [...transcript, turn('agent', 4800, 6000, 'Thank you.')];
    expect(answerClips(audio(resident, [...question, { startMs: 4800, endMs: 6000 }]), overlapped, answer)[0]).toMatchObject({ endMs: 4800 });
  });

  it('finds a long answer, which the transcript stamps only once it is over', () => {
    const resident = [
      { startMs: 2500, endMs: 9000 },
      { startMs: 10_000, endMs: 18_000 },
    ];
    const late: Turn[] = [turn('agent', 0, 2000), turn('resident', 19_000, 19_000), turn('agent', 19_000, 21_000)];
    const clip = answerClips(audio(resident, [...question, { startMs: 19_000, endMs: 21_000 }]), late, answer)[0];
    expect(clip).toMatchObject({ startMs: 1000, endMs: 2500 + CLIP_MAX_MS, responseMs: 500 });
  });

  it('counts an answer that starts over the end of the question, with no response time', () => {
    const clip = answerClips(audio([{ startMs: 1600, endMs: 3500 }], question), transcript, answer)[0];
    expect(clip).toMatchObject({ startMs: 600, endMs: 3500, responseMs: null });
  });

  it('takes a short reply that barely outlasts the question when there is nothing else', () => {
    const clip = answerClips(audio([{ startMs: 1800, endMs: 2100 }], question), transcript, answer)[0];
    expect(clip).toMatchObject({ startMs: 800, responseMs: null });
  });

  it('ignores echo under the question and a click before the answer', () => {
    const resident = [
      { startMs: 800, endMs: 1100 },
      { startMs: 2300, endMs: 2450 },
      { startMs: 5000, endMs: 6500 },
    ];
    const late: Turn[] = [turn('agent', 0, 2000), turn('resident', 7500, 7500)];
    expect(answerClips(audio(resident, question), late, answer)[0]).toMatchObject({ startMs: 1000, endMs: 6500, responseMs: 3000 });
  });

  it('measures the pause from the question when Hachi starts to speak again as the resident does', () => {
    const agent = [...question, { startMs: 5000, endMs: 5300 }];
    const late: Turn[] = [turn('agent', 0, 2000), turn('resident', 8000, 8000)];
    expect(answerClips(audio([{ startMs: 5100, endMs: 7000 }], agent), late, answer)[0]).toMatchObject({ startMs: 1000, responseMs: 3100 });
  });

  it('starts just before the answer when the pause is too long to play', () => {
    const late: Turn[] = [turn('agent', 0, 2000), turn('resident', 13_000, 13_000)];
    expect(answerClips(audio([{ startMs: 11_000, endMs: 12_000 }], question), late, answer)[0]).toMatchObject({ startMs: 10_000, responseMs: 9000 });
  });

  it('uses each reply in the recording for one answer only', () => {
    const agent = [...question, { startMs: 6000, endMs: 8000 }];
    const two: Turn[] = [turn('agent', 0, 2000), turn('resident', 4500, 4500), turn('agent', 6000, 8000), turn('resident', 9000, 9000)];
    const clips = answerClips(audio([{ startMs: 2500, endMs: 4000 }], agent), two, [
      { itemId: 'uls3.left_out', option: 2, turn: 1 },
      { itemId: 'kcl.shopping', option: 0, turn: 3 },
    ]);
    expect(clips.map((c) => [c.itemId, c.startMs])).toEqual([['uls3.left_out', 1000]]);
  });

  it('gives each clip the repairs heard near its answer whose words are in it, and none when nobody listened', () => {
    const heard: HeardRepair[] = [
      // The model's times are rough: this one is placed seconds after the answer it was said in.
      { kind: 'false_start', quote: 'of- often', startMs: 7000 },
      { kind: 'repetition', quote: 'I I suppose', startMs: 3600 },
      // Near the answer, but said in another reply.
      { kind: 'correction', quote: 'Tuesday, no, Wednesday', startMs: 3000 },
      { kind: 'filler', quote: 'um, Often I', startMs: 20_000 },
    ];
    const clip = answerClips(audio([{ startMs: 2500, endMs: 4000 }], question), transcript, answer, heard)[0];
    expect(clip?.repairs).toEqual([
      { kind: 'false_start', quote: 'of- often' },
      { kind: 'repetition', quote: 'I I suppose' },
    ]);
    expect(answerClips(audio([{ startMs: 2500, endMs: 4000 }], question), transcript, answer, [])[0]?.repairs).toEqual([]);
    expect(answerClips(audio([{ startMs: 2500, endMs: 4000 }], question), transcript, answer)[0]).not.toHaveProperty('repairs');
  });

  it('caps a long answer at the clip length', () => {
    const clip = answerClips(audio([{ startMs: 2500, endMs: 30_000 }], question), transcript, answer)[0]!;
    expect(clip.endMs - 2500).toBe(CLIP_MAX_MS);
  });

  it('gives no clip when the answer cannot be found near the transcript time, rather than a guessed one', () => {
    const far: Turn[] = [turn('agent', 0, 2000), turn('resident', 30_000, 32_000)];
    expect(answerClips(audio([{ startMs: 2500, endMs: 4000 }], question), far, answer)).toEqual([]);
  });

  it('only clips answers the resident gave, never Hachi\'s own turns', () => {
    const agentTurn: Turn[] = [turn('agent', 0, 2000), turn('agent', 5500, 8000, 'Often')];
    expect(answerClips(audio([{ startMs: 2500, endMs: 4000 }], question), agentTurn, [{ itemId: 'uls3.left_out', option: 2, turn: 1 }])).toEqual([]);
  });

  it('clips each question separately and keeps the transcript quote short', () => {
    const agent: Segment[] = [
      { startMs: 0, endMs: 2000 },
      { startMs: 6000, endMs: 8000 },
    ];
    const resident = [
      { startMs: 2500, endMs: 4000 },
      { startMs: 8500, endMs: 10_000 },
    ];
    const long = 'x'.repeat(300);
    const two: Turn[] = [turn('agent', 0, 2000), turn('resident', 5500, 8000, long), turn('agent', 9000, 10_000), turn('resident', 11_500, 13_000, 'Yes')];
    const clips = answerClips(audio(resident, agent), two, [
      { itemId: 'uls3.left_out', option: 2, turn: 1 },
      { itemId: 'kcl.shopping', option: 0, turn: 3 },
    ]);
    expect(clips.map((c) => c.itemId)).toEqual(['uls3.left_out', 'kcl.shopping']);
    expect(clips[0]!.quote).toHaveLength(200);
    expect(clips[1]!.answer).toBe('Yes');
  });

  it('gives no clip for a turn past the end of the recording', () => {
    const late: Turn[] = [turn('agent', 0, 2000), turn('resident', 41_000, 42_000)];
    expect(answerClips(audio([{ startMs: 38_500, endMs: 39_500 }], [{ startMs: 37_000, endMs: 38_000 }]), late, answer)).toEqual([]);
  });

  it('gives nothing without both channels or without answers', () => {
    const mono: PcmAudio = { sampleRate: RATE, channels: [channel(5000, [])] };
    expect(answerClips(mono, transcript, answer)).toEqual([]);
    expect(answerClips(audio([], question), transcript, [])).toEqual([]);
  });
});

describe('compareSpeech (F02)', () => {
  const contributors = [{ feature: 'responseLatencyMs' as const, adverseZ: 3, baselineMean: 900, recentMean: 6000 }];
  const change = { callId: 'now', contributors, recentCallIds: ['r1', 'r2', 'now'] };
  const clip = (itemId: string, answer = 'Often') => ({ itemId, answer, quote: `${itemId} said`, startMs: 1000, endMs: 4000 });
  const at = (day: number) => new Date(Date.parse('2026-09-01T02:00:00.000Z') + day * 86_400_000).toISOString();
  const baseline = { from: '2026-09-01T00:00:00.000Z', to: '2026-09-29T00:00:00.000Z' };
  const call = (id: string, day: number, clips: ReturnType<typeof clip>[], more: Partial<ComparableCall> = {}): ComparableCall => ({
    callId: id,
    at: at(day),
    hasRecording: true,
    expired: false,
    clips,
    ...more,
  });
  const recent = (clips: ReturnType<typeof clip>[], more: Partial<ComparableCall> = {}) => [call('r1', 38, []), call('r2', 39, []), call('now', 40, clips, more)];

  it('pairs each answer from the flagged call with the latest usual answer to the same question', () => {
    const cmp = compareSpeech(change, [
      call('u1', 2, [clip('uls3.left_out')]),
      call('u2', 10, [clip('uls3.left_out', 'Hardly ever or never'), clip('kcl.shopping')]),
      ...recent([clip('uls3.left_out', 'Often'), clip('kcl.shopping', 'No'), clip('kcl.banking', 'Yes')]),
    ], baseline);
    expect(cmp).toMatchObject({ callId: 'now', at: at(40), gap: null, averagedOver: 3, recentCalls: 3, recentRecordings: 3, usualCalls: 2, usualRecordings: 2, changes: contributors });
    expect(cmp.questions.map((q) => q.itemId)).toEqual(['uls3.left_out', 'kcl.shopping']);
    expect(cmp.questions[0]).toMatchObject({ usual: { callId: 'u2', answer: 'Hardly ever or never' }, usualFromBaseline: true, recent: { callId: 'now', answer: 'Often' } });
  });

  it('passes on the repairs heard in each answer, and leaves them off clips cut before they were counted', () => {
    const heard = { ...clip('uls3.left_out'), repairs: [{ kind: 'false_start' as const, quote: 'of- often' }] };
    const cmp = compareSpeech(change, [call('u', 3, [clip('uls3.left_out')]), ...recent([heard])], baseline);
    expect(cmp.questions[0]!.recent.repairs).toEqual([{ kind: 'false_start', quote: 'of- often' }]);
    expect(cmp.questions[0]!.usual).not.toHaveProperty('repairs');
  });

  it('takes an answer from another recent call when the flagged call has none for that question', () => {
    const cmp = compareSpeech(change, [call('u', 3, [clip('kcl.shopping')]), call('r1', 38, [clip('kcl.shopping', 'No')]), call('r2', 39, []), call('now', 40, [])], baseline);
    expect(cmp.questions[0]!.recent).toMatchObject({ callId: 'r1', answer: 'No' });
  });

  it('prefers the baseline period, and otherwise uses the latest call before the recent ones', () => {
    const calls = [call('u', 3, [clip('uls3.left_out', 'Some of the time')]), call('later', 33, [clip('uls3.left_out', 'Hardly ever or never')]), ...recent([clip('uls3.left_out')])];
    expect(compareSpeech(change, calls, baseline).questions[0]).toMatchObject({ usual: { callId: 'u' }, usualFromBaseline: true });
    // With a retention period, the baseline period's recordings are gone long before the change.
    const expired = calls.map((c) => (c.callId === 'u' ? { ...c, expired: true, clips: [] } : c));
    expect(compareSpeech(change, expired, baseline).questions[0]).toMatchObject({ usual: { callId: 'later' }, usualFromBaseline: false });
    // Past the history limit there is no baseline at all.
    expect(compareSpeech(change, calls.slice(1), null).questions[0]).toMatchObject({ usual: { callId: 'later' }, usualFromBaseline: false });
  });

  it('never takes a usual answer from the recent calls, a later call, or a call another change was measured in', () => {
    const cmp = compareSpeech(
      change,
      [call('flagged-before', 30, [clip('uls3.left_out')]), call('r1', 38, [clip('kcl.shopping')]), call('r2', 39, []), call('now', 40, [clip('uls3.left_out')]), call('after', 41, [clip('uls3.left_out')])],
      baseline,
      new Set(['flagged-before']),
    );
    expect(cmp).toMatchObject({ gap: 'no_usual_calls', usualCalls: 0, questions: [] });
  });

  it('shows at most a few questions side by side', () => {
    const ids = ['uls3.left_out', 'uls3.isolated', 'kcl.shopping', 'kcl.banking'];
    const cmp = compareSpeech(change, [call('u', 3, ids.map((id) => clip(id))), ...recent(ids.map((id) => clip(id)))], baseline);
    expect(cmp.questions).toHaveLength(MAX_COMPARED_QUESTIONS);
  });

  it('says why nothing can be compared', () => {
    const usual = call('u', 3, [clip('uls3.left_out')]);
    expect(compareSpeech(change, [usual], baseline)).toMatchObject({ gap: 'recent_not_found', at: null, recentCalls: 0 });
    expect(compareSpeech(change, [usual, ...recent([])], baseline)).toMatchObject({ gap: 'no_recent_answers' });
    expect(compareSpeech(change, [usual, ...recent([]).map((c) => ({ ...c, expired: true }))], baseline)).toMatchObject({ gap: 'recent_expired', recentRecordings: 0 });
    expect(compareSpeech(change, recent([clip('uls3.left_out')]), baseline)).toMatchObject({ gap: 'no_usual_calls' });
    expect(compareSpeech(change, [{ ...usual, expired: true, clips: [] }, ...recent([clip('uls3.left_out')])], baseline)).toMatchObject({ gap: 'usual_expired', usualRecordings: 0 });
    expect(compareSpeech(change, [call('u', 3, [], { hasRecording: false }), call('v', 4, []), ...recent([clip('uls3.left_out')])], baseline)).toMatchObject({
      gap: 'no_usual_answers',
      usualCalls: 2,
      usualRecordings: 1,
    });
    expect(compareSpeech(change, [call('u', 3, [clip('kcl.shopping')]), ...recent([clip('uls3.left_out')])], baseline)).toMatchObject({ gap: 'no_shared_question' });
  });

  it('falls back to the flagged call alone for detections that did not record the recent calls', () => {
    const cmp = compareSpeech({ callId: 'now', contributors: [] }, [call('r2', 39, [clip('uls3.left_out')]), call('now', 40, [clip('uls3.left_out')])], baseline);
    expect(cmp).toMatchObject({ averagedOver: null, recentCalls: 1, usualCalls: 1, questions: [{ usual: { callId: 'r2' }, recent: { callId: 'now' } }] });
  });

  it('words a question as the resident heard it', () => {
    expect(questionText('uls3.left_out')).toBe('How often do you feel left out?');
    expect(questionText('phq2.down')).toBe('Over the last two weeks, how often have you been bothered by feeling down, depressed, or hopeless?');
  });

  it('takes the change from the most recent R3 detection that recorded one', () => {
    const d = (detectedAt: string, callId?: string): Detection => ({
      residentId: 'r',
      rule: 'R3',
      urgency: 'watch',
      confidence: 0.6,
      summary: 's',
      evidence: [],
      detectedAt,
      ...(callId ? { speechChange: { callId, contributors: [] } } : {}),
    });
    expect(latestSpeechChange([d('2026-10-01T00:00:00Z', 'old'), d('2026-10-03T00:00:00Z', 'new'), d('2026-10-02T00:00:00Z')])).toEqual({
      callId: 'new',
      contributors: [],
    });
    expect(latestSpeechChange([d('2026-10-01T00:00:00Z')])).toBeNull();
  });

  it('falls back to the call named in the evidence for detections made before the change was recorded', () => {
    const old: Detection = {
      residentId: 'r',
      rule: 'R3',
      urgency: 'watch',
      confidence: 0.6,
      summary: 's',
      detectedAt: '2026-10-05T00:00:00Z',
      evidence: [{ callId: 'call-9', quote: 'q' }],
    };
    expect(latestSpeechChange([old])).toEqual({ callId: 'call-9', contributors: [] });
  });

  it('lists every call a speech change was measured in', () => {
    const d = (more: Partial<Detection>): Detection => ({ residentId: 'r', rule: 'R3', urgency: 'watch', confidence: 0.6, summary: 's', evidence: [], detectedAt: '2026-10-01T00:00:00Z', ...more });
    expect(changedCalls([
      d({ speechChange: { callId: 'c3', contributors: [], recentCallIds: ['c1', 'c2', 'c3'] } }),
      d({ evidence: [{ callId: 'old', quote: 'q' }] }),
    ])).toEqual(new Set(['c3', 'c1', 'c2', 'old']));
  });
});
