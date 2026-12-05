import { dateLocale, getLang, t } from './i18n';
import type { ComparedAnswer, SpeechBaseline, SpeechPoint, SpeechStatus, UsualRange } from './types';

type Method = 'audio' | 'transcript';

interface FeatureInfo {
  key: string;
  /** What the measure is about, in everyday words. */
  title: string;
  /** What a higher value means, for the axis caption. */
  meaning: string;
  /** The axis is drawn in these units: stored value × `scale`. */
  unit: string;
  scale: number;
  suffix: string;
  show: (v: number) => string;
  higher: string;
  lower: string;
  /** Response time and self-repairs from the recording and from transcript timings are on different scales. */
  timing: boolean;
}

/** The four measures in their display order, worded in the current language. */
export function speechFeatures(): FeatureInfo[] {
  return [
    {
      key: 'responseLatencyMs',
      title: t('Time to answer', '答えるまでの時間'),
      meaning: t('Higher means slower to answer', '高いほど答えるのに時間がかかっています'),
      unit: t('seconds', '秒'),
      scale: 0.001,
      suffix: t(' s', ' 秒'),
      show: (v) => `${(v / 1000).toFixed(1)} ${t('s', '秒')}`,
      higher: t('slower than usual', 'いつもより遅め'),
      lower: t('quicker than usual', 'いつもより速め'),
      timing: true,
    },
    {
      key: 'repairRate',
      title: t('Stops and restarts', '言いよどみ・言い直し'),
      meaning: t('Higher means more stops and restarts', '高いほど言いよどみや言い直しが多いです'),
      unit: t('per 100 words', '100 語あたりの回数'),
      scale: 1,
      suffix: '',
      show: (v) => t(`${v.toFixed(1)} per 100 words`, `${v.toFixed(1)} 回（100 語あたり）`),
      higher: t('more than usual', 'いつもより多め'),
      lower: t('fewer than usual', 'いつもより少なめ'),
      timing: true,
    },
    {
      key: 'lexicalDiversity',
      title: t('Word variety', '言葉の多様さ'),
      meaning: t('Higher means more varied words', '高いほど多様な言葉を使っています'),
      unit: t('% of words not repeated', '繰り返しのない語の割合（%）'),
      scale: 100,
      suffix: '%',
      show: (v) => t(`${Math.round(v * 100)}% of words not repeated`, `${Math.round(v * 100)}%（繰り返しのない語の割合）`),
      higher: t('more varied than usual', 'いつもより多彩'),
      lower: t('less varied than usual', 'いつもより単調'),
      timing: false,
    },
    {
      key: 'topicCoherence',
      title: t('Staying on topic', '話のまとまり'),
      meaning: t('Higher means staying on topic more', '高いほど話題に沿って話しています'),
      unit: t('out of 100', '100 点満点'),
      scale: 100,
      suffix: '',
      show: (v) => t(`${Math.round(v * 100)} out of 100`, `${Math.round(v * 100)} 点（100 点満点）`),
      higher: t('more on topic than usual', 'いつもより話がまとまっている状態'),
      lower: t('less on topic than usual', 'いつもより話がそれがち'),
      timing: false,
    },
  ];
}

/** As the analyzer's MIN_BASELINE_CALLS: the usual range needs this many usable calls from the first 4 weeks. */
export const USUAL_RANGE_CALLS = 8;

const EXCLUSION: Record<string, [string, string]> = {
  temporary_condition: ['temporary condition such as a cold', '風邪など一時的な体調不良'],
  too_little_speech: ['too little speech', '発話が少なすぎる'],
  poor_audio: ['poor line', '回線の音質が悪い'],
  background_noise: ['background noise', '周囲の雑音'],
};

export function exclusionLabel(reasons: string[] | undefined): string {
  return (reasons ?? []).map((r) => (EXCLUSION[r] ? t(...EXCLUSION[r]) : r.replace(/_/g, ' '))).join(t(', ', '、')) || t('not usable', '使用できない');
}

/** The value in axis units, for tables: "2.4 s", "62%". */
export function shortValue(key: string, v: number): string {
  const f = speechFeatures().find((x) => x.key === key);
  if (!f) return String(v);
  return `${(v * f.scale).toFixed(f.scale === 100 ? 0 : 1)}${f.suffix}`;
}

/** Which way each measure moves when speech gets harder, so a change can be marked as worrying or not. */
const CONCERN_WHEN: Record<string, 'higher' | 'lower'> = {
  responseLatencyMs: 'higher',
  repairRate: 'higher',
  lexicalDiversity: 'lower',
  topicCoherence: 'lower',
};

/** A change smaller than this, against the usual average, is shown as "about the same". */
const SAME_WITHIN = 0.03;

export type ChangeTone = 'concern' | 'better' | 'same' | 'unknown';

export interface ChangeView {
  tone: ChangeTone;
  /** "↑", "↓" or "→"; a shape as well as a colour, so the direction does not depend on seeing the colour. */
  arrow: '↑' | '↓' | '→';
  /** "slower than usual", "less varied than usual", "about the same as usual". */
  words: string;
  /** "+100%" or "−25%"; '' when the usual average is zero or the measure is not known. */
  percent: string;
}

/** F02: how the recent average of one measure moved against the usual average. */
export function describeChange(c: { feature: string; baselineMean: number; recentMean: number }): ChangeView {
  const info = speechFeatures().find((f) => f.key === c.feature);
  const concernWhen = CONCERN_WHEN[c.feature];
  if (!info || !concernWhen) return { tone: 'unknown', arrow: c.recentMean > c.baselineMean ? '↑' : c.recentMean < c.baselineMean ? '↓' : '→', words: t('changed', '変化あり'), percent: '' };
  const diff = c.recentMean - c.baselineMean;
  const ratio = c.baselineMean === 0 ? (diff === 0 ? 0 : Infinity) : diff / Math.abs(c.baselineMean);
  if (Math.abs(ratio) < SAME_WITHIN) return { tone: 'same', arrow: '→', words: t('about the same as usual', 'いつもとほぼ同じ'), percent: '' };
  const up = diff > 0;
  const percent = Number.isFinite(ratio) ? `${up ? '+' : '−'}${Math.round(Math.abs(ratio) * 100)}%` : '';
  return {
    tone: (up ? 'higher' : 'lower') === concernWhen ? 'concern' : 'better',
    arrow: up ? '↑' : '↓',
    words: up ? info.higher : info.lower,
    percent,
  };
}

/** F02: how long they took to start answering this time against the usual answer, when both are known. */
export function answerTimeChange(usualMs: number | null | undefined, recentMs: number | null | undefined): { tone: 'concern' | 'better'; text: string } | null {
  if (typeof usualMs !== 'number' || typeof recentMs !== 'number') return null;
  const diff = recentMs - usualMs;
  if (Math.abs(diff) < 500) return null;
  const secs = (Math.abs(diff) / 1000).toFixed(1);
  return diff > 0
    ? { tone: 'concern', text: t(`${secs} s slower than the usual answer`, `いつもの回答より ${secs} 秒遅い`) }
    : { tone: 'better', text: t(`${secs} s quicker than the usual answer`, `いつもの回答より ${secs} 秒速い`) };
}

const REPAIR_KIND: Record<NonNullable<ComparedAnswer['repairs']>[number]['kind'], [string, string]> = {
  filler: ['filler', 'つなぎ言葉'],
  repetition: ['repeated word', '繰り返し'],
  false_start: ['false start', '言い出しのやり直し'],
  correction: ['correction', '言い直し'],
};

/**
 * F02: the stops and restarts heard in one answer, said as they are and not marked as a change: a
 * single short answer has too few words to compare with the usual one.
 */
export function answerRepairs(repairs: ComparedAnswer['repairs']): { count: string; heard: string[] } | null {
  if (!repairs) return null;
  const n = repairs.length;
  return {
    count: n === 0
      ? t('No stops or restarts heard', '言いよどみ・言い直しはありませんでした')
      : t(`${n} ${n === 1 ? 'stop or restart' : 'stops and restarts'} heard`, `言いよどみ・言い直しが ${n} 回ありました`),
    heard: repairs.map((r) => t(`“${r.quote}” (${t(...REPAIR_KIND[r.kind])})`, `「${r.quote}」（${t(...REPAIR_KIND[r.kind])}）`)),
  };
}

export function formatDay(iso: string): string {
  return new Intl.DateTimeFormat(dateLocale(), { timeZone: 'Asia/Tokyo', day: 'numeric', month: 'short' }).format(new Date(iso));
}

export type Side = 'above' | 'below' | null;

export interface ChartPoint {
  callId: string;
  at: string;
  value: number;
  counted: boolean;
  side: Side;
  /** The value in the measure's own words, such as "2.4 s". */
  shown: string;
  /** Against the usual range: "slower than usual", "within the usual range" or why it was not counted. */
  note: string;
  /** Plain description of this point, used as its accessible name and in the text alternative. */
  label: string;
}

export interface FeatureChart {
  key: string;
  title: string;
  meaning: string;
  unit: string;
  points: ChartPoint[];
  range: UsualRange | null;
  /** "0.6 to 1.2 s", or '' without a range. */
  rangeText: string;
  /** Calls not plotted because response time or self-repairs were measured the other way. */
  otherMethod: number;
  summary: string;
  /** One sentence on where the latest call stands, for the chip and the chart caption. */
  headline: string;
  status: SpeechStatus;
  /** Counted calls in a row, back from the latest, outside the range on the same side. */
  streak: number;
  /** The latest counted call is outside the usual range. */
  outsideNow: boolean;
}

const RECENT = 5;
/** Per measure, not R3's combined reading: this many calls in a row outside the range reads as a clear change. */
const CLEAR_STREAK = 3;

function methodOf(p: SpeechPoint): Method {
  return p.measuredFrom === 'audio' ? 'audio' : 'transcript';
}

function sideOf(v: number, range: UsualRange | null): Side {
  if (!range) return null;
  return v > range.high ? 'above' : v < range.low ? 'below' : null;
}

/** The analyzer compares timing features with the method most recent calls used; the chart does the same. */
function chooseMethod(f: FeatureInfo, trend: SpeechPoint[], baseline: SpeechBaseline | null): Method {
  const counts = { audio: 0, transcript: 0 };
  for (const p of trend.slice(-RECENT * 2)) if (p.usable !== false && p.features[f.key] != null) counts[methodOf(p)]++;
  const ranged = (['audio', 'transcript'] as const).filter((m) => baseline?.ranges[f.key]?.[m]);
  const options = ranged.length ? ranged : (['audio', 'transcript'] as const);
  return options.reduce((a, m) => (counts[m] > counts[a] ? m : a));
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function rangeOf(f: FeatureInfo, range: UsualRange | null): string {
  if (!range) return '';
  const low = f.show(range.low).match(/^-?[\d.]+%?/)?.[0] ?? f.show(range.low);
  return t(`${low} to ${f.show(range.high)}`, `${low}〜${f.show(range.high)}`);
}

function streakOf(counted: ChartPoint[]): number {
  const latest = counted.at(-1);
  if (!latest?.side) return 0;
  let streak = 0;
  while (streak < counted.length && counted[counted.length - 1 - streak]!.side === latest.side) streak++;
  return streak;
}

function statusOf(range: UsualRange | null, counted: ChartPoint[], streak: number): SpeechStatus {
  if (!range) return 'no_baseline';
  if (!counted.length) return 'insufficient_recent';
  if (!streak) return 'usual';
  return streak >= CLEAR_STREAK ? 'clear_change' : 'slight_change';
}

function headlineOf(f: FeatureInfo, status: SpeechStatus, counted: ChartPoint[], streak: number): string {
  if (status === 'no_baseline') return t('No usual range yet.', 'いつもの範囲はまだありません。');
  if (status === 'insufficient_recent') return t('No counted calls yet.', '比較に使える通話はまだありません。');
  if (status === 'usual') return t('Within the usual range in the latest call.', '直近の通話ではいつもの範囲内でした。');
  const latest = counted.at(-1)!;
  const words = capital(latest.side === 'above' ? f.higher : f.lower);
  if (streak === 1) return t(`${words} in the latest call.`, `直近の通話で${words}でした。`);
  const since = formatDay(counted[counted.length - streak]!.at);
  return t(`${words} for the last ${streak} calls, since ${since}.`, `${since}から直近 ${streak} 回の通話で${words}でした。`);
}

function describe(f: FeatureInfo, points: ChartPoint[], range: UsualRange | null, otherMethod: number, streak: number): string {
  const counted = points.filter((p) => p.counted);
  const excluded = points.length - counted.length;
  const ja = getLang() === 'ja';
  const parts: string[] = [];
  if (range) parts.push(t(`Usual range ${rangeOf(f, range)}.`, `いつもの範囲は ${rangeOf(f, range)} です。`));
  else parts.push(t('No usual range yet: it is set from the first 4 weeks of calls.', 'いつもの範囲はまだありません。最初の 4 週間の通話から決まります。'));
  const latest = counted.at(-1);
  if (!latest) parts.push(t('No counted calls yet.', '比較に使える通話はまだありません。'));
  else {
    parts.push(
      t(
        `Latest ${latest.shown} on ${formatDay(latest.at)}${latest.note ? `, ${latest.note}` : ''}.`,
        `直近は ${formatDay(latest.at)} の ${latest.shown}${latest.note ? `（${latest.note}）` : ''}です。`,
      ),
    );
    if (range) {
      const recent = counted.slice(-RECENT);
      const outside = recent.filter((p) => p.side).length;
      if (streak > 1) {
        const since = formatDay(counted[counted.length - streak]!.at);
        parts.push(t(`Outside the usual range for the last ${streak} calls, since ${since}.`, `${since}から直近 ${streak} 回の通話がいつもの範囲外です。`));
      } else if (outside > 0 && !(streak === 1 && outside === 1)) {
        parts.push(
          t(`Outside the usual range in ${outside} of the last ${plural(recent.length, 'call')}.`, `直近 ${recent.length} 回のうち ${outside} 回の通話がいつもの範囲外です。`),
        );
      }
    }
  }
  if (excluded) parts.push(t(`${plural(excluded, 'call')} not counted (shown hollow).`, `${excluded} 回の通話は対象外です（白抜きで表示）。`));
  if (otherMethod) parts.push(t(`${plural(otherMethod, 'call')} measured a different way not shown.`, `別の方法で測った ${otherMethod} 回の通話は表示していません。`));
  return parts.join(ja ? '' : ' ');
}

export function speechCharts(trend: SpeechPoint[], baseline: SpeechBaseline | null | undefined): FeatureChart[] {
  const b = baseline ?? null;
  return speechFeatures().map((f) => {
    const method = chooseMethod(f, trend, b);
    const range = b?.ranges[f.key]?.[method] ?? null;
    let otherMethod = 0;
    const points: ChartPoint[] = [];
    for (const p of trend) {
      const v = p.features[f.key];
      if (v === null || v === undefined) continue;
      if (f.timing && methodOf(p) !== method) {
        otherMethod++;
        continue;
      }
      const counted = p.usable !== false;
      const side = counted ? sideOf(v, range) : null;
      const note = !counted
        ? t(`not counted: ${exclusionLabel(p.exclusionReasons)}`, `対象外：${exclusionLabel(p.exclusionReasons)}`)
        : side
          ? side === 'above'
            ? f.higher
            : f.lower
          : range
            ? t('within the usual range', 'いつもの範囲内')
            : '';
      const shown = f.show(v);
      const label = t(`${formatDay(p.at)}: ${shown}${note ? `, ${note}` : ''}`, `${formatDay(p.at)}：${shown}${note ? `、${note}` : ''}`);
      points.push({ callId: p.callId, at: p.at, value: v, counted, side, shown, note, label });
    }
    const counted = points.filter((p) => p.counted);
    const streak = streakOf(counted);
    const status = statusOf(range, counted, streak);
    return {
      key: f.key,
      title: f.title,
      meaning: f.meaning,
      unit: f.unit,
      points,
      range,
      rangeText: rangeOf(f, range),
      otherMethod,
      summary: describe(f, points, range, otherMethod, streak),
      headline: headlineOf(f, status, counted, streak),
      status,
      streak,
      outsideNow: streak > 0,
    };
  });
}

const OVERALL: SpeechStatus[] = ['clear_change', 'slight_change', 'usual', 'insufficient_recent', 'no_baseline'];

/** Across the measures: any change is the story; otherwise "as usual" once anything can be compared. */
export function speechOverall(charts: readonly FeatureChart[]): SpeechStatus {
  const seen = charts.filter((c) => c.points.length).map((c) => c.status);
  return OVERALL.find((s) => seen.includes(s)) ?? 'no_baseline';
}

export interface SpeechProgress {
  collected: number;
  needed: number;
  /** Enough calls were counted, yet too few of them fell in the first 4 weeks for a range. */
  stalled: boolean;
}

/** While there is no usual range, how far along it is; null once there is one to compare with. */
export function speechProgress(trend: SpeechPoint[], baseline: SpeechBaseline | null | undefined): SpeechProgress | null {
  if (baseline) return null;
  const collected = trend.filter((p) => p.usable !== false).length;
  return { collected: Math.min(collected, USUAL_RANGE_CALLS), needed: USUAL_RANGE_CALLS, stalled: collected >= USUAL_RANGE_CALLS };
}

const STEPS = [1, 2, 2.5, 5];

/**
 * Round axis values covering `lo`..`hi` with at most `maxTicks` of them (at least 2). Steps are 1, 2,
 * 2.5 or 5 times a power of ten, the smallest that fits. A range that starts at zero or above never
 * gets a tick below zero.
 */
export function niceTicks(lo: number, hi: number, maxTicks: number): number[] {
  const most = Math.max(2, Math.floor(maxTicks));
  const floor = lo >= 0 ? 0 : -Infinity;
  if (!(hi > lo)) {
    const pad = Math.abs(lo) * 0.25 || 1;
    lo = Math.max(lo - pad, floor);
    hi += pad;
  }
  const rough = (hi - lo) / (most - 1);
  let power = 10 ** Math.floor(Math.log10(rough));
  for (;;) {
    for (const m of STEPS) {
      const step = m * power;
      if (step < rough * (1 - 1e-9)) continue;
      const first = Math.max(Math.floor(lo / step + 1e-9), floor);
      const last = Math.ceil(hi / step - 1e-9);
      if (last - first + 1 > most) continue;
      return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)));
    }
    power *= 10;
  }
}

function decimals(step: number): number {
  for (let d = 0; d < 6; d++) if (Math.abs(Math.round(step * 10 ** d) - step * 10 ** d) < 1e-9) return d;
  return 6;
}

/** At most one date label per this many pixels, so dates never overlap or shrink. */
const X_LABEL_PX = 80;
/** At most one value line per this many pixels of plot height. */
const Y_TICK_PX = 40;
const FONT_PX = 14;

export interface PlotPoint extends ChartPoint {
  x: number;
  y: number;
  /** Left edge and width of the point's touch column: halfway to each neighbour, the full plot height. */
  hitX: number;
  hitWidth: number;
}

export interface Plot {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  yTicks: { y: number; label: string }[];
  xTicks: { x: number; label: string; anchor: 'start' | 'middle' | 'end' }[];
  band: { y: number; height: number; mean: number } | null;
  points: PlotPoint[];
  line: string;
}

/** Which points get a date under them: the first and the last always, evenly between, never closer than X_LABEL_PX. */
export function dateLabelIndexes(xs: readonly number[], plotWidth: number): number[] {
  if (xs.length <= 1) return xs.map((_, i) => i);
  const most = Math.max(2, Math.floor(plotWidth / X_LABEL_PX) + 1);
  const wanted = Math.min(xs.length, most);
  const picked = new Set(Array.from({ length: wanted }, (_, k) => Math.round((k * (xs.length - 1)) / (wanted - 1))));
  const last = xs.length - 1;
  const out: number[] = [];
  const tooClose = (i: number) => out.length > 0 && xs[i]! - xs[out.at(-1)!]! < X_LABEL_PX;
  for (const i of [...picked].sort((a, b) => a - b)) {
    if (i !== last) {
      if (!tooClose(i)) out.push(i);
      continue;
    }
    while (tooClose(i)) out.pop();
    out.push(i);
  }
  return out;
}

/**
 * The chart in pixels at the size it is drawn, so text stays its real size at any width: time across,
 * value up on round ticks in the measure's own unit, and a touch column per call.
 */
export function plotChart(chart: FeatureChart, width: number, height: number): Plot {
  const f = speechFeatures().find((x) => x.key === chart.key)!;
  const top = 10;
  const bottom = height - 28;
  const values = chart.points.map((p) => p.value * f.scale);
  if (chart.range) values.push(chart.range.low * f.scale, chart.range.high * f.scale);
  const ticks = niceTicks(Math.min(...values), Math.max(...values), Math.floor((bottom - top) / Y_TICK_PX) + 1);
  const step = ticks.length > 1 ? ticks[1]! - ticks[0]! : 1;
  const labels = ticks.map((tick) => `${tick.toFixed(decimals(step))}${f.suffix}`);
  const left = Math.ceil(Math.max(...labels.map((l) => l.length)) * FONT_PX * 0.6) + 12;
  const right = width - 12;
  const lo = ticks[0]!;
  const hi = ticks.at(-1)!;
  const y = (raw: number) => bottom - ((raw * f.scale - lo) / (hi - lo || 1)) * (bottom - top);
  const times = chart.points.map((p) => Date.parse(p.at));
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  const inset = 10;
  const x = (at: string) => (t1 === t0 ? (left + right) / 2 : left + inset + ((Date.parse(at) - t0) / (t1 - t0)) * (right - left - 2 * inset));
  const r = (n: number) => Math.round(n * 10) / 10;
  const xs = chart.points.map((p) => r(x(p.at)));
  const points = chart.points.map((p, i) => {
    const from = i === 0 ? left : (xs[i - 1]! + xs[i]!) / 2;
    const to = i === xs.length - 1 ? right : (xs[i]! + xs[i + 1]!) / 2;
    return { ...p, x: xs[i]!, y: r(y(p.value)), hitX: r(from), hitWidth: r(Math.max(to - from, 1)) };
  });
  const dated = dateLabelIndexes(xs, right - left);
  return {
    width,
    height,
    left,
    right,
    top,
    bottom,
    yTicks: ticks.map((tick, i) => ({ y: r(y(tick / f.scale)), label: labels[i]! })),
    xTicks: dated.map((i, k) => ({
      x: xs[i]!,
      label: formatDay(chart.points[i]!.at),
      anchor: dated.length === 1 ? 'middle' : k === 0 ? 'start' : k === dated.length - 1 ? 'end' : 'middle',
    })),
    band: chart.range ? { y: r(y(chart.range.high)), height: r(y(chart.range.low) - y(chart.range.high)), mean: r(y(chart.range.mean)) } : null,
    points,
    line: points
      .filter((p) => p.counted)
      .map((p) => `${p.x},${p.y}`)
      .join(' '),
  };
}
