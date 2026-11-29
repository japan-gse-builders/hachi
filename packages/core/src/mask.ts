const E164 = /^\+[1-9]\d{7,14}$/;

/** Separators people and `groupNumber` put into numbers; a number written with them is still a number. */
const SEPARATORS = /[\s\-().]/g;

/** Whether the text is a phone number in international form, however it is spaced. */
export function isPhoneNumber(text: string): boolean {
  return text.startsWith('+') && E164.test(text.replace(SEPARATORS, ''));
}

/**
 * A phone number as it may appear on a screen being shown to others: the country and the last four
 * digits, so a presenter can tell their test phones apart and nobody watching can dial one.
 */
export function maskPhone(e164: string): string {
  const digits = e164.replace(SEPARATORS, '');
  const last = digits.slice(-4);
  return digits.startsWith('+81') ? `+81 •••• ${last}` : `+•••• ${last}`;
}

/**
 * Every phone number in a JSON-shaped value, masked: strings that are a number on their own.
 * Numbers inside longer text are left alone, since Hachi's own messages carry none.
 */
export function maskPhonesDeep<T>(value: T): T {
  if (typeof value === 'string') return (isPhoneNumber(value) ? maskPhone(value) : value) as T;
  if (Array.isArray(value)) return value.map(maskPhonesDeep) as T;
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, maskPhonesDeep(v)])) as T;
  }
  return value;
}
