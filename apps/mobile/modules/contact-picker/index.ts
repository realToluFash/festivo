import { requireOptionalNativeModule } from 'expo';

export interface PickedNumber {
  number: string;
  kind: 'mobile' | 'home' | 'work' | 'other';
  /** A label the person wrote themselves; empty for the phone's own labels, which Soirely words in its own language. */
  label: string;
}

/** Only what Soirely may keep of a contact, and the numbers to choose one from (sc-7579). */
export interface PickedContact {
  name: string;
  numbers: PickedNumber[];
  email: string | null;
}

interface ContactPicker {
  /** iOS, and Android 17 and later: the system picker, many at once, with no Contacts permission. Cancelled, none. */
  pickMany(): Promise<PickedContact[]>;
  /** Android: whether the system's Contact Picker exists on this phone (Android 17 and later). */
  canPickMany?(): boolean;
  /** Android: whether the Contacts permission was ever asked for, so a refusal is never asked again. */
  asked(): boolean;
  allowed(): boolean;
  ask(): Promise<boolean>;
  /** Android, once allowed: every contact, by name. */
  list(): Promise<PickedContact[]>;
  /** Android without the permission: the system's one-person picker, which hands over the number picked. */
  pickOne(): Promise<PickedContact | null>;
}

/** Absent from a build made before it was added. */
export const contactPicker = requireOptionalNativeModule<ContactPicker>('ContactPicker');
