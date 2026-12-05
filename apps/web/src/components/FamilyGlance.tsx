import '../styles/signals.css';
import '../styles/family.css';
import {
  isOneOff,
  latestAreas,
  latestCallLabel,
  STATES,
  trendChange,
  trendCount,
  trendTurn,
  type CellState,
} from '../glance';
import { t } from '../i18n';
import type { FamilyGlance, TagLabel, TagTrend } from '../types';

export function FamilyCell({ state, label, tall = false }: { state: CellState; label?: string; tall?: boolean }) {
  const s = STATES[state];
  return (
    <span className={`family-cell sev-${s.sev} tone-${s.tone}${tall ? ' is-tall' : ''}`} title={label ?? s.word}>
      <span aria-hidden="true">{s.symbol}</span>
      <span className="sr-only">{label ?? s.word}</span>
    </span>
  );
}

/** The latest call's six areas of life, each a colour, a symbol and a word. */
export function LatestCall({ latest, now, shareMood, notesPending, timeZone }: {
  latest: FamilyGlance['latest']; now: Date; shareMood: boolean; notesPending: boolean; timeZone?: string | undefined;
}) {
  return (
    <section className="card family-latest" aria-labelledby="family-latest-heading">
      <h2 id="family-latest-heading">{latest ? latestCallLabel(latest.startedAt, now, timeZone) : t('Latest call', '最近の電話')}</h2>
      {latest ? (
        <ul className="family-areas" aria-label={t('The latest call, by area of life', '最近の電話の内容（暮らしの分野別）')}>
          {latestAreas(latest, shareMood, notesPending).map((a) => {
            const s = STATES[a.state];
            return (
              <li key={a.key} className={`family-area sev-${s.sev} tone-${s.tone}`}>
                <span className={`family-cell sev-${s.sev} tone-${s.tone}`} aria-hidden="true">{s.symbol}</span>
                <span className="family-area-name">{a.label}</span>
                <span className="family-area-word">{s.word}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="meta">{t('No call has connected in the last two weeks.', 'この 2 週間、電話は一度もつながっていません。')}</p>
      )}
    </section>
  );
}

export function FamilyLegend({ states }: { states: readonly CellState[] }) {
  return (
    <ul className="family-legend" aria-label={t('Key', '凡例')}>
      {states.map((s) => (
        <li key={s}>
          <FamilyCell state={s} />
          <span aria-hidden="true">{STATES[s].word}</span>
        </li>
      ))}
    </ul>
  );
}

function Trend({ trend }: { trend: TagTrend }) {
  const change = trendChange(trend);
  const turn = trendTurn(trend);
  const tone = trend.polarity === 'positive' ? 'good' : 'concern';
  return (
    <li className={isOneOff(trend) ? 'is-muted' : undefined}>
      <span className="family-trend-name">
        <FamilyCell state={tone} label={trend.polarity === 'positive' ? t('Good sign', 'よい兆候') : t('Concern', '気がかり')} />
        {trend.label}
      </span>
      <span className="family-trend-detail">
        <span className={`family-bars ${tone}`} aria-hidden="true">
          {Array.from({ length: trend.lastCalls }, (_, i) => <span key={i} className={i < trend.last ? 'on' : undefined} />)}
        </span>
        <span className="meta">
          {turn && (
            <span className={`family-turn sev-${turn === 'worse' ? 'today' : 'good'}`}>
              <span aria-hidden="true">{trend.direction === 'more' ? '↑' : '↓'}</span>
              <span className="sr-only">{turn === 'worse' ? t('Worse: ', '悪化：') : t('Better: ', '改善：')}</span>
            </span>
          )}
          {trendCount(trend)}
          {change && ` · ${change}`}
        </span>
      </span>
    </li>
  );
}

export function TagTrends({ trends }: { trends: TagTrend[] }) {
  return (
    <section className="card stack family-trends-card" aria-labelledby="family-trends-heading">
      <h2 id="family-trends-heading">{t('What keeps coming up', 'よく話に出ること')}</h2>
      {trends.length === 0 ? (
        <p className="meta">{t('Nothing yet. Topics appear here after a few calls.', 'まだありません。何回か電話をすると、ここに話題が表示されます。')}</p>
      ) : (
        <ul className="family-trends">
          {trends.map((trend) => <Trend key={trend.id} trend={trend} />)}
        </ul>
      )}
    </section>
  );
}

export function TagList({ tags, label }: { tags: TagLabel[]; label: string }) {
  if (!tags.length) return null;
  return (
    <ul className="tag-list" aria-label={label}>
      {tags.map((tag) => (
        <li key={tag.id} className={`tag ${tag.polarity}`}>
          <span aria-hidden="true">{tag.polarity === 'positive' ? '✓ ' : '! '}</span>
          {tag.label}
        </li>
      ))}
    </ul>
  );
}
