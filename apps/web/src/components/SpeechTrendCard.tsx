import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { t } from '../i18n';
import { speechLevel } from '../signals';
import {
  exclusionLabel,
  formatDay,
  plotChart,
  shortValue,
  speechCharts,
  speechFeatures,
  speechOverall,
  speechProgress,
  type FeatureChart,
  type SpeechProgress,
} from '../speech';
import type { SpeechBaseline, SpeechPoint } from '../types';
import { SeverityChip } from './Signals';

const FALLBACK_WIDTH = 560;
const TIP_WIDTH = 224;

/** The drawing's own width, so the chart is drawn at 1:1 and its text is never scaled down. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(FALLBACK_WIDTH);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = (w: number) => {
      if (w > 0) setWidth(Math.round(w));
    };
    measure(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => measure(entry?.contentRect.width ?? 0));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

const STEP: Record<string, (i: number, last: number) => number> = {
  ArrowRight: (i, last) => Math.min(i + 1, last),
  ArrowLeft: (i) => Math.max(i - 1, 0),
  Home: () => 0,
  End: (_, last) => last,
};

/** The resident as Japanese refers to them in running text. */
const whoJa = (name: string | undefined) => (name ? `${name}さん` : 'ご本人');

const usualFor = (name: string | undefined) => t(`Usual for ${name ?? 'them'}`, `${whoJa(name)}のいつもの範囲`);

function Chart({ chart, name }: { chart: FeatureChart; name: string | undefined }) {
  const [box, measured] = useWidth();
  const width = Math.max(measured, 240);
  const plot = plotChart(chart, width, width < 420 ? 200 : 236);
  const last = plot.points.length - 1;
  const [active, setActive] = useState(last);
  const [open, setOpen] = useState<number | null>(null);
  const hits = useRef<(HTMLButtonElement | null)[]>([]);
  const captionId = useId();
  const current = Math.min(active, last);

  const onKeyDown = (e: KeyboardEvent, i: number) => {
    if (e.key === 'Escape') {
      setOpen(null);
      return;
    }
    const step = Object.hasOwn(STEP, e.key) ? STEP[e.key] : undefined;
    if (!step) return;
    e.preventDefault();
    hits.current[step(i, last)]?.focus();
  };

  const tip = open === null ? null : plot.points[open];
  // Calls within the usual range sit inside the band, so its name goes above or below it, not over them.
  const bandLabelY = !plot.band
    ? 0
    : plot.band.y - plot.top >= 20
      ? plot.band.y - 6
      : plot.bottom - (plot.band.y + plot.band.height) >= 20
        ? plot.band.y + plot.band.height + 16
        : plot.band.y + 16;
  const changed = chart.status === 'clear_change' || chart.status === 'slight_change';
  const outside = changed ? speechLevel(chart.status).severity : 'monitor';

  return (
    <figure className={`speech-figure sev-${outside}`} aria-labelledby={captionId}>
      <figcaption id={captionId}>
        <strong>{chart.title}</strong> <span>{chart.headline}</span>
      </figcaption>
      <p className="speech-unit">
        <span>{chart.unit.charAt(0).toUpperCase() + chart.unit.slice(1)}</span>
        <span aria-hidden="true"> · </span>
        <span>{chart.meaning}</span>
      </p>
      <div className="speech-plot" ref={box} onMouseLeave={() => setOpen((o) => (hits.current[o ?? -1] === document.activeElement ? o : null))}>
        <svg className="speech-svg" width={plot.width} height={plot.height} viewBox={`0 0 ${plot.width} ${plot.height}`} aria-hidden="true" focusable="false">
          {plot.yTicks.map((tick) => (
            <g key={tick.label}>
              <line className="speech-grid" x1={plot.left} x2={plot.right} y1={tick.y} y2={tick.y} />
              <text className="speech-tick" x={plot.left - 8} y={tick.y} dy="0.35em" textAnchor="end">
                {tick.label}
              </text>
            </g>
          ))}
          {plot.band && (
            <>
              <rect className="speech-usual" x={plot.left} y={plot.band.y} width={plot.right - plot.left} height={Math.max(plot.band.height, 2)} />
              <line className="speech-usual-mean" x1={plot.left} x2={plot.right} y1={plot.band.mean} y2={plot.band.mean} />
              <text className="speech-usual-label" x={plot.left + 8} y={bandLabelY}>
                {usualFor(name)}
              </text>
            </>
          )}
          {plot.line && <polyline className="speech-trace" points={plot.line} />}
          {plot.points.map((p, i) => {
            const big = open === i;
            if (!p.counted) return <circle key={p.callId} className="speech-dot-skip" cx={p.x} cy={p.y} r={big ? 7 : 5} />;
            if (p.side) {
              const s = big ? 8 : 6;
              return <rect key={p.callId} className="speech-dot-out" x={p.x - s} y={p.y - s} width={s * 2} height={s * 2} transform={`rotate(45 ${p.x} ${p.y})`} />;
            }
            return <circle key={p.callId} className="speech-dot" cx={p.x} cy={p.y} r={big ? 7.5 : 5.5} />;
          })}
          {plot.xTicks.map((tick) => (
            <text key={tick.x} className="speech-tick" x={tick.x} y={plot.height - 8} textAnchor={tick.anchor}>
              {tick.label}
            </text>
          ))}
        </svg>
        <div
          className="speech-hits"
          role="group"
          aria-label={t(
            `${chart.title}, one button per call. Use the arrow keys to move between calls.`,
            `${chart.title}。通話ごとにボタンがあります。矢印キーで通話を移動できます。`,
          )}
        >
          {plot.points.map((p, i) => (
            <button
              key={p.callId}
              type="button"
              ref={(el) => {
                hits.current[i] = el;
              }}
              className="speech-hit"
              style={{ left: p.hitX, width: p.hitWidth, top: plot.top, height: plot.bottom - plot.top }}
              tabIndex={i === current ? 0 : -1}
              aria-label={p.label}
              onFocus={() => {
                setActive(i);
                setOpen(i);
              }}
              onBlur={() => setOpen((o) => (o === i ? null : o))}
              onMouseEnter={() => setOpen(i)}
              onClick={() => setOpen(i)}
              onKeyDown={(e) => onKeyDown(e, i)}
            />
          ))}
        </div>
        {tip && (
          <div
            className={`speech-tip${tip.side ? ' is-outside' : ''}`}
            aria-hidden="true"
            style={{
              left: Math.min(Math.max(tip.x - TIP_WIDTH / 2, 0), Math.max(plot.width - TIP_WIDTH, 0)),
              top: tip.y - plot.top > 84 ? tip.y - 78 : tip.y + 16,
              width: Math.min(TIP_WIDTH, plot.width),
            }}
          >
            <strong>
              {formatDay(tip.at)} · {tip.shown}
            </strong>
            <span>
              {tip.note ? tip.note.charAt(0).toUpperCase() + tip.note.slice(1) : t('No usual range to compare with', '比べるいつもの範囲がありません')}
              {tip.side && chart.rangeText ? t(` (usual ${chart.rangeText})`, `（いつもは ${chart.rangeText}）`) : ''}
            </span>
          </div>
        )}
      </div>
      <ul className="speech-key" aria-label={t('Key', '凡例')}>
        <li><span className="speech-key-band" aria-hidden="true" />{usualFor(name)}</li>
        <li><span className="speech-key-dot" aria-hidden="true" />{t('Within usual', 'いつもの範囲内')}</li>
        <li><span className="speech-key-out" aria-hidden="true" />{t('Outside usual', 'いつもの範囲外')}</li>
        {chart.points.some((p) => !p.counted) && <li><span className="speech-key-skip" aria-hidden="true" />{t('Not counted', '対象外')}</li>}
      </ul>
      <p className="meta">{chart.summary}</p>
    </figure>
  );
}

function Progress({ progress, name }: { progress: SpeechProgress; name: string | undefined }) {
  const { collected, needed, stalled } = progress;
  const level = speechLevel('no_baseline');
  const who = name ?? 'them';
  return (
    <div className="speech-progress">
      <SeverityChip
        spoken={false}
        severity={level.severity}
        label={t(`Usual range: ${collected} of ${needed} calls collected`, `いつもの範囲：${needed} 回中 ${collected} 回の通話を収集済み`)}
      />
      <ol className="speech-progress-cells" aria-hidden="true">
        {Array.from({ length: needed }, (_, i) => (
          <li key={i} className={i < collected ? 'is-done' : undefined} />
        ))}
      </ol>
      <p className="meta">
        {stalled
          ? t(
              `The usual range is set from calls in ${who}'s first 4 weeks, and too few of those could be used. Until there is one, nothing is compared and no chart is drawn.`,
              `いつもの範囲は${whoJa(name)}の最初の 4 週間の通話から決まりますが、そのうち使える通話が少なすぎました。範囲が決まるまでは比較せず、グラフも表示しません。`,
            )
          : t(
              `Hachi learns how ${who} usually speaks from the first ${needed} usable calls. Until then there is nothing to compare with, so no chart is drawn. ${needed - collected} more to go.`,
              `Hachi は最初の使える通話 ${needed} 回から、${whoJa(name)}のいつもの話し方を学びます。それまでは比べる基準がないため、グラフは表示しません。あと ${needed - collected} 回です。`,
            )}
      </p>
    </div>
  );
}

function Numbers({ trend }: { trend: SpeechPoint[] }) {
  const features = speechFeatures();
  return (
    <details className="disclosure">
      <summary>{t('Numbers for each call', '通話ごとの数値')}</summary>
      <div className="table-scroll disclosure-body" role="region" aria-label={t('Speech numbers for each call', '通話ごとの話し方の数値')} tabIndex={0}>
        <table className="speech-table">
          <thead>
            <tr>
              <th scope="col">{t('Call', '通話')}</th>
              {features.map((f) => (
                <th key={f.key} scope="col">
                  {f.title} <span className="meta">{f.unit}</span>
                </th>
              ))}
              <th scope="col">{t('Counted', '比較に使用')}</th>
            </tr>
          </thead>
          <tbody>
            {[...trend].reverse().map((p) => (
              <tr key={p.callId}>
                <th scope="row">{formatDay(p.at)}</th>
                {features.map((f) => {
                  const v = p.features[f.key];
                  return <td key={f.key}>{v === null || v === undefined ? '—' : shortValue(f.key, v)}</td>;
                })}
                <td>
                  {p.usable === false
                    ? t(`No: ${exclusionLabel(p.exclusionReasons)}`, `いいえ（${exclusionLabel(p.exclusionReasons)}）`)
                    : t('Yes', 'はい')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/**
 * R3: each speech measure against the resident's own usual range, staff only. A chip per measure
 * says where the latest call stands; the chart opens on the first that moved. With no usual range
 * yet it shows how far along the range is instead of a chart, so a few early calls never look alarming.
 */
export function SpeechTrendCard({ trend, baseline, name }: { trend: SpeechPoint[]; baseline: SpeechBaseline | null | undefined; name?: string }) {
  const charts = speechCharts(trend, baseline).filter((c) => c.points.length > 0);
  const progress = speechProgress(trend, baseline);
  const overall = speechLevel(speechOverall(charts));
  const moved = charts.filter((c) => c.outsideNow);
  const [pick, setPick] = useState<string | null>(moved[0]?.key ?? null);
  const chosen = charts.find((c) => c.key === pick) ?? null;
  const headingId = useId();
  const chartId = useId();

  return (
    <section className="card stack case-speech" aria-labelledby={headingId}>
      <div className="cluster case-card-head">
        <h2 id={headingId}>{t('Speech over time', '話し方の推移')}</h2>
        <SeverityChip spoken={false} severity={overall.severity} label={overall.word} detail={overall.detail} />
      </div>
      {!progress && (
        <p>
          {moved.length
            ? t(`Changed in the latest call: ${moved.map((c) => c.title).join(', ')}.`, `直近の通話で変化があった項目：${moved.map((c) => c.title).join('、')}。`)
            : baseline
              ? t('The latest call is within the usual range for every measure.', '直近の通話は、すべての項目でいつもの範囲内でした。')
              : t('No usual range yet.', 'いつもの範囲はまだありません。')}
          {baseline && (
            <span className="meta">
              {' '}
              {t(
                `Usual range from ${baseline.callCount} calls, ${formatDay(baseline.from)} to ${formatDay(baseline.to)}.`,
                `いつもの範囲は ${formatDay(baseline.from)}〜${formatDay(baseline.to)} の通話 ${baseline.callCount} 回から決めています。`,
              )}
            </span>
          )}
        </p>
      )}
      {progress ? (
        <Progress progress={progress} name={name} />
      ) : (
        <>
          <ul className="speech-picks" aria-label={t('Measures. Choose one to see it over time.', '項目。選ぶと推移を表示します。')}>
            {charts.map((c) => {
              const l = speechLevel(c.status);
              return (
                <li key={c.key}>
                  <button type="button" className="speech-pick" aria-pressed={pick === c.key} aria-controls={chartId} onClick={() => setPick(pick === c.key ? null : c.key)}>
                    <SeverityChip spoken={false} severity={l.severity} label={t(`${c.title}: ${l.word.toLowerCase()}`, `${c.title}：${l.word}`)} detail={c.headline} />
                  </button>
                </li>
              );
            })}
          </ul>
          <div id={chartId}>
            {chosen ? <Chart key={chosen.key} chart={chosen} name={name} /> : <p className="meta">{t('Choose a measure to see it call by call.', '項目を選ぶと、通話ごとの推移を表示します。')}</p>}
          </div>
        </>
      )}
      <Numbers trend={trend} />
    </section>
  );
}
