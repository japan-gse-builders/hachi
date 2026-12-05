import { useId, useState } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { callStatusLabel, minutes, speakerLabel, topicList } from '../format';
import { LIFE_DOMAINS, STATES, staffTagLine } from '../glance';
import { dateLocale, t } from '../i18n';
import { domainLevel, SEVERITY, type Severity } from '../signals';
import type { CaseDetail, DomainState } from '../types';
import { SeverityChip } from './Signals';
import { LoadError } from './States';
import { expiredMediaLabel, isMediaExpired, RecordingPlayer } from './RecordingPlayer';

type Call = CaseDetail['calls'][number];
type Resident = Pick<CaseDetail['resident'], 'id' | 'name'>;

/** A week of calls is enough to compare with; the rest are a click away. */
const SHOWN = 7;

const CALL_SEVERITY: Record<string, Severity> = { completed: 'good', no_answer: 'soon', failed: 'system' };

const TZ = 'Asia/Tokyo';
const localDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);

export function callDay(iso: string, now: Date): string {
  const at = new Date(iso);
  const day = localDay(at);
  if (day === localDay(now)) return t('Today', '今日');
  if (day === localDay(new Date(now.getTime() - 86_400_000))) return t('Yesterday', '昨日');
  return new Intl.DateTimeFormat(dateLocale(), { timeZone: TZ, day: 'numeric', month: 'short' }).format(at);
}

const callTime = (iso: string) => new Intl.DateTimeFormat(dateLocale(), { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));

/** Tags first: the same words call after call, so rows can be compared down the list. */
function oneLine(c: Call): string {
  const tags = c.wellbeing?.tags ?? [];
  if (tags.length) return [...tags.filter((tag) => tag.polarity === 'concern'), ...tags.filter((tag) => tag.polarity !== 'concern')].map((tag) => tag.label).join(' · ');
  if (c.wellbeing?.headline) return c.wellbeing.headline;
  if (c.summary) return c.summary.meals || c.summary.health;
  return c.status === 'completed' ? t('No notes for this call.', 'この通話の記録はありません。') : '';
}

/** The six life areas for one call, in the order the indicator bar uses. */
export function CaseDomainDots({ domains }: { domains: Record<string, DomainState> | undefined }) {
  const marks = LIFE_DOMAINS.map((d) => {
    const state = domains && Object.hasOwn(domains, d.key) ? domains[d.key] : undefined;
    return { ...d, level: domainLevel(state) };
  });
  return (
    <span className="case-dots" role="img" aria-label={marks.map((m) => `${m.label}: ${m.level.word}`).join(t(', ', '、'))}>
      {marks.map((m) => (
        <span key={m.key} className={`case-dot sev-${m.level.severity}`} title={`${m.label}: ${m.level.word}`} aria-hidden="true">
          {SEVERITY[m.level.severity].symbol === '–' ? '' : SEVERITY[m.level.severity].symbol}
        </span>
      ))}
    </span>
  );
}

function CallTranscript({ call, resident }: { call: Call; resident: Resident }) {
  const { token } = useAuth();
  const [fetched, setFetched] = useState<Call['transcript']>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(false);
  const turns = call.transcript ?? fetched;

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const path = `/api/residents/${encodeURIComponent(resident.id)}/calls/${encodeURIComponent(call.id)}/transcript`;
      const data = await api<{ transcript: NonNullable<Call['transcript']> }>(path, await token());
      setFetched(data.transcript);
    } catch (err) {
      if (err instanceof ApiError && err.reason === 'media_expired') setExpired(true);
      else setError(err instanceof Error ? err.message : t('Could not load the transcript', '文字起こしを読み込めませんでした'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <details className="disclosure case-transcript" onToggle={(event) => {
      if (event.currentTarget.open && !turns && !loading && !error && !expired) void load();
    }}>
      <summary>{t('Full transcript', '文字起こし全文')}</summary>
      <div className="disclosure-body transcript">
        {loading && <p className="meta" role="status">{t('Loading transcript…', '文字起こしを読み込み中…')}</p>}
        {error && <LoadError compact message={error} onRetry={() => void load()} />}
        {expired && <p className="meta" role="status">{expiredMediaLabel()}</p>}
        {turns?.length === 0 && <p className="meta">{t('No transcript is available for this call.', 'この通話の文字起こしはありません。')}</p>}
        {turns?.map((turn, i) => (
          <p key={i} className={turn.speaker === 'agent' ? 'agent' : ''}>
            <strong>{speakerLabel(turn.speaker, resident.name)}{t(': ', '：')}</strong>{turn.text}
          </p>
        ))}
      </div>
    </details>
  );
}

function CallRow({ call, now, quoted, resident }: { call: Call; now: Date; quoted: boolean; resident: Resident }) {
  const severity = CALL_SEVERITY[call.status] ?? 'none';
  const line = oneLine(call);
  const tags = call.wellbeing?.tags ?? [];
  const expired = isMediaExpired(call.media, now);
  const hasTranscript = call.hasTranscript ?? (call.status === 'completed' || Boolean(call.transcript?.length));
  return (
    <details className="case-call">
      <summary>
        <span className="case-call-when">
          <strong>{callDay(call.startedAt, now)}</strong> <span className="meta">{callTime(call.startedAt)}</span>
        </span>
        <SeverityChip spoken={false} severity={severity} label={callStatusLabel(call.status)} />
        {call.wellbeing ? <CaseDomainDots domains={call.wellbeing.domains} /> : <span className="case-dots" aria-hidden="true" />}
        <span className="case-call-line">
          {expired && <span className="case-call-flag">{t('Media expired · ', '録音保存期間終了 · ')}</span>}
          {quoted && !expired && <span className="case-call-flag">{t('Quoted · ', '引用あり · ')}</span>}
          {call.trigger === 'staff' && <span className="case-call-flag">{t('Staff call · ', 'スタッフ依頼 · ')}</span>}
          {line}
        </span>
        <span className="case-call-length meta">{minutes(call.durationSec)}</span>
      </summary>
      <div className="case-call-body">
        {call.trigger === 'staff' && <p className="meta">{t(
          `Called at staff request${call.requestedBy ? ` by ${call.requestedBy}` : ''}.`,
          `${call.requestedBy ? `${call.requestedBy} さんの` : 'スタッフの'}依頼でかけた電話です。`,
        )}</p>}
        {call.wellbeing?.headline && tags.length > 0 && <p>{call.wellbeing.headline}</p>}
        {tags.length > 0 && (
          <ul className="tag-list" aria-label={t('What came up, with the turn each came from', '話に出たこと（それぞれの発言箇所つき）')}>
            {tags.map((tag) => (
              <li key={tag.id} className={`tag ${tag.polarity} ${tag.basis}`} title={tag.quote && !expired ? `${staffTagLine(tag)}${t(': “', '：「')}${tag.quote}${t('”', '」')}` : staffTagLine(tag)}>
                {tag.label}
                {tag.basis === 'inferred' && <span className="sr-only">{t(' (inferred)', '（推定）')}</span>}
              </li>
            ))}
          </ul>
        )}
        {call.summary && (
          <dl className="case-call-notes">
            <div><dt>{t('Health', '体調')}</dt><dd>{call.summary.health}</dd></div>
            <div><dt>{t('Meals', '食事')}</dt><dd>{call.summary.meals}</dd></div>
            {call.summary.topics.length > 0 && <div><dt>{t('Topics', '話題')}</dt><dd>{topicList(call.summary.topics)}</dd></div>}
          </dl>
        )}
        {!call.summary && !tags.length && <p className="meta">{call.status === 'completed'
          ? t('No notes for this call.', 'この通話の記録はありません。')
          : t(`${callStatusLabel(call.status)}: nothing was said.`, `${callStatusLabel(call.status)}：会話はありませんでした。`)}</p>}
        {expired && <p className="meta">{expiredMediaLabel()}</p>}
        {!expired && hasTranscript && <CallTranscript call={call} resident={resident} />}
        {!expired && call.recordingAvailable && <RecordingPlayer residentId={resident.id} callId={call.id} />}
      </div>
    </details>
  );
}

/** One line per call, newest first: when, whether it got through, the six areas and what came up. */
export function CaseCalls({ calls, now, quotedCallIds, resident }: { calls: Call[]; now: Date; quotedCallIds: ReadonlySet<string>; resident: Resident }) {
  const headingId = useId();
  const [all, setAll] = useState(false);
  const sorted = [...calls].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const shown = all ? sorted : sorted.slice(0, SHOWN);
  const talked = calls.filter((c) => c.status === 'completed').length;

  return (
    <section className="card stack case-calls" aria-labelledby={headingId}>
      <div className="cluster case-card-head">
        <h2 id={headingId}>{t('Calls', '電話')}</h2>
        <span className="meta">
          {t(`Talked in ${talked} of ${calls.length}`, `${calls.length} 回中 ${talked} 回話せた`)}
        </span>
      </div>
      {calls.length === 0 ? (
        <p className="meta">{t('No calls yet.', 'まだ電話はありません。')}</p>
      ) : (
        <>
          <p className="case-dots-key meta" aria-hidden="true">
            {t(
              `Squares, left to right: ${LIFE_DOMAINS.map((d) => d.label).join(', ')}. ${STATES.concern.symbol} worth a call, ${STATES.mixed.symbol} some concern, ${STATES.good.symbol} good, hollow not talked about.`,
              `四角は左から ${LIFE_DOMAINS.map((d) => d.label).join('、')}。${STATES.concern.symbol} 連絡したほうがよい、${STATES.mixed.symbol} やや気がかり、${STATES.good.symbol} 良好、白抜きは話題に出なかった項目です。`,
            )}
          </p>
          <ol className="case-call-list">
            {shown.map((c) => (
              <li key={c.id}>
                <CallRow call={c} now={now} quoted={quotedCallIds.has(c.id)} resident={resident} />
              </li>
            ))}
          </ol>
          {sorted.length > SHOWN && (
            <p>
              <button type="button" className="subtle" aria-expanded={all} onClick={() => setAll(!all)}>
                {all ? t(`Show the latest ${SHOWN} only`, `最新の ${SHOWN} 件だけ表示`) : t(`Show all ${sorted.length} calls`, `全 ${sorted.length} 件の電話を表示`)}
              </button>
            </p>
          )}
        </>
      )}
    </section>
  );
}
