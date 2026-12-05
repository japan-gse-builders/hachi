import { gatewayVerdict, permitsCall, type Locale } from '@hachi/core';
import { destinationAllowed, mayContactPeople, type EmergencyLeg, type Resident } from '@hachi/store';
import { scheduleRetry, type CallDeps } from './calls.js';
import { escapeXml, sayXml, streamTwiml, TelephonyError } from './twilio.js';

/** Media streams per call: the first one plus reconnects after the gateway drops. */
export const MAX_STREAMS = 3;
export const ALERT_RING_TIMEOUT_SEC = 45;
export const EMERGENCY_TRANSFER_PATH = '/tasks/emergency-transfer';

export interface CallIds {
  residentId: string;
  callId: string;
}

const HANGUP = '<Response><Hangup/></Response>';

export function conferenceName(ids: CallIds): string {
  return `hachi-${ids.residentId}-${ids.callId}`;
}

function query(ids: CallIds): string {
  return `residentId=${encodeURIComponent(ids.residentId)}&callId=${encodeURIComponent(ids.callId)}`;
}

function say(deps: CallDeps, text: string, language: Locale = 'en'): string {
  return sayXml(language === 'ja' ? deps.config.sayVoiceJa : deps.config.sayVoice, text, language);
}

/** What the resident hears from Twilio rather than from Hachi, in the language of their calls. */
const TO_RESIDENT: Record<Locale, Record<'down' | 'callBack' | 'failed' | 'contacting' | 'nobodyRung', string>> = {
  en: {
    down: "I'm sorry, our system isn't working at the moment, so we can't talk today. Your care team can see that we could not reach you. Goodbye.",
    callBack: "I'm sorry, we're having a technical problem. We will call you back in a few minutes. Goodbye.",
    failed: "I'm sorry, we're having a technical problem, so we can't talk right now. Your care team can see that the call did not work. Goodbye.",
    contacting: 'We are contacting your family and care staff right now. Please stay on the line. If you can, call one one nine for an ambulance.',
    nobodyRung: 'We could not reach your family or care staff by phone. Please call one one nine for an ambulance now. Your care team can see what you told us.',
  },
  // いちいちきゅう: written out so the voice does not read 119 as a number.
  ja: {
    down: '申し訳ありません。ただいまシステムに不具合があるため、本日はお話しできません。お電話がつながらなかったことは、担当の方に伝わっています。失礼いたします。',
    callBack: '申し訳ありません。技術的な問題が起きています。数分後に、もう一度お電話します。失礼いたします。',
    failed: '申し訳ありません。技術的な問題が起きているため、今はお話しできません。お電話がうまくいかなかったことは、担当の方に伝わっています。失礼いたします。',
    contacting: 'ただいま、ご家族と担当の方に連絡しています。このまま電話を切らずにお待ちください。できれば、いちいちきゅう番に電話して、救急車を呼んでください。',
    nobodyRung: 'ご家族と担当の方に、電話がつながりませんでした。今すぐ、いちいちきゅう番に電話して、救急車を呼んでください。お話しいただいた内容は、担当の方が確認できます。',
  },
};

/**
 * Twilio requests this when the Voice Gateway closes the media stream. The gateway records why
 * the conversation ended before closing, so this decides the next step:
 * emergency → bridge the resident into a conference with family and staff;
 * normal end → hang up; dropped stream → reconnect (a few times), then apologize and retry later.
 *
 * A gateway the breaker has given up on skips the reconnections and the retry. The resident is on
 * the phone by then and has to be told something, so there is still an apology, but it no longer
 * promises a call back in a few minutes when nothing is going to call back.
 */
export async function afterStream(deps: CallDeps, ids: CallIds): Promise<string> {
  const call = await deps.store.getCall(ids.residentId, ids.callId);
  if (!call) return HANGUP;
  if (call.emergency) {
    return (
      '<Response><Dial><Conference startConferenceOnEnter="false" endConferenceOnExit="true" beep="false" ' +
      `waitUrl="${escapeXml(`${deps.config.publicBaseUrl}/twilio/hold?${query(ids)}`)}" waitMethod="POST">` +
      `${escapeXml(conferenceName(ids))}</Conference></Dial></Response>`
    );
  }
  const ended = call.conversation?.endedBy;
  if (ended && ended !== 'gateway_error') return HANGUP;

  const resident = await deps.store.getResident(ids.residentId);
  if (!resident?.active || !permitsCall(resident.callConsent, call.consentRevision)) return HANGUP;

  // The gateway records what went wrong before closing the stream, so this reads a verdict about
  // this very call. Reconnecting into a fault that meets every session identically costs nine Live
  // sessions and three rings a day for one resident, all of them ending in the same apology.
  const down = gatewayVerdict(await deps.store.getGatewayBreaker(), deps.now(), deps.config.gateway) === 'down';

  if (!down && deps.config.voiceStreamUrl && call.streamToken && (call.streams ?? 0) < MAX_STREAMS) {
    return streamTwiml({
      ...ids,
      streamUrl: deps.config.voiceStreamUrl,
      streamToken: call.streamToken,
      afterStreamUrl: `${deps.config.publicBaseUrl}/twilio/after-stream?${query(ids)}`,
    });
  }

  // Only the daily check-in has a next attempt. A staff-requested call is not retried, so it must
  // not promise a call back that nothing is going to make.
  const retry = !down && call.attempt !== undefined && !!call.localDate;
  await deps.store.updateCall(ids.residentId, ids.callId, (c) => ({
    ...c,
    failure: {
      ...(down ? { code: 'gateway_unavailable' } : {}),
      message: 'The conversation could not be continued (Voice Gateway unavailable)',
      retryable: retry,
    },
  }));
  const queued = retry && await scheduleRetry(deps, {
    residentId: ids.residentId, localDate: call.localDate!, attempt: call.attempt!,
    ...(call.consentRevision ? { consentRevision: call.consentRevision } : {}),
  });
  const language = resident.language ?? 'en';
  const apology = TO_RESIDENT[language][down ? 'down' : queued ? 'callBack' : 'failed'];
  return `<Response>${say(deps, apology, language)}<Hangup/></Response>`;
}

/**
 * Played to the resident while family or staff are being reached. Read again on every loop, so once
 * the transfer has found nobody it could ring, the resident stops being told that someone is coming.
 * A wait URL may only play, say, pause and redirect, so the message changes rather than hanging up.
 */
export async function holdTwiml(deps: CallDeps, ids?: CallIds): Promise<string> {
  const [call, resident] = ids
    ? await Promise.all([deps.store.getCall(ids.residentId, ids.callId), deps.store.getResident(ids.residentId)])
    : [null, null];
  const language = resident?.language ?? 'en';
  const text = TO_RESIDENT[language][call?.emergency?.nobodyRung ? 'nobodyRung' : 'contacting'];
  const again = `${deps.config.publicBaseUrl}/twilio/hold${ids ? `?${query(ids)}` : ''}`;
  return `<Response>${say(deps, text, language)}<Pause length="15"/><Redirect method="POST">${escapeXml(again)}</Redirect></Response>`;
}

export function emergencyTargets(r: Resident): Omit<EmergencyLeg, 'providerCallId' | 'error'>[] {
  const out: Omit<EmergencyLeg, 'providerCallId' | 'error'>[] = [];
  const add = (recipient: 'staff' | 'family', to: string | undefined) => {
    if (to && /^\+[1-9]\d{7,14}$/.test(to) && to !== r.phone && !out.some((t) => t.to === to)) out.push({ recipient, to });
  };
  add('family', r.family?.voice ?? r.family?.sms);
  add('staff', r.staff.voice ?? r.staff.phone);
  return out;
}

function alertTwiml(deps: CallDeps, r: Resident, ids: CallIds): string {
  const action = escapeXml(`${deps.config.publicBaseUrl}/twilio/alert-response?${query(ids)}`);
  const gather = (text: string) => `<Gather numDigits="1" timeout="8" action="${action}" method="POST">${say(deps, text)}</Gather>`;
  return (
    '<Response>' +
    gather(
      `This is an urgent call from Hachi, the daily check-in service for ${r.name}. ` +
        `During today's call, ${r.name} said something that suggests they may need help right now. ` +
        `Press 1 to be connected to ${r.name} now.`,
    ) +
    gather(`Press 1 to be connected to ${r.name}.`) +
    say(deps, `We could not connect you. Please call ${r.name} or emergency services as soon as possible. Goodbye.`) +
    '</Response>'
  );
}

export const DEMO_LEG_REFUSED = 'Not rung: this is a demo organization, and the number is not one of its registered test phones';

export type TransferOutcome =
  | { outcome: 'skipped'; reason: 'no_emergency' | 'no_contacts' | 'organization_unverified' }
  | { outcome: 'placed'; legs: EmergencyLeg[] }
  | { outcome: 'retry_later'; legs: EmergencyLeg[] };

/**
 * Phones family and staff at the same time; whoever presses 1 joins the resident's conference.
 * Legs already placed are never dialed again when the task is retried.
 */
export async function emergencyTransfer(deps: CallDeps, ids: CallIds): Promise<TransferOutcome> {
  const [resident, call] = await Promise.all([deps.store.getResident(ids.residentId), deps.store.getCall(ids.residentId, ids.callId)]);
  if (!resident || !call?.emergency) return { outcome: 'skipped', reason: 'no_emergency' };
  // A call only starts for a verified organization; this holds whatever else comes to create one.
  const org = resident.orgId ? await deps.store.getOrganization(resident.orgId) : null;
  const nobody = async <T>(result: T): Promise<T> => {
    await deps.store.updateCall(ids.residentId, ids.callId, (c) => (c.emergency ? { ...c, emergency: { ...c.emergency, nobodyRung: true } } : null));
    return result;
  };
  if (!mayContactPeople(org)) return nobody({ outcome: 'skipped', reason: 'organization_unverified' } as const);
  const targets = emergencyTargets(resident);
  if (!targets.length) return nobody({ outcome: 'skipped', reason: 'no_contacts' } as const);

  // Rung already, or refused for good: a retry for another leg must not ring these again.
  const settled = new Set((call.emergency.legs ?? []).filter((l) => l.providerCallId || (l.error && !l.retryable)).map((l) => l.to));
  let retry = false;
  const results = await Promise.all(
    targets
      .filter((t) => !settled.has(t.to))
      .map(async (t): Promise<EmergencyLeg> => {
        // Kept as a leg, so staff can see who was not rung and why.
        if (!destinationAllowed(org, 'voice', t.to)) return { ...t, error: DEMO_LEG_REFUSED };
        try {
          const { providerCallId } = await deps.telephony.placeCall({
            to: t.to,
            from: deps.config.twilio.voiceFrom,
            twiml: alertTwiml(deps, resident, ids),
            ringTimeoutSec: ALERT_RING_TIMEOUT_SEC,
            maxCallSec: deps.config.maxCallSec,
          });
          return { ...t, providerCallId };
        } catch (err) {
          const retryable = !(err instanceof TelephonyError) || err.retryable;
          if (retryable) retry = true;
          return { ...t, error: (err as Error).message, ...(retryable ? { retryable: true } : {}) };
        }
      }),
  );
  const updated = await deps.store.updateCall(ids.residentId, ids.callId, (c) => {
    const legs = [...(c.emergency!.legs ?? []).filter((l) => !results.some((r) => r.to === l.to)), ...results];
    const nobodyRung = !retry && !legs.some((l) => l.providerCallId);
    return { ...c, emergency: { ...c.emergency!, legs, ...(nobodyRung ? { nobodyRung } : {}) } };
  });
  const legs = updated.emergency!.legs!;
  return retry ? { outcome: 'retry_later', legs } : { outcome: 'placed', legs };
}

/** Family or staff answered the alert call. */
export async function alertResponse(deps: CallDeps, ids: CallIds, digits: string | undefined): Promise<string> {
  const [resident, call] = await Promise.all([deps.store.getResident(ids.residentId), deps.store.getCall(ids.residentId, ids.callId)]);
  const name = resident?.name ?? 'the resident';
  if (digits !== '1') return `<Response>${say(deps, `Please call ${name} or emergency services as soon as possible. Goodbye.`)}<Hangup/></Response>`;
  if (!call || call.status !== 'in_progress') {
    return `<Response>${say(deps, `${name}'s call has already ended. Please call ${name} directly or call emergency services. Goodbye.`)}<Hangup/></Response>`;
  }
  return (
    `<Response>${say(deps, `Connecting you to ${name} now.`)}` +
    '<Dial><Conference startConferenceOnEnter="true" endConferenceOnExit="false" beep="false">' +
    `${escapeXml(conferenceName(ids))}</Conference></Dial></Response>`
  );
}
