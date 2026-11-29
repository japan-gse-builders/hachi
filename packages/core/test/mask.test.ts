import { describe, expect, it } from 'vitest';
import { isPhoneNumber, maskPhone, maskPhonesDeep } from '../src/mask.js';

describe('masking phone numbers for a screen others can see', () => {
  it('keeps the country and the last four digits', () => {
    expect(maskPhone('+819012345678')).toBe('+81 •••• 5678');
    expect(maskPhone('+14155550123')).toBe('+•••• 0123');
  });

  it('recognises a number however it is spaced, and nothing that is not one', () => {
    expect(isPhoneNumber('+81 90 1234 5678')).toBe(true);
    expect(isPhoneNumber('+81-90-1234-5678')).toBe(true);
    expect(isPhoneNumber('090-1234-5678')).toBe(false);
    expect(isPhoneNumber('2026-10-02-now-1')).toBe(false);
    expect(isPhoneNumber('+81 •••• 5678')).toBe(false);
    expect(isPhoneNumber('Call +819012345678 now')).toBe(false);
  });

  it('masks every number in a response, at any depth, and leaves the rest as it was', () => {
    const body = {
      residents: [{ id: 'res-1', phone: '+819012345678', familyLookup: ['+819011112222', 'a@example.org'], callTime: '10:00', active: true, n: 3, none: null }],
      number: '+81 90 3333 4444',
    };
    expect(maskPhonesDeep(body)).toEqual({
      residents: [{ id: 'res-1', phone: '+81 •••• 5678', familyLookup: ['+81 •••• 2222', 'a@example.org'], callTime: '10:00', active: true, n: 3, none: null }],
      number: '+81 •••• 4444',
    });
  });
});
