import { type ReactNode, useEffect } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';

/** A message a screen reader says as it appears. */
export function ReadOut({ words, children }: { words: string; children: ReactNode }) {
  useEffect(() => {
    if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(words);
  }, [words]);

  return <View role={Platform.OS === 'web' ? 'status' : undefined}>{children}</View>;
}
