import { type Ref, useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Text as RNText,
  type TextInstance,
  type TextProps as RNTextProps,
  StyleSheet,
} from 'react-native';

import { faceFor, type WeightName } from './fonts.ts';

function useBoldText(): boolean {
  const [bold, setBold] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'ios') return undefined;
    void AccessibilityInfo.isBoldTextEnabled().then(setBold);
    const watch = AccessibilityInfo.addEventListener('boldTextChanged', setBold);

    return () => watch.remove();
  }, []);

  return bold;
}

/** Takes no `onPress`: a pressed Text crashes on the web, so wrap it in a Pressable. */
export function Text({
  weight = 'regular',
  size = 16,
  style,
  ...rest
}: Omit<RNTextProps, 'onPress' | 'onLongPress' | 'ref'> & {
  ref?: Ref<TextInstance> | undefined;
  weight?: WeightName;
  size?: number;
}) {
  const bold = useBoldText();

  return (
    <RNText
      {...rest}
      style={[styles.base, { fontFamily: faceFor(weight, bold), fontSize: size }, style]}
    />
  );
}

const styles = StyleSheet.create({
  base: { flexShrink: 1 },
});
