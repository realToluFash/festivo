import { createContext, type Ref, useContext, useSyncExternalStore } from 'react';
import {
  Platform,
  Text as RNText,
  StyleSheet,
  type TextInstance,
  type TextProps as RNTextProps,
  useWindowDimensions,
} from 'react-native';

import { useBoldText } from '../theme/boldText.ts';
import { type Family, WEIGHTS, faced, type WeightName } from '../theme/fonts.ts';
import {
  capUnderTitle,
  drawnSize,
  lineFromLetters,
  scaledLineHeight,
  wholeLineHeight,
} from '../layout/textSize.ts';
import { tokens } from '../theme/tokens.ts';
import { subscribeTextLaidOut, textLayoutsAtNewScale } from './textLaidOut.ts';

/**
 * Text with a weight, and without the two shapes that crash on web.
 *
 * It takes `weight` and resolves it to `fontWeight`, and `faced()` turns the
 * weight into a face, so no screen ever writes a `fontFamily` — see
 * src/theme/fonts.ts. Every word is Instrument Sans;
 * `family="googleSans"` is for the words on Google's sign-in button alone.
 *
 * It deliberately does NOT accept `onPress`. A Text with an onPress crashed the
 * previous build on React Native Web, so the replacement is a Pressable with a
 * Text inside it. Omitting the prop here makes the wrong thing a type error
 * instead of a runtime crash on one platform.
 */
export interface TextProps extends Omit<RNTextProps, 'onPress' | 'onLongPress'> {
  weight?: WeightName;
  size?: number;
  muted?: boolean;
  family?: Family;
  /** Lines of whole points at the size it is drawn at, so a wrapping text's last line is never drawn clipped on the one above (sc-69816); a number is the line's height as a ratio of the size (sc-94081). */
  wholeLines?: boolean | number;
  /** Its style's line height is already spaced from the size its letters draw at, so it is drawn as given (sc-145604). */
  lineAsDrawn?: boolean;
  ref?: Ref<TextHandle> | undefined;
}

export type TextHandle = TextInstance;

/** The size a screen's title is drawn at: no text inside grows past it (sc-28812). */
export const TitleCap = createContext<number | null>(null);

export function Text({
  weight = 'regular',
  size = 16,
  muted = false,
  family = 'sans',
  wholeLines = false,
  lineAsDrawn = false,
  style,
  maxFontSizeMultiplier,
  ...rest
}: TextProps) {
  const { fontScale } = useWindowDimensions();
  const cap = useContext(TitleCap);
  const laidOut = useSyncExternalStore(subscribeTextLaidOut, textLayoutsAtNewScale);
  const bold = useBoldText();
  const multiplier =
    cap == null ? maxFontSizeMultiplier : capUnderTitle(cap, size, maxFontSizeMultiplier);
  const scales = rest.allowFontScaling !== false;
  const given = StyleSheet.flatten(style);
  const respaced =
    scales &&
    !lineAsDrawn &&
    given?.lineHeight != null &&
    lineFromLetters(Platform.OS, fontScale, given.fontSize ?? size, given.lineHeight, multiplier);
  const line = wholeLines === true ? undefined : wholeLines || undefined;

  return (
    <RNText
      // Native measures text again when the text size changes, but lays out nothing around it: a new text is laid out from the root down.
      // JavaScript's next commit puts back the texts it last laid out, so on Android a text made before the root has the new scale keeps the old size; it is made again once the root has it.
      key={`${fontScale}:${laidOut}`}
      style={faced(
        [
          styles.base,
          { fontWeight: WEIGHTS[weight], fontSize: size },
          wholeLines !== false && {
            lineHeight: scales
              ? scaledLineHeight(Platform.OS, fontScale, size, multiplier, line)
              : wholeLineHeight(size, drawnSize(size, fontScale, multiplier), line),
          },
          muted && styles.muted,
          style,
          respaced !== false && respaced !== given?.lineHeight && { lineHeight: respaced },
        ],
        family,
        bold,
      )}
      maxFontSizeMultiplier={multiplier}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  // Yoga leaves a child at its full width unless told to shrink, so a text beside another in a row would run off the screen rather than wrap.
  base: { flexShrink: 1, color: tokens.colorInk },
  muted: { color: tokens.colorInkSecondary },
});
