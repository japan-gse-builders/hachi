import { minutes } from './format';
import { t } from './i18n';

/** One call's progress as the API reports it (issue #13). */
export interface CallProgress {
  id: string;
  status: 'requested' | 'scheduled' | 'in_progress' | 'completed' | 'no_answer' | 'failed';
  trigger: 'staff' | null;
  requestedBy: string | null;
  startedAt: string;
  endedAt: string | null;
  durationSec: number | null;
  endedBy: string | null;
  failureCode: string | null;
}

/** While a call is in one of these, the button keeps following it. */
export function isUnderWay(status: CallProgress['status']): boolean {
  return status === 'requested' || status === 'scheduled' || status === 'in_progress';
}

const NOT_PLACED: Record<string, [string, string]> = {
  budget_exhausted: ["This month's AI budget is used up, so the call was not made.", '今月の AI 予算を使い切ったため、電話をかけませんでした。'],
  gateway_unavailable: ["Hachi's conversations are not working at the moment, so the call was not made.", '現在 Hachi の会話機能が停止しているため、電話をかけませんでした。'],
  line_busy: ['Another call to them was already under way, so this one was not made.', 'この方への別の電話がすでに進行中だったため、今回の電話はかけませんでした。'],
  paused: ['Calls were paused for them before Hachi could call, so the call was not made.', 'Hachi が電話する前にこの方への電話が一時停止されたため、電話をかけませんでした。'],
  consent_required: ['They have not agreed to calls from Hachi, so the call was not made.', 'この方は Hachi からの電話に同意していないため、電話をかけませんでした。'],
  organization_unverified: ['Hachi has not verified your organization yet, so the call was not made.', 'Hachi による事業所の確認がまだ済んでいないため、電話をかけませんでした。'],
  synthetic: ['This is a demo patient, so Hachi does not call them.', 'デモ用の利用者のため、Hachi は電話をかけません。'],
  destination_not_allowed: ['Their number is not one of this demo organization’s test phones, so the call was not made.', 'この番号はデモ事業所のテスト用電話として登録されていないため、電話をかけませんでした。'],
  not_placed: ['The call did not start within a few minutes. You can ask again.', '数分以内に電話が始まりませんでした。もう一度依頼できます。'],
};

/** What the button says about the call, in a sentence staff can act on. */
export function callProgressLine(p: CallProgress, name: string): string {
  switch (p.status) {
    case 'requested':
      return t(`Hachi will call ${name} in a moment.`, `まもなく Hachi が ${name} さんに電話します。`);
    case 'scheduled':
      return t(`Ringing ${name}…`, `${name} さんを呼び出し中…`);
    case 'in_progress':
      // The conversation has ended as an emergency and the resident is on hold for the bridge.
      if (p.endedBy === 'emergency') {
        return t(
          `${name} may need help now. Hachi is phoning care staff and family to join the call.`,
          `${name} さんに今すぐ助けが必要かもしれません。Hachi が介護スタッフとご家族に電話して、通話に加わってもらっています。`,
        );
      }
      return t(`Hachi is on the call with ${name}.`, `Hachi が ${name} さんと通話中です。`);
    case 'no_answer':
      return t(`${name} did not answer.`, `${name} さんは電話に出ませんでした。`);
    case 'failed': {
      const reason = p.failureCode ? NOT_PLACED[p.failureCode] : undefined;
      return reason ? t(...reason) : t('The call could not be made.', '電話をかけられませんでした。');
    }
    case 'completed':
      // Nothing records whether anyone pressed 1, so this must not say that someone joined.
      if (p.endedBy === 'emergency') {
        return t(
          'Hachi treated this call as an emergency and phoned care staff and family. Open the case to see who was alerted.',
          'Hachi はこの電話を緊急として扱い、介護スタッフとご家族に電話しました。誰に知らせたかはケースを開いて確認してください。',
        );
      }
      if (p.endedBy === 'gateway_error') return t('The call dropped because of a technical problem on our side.', 'こちら側の技術的な問題で通話が切れました。');
      if (p.endedBy === 'silent_after_greeting' || p.endedBy === 'stopped_responding') return t(`The call connected, but ${name} did not speak with Hachi.`, `電話はつながりましたが、${name} さんは Hachi と話しませんでした。`);
      return t(
        `Call ended${p.durationSec !== null ? ` after ${minutes(p.durationSec)}` : ''}. Its notes appear once it has been analyzed.`,
        `通話が終了しました${p.durationSec !== null ? `（${minutes(p.durationSec)}）` : ''}。解析が終わると記録が表示されます。`,
      );
  }
}
