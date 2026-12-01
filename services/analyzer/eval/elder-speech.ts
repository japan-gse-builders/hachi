/**
 * How the SYNTHETIC demo residents talk, so a demo call sounds like an older person on the phone
 * rather than sentences read out. Normal ageing as studies of conversation describe it: slower
 * speech with more frequent short silent pauses (but not more "um"s), discourse markers ("well",
 * "oh", "you know"), contractions, an acquaintance's or a place's name that does not come at once,
 * and answers that wander into a story the person has told before and come back to the question.
 * Each person has their own openers, pet phrases and stories, and none is used twice in a call.
 * The person's scripted change shows on top: a slower person pauses more often and for longer and
 * loses more words, a person whose repairs increase restarts more. Deterministic per seed and call.
 *
 * `text` is what the live transcript would show: the words, the discourse markers and "what's her
 * name" included, without "um"/"er", restarts or pauses. `spoken` is what is synthesised, with the
 * pauses as `pauseMark`s. Only the demo calls are said this way; the R3 evaluation's are not.
 */
import { DAYS, effectsFor, fill, gaussian, hashSeed, poisson, rng, type Effects, type PersonProfile, type Rng, type ScriptedCall } from './scenario.js';
import { pauseMark } from './tts.js';

export interface Habits {
  /**
   * How they start a reply. Never a yes or a no, nor "now", which is heard as "no", so an opener
   * does not change an answer; closers neither.
   */
  openers: string[];
  /** Pet phrases: ", you know" ends a sentence, "Mind you," starts one. */
  tags: string[];
  closers: string[];
  /** When an acquaintance's name will not come; {his} is his or her. */
  lostName: string[];
  /** When the name of a place or a programme will not come. */
  lostThing: string[];
  /** Reminiscences they come back to from call to call. */
  stories: string[];
  /** Asking Hachi to say it again. */
  pardons: string[];
}

const h = (openers: string[], tags: string[], closers: string[], lostName: string[], lostThing: string[], stories: string[], pardons: string[]): Habits => ({
  openers,
  tags,
  closers,
  lostName,
  lostThing,
  stories,
  pardons,
});

export const HABITS: Record<string, Habits> = {
  'syn-s1': h(
    ['Oh,', 'Oh, well,', 'Ooh,', 'Well,', 'Hmm, let me think,'],
    [', I must say', ', you know', 'Mind you,', ', and all that', ', more or less', 'Still,'],
    ['So there we are.', 'Can’t complain, really.', 'That’s me, anyway.'],
    ['oh, what’s {his} name', 'oh, what do you call {him}', 'oh, thingummy'],
    ['oh, what’s it called', 'the, er, you know', 'oh, that place'],
    [
      'My mother grew sweet peas all along the back fence in Kent, and the smell of them in June, oh.',
      'We went hop picking every summer when I was a girl, the whole street went down on the train.',
      'My Ron had an allotment in Croydon, he grew more runner beans than we could ever eat.',
      'When Sarah was little she used to help me in the garden, she ate more strawberries than she picked.',
    ],
    ['Pardon, dear? You’ll have to speak up a bit.', 'Sorry, what was that? I had the radio on.'],
  ),
  'syn-s2': h(
    ['Well,', 'Ah,', 'Hmm,', 'Right,'],
    [', I reckon', ', you know', 'Mind you,', ', and so on'],
    ['There we are.', 'Mustn’t grumble.'],
    ['what’s {his} name', 'oh, you know who I mean'],
    ['oh, what’s it called', 'that, er, that place'],
    ['I was a joiner for forty years, I fitted half the kitchens in our town.', 'My father took me birdwatching on the Norfolk marshes when I was a boy.'],
    ['Eh? Sorry, say that again.', 'Sorry, you’ll have to repeat that.'],
  ),
  'syn-s3': h(
    ['Oh, um,', 'Well, let me think,', 'Oh, let me see,', 'Um, well,'],
    [', I think', ', you know', ', I suppose'],
    ['I think that’s right.', 'That’s all, really.'],
    ['oh, what’s {his} name', 'oh dear, it’s gone'],
    ['the, um, oh, what’s it called', 'oh, you know the one'],
    ['I used to paint the harbour at St Ives, all those little boats.', 'I worked in a library for years, I still can’t walk past a bookshop.'],
    ['Sorry, could you say that again, slowly?', 'Pardon? I didn’t hear you, dear.'],
  ),
  'syn-s4': h(
    ['Well,', 'Right,', 'Oh,', 'Ah,'],
    [', you know', ', I must admit', 'Mind you,'],
    ['There you go.', 'Can’t complain.'],
    ['what’s {his} name', 'oh, the name’s gone'],
    ['oh, what’s it called', 'you know the one'],
    ['John and I had a train set that went all the way round the loft.', 'I played off a handicap of eight once, a long time ago now.'],
    ['Sorry, come again?', 'Pardon? Bit of a crackle on the line.'],
  ),
  'syn-s5': h(
    ['Oh,', 'Ooh,', 'Well,', 'Oh, goodness,'],
    [', I must say', ', you know', 'Mind you,'],
    ['So there you are.', 'That’s me.'],
    ['oh, what’s {his} name', 'oh, you know, {him}'],
    ['oh, what’s it called', 'the, er, thingy'],
    ['Anne and I used to bake for the church fete, Victoria sponges by the dozen.', 'I knitted Lucy a cardigan every Christmas, until she said she was too old for them.'],
    ['Sorry, love? Say that again.', 'Pardon? I was miles away.'],
  ),
  'syn-c1': h(
    ['Let me see,', 'Well, let me think,', 'Oh,', 'Oh, well,', 'Ah,'],
    [', I dare say', ', as it happens', ', I suppose', 'Mind you,', ', you see', ', really'],
    ['But there we are.', 'That’s about all, really.', 'So there you are.'],
    ['oh, what is {his} name', 'oh, now, what’s {his} name', 'oh dear, it’s gone'],
    ['oh, what is it called', 'oh, now, what’s the word', 'the, oh, you know'],
    [
      'I taught the piano in Harrogate for thirty years, I must have had a hundred pupils.',
      'I made my own wedding dress, back in 1962, ivory satin, and I sewed every button on by hand.',
      'Michael had lessons with me when he was small, and he hated practising his scales.',
      'We used to take the train to Scarborough every August, and my father always bought us a toffee apple.',
    ],
    ['Sorry, dear, could you say that again? I didn’t quite catch it.', 'I beg your pardon? The line’s gone a little quiet.'],
  ),
  'syn-c2': h(
    ['Right, well,', 'Ah,', 'Well,', 'Oh,', 'Right then,'],
    [', mind', ', to be honest', ', I’ll tell you that', 'Mind you,', ', more or less', ', and so on'],
    ['Anyway.', 'That’s about the size of it.', 'Can’t grumble.'],
    ['what’s-{his}-name', 'oh, the fellow, what’s {his} name', 'oh, it’s gone'],
    ['oh, what’s it called', 'the, er, what’s-it', 'you know the one'],
    [
      'I was in the merchant navy, you know, I first came into Yokohama in 1968 and I never forgot it.',
      'My dad and I used to fish off the pier at Whitby, we’d be out there before it was light.',
      'There was a chess club down by the docks, a lot of old sailors, and they never let you win.',
      'Rachel caught her first fish when she was six, and she made me put it back.',
    ],
    ['You what? Say that again, love, I missed the end of it.', 'Sorry, my hearing aid’s playing up. Come again?'],
  ),
  'syn-c3': h(
    ['Oh,', 'Well,', 'Ah,'],
    [', you know', ', really', ', I suppose'],
    ['So there we are.', 'Anyway.'],
    ['oh, what’s {his} name', 'oh, you know'],
    ['oh, what’s it called', 'that, um, that place'],
    ['I did the flowers at our church for twenty years.', 'Laura and I used to do jigsaws on the kitchen table all winter.'],
    ['Sorry, what was that?', 'Pardon, dear?'],
  ),
  'syn-c4': h(
    ['Well,', 'Ah,', 'Right then,'],
    [', you know', ', mind', ', I’d say'],
    ['Anyway.', 'There we are.'],
    ['what’s {his} name', 'oh, you know'],
    ['oh, what’s it called', 'you know the one'],
    ['I had a darkroom in the cupboard under the stairs, and my wife hated the smell.', 'We lived by the sea in Cornwall when Richard was small.'],
    ['Say again?', 'Sorry, I didn’t catch that.'],
  ),
  'syn-c5': h(
    ['Oh,', 'Well,', 'Let me see,'],
    [', you know', ', I suppose', 'Mind you,'],
    ['So, there we are.', 'That’s it, really.'],
    ['oh, what’s {his} name', 'oh, it’s gone'],
    ['oh, what’s it called', 'the, er, you know'],
    ['Jean and I used to walk the canal towpath every Sunday.', 'Andrew painted his first watercolour with my old brushes.'],
    ['Sorry, could you repeat that?', 'Pardon? It’s a bad line.'],
  ),
  'syn-h1': h(
    ['Oh,', 'Well,', 'Oh, well,', 'Ah,', 'Let me think,'],
    [', you know', ', I suppose', 'Mind you,', ', I must say', ', really'],
    ['So there you are.', 'That’s all, really.', 'But there we are.'],
    ['oh, what’s {his} name', 'oh, you know, {him}', 'oh dear, it’s gone'],
    ['oh, what’s it called', 'the, er, you know', 'oh, that place'],
    [
      'My husband built me a greenhouse when we retired, and I grew tomatoes in it every summer.',
      'I won second prize for my roses at the village show in Devon, years ago now.',
      'When Susan was small she used to help me plant the bulbs, she put them in upside down.',
      'We had an apple tree in the garden in Exeter, and I made a crumble every Sunday in the autumn.',
    ],
    ['Sorry, dear, what was that? I didn’t catch it.', 'Pardon? You’ll have to say that again.'],
  ),
};

const DEFAULT_HABITS = HABITS['syn-s1']!;

/** Ways back from a story to the question. */
const BACK = ['Anyway,', 'But anyway,', 'Anyway, where was I? Oh yes,', 'But that’s by the by.'];
const INTO_STORY = ['That reminds me.', 'Funny, that reminds me.', 'I may have told you this before.', 'Do you know,'];

const CONTRACTIONS: [string, string][] = [
  ['I have not', 'I haven’t'],
  ['I have (been|got|had|always|never|just|started|kept|done|finished|potted|put|heard|made|bought|seen|tried)', 'I’ve $1'],
  ['do not', 'don’t'],
  ['does not', 'doesn’t'],
  ['did not', 'didn’t'],
  ['cannot', 'can’t'],
  ['could not', 'couldn’t'],
  ['would not', 'wouldn’t'],
  ['is not', 'isn’t'],
  ['was not', 'wasn’t'],
  ['are not', 'aren’t'],
  ['have not', 'haven’t'],
  ['has not', 'hasn’t'],
  ['let us', 'let’s'],
  ['it has been', 'it’s been'],
  ['I would', 'I’d'],
  ['I will', 'I’ll'],
  // These only contract before another word: "yes, it is." stays.
  ['I am(?= \\w)', 'I’m'],
  ['(it|that|there|what|he|she) is(?= \\w)', '$1’s'],
  ['(they|we|you) are(?= \\w)', '$1’re'],
];
const CONTRACTION_RES = CONTRACTIONS.map(([full, short]) => [new RegExp(`\\b${full}\\b`, 'gi'), short] as const);

/** As people say it: "I am" is "I’m", "do not" is "don’t". */
export function contract(s: string): string {
  return CONTRACTION_RES.reduce(
    (out, [re, short]) =>
      out.replace(re, (m, ...groups) => {
        const said = short.replace(/\$(\d)/g, (_, k: string) => String(groups[Number(k) - 1]));
        return m[0] === m[0]!.toUpperCase() ? said.charAt(0).toUpperCase() + said.slice(1) : said.charAt(0).toLowerCase() + said.slice(1);
      }),
    s,
  );
}

/** What the live transcript keeps: no "um" or "er". */
export function heard(s: string): string {
  const out = tidy(s.replace(/\b(?:um|uh|erm|er)\b,?\s*/gi, '')).replace(/([.?!] )(\p{Ll})/gu, (_, end: string, c: string) => end + c.toUpperCase());
  return out.charAt(0).toUpperCase() + out.slice(1);
}

const tidy = (s: string) =>
  s
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.?!])/g, '$1')
    .replace(/,(?:\s*,)+/g, ',')
    .replace(/,([.?!])/g, '$1')
    .trim();

const sentences = (s: string) => s.split(/(?<=[.?!])\s+(?=\S)/);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const MALE_NAMES = new Set(['Ken', 'Hiro', 'Taro', 'Kenji', 'John', 'David', 'Peter', 'Michael', 'Jack', 'Tom', 'Sam', 'Richard', 'Oliver', 'Andrew']);
const DISCOURSE_START = /^(?:oh|ooh|well|mm|ah|right|now|let me|hmm|um|sorry|pardon|you what|eh|say|anyway|but anyway)\b/i;

/**
 * Longest pause asked for inside a turn. Chirp adds its own pause at the comma it follows (0.1–0.4 s)
 * or the full stop (0.5–0.9 s), and `answerClips` ends a clip at a 1.5 s silence.
 */
export const MAX_PAUSE_MS = 700;
/** Longest asked for after a full stop, where Chirp already pauses longer. */
const MAX_SENTENCE_PAUSE_MS = 400;
const MIN_PAUSE_MS = 150;

/** After a phrase of a word or two ("Right then,", "Oh, thingummy,") Chirp already pauses for over a second. */
const withoutShortPhrasePauses = (s: string) => s.replace(/(^|[,.?!] )((?:[^ ,.?!]+ )?[^ ,.?!]+,) \[pause:\d+ms\]/g, '$1$2');

export interface Said {
  text: string;
  spoken: string;
  speakingRate: number;
}

export interface SayOptions {
  /** May start with one of their openers. */
  open?: boolean;
  /** Chance of winding up with one of their closers. */
  closer?: number;
  /** May drop in one of their pet phrases. */
  tag?: boolean;
  /** Goes on into one of their stories. */
  story?: boolean;
}

/** One person's way of speaking in one call. */
export class Voice {
  private readonly r: Rng;
  private readonly habits: Habits;
  private readonly e: Effects;
  /** Words that keep their capital after an opener. */
  private readonly names: Set<string>;
  /** Acquaintances and places whose names can fail to come, and whether the person is a he. */
  private readonly lookups: { name: string; his: boolean | null }[];
  private readonly used = new Set<string>();
  private readonly openers = new Map<string, number>();
  private lastOpener = '';

  constructor(
    seed: number,
    call: ScriptedCall,
    private readonly p: PersonProfile,
    purpose: string,
  ) {
    this.r = rng(hashSeed(seed, call.id, 'voice', purpose));
    this.habits = HABITS[p.id] ?? DEFAULT_HABITS;
    this.e = effectsFor(p.change, call.strength);
    const { friends, relatives, places } = p.vocab;
    this.names = new Set(['Mrs', 'Mr', 'Hachi', ...DAYS, ...relatives.map((x) => x.name), ...friends.map((f) => f.split(' ')[0]!)]);
    // Names of people not seen every day fail most often; not family, forgetting your own son's
    // name is not normal ageing.
    this.lookups = [...friends.map((name) => ({ name, his: /^Mr\b/.test(name) || MALE_NAMES.has(name) })), ...places.map((name) => ({ name, his: null }))].sort(
      (a, b) => b.name.length - a.name.length,
    );
    // What they have already said in this call, so a later part of it does not say it again.
    const said = contract(call.turns.flatMap((t) => (t.speaker === 'resident' ? [t.text] : [])).join(' '));
    const { tags, closers, stories, pardons } = this.habits;
    for (const x of [...tags, ...closers, ...stories, ...pardons]) if (said.includes(x.slice(1))) this.used.add(x);
  }

  /** Extra silent pauses per 100 words, on top of those the voice makes at punctuation. */
  private get pausesPer100() {
    return 6 * this.e.gapFactor;
  }

  /** How much longer than Chirp's own pause at the punctuation; longer and more varied when slowed. */
  private pauseMs(scale = 1, max = MAX_PAUSE_MS): number {
    const median = 300 * (1 + 1.2 * (this.e.gapFactor - 1)) * scale;
    const spread = 0.35 + 0.3 * (this.e.gapFactor - 1);
    return Math.round(Math.min(max, Math.max(MIN_PAUSE_MS, median * Math.exp(spread * gaussian(this.r)))));
  }

  chance(p: number): boolean {
    return this.r() < p;
  }

  pick<T>(xs: readonly T[]): T {
    return xs[Math.floor(this.r() * xs.length)]!;
  }

  /** One of `xs` not yet used in this call, or null when all are. */
  private fresh(xs: readonly string[]): string | null {
    const left = xs.filter((x) => !this.used.has(x));
    if (!left.length) return null;
    const x = this.pick(left);
    this.used.add(x);
    return x;
  }

  /** Lower-cases a sentence's first letter to follow on from a lead, unless it starts with I or a name. */
  lowerFirst(s: string): string {
    const first = s.split(/[\s,.’-]/)[0] ?? '';
    return first === 'I' || this.names.has(first) ? s : s.charAt(0).toLowerCase() + s.slice(1);
  }

  /** `s` after `lead`: a lead that ends a sentence leaves it as it is. */
  after(lead: string, s: string): string {
    return /[.?!]$/.test(lead) ? `${lead} ${s}` : `${lead} ${this.lowerFirst(s)}`;
  }

  pardon(): string {
    return this.fresh(this.habits.pardons) ?? this.pick(this.habits.pardons);
  }

  /** One of their stories not yet told in this call, and the way back to the question. */
  story(): { story: string; back: string } | null {
    const story = this.fresh(this.habits.stories);
    return story ? { story: fill(this.r, story, this.p), back: this.pick(BACK) } : null;
  }

  /** A reply as this person says it; `spoken` may already carry the scripted disfluencies. */
  say(text: string, spoken = text, { open = true, closer = 0.15, tag = true, story = false }: SayOptions = {}): Said {
    let t = contract(text);
    let s = contract(spoken);
    [t, s] = this.loseWords(t, s);
    s = this.restart(s);
    if (open) [t, s] = this.open(t, s);
    if (tag) [t, s] = this.tag(t, s);
    const told = story ? this.story() : null;
    if (told) {
      const into = this.pick(INTO_STORY);
      const said = this.after(into, told.story);
      t = `${t} ${said}`;
      s = `${s} ${said}`;
    }
    const end = this.chance(closer) ? this.fresh(this.habits.closers) : null;
    if (end) {
      t = `${t} ${end}`;
      s = `${s} ${end}`;
    }
    const speakingRate = Math.round(this.p.speakingRate * Math.exp(0.03 * gaussian(this.r)) * (1 - 0.1 * (this.e.gapFactor - 1)) * 1000) / 1000;
    return { text: heard(t), spoken: tidy(withoutShortPhrasePauses(this.pause(s))), speakingRate };
  }

  /**
   * A name that does not come at once: a silence before it, or "oh, what's her name" and then a
   * silence. The more a person slows, the more often and the longer; a strongly slowed person
   * sometimes says they have found it.
   */
  private loseWords(t: string, s: string): [string, string] {
    const chance = 0.15 * this.e.gapFactor ** 2;
    let lost = 0;
    for (const { name, his } of this.lookups) {
      if (lost >= (this.e.gapFactor > 1.4 ? 2 : 1)) break;
      // Not where a sentence starts or after a cut-off word: "oh, what's her name" goes inside one.
      const at = new RegExp(`(?<=[\\p{L}’] )${escapeRe(name)}\\b`, 'u');
      if (!at.test(t) || !at.test(s) || !this.chance(his === null ? chance / 2 : chance)) continue;
      lost++;
      // The comma is only in what is said: Chirp makes a pause anywhere else into a cough or a mumble.
      if (this.chance(0.4)) {
        s = s.replace(at, `, ${pauseMark(this.pauseMs(1.6))} $&`);
        continue;
      }
      const phrase = this.pick(his === null ? this.habits.lostThing : this.habits.lostName)
        .replace(/\{his\}/g, his ? 'his' : 'her')
        .replace(/\{him\}/g, his ? 'him' : 'her');
      const found = this.chance(0.6 * (this.e.gapFactor - 1)) ? ', that’s it,' : '';
      t = t.replace(at, `, ${phrase}, $&${found}`);
      s = s.replace(at, `, ${phrase}, ${pauseMark(this.pauseMs(1.8))} $&${found}`);
    }
    return [tidy(t), tidy(s)];
  }

  /** Restarting a sentence ("I- I went", "We went- we went down"): more once repairs increase. */
  private restart(s: string): string {
    const chance = 0.03 + 0.12 * (this.e.repairFactor - 1);
    return sentences(s)
      .map((x) => {
        const words = x.split(' ');
        if (words.length < 4 || !/^[A-Za-z’]+$/.test(words[0]!) || DISCOURSE_START.test(x) || !this.chance(chance)) return x;
        const twoWords = /^[a-z’]+$/.test(words[1]!) && this.chance(0.5);
        return `${twoWords ? `${words[0]} ${words[1]}` : words[0]}- ${this.lowerFirst(x)}`;
      })
      .join(' ');
  }

  /** One of their openers, not the one they used last and no more than twice in a call. */
  private open(t: string, s: string): [string, string] {
    if (DISCOURSE_START.test(t)) {
      this.lastOpener = this.habits.openers.find((o) => t.startsWith(`${o} `)) ?? '';
      return [t, s];
    }
    if (!this.chance(0.6)) return [t, s];
    const choices = this.habits.openers.filter((o) => o !== this.lastOpener && (this.openers.get(o) ?? 0) < 2);
    if (!choices.length) return [t, s];
    const opener = this.pick(choices);
    this.lastOpener = opener;
    this.openers.set(opener, (this.openers.get(opener) ?? 0) + 1);
    const thinking = this.chance(0.45) ? ` ${pauseMark(this.pauseMs())}` : '';
    return [`${opener} ${this.lowerFirst(t)}`, `${opener}${thinking} ${this.lowerFirst(s)}`];
  }

  /** One pet phrase, at the end of a sentence or starting a later one. */
  private tag(t: string, s: string): [string, string] {
    const ts = sentences(t);
    const ss = sentences(s);
    if (ts.length !== ss.length || !this.chance(0.35 + 0.3 * this.e.genericShare)) return [t, s];
    const tag = this.fresh(this.habits.tags.filter((x) => ts.length > 1 || x.startsWith(',')));
    if (!tag) return [t, s];
    if (tag.startsWith(',')) {
      const ends = ts.flatMap((x, i) => (x.endsWith('.') ? [i] : []));
      if (!ends.length) return [t, s];
      const i = this.pick(ends);
      ts[i] = `${ts[i]!.slice(0, -1)}${tag}.`;
      ss[i] = `${ss[i]!.slice(0, -1)}${tag}.`;
    } else {
      const i = 1 + Math.floor(this.r() * (ts.length - 1));
      if (DISCOURSE_START.test(ts[i]!)) return [t, s];
      ts[i] = `${tag} ${this.lowerFirst(ts[i]!)}`;
      ss[i] = `${tag} ${this.lowerFirst(ss[i]!)}`;
    }
    return [ts.join(' '), ss.join(' ')];
  }

  /**
   * Silent pauses, mostly after a comma, sometimes after a sentence. Never just before a sentence's
   * last words, which Chirp then says as a question ("... most days. Really?"), nor after a phrase
   * of a word or two ("Right then,", "But anyway,"), where Chirp already pauses for over a second.
   */
  private pause(s: string): string {
    const tokens = s.split(' ');
    const isMark = (x: string | undefined) => x?.startsWith('[pause:') ?? false;
    const words = tokens.filter((x) => !isMark(x)).length;
    const sites: { i: number; w: number; sentence: boolean }[] = [];
    for (let i = 1; i < tokens.length; i++) {
      const prev = tokens[i - 1]!;
      if (isMark(prev) || isMark(tokens[i])) continue;
      const end = tokens.findIndex((x, k) => k >= i && /[.?!]$/.test(x));
      if (end >= 0 && end - i < 2) continue;
      if (/[,;]$/.test(prev)) {
        const before = tokens.slice(0, i - 1).filter((x) => !isMark(x));
        const from = before.findLastIndex((x) => /[,;.?!]$/.test(x));
        if (before.length - from <= 2) continue;
        sites.push({ i, w: 3, sentence: false });
      }
      else if (/[.?!]$/.test(prev)) sites.push({ i, w: 1, sentence: true });
    }
    const at = new Map<number, number>();
    for (let n = Math.min(sites.length, poisson(this.r, (words * this.pausesPer100) / 100)); n > 0; n--) {
      const left = sites.filter((x) => !at.has(x.i));
      let x = this.r() * left.reduce((a, b) => a + b.w, 0);
      const site = left.find((y) => (x -= y.w) < 0) ?? left.at(-1)!;
      at.set(site.i, this.pauseMs(1, site.sentence ? MAX_SENTENCE_PAUSE_MS : MAX_PAUSE_MS));
    }
    return tokens.map((x, i) => (at.has(i) ? `${pauseMark(at.get(i)!)} ${x}` : x)).join(' ');
  }
}

/**
 * The demo call's conversation as the person would say it: every reply in their own way, and in
 * most calls one reply that goes on into one of their stories.
 */
export function withElderSpeech(seed: number, call: ScriptedCall, p: PersonProfile): ScriptedCall {
  const voice = new Voice(seed, call, p, 'conversation');
  const replies = call.turns.flatMap((t, i) => (t.speaker === 'resident' ? [i] : []));
  // Not the first reply: a story comes once they have settled into the call.
  const storyAt = replies.length > 1 && voice.chance(0.6) ? voice.pick(replies.slice(1)) : -1;
  const turns = call.turns.map((t, i) => (t.speaker === 'agent' ? t : { ...t, ...voice.say(t.text, t.spoken, { story: i === storyAt }) }));
  // The scripted disfluencies' word positions are in the R3 wording, which this changes.
  return { ...call, turns, disfluencies: [] };
}
