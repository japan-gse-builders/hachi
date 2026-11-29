import type { DemoSettings } from '@hachi/store';
import { describe, expect, it } from 'vitest';
import { DEMO_LEG_REFUSED, emergencyTransfer } from '../src/bridge.js';
import { dispatchDueCalls, placeCall } from '../src/calls.js';
import { makeDeps, NOW, organization, resident } from './fixtures.js';

const TEST_PHONE = '+819011112222';
const TEST_FAMILY = '+819033334444';
const demo: DemoSettings = {
  destinations: [
    { id: 'phone-a', label: 'Test phone A', phone: TEST_PHONE, holder: 'Presenter', consentedAt: '2026-09-01T00:00:00.000Z', recordedBy: 'ops@hachi.example' },
    { id: 'phone-b', label: 'Test phone B', phone: TEST_FAMILY, holder: 'Colleague', consentedAt: '2026-09-01T00:00:00.000Z', recordedBy: 'ops@hachi.example' },
  ],
  enabledAt: '2026-09-01T00:00:00.000Z',
  enabledBy: 'ops@hachi.example',
};

const daily = { residentId: 'res-1', localDate: '2026-10-02', attempt: 0 };
const STAFF_ID = '2026-10-02-now-1';
const staffCall = { ...daily, staff: { seq: 1, requestedBy: 'staff-1' } };
const heldLine = {
  callSlot: { callId: STAFF_ID, at: NOW.toISOString(), until: new Date(NOW.getTime() + 300_000).toISOString() },
  lastStaffCall: { callId: STAFF_ID, at: NOW.toISOString(), requestedBy: 'staff-1' },
};

function demoDeps() {
  const ctx = makeDeps();
  ctx.store.seedAccounts({ organizations: [organization('org-1', { demo })] });
  return ctx;
}

/** A demo organization rings only its registered test phones, and only when staff ask. */
describe('calls for a demo organization', () => {
  it('ring a registered test phone when staff press "Call now"', async () => {
    const { deps, store, telephony } = demoDeps();
    await store.createResident(resident('res-1', { phone: TEST_PHONE, ...heldLine }));
    expect((await placeCall(deps, staffCall, 0)).outcome).toBe('placed');
    expect(telephony.calls.map((c) => c.to)).toEqual([TEST_PHONE]);
  });

  it('refuse any other number, recording why on the staff call', async () => {
    const { deps, store, telephony } = demoDeps();
    await store.createResident(resident('res-1', { phone: '+819000000001', ...heldLine }));
    expect(await placeCall(deps, staffCall, 0)).toEqual({ outcome: 'skipped', reason: 'destination_not_allowed' });
    expect(telephony.calls).toHaveLength(0);
    expect(await store.getCall('res-1', STAFF_ID)).toMatchObject({ status: 'failed', failure: { code: 'destination_not_allowed', retryable: false } });
    expect((await store.getResident('res-1'))!.callSlot).toBeUndefined();
  });

  it('have no daily check-in: none is queued, and a task already queued does not ring', async () => {
    const { deps, store, queue, telephony } = demoDeps();
    await store.createResident(resident('res-1', { phone: TEST_PHONE }));
    expect((await dispatchDueCalls(deps)).enqueued).toBe(0);
    expect(queue.tasks).toHaveLength(0);
    expect(await placeCall(deps, daily, 0)).toEqual({ outcome: 'skipped', reason: 'demo_scheduled_off' });
    expect(telephony.calls).toHaveLength(0);
  });

  it('in an emergency ring only the test phones, and keep the others as legs not rung', async () => {
    const { deps, store, telephony } = demoDeps();
    await store.createResident(
      resident('res-1', { phone: TEST_PHONE, family: { name: 'Ken', sms: TEST_FAMILY }, staff: { name: 'Tanaka', phone: '+81300000000' } }),
    );
    await store.createCallIfAbsent({
      id: 'c-1', residentId: 'res-1', source: 'live', status: 'in_progress', channel: 'pstn',
      startedAt: NOW.toISOString(), createdAt: NOW.toISOString(), analysisPending: false,
      emergency: { at: NOW.toISOString(), caseId: 'case-1', quote: 'Please help' },
    });
    const out = await emergencyTransfer(deps, { residentId: 'res-1', callId: 'c-1' });
    expect(out.outcome).toBe('placed');
    expect(telephony.calls.map((c) => c.to)).toEqual([TEST_FAMILY]);
    expect((await store.getCall('res-1', 'c-1'))!.emergency!.legs).toEqual([
      { recipient: 'family', to: TEST_FAMILY, providerCallId: expect.any(String) },
      { recipient: 'staff', to: '+81300000000', error: DEMO_LEG_REFUSED },
    ]);
  });

  it('are unchanged for an organization that is not a demo', async () => {
    const { deps, store, queue, telephony } = makeDeps();
    await store.createResident(resident('res-1'));
    expect((await dispatchDueCalls(deps)).enqueued).toBe(1);
    expect((await placeCall(deps, daily, 0)).outcome).toBe('placed');
    expect(queue.tasks).toHaveLength(1);
    expect(telephony.calls).toHaveLength(1);
  });
});
