import { HISTORY_CALLS } from '@hachi/core';
import { describe, expect, it } from 'vitest';
import { listSpeechHistory } from '../src/speechHistory.js';
import { MemoryStore } from '../src/memory.js';
import type { CallRecord } from '../src/model.js';

const START = '2026-01-01T00:00:00.000Z';

async function withDailyCalls(days: number) {
  const store = new MemoryStore();
  for (let d = 0; d < days; d++) {
    const startedAt = new Date(Date.parse(START) + d * 86_400_000 + 3_600_000).toISOString();
    await store.createCallIfAbsent({
      id: `call-${d}`, residentId: 'r1', source: 'live', status: 'completed', channel: 'pstn',
      startedAt, analysisPending: false, createdAt: startedAt,
    } satisfies CallRecord);
  }
  return store;
}

describe('listSpeechHistory', () => {
  it('is the latest calls while the first weeks of service are among them', async () => {
    const store = await withDailyCalls(60);
    const calls = await listSpeechHistory(store, { id: 'r1', serviceStartedAt: START });
    expect(calls).toHaveLength(60);
    expect(calls[0]!.id).toBe('call-59');
  });

  it('keeps the baseline weeks once a resident has more calls than the limit', async () => {
    const store = await withDailyCalls(HISTORY_CALLS + 40);
    const calls = await listSpeechHistory(store, { id: 'r1', serviceStartedAt: START });
    const ids = calls.map((c) => c.id);
    expect(ids.slice(0, HISTORY_CALLS)).toEqual(Array.from({ length: HISTORY_CALLS }, (_, i) => `call-${HISTORY_CALLS + 39 - i}`));
    // The first 28 days, newest first, after the latest calls and without repeats.
    expect(ids.slice(HISTORY_CALLS)).toEqual(Array.from({ length: 28 }, (_, i) => `call-${27 - i}`));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
