/**
 * The day's set questions for a SYNTHETIC demo call, so the case page has answers to compare (F02).
 * Hachi asks them as the voice gateway is told to: in the item's own words, then the answers read
 * out. The person gives the same answer every time, as a stable person would, so what changes
 * between their usual and recent calls is how they say it, not what they say.
 */
import type { ScreenItem } from '@hachi/core';
import { effectsFor, fill, hashSeed, rng, type PersonProfile, type Rng, type ScriptedCall, type ScriptedTurn } from './scenario.js';

/** Replies that settle each item on its low-risk answer; `option` is the index of that answer. */
export const REPLIES: Record<string, { option: number; say: string[] }> = {
  'uls3.companionship': { option: 0, say: ['Hardly ever, really. {friend} pops in most days, and my {rel} rings on Sundays.', 'Hardly ever or never. I have plenty of people around me.'] },
  'kcl.out_weekly': { option: 0, say: ['Yes, I go out most days. I walk down to {place} in the {time}.', 'Oh yes, at least once a week. I go to {place} with {friend}.'] },
  'uls3.left_out': { option: 0, say: ['Hardly ever. People are very kind to me here.', 'Hardly ever or never. {friend} always asks me along.'] },
  'kcl.chewing': { option: 1, say: ['No, my teeth are still good. I can eat anything I like.', 'No, not at all. I had {dinner} last night with no trouble.'] },
  'uls3.isolated': { option: 0, say: ['Hardly ever. I see {friend} most weeks, and my {rel} rings me.', 'Hardly ever or never, I keep myself busy with {hobby}.'] },
  'kcl.choking': { option: 1, say: ['No, never. I drink my tea slowly and it is fine.', 'No, I do not. Soup and tea go down perfectly well.'] },
  'phq2.interest': { option: 0, say: ['Not at all. I still enjoy {hobby} very much.', 'Not at all, I look forward to my days.'] },
  'kcl.out_less': { option: 1, say: ['No, about the same as last year. I still go to {place} every week.', 'No, I go out just as much as I used to.'] },
  'phq2.down': { option: 0, say: ['Not at all. I have been in quite good spirits.', 'Not at all, thank you. I feel fine in myself.'] },
  'kcl.dry_mouth': { option: 1, say: ['No, it does not bother me. I keep a glass of water by the kettle.', 'No, not really, my mouth is fine.'] },
  'frail.resistance': { option: 1, say: ['No, I can manage the stairs to my flat without stopping.', 'No difficulty. I walk up the steps at {place} without a rest.'] },
  'kcl.repeating': { option: 1, say: ['No, nobody has said that to me. I keep a little diary as well.', 'No, they do not. My memory is still quite good.'] },
  'frail.ambulation': { option: 1, say: ['No, no difficulty. I walk to {place} and back on my own.', 'No, I can walk a long way. I go to {place} most days.'] },
  'kcl.date': { option: 1, say: ['No, I always know the date. I cross the days off on the calendar in the kitchen.', 'No, I know what day it is. The newspaper comes every morning.'] },
  'frail.fatigue': { option: 1, say: ['None or some of the time. Only after a long walk.', 'Some of the time, but I sleep well, so not often.'] },
  'kcl.phone': { option: 0, say: ['Yes, I look the numbers up in my little book and ring them myself.', 'Yes, I do. I rang the clinic myself on {day}.'] },
  'kcl.weight_loss': { option: 1, say: ['No, my weight has stayed about the same.', 'No, I have not lost any weight, I eat well.'] },
  'kcl.shopping': { option: 0, say: ['Yes, I do my own shopping at the supermarket near {place}.', 'Yes, I go to the shops myself every few days.'] },
  'steadi.fall_year': { option: 1, say: ['No, I have not fallen. I am careful on the steps.', 'No, not once this year, touch wood.'] },
  'kcl.transport': { option: 0, say: ['Yes, I take the bus on my own to go to {place}.', 'Yes, I go on the train by myself when I need to.'] },
  'steadi.fall_fear': { option: 1, say: ['No, I do not worry about it. I feel steady on my feet.', 'No, not really, I take my time.'] },
  'kcl.banking': { option: 0, say: ['Yes, I go to the post office myself and manage my own money.', 'Yes, I do my own banking, I always have.'] },
  'steadi.unsteady': { option: 1, say: ['No, I feel quite steady when I walk.', 'No, I am fine on my feet.'] },
  'kcl.visit_friends': { option: 0, say: ['Yes, I go round to see {friend} for tea most weeks.', 'Yes, I visit {friend} at home on {day}s.'] },
  'steadi.chair': { option: 1, say: ['No, that is not true for me. I can stand up without using my hands.', 'No, I get up from my chair quite easily.'] },
  'kcl.advise': { option: 0, say: ['Yes, my {rel} often asks me what I think.', 'Yes, {friend} comes to me for advice about the garden.'] },
};

const ACKS = ['Thank you.', 'Lovely, thank you.', 'I see.', 'Thank you for telling me.'];

/** Hachi's question, as `askLine` in the voice gateway tells it to be asked. */
export function askItem(item: ScreenItem): string {
  const question = item.recall ? `${item.recall} ${item.text}` : item.text;
  const labels = item.options.map((o) => o.label);
  if (labels.join('/') === 'Yes/No') return `${question} Yes or no?`;
  const list = labels.map((l, i) => (i === 0 ? l : l.toLowerCase()));
  return `${question} Would you say ${list.slice(0, -1).join(', ')}, or ${list.at(-1)}?`;
}

/** Self-repairs in a reply, as the person's change would bring them: none in their usual calls. */
function withRepairs(r: Rng, text: string, count: number): string {
  const words = text.split(' ');
  const slots = words.map((_, i) => i).filter((i) => i > 0 && /^[A-Za-z]+[,.]?$/.test(words[i]!));
  for (let k = 0; k < count && slots.length; k++) {
    const i = slots.splice(Math.floor(r() * slots.length), 1)[0]!;
    const core = words[i]!.replace(/[,.]$/, '');
    words[i] = core.length >= 6 ? `${core.slice(0, 3).toLowerCase()}- ${words[i]}` : `${core} ${words[i]}`;
  }
  return words.join(' ');
}

/**
 * Inserts the call's set questions before Hachi says goodbye. Each reply comes after the person's
 * own typical pause in that call, so a slower or more hesitant call stays one.
 */
export function withSetQuestions(seed: number, call: ScriptedCall, p: PersonProfile, items: readonly ScreenItem[]): ScriptedCall {
  if (!items.length) return call;
  const r = rng(hashSeed(seed, call.id, 'set-questions'));
  const gaps = call.turns.filter((t) => t.speaker === 'resident').map((t) => t.gapBeforeMs).sort((a, b) => a - b);
  const typicalGap = gaps[Math.floor(gaps.length / 2)] ?? p.gapMs;
  const repairs = Math.round(effectsFor(p.change, call.strength).repairFactor - 1);
  const asked: ScriptedTurn[] = items.flatMap((item, i) => {
    const reply = REPLIES[item.id];
    if (!reply) throw new Error(`No demo reply for set question ${item.id}`);
    const question = `${i === 0 ? 'Before I go, I have a couple of questions I ask everyone.' : ACKS[Math.floor(r() * ACKS.length)]} ${askItem(item)}`;
    const text = fill(r, reply.say[(call.day + i) % reply.say.length]!, p);
    return [
      { speaker: 'agent' as const, text: question, spoken: question, gapBeforeMs: 600 + Math.floor(r() * 400) },
      { speaker: 'resident' as const, text, spoken: withRepairs(r, text, repairs), gapBeforeMs: Math.round(typicalGap * Math.exp(0.1 * (r() * 2 - 1))) },
    ];
  });
  const closing = call.turns.length - 1;
  return { ...call, turns: [...call.turns.slice(0, closing), ...asked, call.turns[closing]!] };
}
