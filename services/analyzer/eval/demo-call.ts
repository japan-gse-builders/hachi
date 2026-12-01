/**
 * A SYNTHETIC demo resident's call, as `seed:demo` stores it and `demo:samples` renders it. Hachi
 * goes through the call as on a live one, the person talks the way older people do
 * (`elder-speech.ts`), and that day's set questions are asked before the goodbye
 * (`set-questions.ts`).
 *
 * Edith is the one the demo scripts follow from start to finish, and they say she is slower to
 * answer and restarts her sentences more often, so her demo self has both changes. Her R3
 * evaluation self (`syn-c1`) keeps the one change the evaluation scored.
 */
import { itemsForCall } from '@hachi/core';
import { withElderSpeech } from './elder-speech.js';
import { buildCall, type PersonProfile, type ScriptedCall } from './scenario.js';
import { withSetQuestions, type AskedItem } from './set-questions.js';

export const DEMO_CHANGES: Partial<Record<string, Pick<PersonProfile, 'change' | 'expectedFeatures' | 'note'>>> = {
  'syn-c1': {
    change: 'slower_repairs',
    expectedFeatures: ['responseLatencyMs', 'repairRate'],
    note: 'responses become 70–100% slower and sentences are restarted 3× more often',
  },
};

export const demoProfile = (p: PersonProfile): PersonProfile => ({ ...p, ...DEMO_CHANGES[p.id] });

/** `serviceStartedOn` and `callDate` (YYYY-MM-DD) pick the day's set questions, as `analyzeCall` does. */
export function demoCall(seed: number, p: PersonProfile, day: number, serviceStartedOn: string, callDate: string): { call: ScriptedCall; asked: AskedItem[] } {
  const profile = demoProfile(p);
  const scripted = buildCall(seed, profile, day, { liveFlow: true });
  return withSetQuestions(seed, withElderSpeech(seed, scripted, profile), profile, itemsForCall(serviceStartedOn, callDate));
}
