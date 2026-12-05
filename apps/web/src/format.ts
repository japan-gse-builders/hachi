import { dateLocale, getLang, t } from './i18n';

const TONE: Record<string, string> = {
  emergency: 'emergency',
  urgent: 'urgent',
  action: 'action',
  watch: 'watch',
};

export function urgencyTone(urgency: string): string {
  return TONE[urgency] ?? 'watch';
}

/** preferredName is how Hachi greets the resident (it can be "there"), so it is not a label. */
export function speakerLabel(speaker: 'resident' | 'agent', residentName: string): string {
  if (speaker === 'agent') return 'Hachi';
  return residentName.trim() || t('Patient', '利用者');
}

export function formatWhen(iso: string, timeZone = 'Asia/Tokyo'): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(dateLocale(), {
    timeZone,
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

const CALL_STATUS: Record<string, [string, string]> = {
  scheduled: ['Scheduled', '予定'],
  in_progress: ['In progress', '通話中'],
  completed: ['Talked', '話せた'],
  no_answer: ['No answer', '応答なし'],
  failed: ['Could not connect', 'つながらなかった'],
};

export function callStatusLabel(status: string): string {
  const label = CALL_STATUS[status];
  return label ? t(...label) : status;
}

const EVENT_TYPE: Record<string, [string, string]> = {
  claimed: ['Case taken on', 'ケースを担当'],
  urgency_changed: ['Urgency changed', '緊急度を変更'],
  rank_changed: ['Rank adjusted', '順位を調整'],
  status_changed: ['Status changed', '状態を変更'],
  closed: ['Closed', '完了'],
  follow_up_approved: ['Follow-up question approved', '確認の質問を承認'],
  follow_up_discarded: ['Follow-up question discarded', '確認の質問を破棄'],
  follow_up_answered: ['Follow-up answered', '確認の質問に回答あり'],
  follow_up_unconfirmed: ['Follow-up not confirmed (未確認)', '確認の質問は未確認'],
};

export function eventLabel(type: string): string {
  const label = EVENT_TYPE[type];
  return label ? t(...label) : type.replace(/_/g, ' ');
}

const FEATURE: [string, [string, string], (v: number) => string][] = [
  ['lexicalDiversity', ['vocabulary', '語彙'], (v) => v.toFixed(2)],
  ['repairRate', ['self-corrections', '言い直し'], (v) => v.toFixed(1)],
  ['responseLatencyMs', ['reply', '応答'], (v) => `${(v / 1000).toFixed(1)} ${t('s', '秒')}`],
  ['topicCoherence', ['coherence', 'まとまり'], (v) => v.toFixed(2)],
];

export function speechLine(features: Record<string, number | null>): string {
  return FEATURE.map(([key, label, show]) => {
    const v = features[key];
    return `${t(...label)} ${v === null || v === undefined ? '—' : show(v)}`;
  }).join(' · ');
}

const CHANNEL: Record<string, [string, string]> = {
  sms: ['text message', 'SMS'],
  email: ['email', 'メール'],
  push: ['app alert', 'アプリ通知'],
  voice: ['phone call', '電話'],
};

const channelName = (c: string) => (CHANNEL[c] ? t(...CHANNEL[c]) : c);

export function channelList(channels: string[]): string {
  return channels.map(channelName).join(t(', ', '、'));
}

export interface Delivery {
  status: string | null;
  errorCode?: string | null;
}

const DELIVERY: Record<string, [string, string]> = {
  queued: ['Sending', '送信中'],
  sending: ['Sending', '送信中'],
  sent: ['Sent', '送信済み'],
  ringing: ['Ringing', '呼び出し中'],
  delivered: ['Delivered', '配信済み'],
  answered: ['Answered', '応答あり'],
  undelivered: ['Not delivered', '未配信'],
  failed: ['Not delivered', '未配信'],
  no_answer: ['No answer', '応答なし'],
  busy: ['Line busy', '話し中'],
  canceled: ['Canceled', '取り消し'],
};

/** Twilio error codes staff are likely to see for texts to Japanese phones. */
const DELIVERY_ERROR: Record<string, [string, string]> = {
  '30003': ['phone unreachable', '端末に届かない'],
  '30004': ['blocked', '受信拒否'],
  '30005': ['unknown number', '存在しない番号'],
  '30006': ['landline or unreachable carrier', '固定電話か届かない通信会社'],
  '30007': ['carrier blocked', '通信会社がブロック'],
  '30008': ['carrier error', '通信会社のエラー'],
};

/** Without a provider report (email, app alerts, or before the carrier answers) the honest label is "Sent". */
export function deliveryLabel(d: Delivery | null | undefined): string {
  const label = t(...((d?.status && DELIVERY[d.status]) || DELIVERY.sent!));
  if (!d?.errorCode) return label;
  const reason = DELIVERY_ERROR[d.errorCode];
  return t(
    `${label} (${reason ? `${reason[0]}, ` : ''}code ${d.errorCode})`,
    `${label}（${reason ? `${reason[1]}、` : ''}コード ${d.errorCode}）`,
  );
}

/** Family view: plain words, no error codes, and only reports that tell them something. */
export function familyDeliveryList(deliveries: ({ channel: string } & Delivery)[]): string {
  return deliveries
    .map((d) => {
      const name = channelName(d.channel);
      const label = d.status ? DELIVERY[d.status] : undefined;
      if (!label || label === DELIVERY.sent || label === DELIVERY.sending) return name;
      return t(`${name} (${label[0].toLowerCase()})`, `${name}（${label[1]}）`);
    })
    .filter((v, i, all) => all.indexOf(v) === i)
    .join(t(', ', '、'));
}

/** Each topic arrives as its own capitalised phrase, so commas would leave capitals mid-sentence. */
export function topicList(topics: string[]): string {
  return topics.join(' · ');
}

/** Japanese numbers as people dial them at home; area-code lengths vary, so only mobile and free-dial get hyphens. */
export function phoneDisplay(e164: string): string {
  const m = /^\+81(\d{9,10})$/.exec(e164);
  if (!m) return e164;
  const n = `0${m[1]}`;
  if (/^0[5789]0\d{8}$/.test(n)) return `${n.slice(0, 3)}-${n.slice(3, 7)}-${n.slice(7)}`;
  if (/^0120\d{6}$/.test(n)) return `${n.slice(0, 4)}-${n.slice(4, 7)}-${n.slice(7)}`;
  return n;
}

/** The API masks a demo organization's numbers; a masked number cannot be dialled. */
export function isMaskedPhone(phone: string): boolean {
  return phone.includes('•');
}

export function minutes(sec: number | null): string {
  return sec === null ? '' : clock(sec * 1000);
}

/** Media fragment so the player starts at the quoted words. */
export function audioAt(url: string, startMs: number | undefined): string {
  return startMs === undefined ? url : `${url}#t=${Math.floor(startMs / 1000)}`;
}

/** Numbered Kihon items as prose, because "item 23, 24 cannot be asked" reads as a single item. */
export function itemList(ns: number[]): string {
  if (ns.length === 1) return t(`item ${ns[0]}`, `項目 ${ns[0]}`);
  return t(`items ${ns.slice(0, -1).join(', ')} and ${ns.at(-1)}`, `項目 ${ns.join('・')}`);
}

export interface Instrument {
  score: number;
  answered: number;
  of: number;
  askable?: number;
  cutoff?: number;
  positive: boolean | null;
}

/**
 * Three different things a part-answered instrument can mean, kept apart because they ask different
 * things of the reader. An instrument short of items by telephone will never be readable and that is
 * nothing to wait for; one short of answers will be readable once the rotation gets there.
 */
export function instrumentLine(i: Instrument): string {
  if (getLang() === 'ja') {
    const cutoff = i.cutoff === undefined ? 'カットオフ' : `カットオフ ${i.cutoff}`;
    if (i.positive !== null) return `${i.score}（${cutoff}${i.positive ? '以上' : '未満'}）`;
    if (i.askable !== undefined && i.askable < i.of)
      return `全 ${i.of} 項目のうち電話で聞けるのは ${i.askable} 項目だけなので、Hachi はこの結果を出しません。回答 ${i.answered} 項目、得点 ${i.score}`;
    return `${i.of} 項目中 ${i.answered} 項目に回答。まだ判定できません`;
  }
  const cutoff = i.cutoff === undefined ? 'its cutoff' : `its cutoff of ${i.cutoff}`;
  if (i.positive !== null) return `${i.score}, ${i.positive ? 'at or above' : 'below'} ${cutoff}`;
  if (i.askable !== undefined && i.askable < i.of)
    return `only ${i.askable} of its ${i.of} items can be asked by telephone, so Hachi never reports a result for it. ${i.answered} answered, scoring ${i.score}`;
  return `answered ${i.answered} of ${i.of}, so it cannot be read yet`;
}

export function clock(ms: number | undefined): string {
  if (ms === undefined) return '';
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
