import { destinationAllowed, type Organization } from '@hachi/store';
import { HttpError } from './errors.js';

/**
 * How the app names a test destination in a form, instead of its number: the browser of a demo
 * organization never holds the numbers, only these and the masked forms.
 */
export const DESTINATION_PREFIX = 'dest:';

const PHONE_FIELDS = ['phone'] as const;
const FAMILY_PHONE_FIELDS = ['sms'] as const;

function resolveOne(org: Organization, value: unknown): unknown {
  if (typeof value !== 'string' || !value.startsWith(DESTINATION_PREFIX)) return value;
  const id = value.slice(DESTINATION_PREFIX.length);
  const phone = org.demo?.destinations.find((d) => d.id === id)?.phone;
  if (!phone) throw new HttpError(409, 'Choose one of the test phones registered for this demo organization.', 'destination_unknown');
  return phone;
}

/** A resident form's chosen test destinations, replaced by their numbers before the form is checked. */
export function resolveDestinations(org: Organization, body: unknown): unknown {
  if (!org.demo || !body || typeof body !== 'object') return body;
  const out: Record<string, unknown> = { ...(body as Record<string, unknown>) };
  for (const f of PHONE_FIELDS) if (f in out) out[f] = resolveOne(org, out[f]);
  const family = out.family;
  if (family && typeof family === 'object') {
    const next: Record<string, unknown> = { ...(family as Record<string, unknown>) };
    for (const f of FAMILY_PHONE_FIELDS) if (f in next) next[f] = resolveOne(org, next[f]);
    out.family = next;
  }
  return out;
}

/**
 * A demo organization's residents and family contacts can only be given its test phones: anything
 * else would be refused at every call and message anyway, and is better refused where it is typed.
 */
export function assertDemoNumbers(org: Organization, numbers: { phone?: string | undefined; familySms?: string | undefined }): void {
  if (!org.demo) return;
  for (const n of [numbers.phone, numbers.familySms]) {
    if (n !== undefined && !destinationAllowed(org, 'voice', n)) {
      throw new HttpError(409, 'This is a demo organization: only its registered test phones can be used.', 'destination_not_allowed');
    }
  }
}

/** What a demo organization's forms offer. Phone numbers are masked on the way out like any other. */
export function demoDestinationsView(org: Organization) {
  return {
    demo: Boolean(org.demo),
    destinations: (org.demo?.destinations ?? []).map((d) => ({
      id: d.id,
      label: d.label,
      phone: d.phone ?? null,
      email: d.email ?? null,
    })),
  };
}
