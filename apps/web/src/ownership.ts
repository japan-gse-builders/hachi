import { t } from './i18n';
import { atLeast, type OrgRole } from './orgs';
import type { Resident, ResidentOwner } from './types';

export type Ownership = 'mine' | 'theirs' | 'unassigned';

/** Only the responsible staff member can change a resident; the API enforces it, this only shows it. */
export function ownershipOf(r: Pick<Resident, 'owner'>, uid: string | undefined): Ownership {
  if (!r.owner) return 'unassigned';
  return uid !== undefined && r.owner.uid === uid ? 'mine' : 'theirs';
}

/** Admins can also change anyone's details and contacts; family access stays with the responsible member. */
export function mayEditDetails(r: Pick<Resident, 'owner'>, uid: string | undefined, role: OrgRole | undefined | null): boolean {
  return ownershipOf(r, uid) === 'mine' || atLeast(role, 'admin');
}

export function ownerName(owner: ResidentOwner): string {
  return owner.name ?? owner.email ?? t('Another member of staff', '別のスタッフ');
}

/** The limit the API holds to; shown so nobody finds it by being refused. */
export const FAMILY_ACCESS_MAX = 5;
