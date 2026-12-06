import type { R1Category } from './r1.js';
import { describeFeatureChange, describeTrend } from './r3.js';
import type { Detection, Locale } from './types.js';

export const R1_SUMMARIES: Record<Locale, Record<R1Category, string>> = {
  en: {
    chest_pain: 'Reported chest pain or pressure during the call',
    breathing: 'Reported trouble breathing during the call',
    unable_to_move: 'Reported being unable to move or get up during the call',
    stroke_signs: 'Described possible stroke signs during the call',
    loss_of_consciousness: 'Reported fainting or nearly losing consciousness during the call',
    severe_bleeding: 'Reported heavy bleeding during the call',
    fear_of_dying: 'Said they feel they might be dying during the call',
    calling_for_help: 'Asked for help during the call',
    sudden_headache: 'Described a sudden or worst-ever headache during the call',
    vision_loss: 'Reported losing their sight or seeing double during the call',
    balance_loss: 'Reported suddenly losing their balance during the call',
  },
  ja: {
    chest_pain: '通話中に胸の痛みや圧迫感を訴えた',
    breathing: '通話中に息苦しさを訴えた',
    unable_to_move: '通話中に動けない、起き上がれないと訴えた',
    stroke_signs: '通話中に脳卒中が疑われる症状を話した',
    loss_of_consciousness: '通話中に気を失った、または失いかけたと話した',
    severe_bleeding: '通話中に大量の出血を訴えた',
    fear_of_dying: '通話中に「死ぬかもしれない」と話した',
    calling_for_help: '通話中に助けを求めた',
    sudden_headache: '通話中に突然の激しい頭痛を訴えた',
    vision_loss: '通話中に目が見えない、または物が二重に見えると訴えた',
    balance_loss: '通話中に急に体のバランスを崩したと訴えた',
  },
};

const R1_JA = new Map(Object.entries(R1_SUMMARIES.en).map(([k, en]) => [en, R1_SUMMARIES.ja[k as R1Category]]));

/** English sentences written by earlier versions and other services, with the Japanese staff read instead. */
const FIXED_JA: Record<string, string> = {
  'No response after all check-in prompts. Contact the resident now; the cause is unknown.':
    'すべての呼びかけに応答がありませんでした。原因は不明です。いますぐ本人に連絡してください。',
  'Answered the call but never spoke, through the greeting and two prompts.':
    '電話には出たものの、あいさつと 2 回の呼びかけの間、一度も話しませんでした。',
  'Answered and talked, then stopped replying for the rest of the call.':
    '電話に出て話していましたが、途中から最後まで返事がなくなりました。',
  'Speech differs from usual': '話し方がいつもと違う',
};

const WITH_SYMPTOM_JA: [RegExp, string][] = [
  [/^Reported a possible emergency during the call(?: \((.+)\))?$/, '通話中に緊急の可能性がある訴えがあった'],
  [/^Possible emergency found when reviewing the call(?: \((.+)\))?$/, '通話の確認で緊急の可能性が見つかった'],
];

const INTAKE_PART = /^has not been (eating|drinking) enough(?: for (\d+) days)?$/i;
const REPEATED = /^(.*?) This has happened on (\d+) recent calls\.$/;

function intakeJa(summary: string): string | null {
  const parts = summary.split(' and ').map((p) => INTAKE_PART.exec(p.trim()));
  if (!parts.every(Boolean)) return null;
  return parts
    .map((m) => {
      const what = m![1]!.toLowerCase() === 'eating' ? '食事' : '水分';
      return m![2] ? `${m![2]} 日間、${what}が十分にとれていない` : `${what}が十分にとれていない`;
    })
    .join('。');
}

function sentenceJa(summary: string): string | null {
  const fixed = FIXED_JA[summary] ?? R1_JA.get(summary);
  if (fixed) return fixed;
  for (const [pattern, text] of WITH_SYMPTOM_JA) {
    const m = pattern.exec(summary);
    if (m) return m[1] ? `${text}（${m[1]}）` : text;
  }
  const repeated = REPEATED.exec(summary);
  if (repeated) {
    const first = sentenceJa(repeated[1]!);
    if (first) return `${first}最近の通話で ${repeated[2]} 回続いています。`;
  }
  return intakeJa(summary);
}

/**
 * The reason a detection gives, in the staff member's language. Summaries are stored in English when
 * the call is analysed, so a Japanese reading is rebuilt from what the detection recorded; a summary
 * written in words no rule produces (a model's, or a demo's) is shown as it was stored.
 */
export function detectionSummary(d: Pick<Detection, 'rule' | 'summary' | 'trend' | 'speechChange'>, locale: Locale): string {
  if (locale === 'en' || !d.summary) return d.summary;
  if (d.rule === 'R3' && d.speechChange) {
    const changes = d.speechChange.contributors.map((c) => describeFeatureChange(c, 'ja'));
    const trend = d.trend ? describeTrend(d.trend, 'ja') : null;
    const parts = [...(changes.length ? changes : [FIXED_JA['Speech differs from usual']!]), ...(trend ? [trend] : [])];
    return parts.join('。');
  }
  return sentenceJa(d.summary) ?? d.summary;
}
