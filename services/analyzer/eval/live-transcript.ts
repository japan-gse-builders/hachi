/**
 * Turn times as the live transcript has them, for a SYNTHETIC call whose mixed transcript times are
 * exactly where each clip sits in the recording. The voice gateway stamps a turn when its text
 * arrives (`appendTurn`), not when it was said. In the four real calls in production on 30 Nov 2026,
 * Hachi's turns were stamped within 0.1 s of when they are heard, and its text ran ahead of its
 * voice, ending 1–2 s before it did; each of the resident's turns was stamped once, as they finished
 * and Hachi started to reply, so 1–15 s after they started speaking.
 *
 * - `live` stamps turns that way.
 * - `stressed` is worse than anything seen: Hachi's turns up to 1 s off, and the resident's anywhere
 *   from half a second into their reply to a second after Hachi's next turn starts, which can push
 *   that turn late as well.
 */
import type { Turn } from '@hachi/core';
import { hashSeed, rng } from './scenario.js';

export type TranscriptTiming = 'exact' | 'live' | 'stressed';

export function asLiveTranscript(transcript: Turn[], seed: number, callId: string, timing: TranscriptTiming = 'live'): Turn[] {
  if (timing === 'exact') return transcript.map((t) => ({ ...t }));
  const r = rng(hashSeed(seed, callId, 'live-transcript', timing));
  const between = (min: number, max: number) => Math.round(min + r() * (max - min));
  const stressed = timing === 'stressed';
  let last = 0;
  return transcript.map((t, i) => {
    let startMs: number;
    let endMs: number;
    if (t.speaker === 'agent') {
      startMs = t.startMs + (stressed ? between(-1_000, 1_000) : between(0, 100));
      endMs = t.endMs - between(500, 2_000);
    } else {
      const next = transcript.slice(i + 1).find((n) => n.speaker === 'agent');
      const arrived = next ? next.startMs - between(0, 150) : t.endMs + between(800, 1_500);
      startMs = stressed ? between(t.startMs + 500, (next?.startMs ?? arrived) + 1_000) : Math.max(t.startMs, arrived);
      endMs = startMs;
    }
    startMs = Math.max(last, startMs);
    last = startMs;
    return { ...t, startMs, endMs: Math.max(startMs, endMs) };
  });
}
