import { destinationValue, useDemoDestinations, type DemoDestinationOption } from '../demo';
import { phoneDisplay } from '../format';
import type { Resident } from '../types';
import { PORTRAITS, portraitSrc } from './ResidentAvatar';
import { StaffInChargeField } from './StaffInChargeField';
import { callTimeZoneLabel } from '../schedule';

/**
 * A demo organization's numbers are picked from its test phones, never typed: the browser only
 * ever has them masked, so the current one is recognised by its masked form.
 */
function TestPhoneSelect({ name, label, current, required, destinations }: {
  name: string;
  label: string;
  current: string | undefined;
  required: boolean;
  destinations: DemoDestinationOption[];
}) {
  const phones = destinations.filter((d): d is DemoDestinationOption & { phone: string } => d.phone !== null);
  const chosen = phones.find((d) => d.phone === current);
  return (
    <label>
      {label}
      <select name={name} required={required} defaultValue={chosen ? destinationValue(chosen.id) : ''}>
        <option value="" disabled={required}>{required ? 'Choose a test phone' : 'None'}</option>
        {phones.map((d) => (
          <option key={d.id} value={destinationValue(d.id)}>{d.label} ({phoneDisplay(d.phone)})</option>
        ))}
      </select>
    </label>
  );
}

/**
 * The resident's details, the staff member in charge and their family contact, as one set of
 * fields for both adding and editing. Read back with `readResidentForm`.
 */
export function ResidentFields({ resident, timeZone, onLanguageChange }: { resident?: Resident; timeZone?: string; onLanguageChange?: (language: 'en' | 'ja') => void }) {
  const v = resident?.vulnerability;
  const family = resident?.family;
  const { demo, destinations, error } = useDemoDestinations();
  if (demo && !destinations) {
    return error ? <p className="error" role="alert">{error}</p> : <p className="meta">Loading the test phones…</p>;
  }
  return (
    <>
      <fieldset>
        <legend>Patient</legend>
        {destinations && (
          <p className="meta">Numbers are chosen from the registered test phones, whose holders have agreed to be rung.</p>
        )}
        <div className="field-grid">
          <label>Full name<input name="name" required maxLength={100} defaultValue={resident?.name} /></label>
          <label>Name Hachi should use<input name="preferredName" required maxLength={50} defaultValue={resident?.preferredName} /></label>
          {destinations ? (
            <TestPhoneSelect name="phone" label="Mobile number" current={resident?.phone} required destinations={destinations} />
          ) : (
            <label>Mobile number<input name="phone" type="tel" required placeholder="+819012345678" spellCheck={false} defaultValue={resident?.phone} /></label>
          )}
          <label>Daily call time
            <input name="callTime" type="time" step={60} required defaultValue={resident?.callTime ?? '10:00'} aria-describedby="call-time-hint" />
            <span id="call-time-hint" className="hint">{callTimeZoneLabel(resident?.timeZone ?? timeZone ?? 'Asia/Tokyo')} · Set separately for each patient.</span>
          </label>
          <label>Language of the calls
            <select name="language" defaultValue={resident?.language ?? 'ja'} disabled={Boolean(resident)} aria-describedby="language-hint"
              onChange={(e) => onLanguageChange?.(e.target.value === 'en' ? 'en' : 'ja')}>
              <option value="ja">Japanese (日本語)</option>
              <option value="en">English</option>
            </select>
            <span id="language-hint" className="hint">
              {resident ? 'Fixed once the patient is added.' : 'Family summaries use it too. It cannot be changed later, because changes in speech are compared with earlier calls.'}
            </span>
          </label>
        </div>
        <div className="portrait-field" role="radiogroup" aria-labelledby="portrait-label">
          <span id="portrait-label" className="control-label">Picture beside their name</span>
          <div className="portrait-options">
            {PORTRAITS.map((p) => (
              <label key={p.id} className="portrait-option" title={p.label}>
                <input type="radio" name="portrait" value={p.id} defaultChecked={resident?.portrait === p.id} />
                <img src={portraitSrc(p.id)} alt="" className="portrait-preview" />
                <span className="sr-only">{p.label}</span>
              </label>
            ))}
            <label className="portrait-option portrait-option-none">
              <input type="radio" name="portrait" value="" defaultChecked={!resident?.portrait} />
              <span className="portrait-preview portrait-initials" aria-hidden="true">AB</span>
              <span>Initials only</span>
            </label>
          </div>
        </div>
      </fieldset>
      <fieldset>
        <legend>Circumstances used for ranking</legend>
        <div className="checks">
          <label className="check"><input name="livesAlone" type="checkbox" defaultChecked={v?.livesAlone} />Lives alone</label>
          <label className="check"><input name="hasCloseSupporter" type="checkbox" defaultChecked={v?.hasCloseSupporter} />Has someone nearby</label>
          <label className="check"><input name="needsCare" type="checkbox" defaultChecked={v?.needsCare} />Needs care</label>
        </div>
        <label><span>Ongoing conditions, separated by commas <span className="hint">(optional)</span></span><input name="conditions" defaultValue={v?.chronicConditions.join(', ')} /></label>
        <label><span>Household notes <span className="hint">(optional)</span></span><textarea name="householdNotes" rows={2} maxLength={1000} defaultValue={resident?.householdNotes} /></label>
      </fieldset>
      <StaffInChargeField resident={resident} />
      <fieldset>
        <legend>Family member (optional)</legend>
        <p className="meta">
          If you add one, enter a name and a mobile number or an email address.
          {resident && ' Empty every field to remove the family contact; they will stop getting alerts.'}
        </p>
        <div className="field-grid">
          <label>Family name<input name="familyName" maxLength={100} defaultValue={family?.name} /></label>
          <label>Relationship<input name="familyRelationship" maxLength={50} placeholder="Daughter" defaultValue={family?.relationship} /></label>
          {destinations ? (
            <TestPhoneSelect name="familySms" label="Family mobile" current={family?.sms} required={false} destinations={destinations} />
          ) : (
            <label>Family mobile<input name="familySms" type="tel" placeholder="+819012345678" spellCheck={false} defaultValue={family?.sms} /></label>
          )}
          <label>Family email<input name="familyEmail" type="email" spellCheck={false} defaultValue={family?.email} /></label>
        </div>
      </fieldset>
    </>
  );
}

/**
 * What `ResidentFields` holds, in the API's shape. Empty optional fields are left out; with
 * `clearing`, as when editing, an empty picture, notes or family contact is sent as cleared instead.
 */
export function readResidentForm(form: FormData, { clearing = false }: { clearing?: boolean } = {}) {
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const optional = (key: string, name: string) => (text(name) ? { [key]: text(name) } : {});
  const hasFamily = ['familyName', 'familyRelationship', 'familySms', 'familyEmail'].some((name) => text(name));
  const portrait = text('portrait');
  return {
    name: text('name'),
    preferredName: text('preferredName'),
    phone: text('phone'),
    callTime: text('callTime'),
    ...(clearing ? {} : optional('language', 'language')),
    vulnerability: {
      livesAlone: form.get('livesAlone') === 'on',
      hasCloseSupporter: form.get('hasCloseSupporter') === 'on',
      needsCare: form.get('needsCare') === 'on',
      chronicConditions: text('conditions') ? text('conditions').split(',').map((s) => s.trim()).filter(Boolean) : [],
    },
    ...(clearing ? { householdNotes: text('householdNotes') } : optional('householdNotes', 'householdNotes')),
    ...(portrait ? { portrait } : clearing ? { portrait: null } : {}),
    ...(clearing ? {} : optional('staffUid', 'staffUid')),
    ...(hasFamily
      ? {
          family: {
            name: text('familyName'),
            ...optional('relationship', 'familyRelationship'),
            ...optional('sms', 'familySms'),
            ...optional('email', 'familyEmail'),
          },
        }
      : clearing ? { family: null } : {}),
  };
}
