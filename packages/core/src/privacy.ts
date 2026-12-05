import type { Locale } from './types.js';
/** Shared by the public page, staff enrollment and the API. Keep this module browser-safe. */
export const PRIVACY_NOTICE = {
  version: '2026-11-28',
  title: 'Privacy and your choice',
  introduction: 'Hachi makes daily telephone check-ins to help your care team notice when you may need support. Your care team can explain the key points and answer questions before you decide whether to take part.',
  sections: [
    {
      title: 'Talking with an AI',
      paragraphs: [
        'You will be talking with Hachi, an AI assistant, rather than a person. Google Gemini processes the call audio and transcript to hold the conversation and help review it afterward.',
        'Hachi looks at what you say and changes in how you speak, including pauses, hesitations, vocabulary and staying on topic. These checks help staff decide what to follow up. They are not a medical diagnosis.',
      ],
    },
    {
      title: 'What we save',
      paragraphs: [
        'Calls are recorded and transcribed. Hachi saves summaries, well-being observations, speech measurements and short notes to help with your next conversation. It also keeps your name, phone number, call time, care circumstances, and the staff and family contacts registered for you.',
      ],
    },
    {
      title: 'What staff and family can see',
      paragraphs: [
        'Authorized care staff can see recordings, transcripts, analysis and care cases. Your registered family contact can see short plain-language summaries, call times, alerts, case status and your care team’s contact details. Family cannot access recordings, transcripts, direct quotes or speech analysis.',
        'Your first-use approval includes short family updates about your mood and loneliness. You can ask your care team to withdraw permission for family updates separately from permission for calls.',
        'If Hachi notices a possible emergency, it may alert and phone your registered staff and family contacts without asking again during that call.',
      ],
    },
    {
      title: 'Services and locations',
      paragraphs: [
        'Hachi uses Google Cloud, including Gemini and Firebase, and Twilio for telephone calls and text messages. Email alerts use SendGrid when enabled. Live call audio is processed in the United States; post-call Gemini analysis uses a global service. Stored care records and recordings use Tokyo by default. Your care team can explain the settings used for your service.',
      ],
    },
    {
      title: 'Keeping your information',
      paragraphs: [
        'Your care organization can set how long recordings and transcripts are kept. When that period ends, staff access ends and Hachi removes them automatically. Summaries and case records follow your care organization’s policy. Ask your care team how long they keep each kind of information.',
        'Stopping calls does not delete past records. A deletion request is a separate request to your care team.',
      ],
    },
    {
      title: 'Your choice',
      paragraphs: [
        'Taking part is optional. Before calls begin, your care team explains this notice and records your explicit agreement. You only need to give this approval when you first start using Hachi; it is not requested again on daily calls.',
        'You can end any call by hanging up. Contact the care team that enrolled you to withdraw permission for future calls, change family sharing or request deletion.',
      ],
    },
    {
      title: 'Support',
      paragraphs: [
        'For questions about Hachi, your information or stopping calls, contact the care team that enrolled you. Use the contact details they gave you; your registered family member can also find them in Hachi’s family dashboard.',
        'Hachi does not replace urgent help. In Japan, call 119 for an ambulance if you need emergency assistance.',
      ],
    },
  ],
  firstUsePrompt: 'Hachi is an AI that calls daily. Calls are recorded and analyzed with Google Gemini to help your care team. Staff can review them; your family gets short summaries, including mood and loneliness, and alerts, including in emergencies. Taking part is optional. Ask your care team to stop calls at any time. Is that OK?',
  renewalPrompt: 'Hachi is an AI that calls daily. Calls are recorded and analyzed with Google Gemini to help your care team. Hachi may contact your care team and family in an emergency. Your decision about regular family updates is separate. Do you agree to restart calls?',
  agreement: 'Yes, I agree.',
} as const;

export interface PrivacyNoticeText {
  version: string;
  title: string;
  introduction: string;
  sections: readonly { title: string; paragraphs: readonly string[] }[];
  firstUsePrompt: string;
  renewalPrompt: string;
  agreement: string;
}

/**
 * The same notice for residents whose calls are in Japanese. It must say what the English says and
 * nothing more, because consent records only the version: change both together, or bump the version.
 */
export const PRIVACY_NOTICE_JA = {
  version: PRIVACY_NOTICE.version,
  title: 'プライバシーとご本人の選択',
  introduction: 'ハチは、毎日お電話でご様子をうかがい、支援が必要なときにケアチームが気づけるようにするサービスです。参加するかどうかを決める前に、ケアチームが大切な点をご説明し、ご質問にお答えします。',
  sections: [
    {
      title: 'AIとの会話',
      paragraphs: [
        'お電話でお話しする相手は、人ではなく、AIアシスタントのハチです。会話をするため、またあとで振り返るために、Google Gemini が通話の音声と文字起こしを処理します。',
        'ハチは、お話の内容と、話し方の変化（間の取り方、言いよどみ、使う言葉、話題に沿って話せているか）を確認します。この確認は、スタッフが何をフォローするかを決める助けになるものです。医学的な診断ではありません。',
      ],
    },
    {
      title: '保存する情報',
      paragraphs: [
        '通話は録音され、文字に起こされます。ハチは、要約、ご様子の記録、話し方の測定結果、次のお電話に役立つ短いメモを保存します。また、お名前、電話番号、お電話の時間、ケアに関する状況、登録されたスタッフとご家族の連絡先も保存します。',
      ],
    },
    {
      title: 'スタッフとご家族が見られる情報',
      paragraphs: [
        '権限のあるケアスタッフは、録音、文字起こし、分析結果、ケースの記録を見ることができます。登録されたご家族は、わかりやすい短い要約、お電話の時間、お知らせ、ケースの状況、ケアチームの連絡先を見ることができます。ご家族は、録音、文字起こし、お話しになった言葉そのもの、話し方の分析を見ることはできません。',
        '最初にいただく同意には、ご家族への、気分やさびしさについての短いお知らせも含まれます。ご家族へのお知らせの同意だけを、お電話の同意とは別に取り消すよう、ケアチームに申し出ることができます。',
        'ハチが緊急のおそれに気づいた場合は、その通話中にあらためてお聞きすることなく、登録されたスタッフとご家族にお知らせし、お電話することがあります。',
      ],
    },
    {
      title: '利用するサービスと処理する場所',
      paragraphs: [
        'ハチは、Gemini と Firebase を含む Google Cloud と、電話とショートメッセージのために Twilio を利用します。メールでのお知らせが有効な場合は SendGrid を利用します。通話中の音声はアメリカ合衆国で処理されます。通話後の Gemini による分析は、地域を限定しないグローバルなサービスで行われます。保存されるケアの記録と録音は、初期設定では東京に置かれます。ご利用の設定については、ケアチームがご説明します。',
      ],
    },
    {
      title: '情報を保存する期間',
      paragraphs: [
        'ケアを行う事業者は、録音と文字起こしを保存する期間を決めることができます。その期間が過ぎると、スタッフは見られなくなり、ハチが自動的に削除します。要約とケースの記録は、ケアを行う事業者の方針に従います。それぞれの情報をどのくらい保存するかは、ケアチームにお尋ねください。',
        'お電話を止めても、これまでの記録は削除されません。削除をご希望の場合は、別にケアチームへお申し出ください。',
      ],
    },
    {
      title: 'ご本人の選択',
      paragraphs: [
        '参加するかどうかは自由です。お電話を始める前に、ケアチームがこの説明をお伝えし、はっきりとした同意をいただいたことを記録します。この同意は、ハチを使い始めるときに一度いただくだけで、毎日のお電話であらためてお聞きすることはありません。',
        'どのお電話も、電話を切れば終えることができます。今後のお電話の同意を取り消したいとき、ご家族へのお知らせを変えたいとき、削除をご希望のときは、登録をしたケアチームにご連絡ください。',
      ],
    },
    {
      title: 'お問い合わせ',
      paragraphs: [
        'ハチ、ご自身の情報、お電話の停止についてのご質問は、登録をしたケアチームにご連絡ください。ケアチームからお伝えした連絡先をお使いください。登録されたご家族も、ハチのご家族向け画面で連絡先を確認できます。',
        'ハチは、緊急時の助けの代わりにはなりません。救急車が必要なときは、119番に電話してください。',
      ],
    },
  ],
  firstUsePrompt: 'ハチは、毎日お電話をするAIです。通話は録音され、ケアチームの支援のために Google Gemini で分析されます。スタッフは通話を確認できます。ご家族には、気分やさびしさを含む短い要約と、緊急時を含むお知らせが届きます。参加するかどうかは自由で、ケアチームに言えばいつでもお電話を止められます。よろしいでしょうか？',
  renewalPrompt: 'ハチは、毎日お電話をするAIです。通話は録音され、ケアチームの支援のために Google Gemini で分析されます。緊急時には、ハチがケアチームとご家族に連絡することがあります。ご家族への定期的なお知らせについては、別にお決めいただけます。お電話を再開してもよろしいでしょうか？',
  agreement: 'はい、同意します。',
} as const satisfies PrivacyNoticeText;

export function privacyNotice(language: Locale = 'en'): PrivacyNoticeText {
  return language === 'ja' ? PRIVACY_NOTICE_JA : PRIVACY_NOTICE;
}

export interface ConsentWithdrawal {
  at: string;
  by: string;
  name?: string;
  /** Tasks created under an earlier consent stay invalid even if the resident approves again. */
  revision: number;
}

/** The resident's approval, recorded by the staff member who heard it. */
export interface CallConsent {
  accepted: boolean;
  noticeVersion: string;
  recordedAt: string;
  recordedBy: string;
  lastWithdrawal?: ConsentWithdrawal;
}

export function callConsentRevision(consent: CallConsent | undefined): number {
  return consent?.lastWithdrawal?.revision ?? 0;
}

export function permitsCall(consent: CallConsent | undefined, revision = 0): boolean {
  return hasCallConsent(consent) && callConsentRevision(consent) === revision;
}

/** A newer notice does not make an existing first-use approval expire. */
export function hasCallConsent(consent: CallConsent | undefined | null): boolean {
  return Boolean(
    consent?.accepted === true &&
    consent.noticeVersion?.trim() &&
    consent.recordedBy?.trim() &&
    Number.isFinite(Date.parse(consent.recordedAt)),
  );
}
