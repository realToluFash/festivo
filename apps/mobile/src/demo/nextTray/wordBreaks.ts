import type { PlatformOSType } from 'react-native';
import { measuresAfterHyphens } from '../../layout/textSize.ts';

/** The narrowest a name column gets beside its control, so a short name never squeezes into a sliver (sc-125245). */
export const NAME_MIN = 128;

/** The words a name column is sized by on `os`, one per line: split at a space, and after a hyphen where `os` is measured there (sc-125245). */
export function wordsOf(name: string, os: PlatformOSType): string {
  const words = name.trim().replace(/\s+/g, '\n');
  return measuresAfterHyphens(os) ? words.replace(/-(?=\S)/g, '-\n') : words;
}
