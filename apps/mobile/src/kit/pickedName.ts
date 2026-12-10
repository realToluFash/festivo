import type { File } from 'expo-file-system';

import { documentName } from '../../modules/document-name/index.ts';

/** On Android a picked file's `name` is its content:// id, so the provider's display name is asked for first. */
export function pickedName(file: File): string {
  try {
    return documentName?.of(file.uri) ?? file.name;
  } catch {
    return file.name;
  }
}
