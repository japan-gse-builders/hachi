// Import only the browser-safe notice, not the core package's audio and server utilities.
import { PRIVACY_NOTICE } from '../../../packages/core/src/privacy';
import { t } from './i18n';

export { PRIVACY_NOTICE, hasCallConsent, type CallConsent, type ConsentWithdrawal } from '../../../packages/core/src/privacy';
export { MAX_CALL_MEDIA_RETENTION_DAYS } from '../../../packages/core/src/retention';

export interface PrivacyNoticeText {
  version: string;
  title: string;
  introduction: string;
  sections: readonly { title: string; paragraphs: readonly string[] }[];
}

/** A translation of `PRIVACY_NOTICE`: update both together and keep the same version. */
const PRIVACY_NOTICE_JA: PrivacyNoticeText = {
  version: PRIVACY_NOTICE.version,
  title: 'プライバシーとご本人の選択',
  introduction: 'Hachi は毎日お電話でご様子をうかがい、支援が必要そうなときにケアチームが気づけるようにお手伝いします。参加するかどうかを決める前に、ケアチームが大切な点をご説明し、ご質問にお答えします。',
  sections: [
    {
      title: 'AI との会話について',
      paragraphs: [
        'お話しする相手は人ではなく、AI アシスタントの Hachi です。会話を進め、あとで内容を振り返るために、通話の音声と文字起こしを Google Gemini で処理します。',
        'Hachi は、お話の内容と、間の取り方、言いよどみ、語彙、話のまとまりといった話し方の変化を見ています。これはスタッフがどんなフォローをするか決めるための手がかりで、医学的な診断ではありません。',
      ],
    },
    {
      title: '保存する情報',
      paragraphs: [
        '通話は録音され、文字起こしされます。Hachi は、要約、ご様子の記録、話し方の測定値、次の会話に役立つ短いメモを保存します。また、お名前、電話番号、電話の時間帯、ケアの状況、登録されたスタッフとご家族の連絡先も保存します。',
      ],
    },
    {
      title: 'スタッフとご家族が見られる情報',
      paragraphs: [
        '許可されたケアスタッフは、録音、文字起こし、解析結果、ケースを見ることができます。登録されたご家族は、わかりやすい短い要約、電話の時間、通知、ケースの状況、ケアチームの連絡先を見ることができます。ご家族は、録音、文字起こし、発言そのもの、話し方の解析を見ることはできません。',
        '最初の同意には、気分や寂しさについての短いご家族向けのお知らせも含まれます。ご家族へのお知らせの同意は、電話の同意とは別に取り消すよう、ケアチームに依頼できます。',
        '緊急の可能性に Hachi が気づいた場合、その通話中に改めて確認することなく、登録されたスタッフとご家族に通知や電話をすることがあります。',
      ],
    },
    {
      title: '利用するサービスと処理の場所',
      paragraphs: [
        'Hachi は、Gemini や Firebase を含む Google Cloud と、電話と SMS のための Twilio を利用します。メールでの通知を有効にした場合は SendGrid を利用します。通話中の音声はアメリカ合衆国で処理され、通話後の Gemini による解析はグローバルなサービスを利用します。保存されるケア記録と録音は、通常は東京に保管されます。ご利用中の設定については、ケアチームがご説明します。',
      ],
    },
    {
      title: '情報の保管期間',
      paragraphs: [
        '録音と文字起こしを保管する期間は、ケア事業所が設定できます。期間が過ぎると、スタッフは見られなくなり、Hachi が自動で削除します。要約やケースの記録は、ケア事業所の方針に従います。それぞれの情報をどのくらい保管するかは、ケアチームにお尋ねください。',
        '電話をやめても、これまでの記録は削除されません。削除をご希望の場合は、別途ケアチームにご依頼ください。',
      ],
    },
    {
      title: 'ご本人の選択',
      paragraphs: [
        '参加は任意です。電話を始める前に、ケアチームがこのお知らせをご説明し、はっきりとした同意を記録します。同意が必要なのは Hachi を使い始めるときだけで、毎日の電話で改めて確認することはありません。',
        '電話はいつでも切っていただいてかまいません。今後の電話の同意の取り消し、ご家族への共有の変更、削除のご依頼は、登録を行ったケアチームにご連絡ください。',
      ],
    },
    {
      title: 'お問い合わせ',
      paragraphs: [
        'Hachi やご本人の情報、電話の停止についてのご質問は、登録を行ったケアチームにご連絡ください。連絡先はケアチームからお伝えしたものをお使いください。登録されたご家族は、Hachi のご家族向け画面でも確認できます。',
        'Hachi は緊急時の助けの代わりにはなりません。日本で救急車が必要なときは、119 番に電話してください。',
      ],
    },
  ],
};

/** For display only; consent records `PRIVACY_NOTICE.version`. */
export function privacyNotice(): PrivacyNoticeText {
  return t<PrivacyNoticeText>(PRIVACY_NOTICE, PRIVACY_NOTICE_JA);
}
