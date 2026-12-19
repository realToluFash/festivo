import type { NotSentReason } from '@soirely/api-client';

export type NoteWidth = 'se' | 'android' | 'wide' | 'phone';
export type NoteLanguage = 'en' | 'fr';
export type NoteChannels = 'email' | 'both';

export const WIDTHS: readonly { key: NoteWidth; label: string }[] = [
  { key: 'se', label: 'iPhone SE, 375pt' },
  { key: 'android', label: 'Android, 360dp' },
  { key: 'wide', label: 'Wider, 600' },
  { key: 'phone', label: 'This phone' },
];

export const LANGUAGES: readonly { key: NoteLanguage; label: string }[] = [
  { key: 'fr', label: 'Français' },
  { key: 'en', label: 'English' },
];

export const CHANNELS: readonly { key: NoteChannels; label: string }[] = [
  { key: 'email', label: 'Email not sent only' },
  { key: 'both', label: 'Email not sent, and SMS' },
];

const STAGE: Record<Exclude<NoteWidth, 'phone'>, number> = { se: 375, android: 360, wide: 600 };

export function stageWidth(width: NoteWidth, phone: number): number {
  return width === 'phone' ? Math.round(phone) : STAGE[width];
}

function oneOf<Key extends string>(
  options: readonly { key: Key }[],
  raw: string | undefined,
  fallback: Key,
): Key {
  return options.find((option) => option.key === raw)?.key ?? fallback;
}

export const widthOf = (raw?: string) => oneOf(WIDTHS, raw, 'se');
export const languageOf = (raw?: string) => oneOf(LANGUAGES, raw, 'fr');
export const channelsOf = (raw?: string) => oneOf(CHANNELS, raw, 'email');
export const seenOf = (raw?: string) => raw === 'yes';

export interface NoteDelivery {
  channel: 'email' | 'sms';
  state: 'not_sent' | 'delivered';
  reason: NotSentReason | null;
}

/** A guest with a mobile number and no email address: the email is never sent, and the text reaches them when SMS was ticked (sc-189078). */
export function deliveriesOf(channels: NoteChannels): readonly NoteDelivery[] {
  const email: NoteDelivery = { channel: 'email', state: 'not_sent', reason: 'no_address' };

  return channels === 'both'
    ? [email, { channel: 'sms', state: 'delivered', reason: null }]
    : [email];
}
