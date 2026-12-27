import { requireOptionalNativeModule } from 'expo';

interface DocumentName {
  of(uri: string): string | null;
}

/** Android only, and absent from a build made before it was added. */
export const documentName = requireOptionalNativeModule<DocumentName>('DocumentName');
