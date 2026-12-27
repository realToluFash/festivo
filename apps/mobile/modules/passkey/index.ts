import { requireOptionalNativeModule } from 'expo';

export type PasskeySheetResult =
  { outcome: 'done'; credential: string } | { outcome: 'closed'; reason: string };

export type Biometry = 'faceId' | 'touchId' | 'none';

interface Passkey {
  biometry(): Biometry;
  /** The WebAuthn creation options as JSON, as the API writes them. */
  make(optionsJson: string): Promise<PasskeySheetResult>;
  use(optionsJson: string): Promise<PasskeySheetResult>;
}

/** Absent from a build made before it was added. */
export const passkeySheet = requireOptionalNativeModule<Passkey>('Passkey');
