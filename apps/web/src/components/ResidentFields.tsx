import { useState, type ChangeEvent } from 'react';
import { destinationValue, useDemoDestinations, type DemoDestinationOption } from '../demo';
import { phoneDisplay } from '../format';
import { t } from '../i18n';
import type { Photo, Portrait, Resident } from '../types';
import { isPhoto, PORTRAITS, portraitSrc } from './ResidentAvatar';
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
        <option value="" disabled={required}>{required ? t('Choose a test phone', 'テスト用電話を選択') : t('None', 'なし')}</option>
        {phones.map((d) => (
          <option key={d.id} value={destinationValue(d.id)}>{d.label} ({phoneDisplay(d.phone)})</option>
        ))}
      </select>
    </label>
  );
}

/** Small enough to send with every queue item (the API refuses anything over 200,000 characters). */
const PHOTO_SIZE = 256;

/** The middle square of the picture, scaled down to a JPEG. */
async function squarePhoto(file: File): Promise<Photo> {
  const image = await createImageBitmap(file);
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PHOTO_SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error(t('This browser cannot resize pictures.', 'このブラウザーでは画像のサイズを変更できません。'));
  context.fillStyle = '#fff';
  context.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE);
  context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
  image.close();
  return canvas.toDataURL('image/jpeg', 0.85) as Photo;
}

function PortraitField({ current }: { current: Portrait | undefined }) {
  const [photo, setPhoto] = useState<Photo | null>(current && isPhoto(current) ? current : null);
  // Remounting the photo's radio with `defaultChecked` selects a newly uploaded picture.
  const [uploads, setUploads] = useState(0);
  const [error, setError] = useState<string | null>(null);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError(null);
    try {
      setPhoto(await squarePhoto(file));
      setUploads((n) => n + 1);
    } catch {
      setError(t('That file could not be read as a picture. Try a JPEG or PNG photo.', 'このファイルは画像として読み込めませんでした。JPEG か PNG の写真をお試しください。'));
    }
  }

  return (
    <div className="portrait-field">
      <span id="portrait-label" className="control-label">{t('Picture beside their name', '名前の横に表示する画像')}</span>
      <div className="portrait-options" role="radiogroup" aria-labelledby="portrait-label">
        {photo && (
          <label key={uploads} className="portrait-option portrait-option-none">
            <input type="radio" name="portrait" value={photo} defaultChecked={uploads > 0 || current === photo} />
            <img src={photo} alt="" className="portrait-preview" />
            <span>{t('Uploaded photo', 'アップロードした写真')}</span>
          </label>
        )}
        {PORTRAITS.map((p) => (
          <label key={p.id} className="portrait-option" title={t(...p.label)}>
            <input type="radio" name="portrait" value={p.id} defaultChecked={current === p.id} />
            <img src={portraitSrc(p.id)} alt="" className="portrait-preview" />
            <span className="sr-only">{t(...p.label)}</span>
          </label>
        ))}
        <label className="portrait-option portrait-option-none">
          <input type="radio" name="portrait" value="" defaultChecked={!current} />
          <span className="portrait-preview portrait-initials" aria-hidden="true">AB</span>
          <span>{t('Initials only', 'イニシャルのみ')}</span>
        </label>
      </div>
      <label className="button ghost portrait-upload">
        {photo ? t('Upload a different photo', '別の写真をアップロード') : t('Upload a photo', '写真をアップロード')}
        <input type="file" accept="image/*" className="sr-only" onChange={(e) => void upload(e)} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

/**
 * The resident's details, the staff member in charge and their family contact, as one set of
 * fields for both adding and editing. Read back with `readResidentForm`.
 */
export function ResidentFields({ resident, timeZone }: { resident?: Resident; timeZone?: string }) {
  const v = resident?.vulnerability;
  const family = resident?.family;
  const { demo, destinations, error } = useDemoDestinations();
  if (demo && !destinations) {
    return error ? <p className="error" role="alert">{error}</p> : <p className="meta">{t('Loading the test phones…', 'テスト用電話を読み込み中…')}</p>;
  }
  return (
    <>
      <fieldset>
        <legend>{t('Patient', '利用者')}</legend>
        {destinations && (
          <p className="meta">{t('Numbers are chosen from the registered test phones, whose holders have agreed to be rung.', '電話番号は、着信に同意した持ち主が登録したテスト用電話から選びます。')}</p>
        )}
        <div className="field-grid">
          <label>{t('Full name', '氏名')}<input name="name" required maxLength={100} defaultValue={resident?.name} /></label>
          <label>{t('Name Hachi should use', 'Hachi が呼ぶときの名前')}<input name="preferredName" required maxLength={50} defaultValue={resident?.preferredName} /></label>
          {destinations ? (
            <TestPhoneSelect name="phone" label={t('Mobile number', '携帯電話番号')} current={resident?.phone} required destinations={destinations} />
          ) : (
            <label>{t('Mobile number', '携帯電話番号')}<input name="phone" type="tel" required placeholder="+819012345678" spellCheck={false} defaultValue={resident?.phone} /></label>
          )}
          <label>{t('Daily call time', '毎日の電話の時刻')}
            <input name="callTime" type="time" step={60} required defaultValue={resident?.callTime ?? '10:00'} aria-describedby="call-time-hint" />
            <span id="call-time-hint" className="hint">{callTimeZoneLabel(resident?.timeZone ?? timeZone ?? 'Asia/Tokyo')} · {t('Set separately for each patient.', '利用者ごとに設定します。')}</span>
          </label>
          <label>{t('Language of the calls', '電話の言語')}
            <select name="language" defaultValue={resident?.language ?? 'ja'} disabled={Boolean(resident)} aria-describedby="language-hint">
              <option value="ja">{t('Japanese (日本語)', '日本語')}</option>
              <option value="en">{t('English', '英語 (English)')}</option>
            </select>
            <span id="language-hint" className="hint">
              {resident
                ? t('Fixed once the patient is added.', '利用者を登録したあとは変更できません。')
                : t(
                  'Family summaries use it too. It cannot be changed later, because changes in speech are compared with earlier calls.',
                  'ご家族向けの要約もこの言語になります。話し方の変化を以前の電話と比べるため、あとから変更できません。',
                )}
            </span>
          </label>
        </div>
        <PortraitField current={resident?.portrait} />
      </fieldset>
      <fieldset>
        <legend>{t('Circumstances used for ranking', '優先順位づけに使う生活状況')}</legend>
        <div className="checks">
          <label className="check"><input name="livesAlone" type="checkbox" defaultChecked={v?.livesAlone} />{t('Lives alone', '一人暮らし')}</label>
          <label className="check"><input name="hasCloseSupporter" type="checkbox" defaultChecked={v?.hasCloseSupporter} />{t('Has someone nearby', '近くに頼れる人がいる')}</label>
          <label className="check"><input name="needsCare" type="checkbox" defaultChecked={v?.needsCare} />{t('Needs care', '要介護')}</label>
        </div>
        <label><span>{t('Ongoing conditions, separated by commas', '持病（カンマ区切り）')} <span className="hint">{t('(optional)', '（任意）')}</span></span><input name="conditions" defaultValue={v?.chronicConditions.join(', ')} /></label>
        <label><span>{t('Household notes', '世帯についてのメモ')} <span className="hint">{t('(optional)', '（任意）')}</span></span><textarea name="householdNotes" rows={2} maxLength={1000} defaultValue={resident?.householdNotes} /></label>
      </fieldset>
      <StaffInChargeField resident={resident} />
      <fieldset>
        <legend>{t('Family member (optional)', 'ご家族（任意）')}</legend>
        <p className="meta">
          {t('If you add one, enter a name and a mobile number or an email address.', '登録する場合は、氏名と、携帯電話番号またはメールアドレスを入力してください。')}
          {resident && t(' Empty every field to remove the family contact; they will stop getting alerts.', 'すべての欄を空にすると家族の連絡先が削除され、通知が届かなくなります。')}
        </p>
        <div className="field-grid">
          <label>{t('Family name', 'ご家族の氏名')}<input name="familyName" maxLength={100} defaultValue={family?.name} /></label>
          <label>{t('Relationship', '続柄')}<input name="familyRelationship" maxLength={50} placeholder={t('Daughter', '長女')} defaultValue={family?.relationship} /></label>
          {destinations ? (
            <TestPhoneSelect name="familySms" label={t('Family mobile', 'ご家族の携帯電話')} current={family?.sms} required={false} destinations={destinations} />
          ) : (
            <label>{t('Family mobile', 'ご家族の携帯電話')}<input name="familySms" type="tel" placeholder="+819012345678" spellCheck={false} defaultValue={family?.sms} /></label>
          )}
          <label>{t('Family email', 'ご家族のメールアドレス')}<input name="familyEmail" type="email" spellCheck={false} defaultValue={family?.email} /></label>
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
