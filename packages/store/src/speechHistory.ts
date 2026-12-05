import { BASELINE_DAYS, HISTORY_CALLS } from '@hachi/core';
import type { CallRecord, Resident } from './model.js';
import type { Store } from './types.js';

/**
 * The calls R3 is computed from, newest first: the latest HISTORY_CALLS, and the first BASELINE_DAYS
 * of service even once they are older than that. The baseline is those first weeks (SPK-02), so a
 * resident with more calls than the limit would otherwise lose it and their R3 would stop silently.
 */
export async function listSpeechHistory(store: Store, resident: Pick<Resident, 'id' | 'serviceStartedAt'>): Promise<CallRecord[]> {
  const latest = await store.listCalls(resident.id, { limit: HISTORY_CALLS });
  const start = Date.parse(resident.serviceStartedAt);
  if (latest.length < HISTORY_CALLS || !Number.isFinite(start)) return latest;
  const until = new Date(start + BASELINE_DAYS * 86_400_000).toISOString();
  if (latest.at(-1)!.startedAt < until) return latest;
  const baseline = await store.listCalls(resident.id, { since: resident.serviceStartedAt, until });
  const seen = new Set(latest.map((c) => c.id));
  return [...latest, ...baseline.filter((c) => !seen.has(c.id))];
}
