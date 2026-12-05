import { channelList, deliveryLabel, eventLabel, formatWhen } from '../format';
import { t } from '../i18n';
import { PhoneLink } from './PhoneLink';
import type { Severity } from '../signals';
import type { CaseDetail } from '../types';
import { SeverityChip } from './Signals';

type Notification = CaseDetail['case']['notifications'][number];

const DELIVERED = new Set(['delivered', 'answered']);
const NOT_DELIVERED = new Set(['undelivered', 'failed', 'no_answer', 'busy', 'canceled']);

/** Delivered is good; anything the provider says did not arrive needs a look today; otherwise unknown. */
function deliverySeverity(n: Notification): Severity {
  const s = n.delivery?.status;
  if (s && NOT_DELIVERED.has(s)) return 'today';
  if (s && DELIVERED.has(s)) return 'good';
  return 'none';
}

const RECIPIENT: Record<string, [string, string]> = { staff: ['Staff', 'スタッフ'], family: ['Family', 'ご家族'] };

export function CaseNotifications({ notifications }: { notifications: Notification[] }) {
  return (
    <section className="card stack case-notifications" aria-labelledby="notifications-heading">
      <h2 id="notifications-heading">{t('Who was told', '通知した相手')}</h2>
      {notifications.length === 0 ? (
        <p className="meta">{t('No notifications were sent for this case.', 'このケースでは通知を送っていません。')}</p>
      ) : (
        <ul className="case-told">
          {notifications.map((n, i) => {
            const recipient = RECIPIENT[n.recipient] ? t(...RECIPIENT[n.recipient]!) : n.recipient;
            return (
              <li key={i}>
                <SeverityChip spoken={false} severity={deliverySeverity(n)} label={deliveryLabel(n.delivery)} />
                <span>
                  {t(
                    <><strong>{recipient}</strong> by {channelList([n.channel])}</>,
                    <><strong>{recipient}</strong>（{channelList([n.channel])}）</>,
                  )}
                  <span className="meta"> · {formatWhen(n.sentAt)} · {n.address}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function CaseAbout({ detail }: { detail: CaseDetail }) {
  const r = detail.resident;
  const v = r.vulnerability;
  return (
    <section className="card stack case-about" aria-labelledby="about-heading">
      <h2 id="about-heading">{t('About this person', 'この方について')}</h2>
      <dl className="case-facts-list">
        <div><dt>{t('Household', '世帯')}</dt><dd>{v.livesAlone ? t('Lives alone', '一人暮らし') : t('Lives with others', '同居者あり')}{r.householdNotes ? ` · ${r.householdNotes}` : ''}</dd></div>
        <div><dt>{t('Support', '支援者')}</dt><dd>{v.hasCloseSupporter ? t('Has a close supporter', '身近な支援者あり') : t('No close supporter recorded', '身近な支援者の記録なし')}</dd></div>
        <div><dt>{t('Care needs', '介護の必要性')}</dt><dd>{v.needsCare ? t('Needs care', '介護が必要') : t('No care needs recorded', '介護の必要性の記録なし')}</dd></div>
        <div><dt>{t('Recorded conditions', '記録された持病')}</dt><dd>{v.chronicConditions.join(t(', ', '、')) || t('None recorded', '記録なし')}</dd></div>
        <div>
          <dt>{t('Assigned staff', '担当スタッフ')}</dt>
          <dd>
            {r.staff ? (
              <>
                {r.staff.name} · <PhoneLink phone={r.staff.phone} />
                {r.staff.email && <> · <a href={`mailto:${r.staff.email}`}>{r.staff.email}</a></>}
              </>
            ) : (
              t('Not available', '情報なし')
            )}
          </dd>
        </div>
        <div><dt>{t('Why Hachi ranked it here', 'Hachi がこの順位にした理由')}</dt><dd>{detail.case.reason}</dd></div>
      </dl>
    </section>
  );
}

/** `options` names statuses and urgencies, so a change reads "Not started → In progress". */
export function CaseHistory({ events, options = [] }: { events: CaseDetail['events']; options?: { value: string; label: string }[] }) {
  if (events.length === 0) return null;
  const name = (v: string | number | null) => (typeof v === 'string' ? (options.find((o) => o.value === v)?.label ?? v) : String(v));
  return (
    <section className="card stack case-history" aria-labelledby="history-heading">
      <h2 id="history-heading">{t('History', '履歴')}</h2>
      <ol className="case-events">
        {events.map((event, i) => (
          <li key={i}>
            <span className="meta">{formatWhen(event.at)}</span>
            <span>
              <strong>{eventLabel(event.type)}</strong>
              {event.from !== undefined && event.to !== undefined ? ` · ${name(event.from)} → ${name(event.to)}` : ''}
              {event.reason ? ` · ${event.reason}` : ''}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
