import { describe, expect, it } from 'vitest';
import { hasCallConsent, PRIVACY_NOTICE, PRIVACY_NOTICE_JA, privacyNotice, type CallConsent } from '../src/privacy.js';

const approval: CallConsent = {
  accepted: true,
  noticeVersion: PRIVACY_NOTICE.version,
  recordedAt: '2026-10-09T01:00:00.000Z',
  recordedBy: 'staff-1',
};

describe('first-use call approval', () => {
  it.each([
    undefined,
    null,
    { ...approval, accepted: false },
    { ...approval, noticeVersion: '' },
    { ...approval, recordedBy: ' ' },
    { ...approval, recordedAt: 'invalid' },
  ])('requires a recorded affirmative answer: %j', (consent) => {
    expect(hasCallConsent(consent)).toBe(false);
  });

  it('keeps an initial approval valid when the notice is updated', () => {
    expect(hasCallConsent(approval)).toBe(true);
    expect(hasCallConsent({ ...approval, noticeVersion: '2026-10-01' })).toBe(true);
  });
});

describe('the Japanese notice', () => {
  it('is the same version with the same sections, so a consent means the same thing in either language', () => {
    expect(PRIVACY_NOTICE_JA.version).toBe(PRIVACY_NOTICE.version);
    expect(PRIVACY_NOTICE_JA.sections.map((s) => s.paragraphs.length)).toEqual(PRIVACY_NOTICE.sections.map((s) => s.paragraphs.length));
  });

  it('names the things a resident is agreeing to', () => {
    const all = [PRIVACY_NOTICE_JA.firstUsePrompt, ...PRIVACY_NOTICE_JA.sections.flatMap((s) => s.paragraphs)].join('');
    for (const term of ['AI', '録音', 'Google Gemini', 'アメリカ合衆国', '東京', 'ご家族', '119番', '自由']) expect(all).toContain(term);
  });

  it('is picked by the language of the calls', () => {
    expect(privacyNotice('ja')).toBe(PRIVACY_NOTICE_JA);
    expect(privacyNotice('en')).toBe(PRIVACY_NOTICE);
    expect(privacyNotice()).toBe(PRIVACY_NOTICE);
  });
});
