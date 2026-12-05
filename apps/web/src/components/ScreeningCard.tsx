import { useId } from 'react';
import { instrumentLine, itemList } from '../format';
import { t } from '../i18n';
import type { Severity } from '../signals';
import type { Screening } from '../types';
import { SeverityChip } from './Signals';

const verdict = (meets: boolean | null) =>
  meets === null ? t('Needs more answers', '回答が不足') : meets ? t('Criteria met', '基準に該当') : t('Below criteria', '基準未満');
const severity = (meets: boolean | null): Severity => (meets === null ? 'none' : meets ? 'today' : 'good');

/**
 * What the set questions add up to. The point of this card is what it refuses to claim: Hachi asks
 * English questions about the same behavior as the numbered items of Japan's Kihon Checklist, so
 * every domain is shown with how many of its items have an answer at all, and anything the answers
 * cannot settle is shown as unsettled rather than as a result.
 *
 * The same answers then appear a second time as each instrument's own result. Staff here work to
 * the Kihon domains, but the resident speaks English and may have a doctor who reads PHQ-2 and
 * STEADI instead, and neither frame can be derived from the other.
 *
 * Closed, it says only how far the answers have got and which areas meet their criteria.
 */
export function ScreeningCard({ screening }: { screening: Screening }) {
  const headingId = useId();
  const { overall } = screening;
  const met = screening.domains.filter((d) => d.criterion !== 0 && d.meets === true);
  const share = overall.of ? Math.round((overall.answered / overall.of) * 100) : 0;
  const tone = (meets: boolean | null) => `badge ${meets === null ? 'action' : meets ? 'urgent' : 'watch'}`;

  return (
    <section className="card stack case-screening" aria-labelledby={headingId}>
      <div className="cluster case-card-head">
        <h2 id={headingId}>{t('Screening questions', 'スクリーニング質問')}</h2>
        <SeverityChip spoken={false}
          severity={severity(overall.meets)}
          label={overall.meets === null ? t('Not enough answers yet', 'まだ回答が足りません') : verdict(overall.meets)}
          detail={t('Items 1 to 20 together.', '項目 1〜20 の合計です。')}
        />
      </div>
      <div className="case-meter">
        <span className="case-meter-bar" aria-hidden="true">
          <span style={{ inlineSize: `${share}%` }} />
        </span>
        {t(
          <span>
            <strong>
              {overall.answered} of {overall.of}
            </strong>{' '}
            answered{overall.flagged ? ` · ${overall.flagged} flagged` : ''}
          </span>,
          <span>
            <strong>
              {overall.of} 項目中 {overall.answered} 項目
            </strong>
            に回答{overall.flagged ? ` · 該当 ${overall.flagged} 項目` : ''}
          </span>,
        )}
      </div>
      {met.length > 0 && (
        <ul className="cluster case-chips" aria-label={t('Areas that meet their criteria', '基準に該当する領域')}>
          {met.map((d) => (
            <li key={d.domain}>
              <SeverityChip
                spoken={false}
                severity="today"
                label={t(`${d.label}: criteria met`, `${d.label}：基準に該当`)}
                detail={t(`${d.flagged} flagged of ${d.answered} answered.`, `回答した ${d.answered} 項目のうち ${d.flagged} 項目が該当しました。`)}
              />
            </li>
          ))}
        </ul>
      )}

      <details className="disclosure">
        <summary>
          {t('Each area and the instruments', '領域ごとの結果と各尺度')}
          <span className="disclosure-peek peek-when-closed">{screening.loneliness.summary}</span>
        </summary>
        <div className="stack disclosure-body">
          <p className="meta">
            {t(
              'Hachi asks English questions about the same behavior as the numbered items of the Kihon Checklist, two per call. This is not a Kihon Checklist score and not an assessment.',
              'Hachi は、基本チェックリストの番号付きの項目と同じ行動について、1 回の通話で 2 問ずつ英語で質問します。これは基本チェックリストの得点ではなく、評価（アセスメント）でもありません。',
            )}
          </p>

          <div className="table-scroll" role="region" aria-label={t('Screening question results', 'スクリーニング質問の結果')} tabIndex={0}>
            <table className="screening">
              <thead>
                <tr>
                  <th scope="col">{t('Domain', '領域')}</th>
                  <th scope="col">{t('Answered', '回答')}</th>
                  <th scope="col">{t('Flagged', '該当')}</th>
                  <th scope="col">{t('Status', '判定')}</th>
                </tr>
              </thead>
              <tbody>
                {screening.domains.map((d) => (
                  <tr key={d.domain}>
                    <th scope="row">
                      {d.label}
                      {d.missing.length > 0 && (
                        <span className="meta">
                          {' '}
                          · {t(`${itemList(d.missing)} cannot be asked by phone`, `${itemList(d.missing)} は電話では聞けません`)}
                        </span>
                      )}
                    </th>
                    <td>{t(`${d.answered} of ${d.of}`, `${d.of} 項目中 ${d.answered}`)}</td>
                    <td>{d.flagged}</td>
                    <td>
                      {/* A domain the checklist gives no rule to will never settle, so it is not called pending. */}
                      {d.criterion === 0 ? (
                        <span className="meta">{t('No criterion of its own', '独自の判定基準なし')}</span>
                      ) : (
                        <span className={tone(d.meets)}>{verdict(d.meets)}</span>
                      )}
                    </td>
                  </tr>
                ))}
                <tr>
                  <th scope="row">{t('Items 1–20 together', '項目 1〜20 の合計')}</th>
                  <td>{t(`${overall.answered} of ${overall.of}`, `${overall.of} 項目中 ${overall.answered}`)}</td>
                  <td>{overall.flagged}</td>
                  <td>
                    <span className={tone(overall.meets)}>{verdict(overall.meets)}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div>
            <h3>{t("The instruments' own results", '各尺度ごとの結果')}</h3>
            <p className="meta">
              {t(
                "The same answers read the other way round: what each published instrument makes of its own items, on its own cutoff. This is the frame the patient's own doctor is likely to recognize.",
                '同じ回答を、逆の方向から読んだものです。公表されている各尺度が、それぞれの項目とカットオフ値でどう判定するかを示します。利用者のかかりつけ医には、こちらの見方のほうがなじみがあるかもしれません。',
              )}
            </p>
            {screening.instruments.map((i) => (
              <p key={i.instrument}>
                <strong>{i.instrument}</strong> {instrumentLine(i)}
              </p>
            ))}
          </div>

          <div>
            <p className="reason">{screening.loneliness.summary}</p>
            <p className="meta">
              {screening.shareMood
                ? t('Family updates about mood and loneliness are approved.', '気分や孤独感についてご家族にお知らせすることに同意を得ています。')
                : t('Family updates about mood and loneliness are not approved.', '気分や孤独感についてご家族にお知らせすることには同意を得ていません。')}
            </p>
          </div>
        </div>
      </details>
    </section>
  );
}
