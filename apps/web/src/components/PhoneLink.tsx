import type { ReactNode } from 'react';
import { isMaskedPhone, phoneDisplay } from '../format';
import { t } from '../i18n';

/**
 * A number to tap and dial. A masked one (a demo organization) cannot be dialled, so it is shown as
 * text, without the button look that would promise it can.
 */
export function PhoneLink({ phone, className, children }: { phone: string; className?: string; children?: ReactNode }) {
  if (isMaskedPhone(phone)) return <span>{children ? <>{children}{t(': ', '：')}{phoneDisplay(phone)}</> : phoneDisplay(phone)}</span>;
  return <a className={className} href={`tel:${phone}`}>{children ?? phoneDisplay(phone)}</a>;
}
