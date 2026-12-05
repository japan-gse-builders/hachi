import { channelList, familyDeliveryList, formatWhen, minutes, topicList } from '../format';
import { familyDate, familyDays, familyStatus, familyTime, familyToday, lastTalkedLevel, missedDays, nextCallLabel, todayCallNote } from '../glance';
import { t } from '../i18n';
import type { Severity } from '../signals';
import type { FamilyDashboard } from '../types';
import { LatestCall, TagList, TagTrends } from './FamilyGlance';
import { FamilyTwoWeeks } from './FamilyTwoWeeks';
import { PhoneLink } from './PhoneLink';
import { ResidentAvatar } from './ResidentAvatar';
import { SeverityChip, SeverityMark } from './Signals';

const TODAY: Record<NonNullable<FamilyDashboard['today']>['status'], { label: [string, string]; severity: Severity }> = {
  talked: { label: ['Talked with Hachi', 'Hachi とお話ししました'], severity: 'good' },
  before_call: { label: ['Scheduled for later today', '今日このあと予定しています'], severity: 'none' },
  waiting: { label: ['No call recorded yet', 'まだ電話の記録はありません'], severity: 'none' },
  calling: { label: ['Call in progress', 'ただいま通話中です'], severity: 'none' },
  missed: { label: ['Hachi called but could not get through', 'Hachi がお電話しましたが、つながりませんでした'], severity: 'soon' },
  interrupted: { label: ['Hachi could not complete the call', 'Hachi は電話を最後まで終えられませんでした'], severity: 'system' },
  no_reply: { label: ['The call connected and Hachi heard no reply', '電話はつながりましたが、お返事が聞こえませんでした'], severity: 'soon' },
  paused: { label: ['No call scheduled today', '今日は電話の予定はありません'], severity: 'none' },
};

function TodayCard({ data, now }: { data: FamilyDashboard; now: Date }) {
  const { resident, staff, timeZone } = data;
  const today = familyToday(data, now);
  const level = TODAY[today.status];
  const date = familyDate(now, timeZone);
  const hasAlert = data.alerts.some((alert) => alert.caseStatus !== 'closed' && familyDate(new Date(alert.sentAt), timeZone) === date);
  const time = today.status === 'talked' || today.status === 'missed' || today.status === 'no_reply' ? today.at : null;

  return (
    <header className="card family-today">
      <div className="resident-heading family-heading">
        <ResidentAvatar id={resident.id} name={resident.name} portrait={resident.portrait} />
        <h1 className="family-name">
          {t(
            <><span className="family-name-lead">Daily calls with</span> <span>{resident.name}</span></>,
            <><span>{resident.name} さん</span> <span className="family-name-lead">の毎日の電話</span></>,
          )}
        </h1>
      </div>
      <div className="family-today-grid">
        <section className={`family-today-result sev-${level.severity}`} aria-labelledby="family-today-heading">
          <h2 id="family-today-heading">{t("Today's call", '今日の電話')}</h2>
          <p className="family-today-label"><SeverityMark severity={level.severity} />{t(...level.label)}</p>
          {time && <p className="meta"><time dateTime={time}>{familyTime(new Date(time), timeZone)}</time></p>}
          {today.status === 'waiting' && <p className="meta">{t("Today's scheduled time has passed.", '今日の予定時刻は過ぎています。')}</p>}
          {hasAlert && <p className="meta">{t('Hachi sent a family alert today.', '今日、Hachi からご家族へ通知をお送りしました。')}</p>}
        </section>
        <section className="family-next" aria-labelledby="family-next-heading">
          <h2 id="family-next-heading">{t('Next scheduled call', '次の電話の予定')}</h2>
          <p>{data.nextCallAt ? <time dateTime={data.nextCallAt}>{nextCallLabel(data.nextCallAt, now, timeZone)}</time> : nextCallLabel(null, now, timeZone)}</p>
        </section>
        <section className="family-contact" aria-labelledby="family-care-heading">
          <h2 id="family-care-heading">{t('Care team', 'ケアチーム')}</h2>
          {staff.name && <p className="meta">{staff.name}</p>}
          {(staff.phone || staff.email) ? (
            <div className="row">
              {staff.phone && <PhoneLink className="button" phone={staff.phone}>{t('Call the care team', 'ケアチームに電話する')}</PhoneLink>}
              {staff.email && <a className={`button${staff.phone ? ' ghost' : ''}`} href={`mailto:${staff.email}`}>{t('Email', 'メールする')}</a>}
            </div>
          ) : <p>{t('Contact details are unavailable.', 'ケアチームの連絡先を表示できません。')}</p>}
        </section>
      </div>
    </header>
  );
}

function callOutcome(c: FamilyDashboard['calls'][number]): string {
  if (c.noReply) return t('Connected. Hachi heard no reply.', 'つながりましたが、お返事が聞こえませんでした。');
  if (!c.connected) return t("Didn't get through", 'つながりませんでした');
  if (c.durationSec === null) return t('Connected', 'つながりました');
  return t(`Connected for ${minutes(c.durationSec)}`, `${minutes(c.durationSec)} お話ししました`);
}

export function FamilyDashboardView({ data, now }: { data: FamilyDashboard; now: Date }) {
  const { glance, timeZone } = data;
  const shareMood = glance?.shareMood === true;
  const callsActive = data.nextCallAt !== null;
  const days = glance ? familyDays(glance.days, data.calls, now, callsActive, timeZone) : [];
  const latest = glance?.latest ?? null;
  const latestCall = latest && data.calls.find((c) => c.startedAt === latest.startedAt);
  const latestNotesPending = latestCall?.notesPending === true;
  const status = glance && !latestCall?.noReply
    ? familyStatus({ name: data.resident.name, latest, days, shareMood, callsActive, anyCalls: data.calls.length > 0, latestNotesPending, now })
    : null;
  const reach = latest && !latestCall?.noReply ? lastTalkedLevel(latest.startedAt, missedDays(days), now, timeZone) : null;
  const todayNote = todayCallNote(data.nextCallAt, now, timeZone);

  return (
    <>
      <TodayCard data={data} now={now} />
      <details className="card disclosure family-disclosure">
        <summary>{t('Call history', '電話の記録')} <span className="disclosure-peek">{t('Last 14 days', '直近 14 日間')}</span></summary>
        <div className="disclosure-body stack">
          {status && (
            <section className="family-recap stack stack-s">
              <h2>{status.title}</h2>
              {status.body && <p>{status.body}</p>}
              {reach && <p className="meta">{reach.word}</p>}
            </section>
          )}
          <div className="family-layout">
            <div className="family-col">
              {glance && <LatestCall latest={latest} now={now} shareMood={shareMood} notesPending={latestNotesPending} timeZone={timeZone} />}
              <section className="card stack" aria-labelledby="notes-heading">
                <h2 id="notes-heading">{t('Notes from each call', '毎回の電話のメモ')}</h2>
                {data.calls.length === 0 ? <p className="meta">{t('No calls yet.', 'まだ電話はありません。')}</p> : (
                  <div className="calls">
                    {data.calls.map((c, i) => (
                      <article key={`${c.startedAt}-${i}`}>
                        <p className="meta">
                          {formatWhen(c.startedAt, timeZone)} · {callOutcome(c)}
                        </p>
                        {c.notesPending && <p className="meta">{t("Hachi's notes on this call are still being prepared.", 'この電話についての Hachi のメモは、まだ準備中です。')}</p>}
                        <TagList tags={c.tags ?? []} label={t(`Topics from the call on ${formatWhen(c.startedAt, timeZone)}`, `${formatWhen(c.startedAt, timeZone)} の電話で出た話題`)} />
                        {c.summary && (
                          <>
                            <p><strong>{t('Health.', '体調：')}</strong> {c.summary.health}</p>
                            <p><strong>{t('Meals.', '食事：')}</strong> {c.summary.meals}</p>
                            {c.summary.topics.length > 0 && <p><strong>{t('Talked about.', '話したこと：')}</strong> {topicList(c.summary.topics)}</p>}
                          </>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </div>
            {glance && (
              <div className="family-col">
                <FamilyTwoWeeks days={days} shareMood={shareMood} name={data.resident.name} todayNote={todayNote} />
                <TagTrends trends={glance.trends} />
              </div>
            )}
          </div>
        </div>
      </details>

      {data.alerts.length > 0 && (
        <details className="card disclosure family-disclosure">
          <summary>
            {data.receivesAlerts === false ? t('Alerts sent to the family contact', 'ご家族の連絡先に送られた通知') : t('Family alerts', 'ご家族への通知')}{' '}
            <span className="disclosure-peek">{data.alerts.length}</span>
          </summary>
          <div className="disclosure-body">
            <ul className="family-alerts">
              {data.alerts.map((a, i) => {
                const by = a.deliveries ? familyDeliveryList(a.deliveries) : channelList(a.channels);
                return (
                  <li key={`${a.sentAt}-${i}`}>
                    <span>{formatWhen(a.sentAt, timeZone)} · {t(`by ${by}`, `${by}で送信`)}</span>
                    <SeverityChip spoken={false} severity={a.caseStatus === 'closed' ? 'good' : 'monitor'} label={t(`Care team: ${a.caseStatusLabel}`, `ケアチーム：${a.caseStatusLabel}`)} />
                  </li>
                );
              })}
            </ul>
          </div>
        </details>
      )}
    </>
  );
}
