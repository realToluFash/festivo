import type { TextStyle } from 'react-native';

/** The key Text is made again under: a new font scale, a new root layout at that scale, and on Android a new window size for a decorated text, whose underline or strike a rotated window's relayout drops for good (sc-150522). */
export function textRemountKey(
  os: string,
  given: TextStyle | null | undefined,
  at: { fontScale: number; laidOut: number; width: number; height: number },
): string {
  const scale = `${at.fontScale}:${at.laidOut}`;
  const decorated = given?.textDecorationLine != null && given.textDecorationLine !== 'none';

  return os === 'android' && decorated ? `${scale}:${at.width}x${at.height}` : scale;
}
