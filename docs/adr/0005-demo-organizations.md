# 0005. Demo organizations reach only registered test phones and show numbers masked

- Status: accepted
- Date: 2026-11-26
- Related: F01, ADR 0004 (verification), `packages/store/src/accounts.ts`, `services/api/src/demoDestinations.ts`,
  `infra/set-demo-destinations.mjs`

## Context

Hachi is shown to people: judges, care companies, colleagues on a shared screen. Showing it working
means a real "Call now" ringing a real phone, and ideally an emergency reaching a real "family" phone.
Until now the only ways to do that were a real organization, which rings whatever number a record
holds and shows every number in full, or synthetic residents, which are never rung (README,
`CONSENT_AND_PRIVACY.md` §4). Neither is safe to present: one typo in a demo record rings a stranger,
and every screen shows the presenter's and colleagues' private numbers.

ADR 0004 deferred "a sandbox in which an unverified organization can try a call to its own staff".
This is a narrower thing, for Hachi's own demonstrations.

## Decision

An organization becomes a demo organization when a Hachi operator gives it a list of test destinations
(`organizations/{id}.demo`) with `infra/set-demo-destinations.mjs`. Each destination is a phone and/or
an inbox, with a label, the person who holds it and agreed to be rung and messaged, when they agreed,
and the operator who recorded it. Staff cannot set or change the list (the organization patch schema
is strict). Changes are audited as `organization.demo_updated`, with labels only.

A demo organization still has to be verified (ADR 0004): demo mode narrows what a verified
organization may reach. It never widens what an unverified one may.

### What it reaches, enforced where each thing is sent

| Where | Demo organization |
|---|---|
| Daily check-in (`dispatchDueCalls`, `placeCall`) | Not scheduled; a queued task is refused (`demo_scheduled_off`) |
| "Call now" (`placeCall`, and the API before queuing) | Only if the resident's number is a test phone; otherwise refused and recorded (`destination_not_allowed`) |
| Emergency bridge (`emergencyTransfer`) | Only test phones are rung; the others are kept as legs with the reason, not dialled |
| SMS, voice alerts, email (notification worker) | Only to a test phone or inbox; anything else is `skipped` (`destination_not_allowed`) for good |
| Push | Only if the family contact is a test destination: tokens are only collected from the family contact's own account |

The API also refuses a resident or family number that is not a test phone where it is typed, because
it would be refused at every call and message anyway.

### What it shows

Every API response about a demo organization goes out with phone numbers masked, by one
`preSerialization` hook rather than route by route, so a route added later cannot forget. That covers
staff routes (the organization of the request), family routes that include one of its residents, and
the account routes when the account belongs to one. A masked number keeps the country and the last
four digits (`+81 •••• 5678`) so a presenter can tell the test phones apart; the operator script
refuses two that would look the same.

The browser never holds the numbers. Resident forms offer the test phones by label and send
`dest:<id>`; the API puts the number in its place before checking the form. Masked numbers are
shown as text, not `tel:` links. Every staff page says the organization is a demo.

Synthetic residents stay as they were: never rung. The resident a demonstration rings is a real
record, added in the app with one of the test phones and the holder's recorded consent, so a real
call never lands in a synthetic history or baseline.

## Consequences

- A demonstration can ring and message real phones without the risk of reaching anyone else, and the
  screens can be shared.
- Masking matches any string that is a whole phone number; numbers inside longer text are left alone.
  Hachi's own messages carry none (README, "Minimal data in messages and logs").
- A staff member's own numbers are account-wide (ADR 0004), so they are not restricted where they
  are typed; alerts to them are stopped at sending unless they are a test phone.
- One or two extra organization reads per call, message and family request.
- Emergency legs not rung are recorded on the call but not yet shown on the case page; nor were legs
  before.

## Rollout

1. Deploy telephony and the notification worker, then the API, then hosting.
2. `node infra/set-demo-destinations.mjs <project> <org-id> --by <you> --file destinations.json`,
   check the output, then the same with `--apply`. `--off` ends demo mode.
3. In the app, add the patient with a test phone and record their consent; "Call now" rings it.
