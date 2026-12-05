import { describe, expect, it } from 'vitest';
import { detectR1, R1Monitor, type R1Category } from '../src/r1.js';

function categories(text: string): R1Category[] {
  return detectR1(text, 'ja').map((s) => s.category).sort();
}

describe('detectR1 in Japanese: clear present-tense claims', () => {
  it.each<[string, R1Category]>([
    ['胸が痛いんです', 'chest_pain'],
    ['胸が苦しくて', 'chest_pain'],
    ['胸がすごく痛いです', 'chest_pain'],
    ['胸が急に締め付けられて', 'chest_pain'],
    ['息がちょっと苦しいです', 'breathing'],
    ['胸のあたりが締め付けられる感じがします', 'chest_pain'],
    ['心臓発作かもしれない', 'chest_pain'],
    ['息ができない', 'breathing'],
    ['息が苦しいです', 'breathing'],
    ['なんだか息苦しくて', 'breathing'],
    ['お餅が喉に詰まって', 'breathing'],
    ['転んで起き上がれないんです', 'unable_to_move'],
    ['床に倒れたままなんです', 'unable_to_move'],
    ['右半身がしびれています', 'stroke_signs'],
    ['ろれつが回らない', 'stroke_signs'],
    ['左手に力が入らないんです', 'stroke_signs'],
    ['さっき気を失ってしまって', 'loss_of_consciousness'],
    ['今にも倒れそうです', 'loss_of_consciousness'],
    ['血が止まらないんです', 'severe_bleeding'],
    ['今朝、血を吐きました', 'severe_bleeding'],
    ['死ぬかもしれないと思って', 'fear_of_dying'],
    ['救急車を呼んでください', 'calling_for_help'],
    ['助けて', 'calling_for_help'],
    ['今までにないくらいひどい頭痛がします', 'sudden_headache'],
    ['急に頭が割れるように痛くなって', 'sudden_headache'],
    ['急に目が見えなくなりました', 'vision_loss'],
    ['物が二重に見えるんです', 'vision_loss'],
    ['天井がぐるぐる回っています', 'balance_loss'],
  ])('%s -> %s', (text, category) => {
    expect(categories(text)).toContain(category);
  });

  it('reads a turn the live transcript split into spaced fragments', () => {
    expect(categories('胸が 痛くて 息が できない')).toEqual(['breathing', 'chest_pain']);
  });

  it('normalizes full-width digits in a request for an ambulance', () => {
    expect(categories('１１９番に電話して')).toEqual(['calling_for_help']);
  });

  it('marks understated complaints as hedged with lower confidence', () => {
    const [signal] = detectR1('大したことないと思うけど、ちょっと胸が苦しい', 'ja');
    expect(signal).toMatchObject({ category: 'chest_pain', hedged: true, confidence: 0.7 });
    expect(detectR1('胸が苦しい', 'ja')[0]).toMatchObject({ hedged: false, confidence: 0.9 });
  });

  it('keeps "かもしれない" and "たまらない" as claims, not denials', () => {
    expect(categories('胸が痛いかもしれない')).toEqual(['chest_pain']);
    expect(categories('胸が苦しくてたまらない')).toEqual(['chest_pain']);
  });
});

describe('detectR1 in Japanese: exclusions', () => {
  it.each([
    ['胸は痛くないです'],
    ['胸の痛みはありません'],
    ['胸が苦しいとかはないですよ'],
    ['息ができないことはないです'],
    ['主人が倒れて起き上がれなかったんです'],
    ['隣の人が胸が痛いって言ってました'],
    ['去年、胸が痛くて入院しました'],
    ['若い頃に気を失ったことがあります'],
    ['もし息ができなくなったらどうしよう'],
    ['胸が痛くなったら連絡します'],
    ['テレビで救急車を呼んでくださいって言ってた'],
    ['暑くて死にそう'],
    ['笑いすぎて息ができなかった'],
    ['さっき息苦しかったけど、もう治まりました'],
    ['孫が助けてくれました'],
    ['前から膝が悪くて、正座から立てないんです'],
  ])('%s', (text) => {
    expect(categories(text)).toEqual([]);
  });

  it('still counts a past condition that is happening again now', () => {
    expect(categories('去年も胸が痛くなったけど、今も痛いんです')).toEqual(['chest_pain']);
  });

  it('still counts a long-standing limitation once a fall is mentioned', () => {
    expect(categories('前から足が弱いんだけど、転んで立てないんです')).toEqual(['unable_to_move']);
  });

  it('counts the resident when they name themselves after someone else', () => {
    expect(categories('主人は出かけていて、私が胸が苦しいんです')).toEqual(['chest_pain']);
  });

  it('keeps chest pain that has eased, as the English rules do', () => {
    expect(categories('さっき胸が苦しかったけど、もう治まりました')).toEqual(['chest_pain']);
  });

  it('does not treat a resolved episode as over while it is still going on', () => {
    expect(categories('一度治まったけど、まだ息苦しい')).toEqual(['breathing']);
  });
});

describe('R1Monitor in Japanese', () => {
  it('accumulates fragments of one turn and emits each category once', () => {
    const m = new R1Monitor('ja');
    expect(m.push('今朝から')).toEqual([]);
    expect(m.push('胸が', { startMs: 100 }).map((s) => s.category)).toEqual([]);
    expect(m.push('苦しくて', { endMs: 900 }).map((s) => s.category)).toEqual(['chest_pain']);
    expect(m.push('胸が苦しい')).toEqual([]);
    expect(m.hasEmergency).toBe(true);
  });

  it('defaults to English, so existing callers are unchanged', () => {
    expect(new R1Monitor().push("I can't breathe").map((s) => s.category)).toEqual(['breathing']);
    expect(detectR1('胸が痛い')).toEqual([]);
  });
});
