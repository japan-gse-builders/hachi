import { t } from './i18n';

export const callTimeZoneLabel = (timeZone: string): string =>
  timeZone === 'Asia/Tokyo' ? t('Japan time (JST)', '日本時間（JST）') : timeZone.replaceAll('_', ' ');
