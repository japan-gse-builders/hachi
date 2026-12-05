import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { CallNowButton } from '../components/CallNowButton';
import { PhoneLink } from '../components/PhoneLink';
import { CaseCalls } from '../components/CaseCalls';
import { CaseDecision } from '../components/CaseDecision';
import { CaseAbout, CaseHistory, CaseNotifications } from '../components/CaseRecords';
import { FollowUpSection } from '../components/FollowUpCard';
import { ResidentAvatar } from '../components/ResidentAvatar';
import { expiredMediaLabel, isMediaExpired, RecordingPlayer } from '../components/RecordingPlayer';
import { SpeechCompareCard } from '../components/SpeechCompareCard';
import { ScreeningCard } from '../components/ScreeningCard';
import { IndicatorBar, SeverityChip, SignalsLegend } from '../components/Signals';
import { SpeechTrendCard } from '../components/SpeechTrendCard';
import { LoadError, Loading } from '../components/States';
import { audioAt, clock, formatWhen } from '../format';
import { queueLink } from '../queue';
import { buildIndicators, caseSignals, uncheckedFor, urgencySeverity } from '../signals';
import { getLang, t } from '../i18n';
import { useDocumentTitle } from '../title';
import type { CaseDetail, Evidence, IncompleteAnalyses } from '../types';
import '../styles/case.css';

function EvidenceAudio({ evidence, residentId }: { evidence: Evidence; residentId: string }) {
  if (evidence.recordingAvailable) return <RecordingPlayer residentId={residentId} callId={evidence.callId} startMs={evidence.startMs} />;
  if (!evidence.audioUrl) return null;
  return (
    <audio controls preload="none" aria-label={t('Call recording', '通話の録音')} src={audioAt(evidence.audioUrl, evidence.startMs)}>
      <track kind="captions" />
    </audio>
  );
}

function CaseEvidence({ evidence, noResponse, observation, expired, residentId }: {
  evidence: Evidence | undefined;
  noResponse: CaseDetail['detections'][number]['noResponse'];
  observation: string | undefined;
  expired: boolean;
  residentId: string;
}) {
  if (evidence?.quote.trim()) {
    return (
      <blockquote className="quote case-evidence">
        <p className="meta">{t('From the call', '通話より')}</p>
        <p className="line-clamp">{t('“', '「')}{evidence.quote}{t('”', '」')}</p>
      </blockquote>
    );
  }
  if (evidence?.recordingAvailable || evidence?.audioUrl) {
    return <div className="quote case-evidence"><p className="meta">{t('From the call', '通話より')}</p><EvidenceAudio evidence={evidence} residentId={residentId} /></div>;
  }
  if (expired) return <p className="meta">{expiredMediaLabel()}</p>;
  if (noResponse) {
    return (
      <div className="quote case-evidence">
        <p className="meta">{t('Observed on the call', '通話での様子')}</p>
        <p>{noResponse === 'stopped_responding'
          ? t('Replies stopped partway through the call.', '通話の途中で返事が途切れました。')
          : t('Hachi heard no reply to its greeting or follow-up prompts.', 'Hachi のあいさつや呼びかけに返事がありませんでした。')}</p>
      </div>
    );
  }
  if (observation) {
    return <div className="quote case-evidence"><p className="meta">{t('Observed pattern', '見られた傾向')}</p><p>{observation}</p></div>;
  }
  return <p className="meta">{t('No call excerpt is available.', '通話の抜粋はありません。')}</p>;
}

function EvidenceRecords({ detail, now }: { detail: CaseDetail; now: Date }) {
  const callById = new Map(detail.calls.map((call) => [call.id, call]));
  const records = detail.detections.flatMap((d) => d.evidence);
  const expired = records.some((e) => isMediaExpired(e.media, now));
  const evidence = records.filter((e) => !isMediaExpired(e.media, now) && (e.quote.trim() || e.recordingAvailable || e.audioUrl));
  if (!expired && !evidence.length) return null;
  return (
    <section className="stack" aria-labelledby="case-evidence-records">
      <h2 id="case-evidence-records">{t('Evidence from calls', '通話からの根拠')}</h2>
      {expired && <p className="meta">{expiredMediaLabel()}</p>}
      {evidence.map((e, i) => {
        const call = callById.get(e.callId);
        return (
          <blockquote key={i} className="quote stack stack-s">
            {e.quote.trim() && <p>{t('“', '「')}{e.quote}{t('”', '」')}</p>}
            <p className="meta">
              {[call && formatWhen(call.startedAt) + ' JST', e.startMs !== undefined && t(`${clock(e.startMs)} into the call`, `通話開始から ${clock(e.startMs)}`)].filter(Boolean).join(' · ') || t('From the call', '通話より')}
            </p>
            <EvidenceAudio evidence={e} residentId={detail.resident.id} />
          </blockquote>
        );
      })}
    </section>
  );
}

function CaseMetrics({ detail, now }: { detail: CaseDetail; now: Date }) {
  const { token } = useAuth();
  const [incomplete, setIncomplete] = useState<IncompleteAnalyses>();
  useEffect(() => {
    const abort = new AbortController();
    void token()
      .then((tok) => api<IncompleteAnalyses>(`/api/incomplete-analyses?locale=${getLang()}`, tok, { signal: abort.signal }))
      .then(setIncomplete, () => undefined);
    return () => abort.abort();
  }, [token]);

  const unchecked = uncheckedFor(incomplete, detail.resident.id);
  const signals = { ...caseSignals(detail, now), ...(unchecked !== undefined ? { unchecked } : {}) };
  return (
    <div className="disclosure-body stack">
      <div className="hide-below-xs"><IndicatorBar signals={signals} now={now} /></div>
      <div className="hide-from-xs"><IndicatorBar signals={signals} now={now} compact /></div>
      <details className="disclosure">
        <summary>{t('What the colors and icons mean', '色とアイコンの意味')}</summary>
        <div className="disclosure-body"><SignalsLegend levels={buildIndicators(signals, now).map((i) => i.severity)} /></div>
      </details>
      {detail.speechTrend.length > 0 && <SpeechTrendCard trend={detail.speechTrend} baseline={detail.speechBaseline} name={detail.resident.preferredName || detail.resident.name} />}
      {detail.screening && <ScreeningCard screening={detail.screening} />}
    </div>
  );
}

export function CasePage() {
  const { id = '' } = useParams();
  return <CaseView key={id} id={id} />;
}

function CaseView({ id }: { id: string }) {
  const location = useLocation();
  const { token } = useAuth();
  const [detail, setDetail] = useState<CaseDetail | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState('');
  const [claimed, setClaimed] = useState(false);
  const [metricsSeen, setMetricsSeen] = useState(false);
  const [mediaTick, setMediaTick] = useState(0);
  const decision = useRef<HTMLDetailsElement>(null);
  useDocumentTitle(detail ? `${detail.resident.name} · ${t('Case', 'ケース')}` : t('Case', 'ケース'));

  const path = `/api/cases/${encodeURIComponent(id)}`;
  const load = useCallback(async (signal?: AbortSignal) => {
    const data = await api<CaseDetail>(`${path}?locale=${getLang()}`, await token(), signal ? { signal } : {});
    setDetail(data);
  }, [path, token]);

  useEffect(() => {
    const abort = new AbortController();
    const refresh = () => {
      void load(abort.signal).catch((err: unknown) => {
        if (!abort.signal.aborted) setError(err instanceof Error ? err.message : t('Could not load this case', 'このケースを読み込めませんでした'));
      });
    };
    const onVisible = () => { if (!document.hidden) refresh(); };
    refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      abort.abort();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load, attempt]);

  useEffect(() => {
    if (!detail) return;
    const records = [...detail.calls, ...detail.detections.flatMap((d) => d.evidence)];
    const now = Date.now();
    const next = Math.min(...records.flatMap(({ media }) => {
      const at = media?.expiresAt ? Date.parse(media.expiresAt) : 0;
      return media?.expired || !Number.isFinite(at) || at <= now ? [] : [at];
    }));
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => setMediaTick((tick) => tick + 1), Math.min(next - now, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [detail, mediaTick]);

  const save = async (body: Record<string, unknown>) => {
    await api(path, await token(), { method: 'PATCH', body: JSON.stringify(body) });
    setClaimed(false);
    setClaimError('');
    await load();
  };

  const takeCase = async () => {
    setClaiming(true);
    setClaimError('');
    try {
      const saved = await api<Pick<CaseDetail['case'], 'status' | 'statusLabel' | 'assignment'>>(`${path}/claim?locale=${getLang()}`, await token(), { method: 'POST' });
      setDetail((current) => current && { ...current, case: { ...current.case, ...saved } });
      setClaimed(true);
      void load().catch(() => undefined);
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : t('Could not take this case', 'このケースを担当できませんでした'));
      if (err instanceof ApiError && err.status === 409) await load().catch(() => undefined);
    } finally {
      setClaiming(false);
    }
  };

  const back = <p className="back-link"><Link to={queueLink(location.state)}><span aria-hidden="true">←</span> {t('Back to the queue', '対応一覧に戻る')}</Link></p>;
  if (!detail) {
    return (
      <div className="stack page case-page">
        {back}
        {error ? <LoadError message={error} onRetry={() => { setError(''); setAttempt((n) => n + 1); }} /> : <Loading layout="detail" label={t('Loading this case…', 'ケースを読み込み中…')} />}
      </div>
    );
  }

  const { case: c, resident, otherOpenCases } = detail;
  const now = new Date();
  const severity = urgencySeverity(c.urgency);
  const latest = [...detail.detections].sort((a, b) => b.detectedAt.localeCompare(a.detectedAt))[0];
  const evidence = latest?.evidence.find((e) => !isMediaExpired(e.media, now) && (e.quote.trim() || e.recordingAvailable || e.audioUrl));
  const expired = !evidence && Boolean(latest?.evidence.some((e) => isMediaExpired(e.media, now)));
  const reason = evidence || latest?.noResponse || expired ? latest?.summary || c.ruleName : c.ruleName;
  const quoted = new Set(detail.detections.flatMap((d) => d.evidence.map((e) => e.callId)));
  const canClaim = c.status !== 'closed' && !c.assignment;
  const openDecision = () => {
    if (!decision.current) return;
    decision.current.open = true;
    decision.current.querySelector('summary')?.focus();
  };

  return (
    <div className="stack page case-page">
      {back}
      <header className={`card case-head sev-${severity}`}>
        <div className="case-head-top">
          <div className="resident-heading">
            <ResidentAvatar id={resident.id} name={resident.name} portrait={resident.portrait} />
            <h1>{resident.name}</h1>
          </div>
          <SeverityChip spoken={false} severity={severity} label={c.urgencyLabel} detail={c.urgencyMeaning} />
        </div>
        <div className="case-review">
          <div className="stack stack-s">
            <h2 className="case-kicker">{t('Why Hachi flagged this', 'Hachi が知らせた理由')}</h2>
            <p className="case-headline">{reason}</p>
            <CaseEvidence evidence={evidence} noResponse={latest?.noResponse} expired={expired}
              residentId={resident.id} observation={latest?.summary === reason ? undefined : latest?.summary} />
          </div>
          <div className="case-next">
            {c.status !== 'open' && (
              <p className="case-owner">
                <strong>{c.statusLabel}</strong>
                {c.assignment && <> · {c.assignment.name}<br /><time className="meta" dateTime={c.assignment.claimedAt}>{t('Taken', '担当開始')} {formatWhen(c.assignment.claimedAt)} JST</time></>}
              </p>
            )}
            <div className="row">
              <button type="button" disabled={claiming} onClick={canClaim ? () => void takeCase() : openDecision}>
                {claiming ? t('Taking case…', '担当にしています…') : canClaim ? t('Take this case', 'このケースを担当する') : t('Update case', 'ケースを更新')}
              </button>
              {resident.phone && <PhoneLink className="case-call-patient" phone={resident.phone}>{t('Call patient', '利用者に電話')}</PhoneLink>}
            </div>
            <p className="sr-only" role="status">{claimed ? t('You have taken this case. It is in progress.', 'このケースの担当になりました。対応中です。') : ''}</p>
            {claimError && <p className="error" role="alert">{claimError}</p>}
          </div>
        </div>
      </header>

      <div className="card case-sections">
        {detail.speechComparison && (
          <details className="disclosure case-section" open>
            <summary>Earlier calls and recent calls</summary>
            <div className="disclosure-body">
              <SpeechCompareCard residentId={resident.id} comparison={detail.speechComparison} name={resident.preferredName || resident.name} />
            </div>
          </details>
        )}
        <details className="disclosure case-section" ref={decision}>
          <summary>{t('Status, urgency and rank', '状態・緊急度・順位')}</summary>
          <div className="disclosure-body">
            <CaseDecision detail={detail} onSave={save} />
          </div>
        </details>
        <FollowUpSection detail={detail} onChanged={() => load()} />
        <details className="disclosure case-section">
          <summary>{t('Call history and transcripts', '通話履歴と文字起こし')}</summary>
          <div className="disclosure-body stack">
            <EvidenceRecords detail={detail} now={now} />
            <CaseCalls calls={detail.calls} now={now} quotedCallIds={quoted} resident={resident} />
          </div>
        </details>
        <details className="disclosure case-section" onToggle={(event) => { if (event.currentTarget.open) setMetricsSeen(true); }}>
          <summary>{t('Indicators and trends', '指標と推移')}</summary>
          {metricsSeen && <CaseMetrics detail={detail} now={now} />}
        </details>
        <details className="disclosure case-section">
          <summary>{t('Notification history', '通知履歴')}</summary>
          <div className="disclosure-body"><CaseNotifications notifications={c.notifications} /></div>
        </details>
        <details className="disclosure case-section">
          <summary>{t('Patient details and contact', '利用者の情報と連絡先')}</summary>
          <div className="disclosure-body stack">
            {(resident.callable ?? !resident.synthetic) && <CallNowButton residentId={resident.id} name={resident.preferredName || resident.name} phone={resident.phone} />}
            <CaseAbout detail={detail} />
          </div>
        </details>
        {!!otherOpenCases?.length && (
          <details className="disclosure case-section">
            <summary>{t('Other open cases', 'ほかの未完了ケース')} <span className="disclosure-peek">{otherOpenCases.length}</span></summary>
            <div className="disclosure-body">
              <ul className="case-others-list">
                {otherOpenCases.map((o) => (
                  <li key={o.id}>
                    <SeverityChip spoken={false} severity={urgencySeverity(o.urgency)} label={o.urgencyLabel} detail={o.urgencyMeaning} />
                    <Link to={`/staff/cases/${o.id}`} state={location.state}>{o.summary || o.ruleName}</Link>
                    <span className="meta">{o.statusLabel}</span>
                  </li>
                ))}
              </ul>
            </div>
          </details>
        )}
        {detail.events.length > 0 && (
          <details className="disclosure case-section">
            <summary>{t('Case activity', 'ケースの経過')}</summary>
            <div className="disclosure-body"><CaseHistory events={detail.events} options={[...detail.statusOptions, ...detail.urgencyOptions]} /></div>
          </details>
        )}
      </div>
    </div>
  );
}
