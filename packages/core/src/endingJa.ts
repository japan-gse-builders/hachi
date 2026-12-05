/**
 * The checks in `ending.ts` for calls held in Japanese. The same rule applies: an ambiguous answer
 * costs one more question, a wrong guess costs the call, so anything unclear keeps it open.
 */

/** Asked word for word; a plain "はい" only counts as agreeing to end right after it. */
export const END_QUESTION_JA = 'そろそろお電話を終わりにしてもよろしいですか？';

const norm = (text: string) => text.normalize('NFKC').replace(/\s+/g, '');
const PUNCTUATION = /[、。,.!！?？ー〜…]/g;

const CONTINUE = /待って|まって|ちょっと待|まだ(?:話|はなし|いい|切ら|終わら|大丈夫)|もう少し|もうちょっと|切らないで|きらないで|行かないで|終わらないで|もっと話|話したい/;
const QUESTION = /[?？]|ですか|ますか|でしょうか|かな$|かしら$|の$/;
/** Reported or conditional: "疲れたら切りますね", "娘が切りなさいって". */
const NOT_NOW = /たら|れば|(?<!さよう|さよ)なら|って言|と言われ|なさいって/;
const LATER = /後で|あとで|今度|次回/;

/** "切ります" alone could be cutting vegetables, so it has to be about the call or the moment. */
const ASKED_TO_END = /終わりにし(?:たい|ましょう|よう|てください|てもいい|ていい)|おしまいにし(?:たい|ましょう|よう)|(?:電話を|もう|そろそろ|では|じゃあ|それじゃ)、?切り(?:ます|たい|ましょう)|電話を?切って(?:ください|いい|もいい)|そろそろ失礼|これで失礼|この辺で|このへんで/;
const HAVE_TO_GO = /(?:行かな(?:きゃ|くちゃ|いと)|出かけな(?:きゃ|いと)|出かけるので|用事があるので|もう行きます)$/;
const SAYS_GOODBYE = /(?:さようなら|さよなら|バイバイ|ばいばい|じゃあね|じゃあまた|ではまた|またね|失礼します|失礼いたします|おやすみなさい)$/;

const AFFIRM = /はい|ええ|うん|いいですよ|いいです|いいよ|大丈夫です|大丈夫|お願いします|そうしましょう|どうぞ/g;
/** Words that can ride along with a yes without changing it: "はい、ありがとう", "ええ、また明日". */
const FILLER = /ありがとうございました|ありがとうございます|ありがとう|どうも|お疲れ様でした|お疲れ様|楽しかったです|楽しかった|それじゃあ|それじゃ|じゃあ|では|そうですね|そうね|ハチさん|ハチ|また|明日|ね|よ/g;
const NOT_YES = /いいえ|いや|ううん|まだ|でも|けど|ない|ません/;

const HAS_AFFIRM = new RegExp(AFFIRM.source);

function isBareYes(text: string): boolean {
  if (NOT_YES.test(text) || !HAS_AFFIRM.test(text)) return false;
  return text.replace(AFFIRM, '').replace(FILLER, '').replace(PUNCTUATION, '') === '';
}

const END_QUESTION_BARE = END_QUESTION_JA.replace(PUNCTUATION, '');

/** Hachi's last turn was a single yes/no question asking whether to end the call, and nothing else. */
function askedWhetherToEnd(agentText: string): boolean {
  const reply = norm(agentText);
  // A choice ("…それとも") or a negative question ("まだ話しませんか") has no はい that means "end".
  if (/それとも|ません|ないですか/.test(reply)) return false;
  if (!/[。.!！?？]/.test(reply)) return reply.endsWith(END_QUESTION_BARE);
  const questions = reply.match(/[?？]/g)?.length ?? 0;
  return questions === 1 && /[?？]$/.test(reply) && /終わり|おしまい|切って|失礼して/.test(reply);
}

export function residentWantsToEndJa(residentText: string, previousAgentText = ''): boolean {
  const text = norm(residentText);
  if (!text || CONTINUE.test(text) || NOT_NOW.test(text)) return false;
  const bare = text.replace(/[、。,.!！ー〜…]+$/g, '');
  if (QUESTION.test(bare)) return false;
  if (ASKED_TO_END.test(bare)) return !LATER.test(bare);
  if (HAVE_TO_GO.test(bare) || SAYS_GOODBYE.test(bare)) return true;
  return isBareYes(text) && askedWhetherToEnd(previousAgentText);
}

export function isSpokenFarewellJa(agentText: string): boolean {
  const text = norm(agentText);
  return /さようなら|さよなら|失礼します|失礼いたします|バイバイ/.test(text) && !/[?？]|ますか|ですか|でしょうか|早とちり|まだ|もう少し|待って|続け/.test(text);
}

/** Phrases that answer a goodbye without reopening the call, longest first. */
const CLOSING = /ありがとうございました|ありがとうございます|ありがとう|よろしくお願いします|よろしく|お願いします|お疲れ様でした|お疲れ様|おつかれさま|おやすみなさい|おやすみ|失礼しました|失礼します|さようなら|さよなら|バイバイ|ばいばい|楽しかったです|楽しかった|こちらこそ|あなたも|そちらも|お元気で|元気でね|気をつけて|それじゃあ|それじゃ|じゃあね|じゃあ|では|またね|また|明日|今度|はーい|はい|ええ|うん|どうも|ハチさん|ハチ|ね|よ|です|ます/g;

/** Said while Hachi's goodbye was playing: anything but a goodbye in kind means they are still talking. */
export function isClosingReplyJa(residentText: string): boolean {
  return norm(residentText).replace(CLOSING, '').replace(PUNCTUATION, '') === '';
}
