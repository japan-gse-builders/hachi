import { getLang, t } from './i18n';

export type OrgRole = 'owner' | 'admin' | 'member';

export interface MembershipSummary {
  orgId: string;
  orgName: string;
  timeZone: string;
  role: OrgRole;
  status: 'active' | 'disabled';
  orgStatus: 'active' | 'suspended';
  /** Until Hachi verifies the organization, it rings, alerts and shows nobody (see `UnverifiedNotice`). */
  verified: boolean;
  /** Reaches only its registered test phones, and the API masks every number. */
  demo: boolean;
}

export interface PendingInvitation {
  id: string;
  orgName: string;
  orgVerified: boolean;
  role: Exclude<OrgRole, 'owner'>;
  invitedBy: string | null;
  expiresAt: string;
}

/** `GET /api/me`. */
export interface Me {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  /** Where alerts reach them when they are in charge of a patient; null until they add it. */
  phone: string | null;
  sms: string | null;
  /** The account belongs to a demo organization, so `phone` and `sms` arrive masked and cannot be edited in place. */
  phonesMasked: boolean;
  memberships: MembershipSummary[];
  invitations: PendingInvitation[];
}

export interface Member {
  uid: string;
  email: string;
  name: string | null;
  role: OrgRole;
  status: 'active' | 'disabled';
  joinedAt: string;
  /** Has a phone number on their account, so alerts can reach them as staff in charge. */
  canBeInCharge: boolean;
}

export function memberLabel(m: Member): string {
  return m.name ? `${m.name} (${m.email})` : m.email;
}

export interface OrgInvitation {
  id: string;
  email: string;
  role: Exclude<OrgRole, 'owner'>;
  invitedBy: string | null;
  createdAt: string;
  expiresAt: string;
  expired: boolean;
}

/** `GET /api/organization`. Billing and usage are only there for admins. */
export interface OrganizationView {
  id: string;
  name: string;
  timeZone: string;
  role: OrgRole;
  verified: boolean;
  demo: boolean;
  callMediaRetentionDays?: number | null;
  createdAt?: string;
  billing?: { plan: 'trial' | 'internal'; email: string; limits: { residents: number; members: number } };
  usage?: { residents: number; members: number };
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: { uid: string; email?: string; name?: string };
  action: string;
  target?: { type: string; id: string; label?: string };
  detail?: Record<string, string | number | boolean | null>;
}

const RANK: Record<OrgRole, number> = { member: 0, admin: 1, owner: 2 };

/** Mirrors the API's rule; the API enforces it, this only decides what to offer. */
export function atLeast(role: OrgRole | undefined | null, min: OrgRole): boolean {
  return role ? RANK[role] >= RANK[min] : false;
}

const ROLE_LABEL: Record<OrgRole, [string, string]> = {
  owner: ['Owner', 'オーナー'],
  admin: ['Admin', '管理者'],
  member: ['Member', 'メンバー'],
};

export function roleLabel(role: OrgRole): string {
  return t(...ROLE_LABEL[role]);
}

const ROLE_MEANING: Record<OrgRole, [string, string]> = {
  owner: ['Everything an admin can do, plus managing owners and billing.', '管理者のすべての操作に加え、オーナーと請求を管理できます。'],
  admin: [
    'Invites and manages staff, reassigns patients and edits their details, sees the activity log.',
    'スタッフの招待と管理、利用者の担当替えと情報の編集、操作履歴の閲覧ができます。',
  ],
  member: ['Works with patients and the queue.', '利用者と対応一覧を扱います。'],
};

export function roleMeaning(role: OrgRole): string {
  return t(...ROLE_MEANING[role]);
}

/** A role from audit detail, which may be missing or one this version does not know. */
function roleFrom(value: unknown): string | undefined {
  return typeof value === 'string' && Object.hasOwn(ROLE_LABEL, value) ? roleLabel(value as OrgRole) : undefined;
}

/** Memberships the account can act for right now. */
export function usableMemberships(all: MembershipSummary[]): MembershipSummary[] {
  return all.filter((m) => m.status === 'active' && m.orgStatus === 'active');
}

/** The organization last chosen on this device if it is still usable, otherwise the first that is. */
/** The first preference that is still usable, else the first usable organization. */
export function chooseOrg(all: MembershipSummary[], ...preferred: (string | null | undefined)[]): MembershipSummary | null {
  const usable = usableMemberships(all);
  for (const p of preferred) {
    const hit = p ? usable.find((m) => m.orgId === p) : undefined;
    if (hit) return hit;
  }
  return usable[0] ?? null;
}

export const orgStorageKey = (uid: string) => `hachi.org.${uid}`;

/** Every zone the browser knows, with the usual ones for this service first. */
export function timeZoneOptions(current?: string): string[] {
  const known = (Intl as { supportedValuesOf?: (key: 'timeZone') => string[] }).supportedValuesOf?.('timeZone') ?? [];
  const first = ['Asia/Tokyo', Intl.DateTimeFormat().resolvedOptions().timeZone, current].filter((z): z is string => Boolean(z));
  return [...new Set([...first, ...known])];
}

const PLAN_LABEL: Record<'trial' | 'internal', [string, string]> = {
  trial: ['Trial', 'トライアル'],
  internal: ['Hachi internal', 'Hachi 社内'],
};

export function planLabel(plan: 'trial' | 'internal'): string {
  return t(...PLAN_LABEL[plan]);
}

function describeAuditJa(e: AuditEntry, who: string, d: NonNullable<AuditEntry['detail']>): string {
  const fields = String(d.fields ?? '').split(',').join('、');
  const unassigned = d.residentsUnassigned ? `。利用者 ${d.residentsUnassigned} 人の担当者が未設定になりました` : '';
  switch (e.action) {
    case 'organization.created':
      return `事業所「${who}」を作成しました`;
    case 'organization.updated':
      return `事業所の設定を変更しました（${fields}）`;
    case 'organization.verified':
      return '事業所を確認済みにしました。電話・通知・家族向け画面が有効になります';
    case 'organization.unverified':
      return '事業所の確認を取り消しました。電話・通知・家族向け画面は停止します';
    case 'organization.demo_updated':
      return d.demo
        ? `デモ事業所に切り替えました。Hachi はテスト用の電話番号にのみ連絡します（${d.labels ?? `登録 ${d.destinations} 件`}）`
        : 'デモモードを終了しました。Hachi は利用者の記録にある番号へ再び連絡します';
    case 'member.joined':
      return `${roleFrom(d.role) ?? 'メンバー'}として参加しました`;
    case 'member.role_changed':
      return `${who} の権限を${roleFrom(d.from) ?? d.from}から${roleFrom(d.to) ?? d.to}に変更しました`;
    case 'member.disabled':
      return `${who} のアクセスを停止しました`;
    case 'member.enabled':
      return `${who} のアクセスを再開しました`;
    case 'member.removed':
      return `${who} を削除しました${unassigned}`;
    case 'member.left':
      return `事業所を退出しました${unassigned}`;
    case 'member.sessions_revoked':
      return 'すべての端末でサインアウトしました';
    case 'invitation.created':
      return `${who} を${roleFrom(d.role) ?? 'メンバー'}として招待しました`;
    case 'invitation.revoked':
      return `${who} への招待を取り消しました`;
    case 'invitation.declined':
      return `${who} への招待を辞退しました`;
    case 'resident.created':
      return `${who} さんを登録しました`;
    case 'resident.updated':
      if (d.withdrawal === 'both') return `${who} さんの通話への同意と家族への共有を取り下げました`;
      if (d.withdrawal === 'calls') return `${who} さんの通話への同意を取り下げました`;
      if (d.withdrawal === 'family') return `${who} さんの家族への共有を取り下げました`;
      return `${who} さんの情報を変更しました`;
    case 'resident.owner_changed':
      if (!d.to) return `${who} さんの担当を${d.fromName ? ` ${d.fromName} から` : ''}外しました`;
      return `${who} さんの担当者を${d.fromName ? ` ${d.fromName} から` : ''} ${d.toName ?? '別のスタッフ'} に変更しました`;
    case 'resident.family_access_granted':
      return `${d.email ?? '家族のアカウント'} に ${who} さんの情報へのアクセスを許可しました`;
    case 'resident.family_access_revoked':
      return `${d.email ?? '家族のアカウント'} の ${who} さんの情報へのアクセスを削除しました`;
    case 'resident.contact_request_decided':
      return `${who} さん${d.by === 'family' ? 'のご家族' : ''}から依頼されたメッセージを${d.decision === 'approve' ? '承認' : '却下'}しました`;
    case 'case.updated':
      return `ケースを更新しました（${fields}）`;
    default:
      return e.action;
  }
}

const FOLLOW_UP_STEP: Record<string, string> = { drafted: 'Drafted', redrafted: 'Drafted again', approved: 'Approved', discarded: 'Discarded' };

/** What happened, in a sentence an admin can scan. */
export function describeAudit(e: AuditEntry): string {
  const who = e.target?.label ?? e.target?.id ?? '';
  const d = e.detail ?? {};
  if (getLang() === 'ja') return describeAuditJa(e, who, d);
  switch (e.action) {
    case 'organization.created':
      return `Created the organization ${who}`;
    case 'organization.updated':
      return `Changed organization settings (${String(d.fields ?? '').split(',').join(', ')})`;
    case 'organization.verified':
      return 'Verified the organization: calls, alerts and family dashboards are on';
    case 'organization.unverified':
      return 'Withdrew the verification: calls, alerts and family dashboards are off';
    case 'organization.demo_updated':
      return d.demo
        ? `Made this a demo organization: Hachi reaches only its test phones (${d.labels ?? `${d.destinations} registered`})`
        : 'Ended demo mode: Hachi reaches the numbers on patients’ records again';
    case 'member.joined':
      return `Joined as ${roleFrom(d.role)?.toLowerCase() ?? 'member'}`;
    case 'member.role_changed':
      return `Changed ${who} from ${roleFrom(d.from) ?? d.from} to ${roleFrom(d.to) ?? d.to}`;
    case 'member.disabled':
      return `Turned off access for ${who}`;
    case 'member.enabled':
      return `Turned access back on for ${who}`;
    case 'member.removed':
      return `Removed ${who}${d.residentsUnassigned ? `; ${d.residentsUnassigned} patient(s) now unassigned` : ''}`;
    case 'member.left':
      return `Left the organization${d.residentsUnassigned ? `; ${d.residentsUnassigned} patient(s) now unassigned` : ''}`;
    case 'member.sessions_revoked':
      return 'Signed out on every device';
    case 'invitation.created':
      return `Invited ${who} as ${roleFrom(d.role)?.toLowerCase() ?? 'member'}`;
    case 'invitation.revoked':
      return `Withdrew the invitation for ${who}`;
    case 'invitation.declined':
      return `Declined the invitation for ${who}`;
    case 'resident.created':
      return `Registered ${who}`;
    case 'resident.updated':
      if (d.withdrawal === 'both') return `Withdrew call consent and family sharing for ${who}`;
      if (d.withdrawal === 'calls') return `Withdrew call consent for ${who}`;
      if (d.withdrawal === 'family') return `Withdrew family sharing for ${who}`;
      return `Changed details of ${who}`;
    case 'resident.owner_changed':
      if (!d.to) return `Handed ${who} over${d.fromName ? ` from ${d.fromName}` : ''}`;
      return `Made ${d.toName ?? 'someone'} responsible for ${who}${d.fromName ? ` instead of ${d.fromName}` : ''}`;
    case 'resident.family_access_granted':
      return `Gave ${d.email ?? 'a family account'} access to ${who}`;
    case 'resident.family_access_revoked':
      return `Removed ${d.email ?? 'a family account'}’s access to ${who}`;
    case 'resident.contact_request_decided':
      return `${d.decision === 'approve' ? 'Approved' : 'Rejected'} a message ${who} asked for${d.by === 'family' ? ', as their family' : ''}`;
    case 'case.updated':
      return `Updated a case (${String(d.fields ?? '').split(',').join(', ')})`;
    case 'case.follow_up':
      return `${FOLLOW_UP_STEP[String(d.step)] ?? 'Changed'} a follow-up question on a case`;
    default:
      return e.action;
  }
}

/** Names are chosen freely, so the address is shown too: anyone could call themselves the owner. */
export function actorName(actor: AuditEntry['actor']): string {
  if (actor.name && actor.email) return `${actor.name} (${actor.email})`;
  if (actor.uid === 'operator') return `${t('Hachi support', 'Hachi サポート')}${actor.email ? ` (${actor.email})` : ''}`;
  if (actor.uid === 'migration' && !actor.email) return t('Hachi (account migration)', 'Hachi（アカウント移行）');
  return actor.name ?? actor.email ?? t('Someone', '不明なユーザー');
}
