import { createHash } from 'node:crypto';
import { applyDetections, familyEmergencyNotice, planNotifications, type Case, type CaseChange, type ContactChannel, type Detection, type Locale } from '@hachi/core';
import type { OutboxEntry, Resident } from './model.js';
import type { Store } from './types.js';

export interface RecordDetectionsOptions {
  now: Date;
  newId: () => string;
  /** Origin of the staff/family web app, used for links in notifications. */
  appBaseUrl: string;
  locale: Locale;
  /** Channels handled elsewhere (an emergency bridge already phones family and staff). */
  skipChannels?: ContactChannel[];
}

export interface RecordDetectionsResult {
  changes: CaseChange[];
  outbox: OutboxEntry[];
}

export function outboxId(idempotencyKey: string): string {
  return createHash('sha256').update(idempotencyKey).digest('hex');
}

/**
 * Merges detections into the resident's open cases and queues the resulting notifications.
 * Existing cases are updated in a transaction so concurrent staff edits are not lost; the outbox
 * is keyed by idempotency key, so a retried call never notifies twice.
 */
export async function recordDetections(
  store: Store,
  resident: Resident,
  detections: Detection[],
  opts: RecordDetectionsOptions,
): Promise<RecordDetectionsResult> {
  const changes: CaseChange[] = [];
  for (const d of detections) {
    const open = (await store.listCasesByResident(resident.id)).find((c) => c.rule === d.rule && c.status !== 'closed');
    if (!open) {
      const { cases, changes: [change] } = applyDetections([], [d], opts.newId);
      await store.putCase({ ...cases[0]!, orgId: resident.orgId });
      changes.push(change!);
      continue;
    }
    let change: CaseChange | undefined;
    let created: Case | undefined;
    await store.mutateCase(open.id, (current) => {
      const r = applyDetections([current], [d], opts.newId);
      change = r.changes[0];
      // Closed by staff since it was listed: the detection starts a case of its own, written below.
      created = r.cases.find((c) => c.id !== current.id);
      if (created) return { case: current, events: [] };
      const next = { ...current, ...r.cases[0]! };
      // A staff urgency the detection went above is deleted from `r.cases[0]`, so `current` must not bring it back.
      if (!r.cases[0]!.staffUrgency) delete next.staffUrgency;
      return { case: next, events: [] };
    });
    if (created) await store.putCase({ ...created, orgId: resident.orgId });
    changes.push(change!);
  }

  const skip = new Set(opts.skipChannels ?? []);
  const createdAt = opts.now.toISOString();
  const entries: OutboxEntry[] = changes.flatMap((change) =>
    planNotifications(change, {
      residentName: resident.name,      staff: resident.staff,
      ...(resident.family ? { family: resident.family } : {}),
      staffPhone: resident.staff.phone,
      caseUrl: `${opts.appBaseUrl}/staff/cases/${change.caseId}`,
      dashboardUrl: `${opts.appBaseUrl}/family`,
      locale: opts.locale,
    })
      .filter((m) => !skip.has(m.channel))
      .map((m) => ({
        ...m,
        ...(m.recipient === 'family' ? {
          familySharingRevision: resident.consent?.lastWithdrawal?.revision ?? 0,
          familyAlertLocale: opts.locale,
          ...(!resident.consent?.shareMood ? familyEmergencyNotice(resident.name, opts.locale, m.channel) : {}),
        } : {}),
        id: outboxId(m.idempotencyKey),
        residentId: resident.id,
        orgId: resident.orgId,
        status: 'pending' as const,
        attempts: 0,
        createdAt,
      })),
  );
  const outbox = await store.enqueueOutbox(entries);
  return { changes, outbox };
}
