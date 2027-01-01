import { type ReactNode, useEffect, useRef } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { fieldFocused, fieldLeft, fieldReshaped } from '../../components/focusedField.ts';
import { Text } from '../../components/Text.tsx';
import { fieldOfWire } from '../../kit/messageField.ts';
import { hiddenBehind } from '../layerHooks.ts';
import { FIELD_BLANK, lineOf, tokenNames, tokenRuns } from './WriteField.tsx';
import { useParts } from './useWholeRows.ts';
import { MESSAGE } from './wholeRows.ts';
import type { Say } from './writeWords.ts';

/** A line that ends the words has no height until something is on it. */
const NO_WIDTH = '\u200b';

/** The words down to the caret, with all of the word it is in, for them to end on its line; null at the end. */
export function wordsToCaret(text: string, at: number | null): string | null {
  if (at == null || at >= text.length) return null;
  const words = text.slice(0, at) + (/^\S*/.exec(text.slice(at))?.[0] ?? '');

  return words === '' || words.endsWith('\n') ? words + NO_WIDTH : words;
}

/** The message’s field and its error. What the keys leave in sight is as far as the line the caret is on, and all of it once that is the last. */
export function CaretBox({
  t,
  wire,
  at,
  size,
  wrong,
  children,
}: {
  t: Say;
  wire: string;
  at: number | null;
  size: number;
  wrong: boolean;
  children: ReactNode;
}) {
  const sight = useRef<ViewInstance>(null);
  useEffect(() => {
    const mounted = sight.current;

    return () => fieldLeft(mounted);
  }, []);
  const { part } = useParts(MESSAGE);
  const names = tokenNames(t);
  const words = wordsToCaret(fieldOfWire(wire, names), at);
  const caret = part('box/caret');

  return (
    <View
      {...part('box')}
      onFocus={() => fieldFocused(sight.current)}
      onBlur={() => fieldLeft(sight.current)}
      style={styles.box}
    >
      {children}
      <View
        ref={sight}
        collapsable={false}
        pointerEvents="none"
        {...hiddenBehind(true)}
        onLayout={({ nativeEvent: { layout } }) => {
          const blank = words == null && wrong ? 0 : FIELD_BLANK;
          caret.onLayout({ nativeEvent: { layout: { ...layout, height: layout.height - blank } } });
          fieldReshaped(sight.current);
        }}
        style={words == null ? StyleSheet.absoluteFill : styles.toCaret}
        testID="demo.write.body.sight"
      >
        {words != null && (
          <Text
            allowFontScaling={false}
            size={size}
            lineAsDrawn
            style={{ lineHeight: lineOf(size) }}
          >
            {tokenRuns(words, names, size)}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 6 },
  toCaret: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingVertical: FIELD_BLANK,
    opacity: 0,
  },
});
