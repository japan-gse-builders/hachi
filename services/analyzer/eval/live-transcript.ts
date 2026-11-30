/**
 * Turn times as the live transcript has them, for a SYNTHETIC call whose mixed transcript times are
 * exactly where each clip sits in the recording. The voice gateway stamps a turn when its text
 * arrives (`appendTurn`), not when it was said: the resident's words come in after they start
 * speaking, Hachi's roughly as they are played. The amounts are assumptions inside the window
 * `answerClips` searches, not measurements of the live gateway.
 */
import type { Turn } from '@hachi/core';
import { hashSeed, rng } from './scenario.js';

export const RESIDENT_LAG_MS = { min: 1_500, max: 6_000 };

export function asLiveTranscript(transcript: Turn[], seed: number, callId: string): Turn[] {
  const r = rng(hashSeed(seed, callId, 'live-transcript'));
  const between = (min: number, max: number) => Math.round(min + r() * (max - min));
  let last = 0;
  return transcript.map((t) => {
    const late = t.speaker === 'resident' ? between(RESIDENT_LAG_MS.min, RESIDENT_LAG_MS.max) : between(-300, 700);
    const startMs = Math.max(last, t.startMs + late);
    const endMs = Math.max(startMs, t.endMs + (t.speaker === 'resident' ? between(500, 2_500) : between(-1_000, 500)));
    last = startMs;
    return { ...t, startMs, endMs };
  });
}
