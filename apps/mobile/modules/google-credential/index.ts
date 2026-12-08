import { requireOptionalNativeModule } from 'expo';

export type GoogleCredentialResult =
  | { outcome: 'signedIn'; idToken: string }
  | { outcome: 'dismissed' }
  | { outcome: 'failed'; reason: string };

interface GoogleCredential {
  /** `serverClientId` is the web client, the token's audience; `nonceHash` the nonce's SHA-256 (hex). */
  signIn(serverClientId: string, nonceHash: string): Promise<GoogleCredentialResult>;
}

/** Android only, and absent from a build made before it was added. */
export const googleCredential = requireOptionalNativeModule<GoogleCredential>('GoogleCredential');
