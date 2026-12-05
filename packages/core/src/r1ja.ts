import type { R1Category, R1Signal } from './r1.js';

/**
 * R1 for residents who talk to Hachi in Japanese. The categories, the confidences and what is
 * excluded are the same as for English; only the language rules differ.
 *
 * Japanese puts negation, tense and hedging after the predicate ("胸が痛くない", "痛かったけど
 * 治まった", "痛いかもしれない"), so most checks here read what follows the match rather than what
 * precedes it. Live transcripts arrive in fragments joined with spaces, so whitespace is removed
 * before anything is matched.
 */

interface JaPattern {
  category: R1Category;
  regex: RegExp;
  /** Often brief and harmless: excluded once told as over, or as a reaction to laughter or a fright. */
  passing?: boolean;
  /** Often a long-standing limitation: excluded when told as one, unless a fall or being stuck is mentioned. */
  chronic?: boolean;
}

const PATTERNS: JaPattern[] = [
  { category: 'chest_pain', regex: /胸(?:が|の(?:あたりが|辺りが|奥が)?|は)?(?:すごく|すっごく|とても|ひどく|かなり|ちょっと|少し|すこし|なんだか|なんか|急に|きゅうに|ずっと|まだ)?(?:痛|いた|苦し|くるし|締め付け|しめつけ|締めつけ|圧迫|重|おかし|変な感じ|ぎゅっと|ギュッと|焼けるよう)/g },
  { category: 'chest_pain', regex: /胸の(?:痛み|苦しさ|圧迫感)|心臓発作|心筋梗塞みたい/g },
  { category: 'chest_pain', regex: /心臓が(?:すごく|すっごく|とても|ひどく|かなり|ちょっと|少し|すこし|なんだか|なんか|急に|きゅうに|ずっと|まだ)?(?:痛|バクバク|ばくばく|ドキドキ|どきどき|おかし|止まりそう)/g, passing: true },
  { category: 'breathing', regex: /息が(?:すごく|すっごく|とても|ひどく|かなり|ちょっと|少し|すこし|なんだか|なんか|急に|きゅうに|ずっと|まだ)?(?:でき(?:ない|なく|ません|なかった)|苦し|くるし|しづら|しにく|吸えな|吸えません|続かな|上手くでき|うまくでき)|呼吸が(?:苦し|でき(?:ない|ません)|しづら|しにく|おかし)|息苦し|いきぐるし/g, passing: true },
  { category: 'breathing', regex: /喉に(?:詰ま|つま)|(?:食べ物|餅|もち|ご飯)が詰ま/g, passing: true },
  { category: 'unable_to_move', regex: /(?:起き上がれ|起きあがれ|立ち上がれ|立ちあがれ|立て|動け|身動きが(?:取|と)れ)(?:ない|なく|なかった|ません)/g, chronic: true },
  { category: 'unable_to_move', regex: /(?:床|ゆか|地面|お風呂|風呂場|トイレ)(?:に|で)(?:倒れ|転んだまま|座り込んだまま)|倒れたまま|転んだまま/g },
  { category: 'stroke_signs', regex: /(?:片側|かたがわ|右側|左側|右半身|左半身|半身|顔の(?:半分|片側)|片方の(?:手|腕|足))(?:が|は)?(?:しびれ|痺れ|動かな|力が入らな|麻痺|まひ)/g },
  { category: 'stroke_signs', regex: /(?:ろれつ|呂律)が回らな|(?:言葉|ことば)がうまく出(?:な|てこな)|うまくしゃべれな|うまく話せな|(?:口|顔)が(?:曲が|ゆが|歪)|(?:右手|左手|右腕|左腕|右足|左足)に力が入らな|(?:右手|左手|右腕|左腕)が(?:上がらな|動かな)/g },
  { category: 'loss_of_consciousness', regex: /気を失|意識が(?:なく|遠の|飛ん|もうろう|朦朧)|気絶|失神|気が遠くな/g },
  { category: 'loss_of_consciousness', regex: /倒れそう|気を失いそう/g, passing: true },
  { category: 'severe_bleeding', regex: /(?:血|出血)が(?:止まらな|止まりません|たくさん|いっぱい|大量|どくどく|ドクドク)|大量に出血|血を吐|吐血|血を吐い/g },
  { category: 'fear_of_dying', regex: /死ぬかもしれな|死んでしまいそう|死ぬんじゃないか|死にそう/g },
  { category: 'calling_for_help', regex: /救急車(?:を)?(?:呼んで|呼びたい|お願い|呼んでください)|助けて(?!くれ|もら|あげ|いただ|ほし|欲し)|たすけて(?!くれ|もら|あげ|いただ|ほし)|誰か(?:来て|呼んで)|(?:119|一一九|いちいちきゅう)(?:番)?(?:して|に電話|を呼)|お医者さん?を呼んで/g },
  { category: 'sudden_headache', regex: /(?:今までにない|今まで経験したことのない|経験したことのない|割れるような|殴られたような|突然|急に)[^。！？]{0,8}?(?:頭痛|頭が(?:痛|いた|割れ))/g, passing: true },
  { category: 'vision_loss', regex: /(?:目|視界|片目)が(?:急に)?(?:見えな|見えません|真っ暗|まっくら)|急に見えな|(?:物|もの)が二重に見え|二重に見え/g, chronic: true },
  { category: 'balance_loss', regex: /(?:天井|部屋|世界|周り)が(?:ぐるぐる|グルグル)?回|目が回(?:って|る)|ぐるぐる回/g, passing: true },
  { category: 'balance_loss', regex: /まっすぐ歩けな|ふらついて歩けな|バランスが取れな/g, chronic: true },
];

const SENTENCE_BREAK = /[。！？!?\n]/g;
const CLAUSE_BREAK = /[、,]|けど|けれど|のに|ので/g;

/**
 * A denial straight after the symptom: "痛くない", "痛みはありません", "苦しいとかはないです",
 * "できないことはない". The gap is short, kana only and never crosses a て, so "苦しくて眠れない"
 * (two predicates) is not read as a denial of the first.
 */
const DENIAL_AFTER = /^[ぁ-すせ-ゖー]{0,5}?(?:ない|ありません|ません|なかった|ませんでした)|^(?:じゃ|では)(?:ない|ありません)/;
/** Negative-looking endings that are not denials: "かもしれない", "たまらない", "仕方ない". */
const NOT_A_DENIAL = /^[^。！？]{0,8}?(?:かもしれ|たまらな|仕方な|しかたな|しょうがな|ようがな)/;
const HYPOTHETICAL_AFTER = /^[ぁ-ゖー]{0,6}?(?:たら|れば|なら)(?!ない)/;
const HYPOTHETICAL_BEFORE = /(?:もし|もしも|万が一|万一)/;

const DISTANT_PAST = /(?:昔|若い頃|若いころ|以前|去年|先月|先週|何年も前|年前|ヶ月前|か月前|カ月前|子供の頃|子どもの頃|この前)/;
const STILL_CURRENT = /(?:今も|いまも|今は(?!大丈夫|平気|もう)|まだ|また|今日|今朝|さっき|先ほど|昨日から|朝から|夜から|ずっと|今(?:、|すぐ))/;

/** Someone else is the subject: "主人が倒れて", "隣の人が胸が痛いって". */
const THIRD_PERSON = /(?:夫|主人|旦那|妻|家内|奥さん|息子|娘|孫|友達|友人|お隣|隣の人|近所の(?:人|方)|母|父|兄|姉|弟|妹|親戚|犬|猫|彼女|彼|さん|ちゃん|くん|先生)(?:が|は|も)/g;
const FIRST_PERSON = /(?:私|わたし|あたし|僕|ぼく|俺|おれ|自分)(?:が|は|も|の)?/g;
const FICTION = /(?:テレビ|ドラマ|映画|ニュース|新聞|本|小説|ラジオ)(?:で|の中で|では)/;
/** "暑くて死にそう", "笑いすぎて死にそう", "忙しくて死にそう". */
const FIGURATIVE_DYING = /(?:暑|寒|忙し|笑|お腹(?:が)?すい|おなかすい|眠|退屈|疲れ|恥ずかし|嬉し|うれし|楽し)[^。！？]{0,5}$/;

const RESOLVED = /(?:治まり|おさまり|治まっ|おさまっ|治っ|なおっ|良くなっ|よくなっ|楽になっ|らくになっ|落ち着い|おちつい|もう大丈夫|今は大丈夫|今は平気|すぐ止ま)/;
const MERRIMENT = /(?:笑いすぎ|笑って|笑い転げ|興奮|びっくりして|驚いて|走って|階段を上って|運動)/;
const ONGOING = /(?:まだ|今も|いまも|また|ずっと|ひどくなって|悪くなって|止まらな)/;
const CHRONIC = /(?:前から|昔から|ずっと前から|持病|いつも|年のせい|歳のせい|もともと|元々|最近は|この頃は|このごろは)/;
const ACUTE_CONTEXT = /(?:転ん|転倒|倒れ|こけ|床|地面|夜から|朝から|昨日から|何時間|助けて|急に|突然)/;
const HEDGES = /(?:ちょっと|少し|すこし|なんだか|なんとなく|気のせい|たいしたこと|大したこと|かもしれ|みたいな|ような気)/;

export function normalizeJa(text: string): string {
  return text.normalize('NFKC').replace(/\s+/g, '');
}

function lastBoundary(text: string, re: RegExp, before: number): number {
  let idx = 0;
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null && m.index < before) idx = m.index + m[0].length;
  return idx;
}

function nextBoundary(text: string, re: RegExp, after: number): number {
  re.lastIndex = after;
  const m = re.exec(text);
  return m ? m.index : text.length;
}

function lastIndexOf(text: string, re: RegExp): number {
  let idx = -1;
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) idx = m.index;
  return idx;
}

/** The nearest person named before the symptom in its sentence is someone other than the resident. */
function aboutSomeoneElse(sentenceBefore: string): boolean {
  const other = lastIndexOf(sentenceBefore, THIRD_PERSON);
  return other >= 0 && other > lastIndexOf(sentenceBefore, FIRST_PERSON);
}

function isExcluded(pattern: JaPattern, text: string, start: number, end: number): boolean {
  const sentenceStart = lastBoundary(text, SENTENCE_BREAK, start);
  const sentenceEnd = nextBoundary(text, SENTENCE_BREAK, end);
  const sentence = text.slice(sentenceStart, sentenceEnd);
  const before = text.slice(sentenceStart, start);
  const clauseBefore = text.slice(Math.max(lastBoundary(text, CLAUSE_BREAK, start), sentenceStart), start);
  const after = text.slice(end, sentenceEnd);

  if (DENIAL_AFTER.test(after) && !NOT_A_DENIAL.test(after)) return true;
  if (HYPOTHETICAL_BEFORE.test(clauseBefore) || HYPOTHETICAL_AFTER.test(after)) return true;
  if (DISTANT_PAST.test(sentence) && !STILL_CURRENT.test(sentence)) return true;
  if (aboutSomeoneElse(before)) return true;
  if (FICTION.test(before)) return true;
  if (pattern.category === 'fear_of_dying' && FIGURATIVE_DYING.test(before)) return true;
  if (pattern.passing && !ONGOING.test(text.slice(sentenceStart)) && (RESOLVED.test(text.slice(end)) || MERRIMENT.test(sentence))) return true;
  if (pattern.chronic && CHRONIC.test(sentence) && !ACUTE_CONTEXT.test(text)) return true;
  return false;
}

export function detectR1Ja(utterance: string): R1Signal[] {
  const text = normalizeJa(utterance);
  if (!text) return [];
  const found = new Map<R1Category, R1Signal>();
  for (const pattern of PATTERNS) {
    const { category, regex } = pattern;
    if (found.has(category)) continue;
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      if (!isExcluded(pattern, text, m.index, m.index + m[0].length)) {
        const hedged = HEDGES.test(text);
        found.set(category, { category, quote: utterance.trim(), matched: m[0], confidence: hedged ? 0.7 : 0.9, hedged });
        break;
      }
    }
  }
  return [...found.values()];
}
