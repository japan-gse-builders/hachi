import { describe, expect, it } from 'vitest';
import { END_QUESTION, END_QUESTION_JA, endQuestion, isClosingReply, isSpokenFarewell, residentWantsToEnd } from '../src/ending.js';

const wants = (resident: string, agent = '') => residentWantsToEnd(resident, agent, 'ja');

describe('residentWantsToEnd in Japanese', () => {
  it.each([
    ['そろそろ終わりにしたいです'],
    ['もう切りますね'],
    ['電話を切ってもいいですよ。'],
    ['じゃあ、この辺で'],
    ['これで失礼します'],
    ['では、さようなら'],
    ['じゃあね、バイバイ'],
    ['そろそろ出かけないと'],
  ])('%s', (text) => {
    expect(wants(text)).toBe(true);
  });

  it('takes a plain yes only as the answer to the end question', () => {
    expect(wants('はい', END_QUESTION_JA)).toBe(true);
    expect(wants('はい、ありがとう。また明日ね', END_QUESTION_JA)).toBe(true);
    expect(wants('ええ、大丈夫です', `今日もありがとうございました。${END_QUESTION_JA}`)).toBe(true);
    expect(wants('はい', 'お昼ご飯は食べましたか？')).toBe(false);
    expect(wants('はい', '今日は暖かいですね。')).toBe(false);
  });

  it('recognises the end question in a transcript without punctuation', () => {
    expect(wants('はい', END_QUESTION_JA.replace('？', ''))).toBe(true);
    expect(wants('はい', 'お昼ご飯は食べました')).toBe(false);
  });

  it.each([
    ['ちょっと待って'],
    ['まだ話したいです'],
    ['切らないで'],
    ['もう終わりですか？'],
    ['疲れたら切りますね'],
    ['また今度終わりにしましょう'],
    ['ネギを切ります'],
    ['はい、でもまだいいです'],
    ['いいえ'],
  ])('keeps the call open: %s', (text) => {
    expect(wants(text, END_QUESTION_JA)).toBe(false);
  });

  it('keeps the call open after a choice or a negative question', () => {
    expect(wants('はい', 'まだお話ししますか、それとも終わりにしますか？')).toBe(false);
    expect(wants('はい', 'もう少しお話ししませんか？')).toBe(false);
  });

  it('leaves English calls on the English rules', () => {
    expect(residentWantsToEnd('yes', END_QUESTION)).toBe(true);
    expect(residentWantsToEnd('はい', END_QUESTION_JA)).toBe(false);
  });
});

describe('isSpokenFarewell in Japanese', () => {
  it('accepts a goodbye and rejects a question or a goodbye taken back', () => {
    expect(isSpokenFarewell('今日もお話しできてうれしかったです。また明日お電話しますね。さようなら。', 'ja')).toBe(true);
    expect(isSpokenFarewell('さようならの前に、何か他にありますか？', 'ja')).toBe(false);
    expect(isSpokenFarewell('すみません、早とちりでした。さようならはまだですね。', 'ja')).toBe(false);
    expect(isSpokenFarewell('お昼は何を食べましたか？', 'ja')).toBe(false);
  });
});

describe('isClosingReply in Japanese', () => {
  it.each([['はい、さようなら'], ['ありがとうございました。また明日ね'], ['じゃあね、ハチさん、バイバイ'], ['お疲れ様でした'], ['']])(
    'answers the goodbye in kind: %s',
    (text) => {
      expect(isClosingReply(text, 'ja')).toBe(true);
    },
  );

  it.each([['あ、ちょっと待って'], ['そういえば、明日病院なんです'], ['胸が苦しい']])('reopens the call: %s', (text) => {
    expect(isClosingReply(text, 'ja')).toBe(false);
  });
});

describe('endQuestion', () => {
  it('gives the question for the language of the call', () => {
    expect(endQuestion('en')).toBe(END_QUESTION);
    expect(endQuestion('ja')).toBe(END_QUESTION_JA);
  });
});
