import { type RefObject, useContext, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { answerIntoView } from '../../components/intoView.ts';
import { ScreenScroll } from '../../components/Screen.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { ADULT } from './staffAgeWords.ts';

/** The required 18+ box over Send code (sc-206778). The step holds its state and reads the refusal out: the foot it sits in remounts as the keys move it. */
export function AdultConfirm({
  on,
  said,
  busy,
  onChange,
  boxRef,
  stopped,
  testID,
}: {
  on: boolean;
  said: string | null;
  busy: boolean;
  onChange: (on: boolean) => void;
  boxRef: RefObject<ViewInstance | null>;
  /** A new object for each press the box alone stopped: in a scroll, it comes into sight with its refusal. */
  stopped: object | null;
  testID: string;
}) {
  const scroll = useContext(ScreenScroll);
  const block = useRef<ViewInstance>(null);

  useEffect(
    () =>
      scroll == null || stopped == null
        ? undefined
        : answerIntoView(scroll, () => block.current, stopped),
    [scroll, stopped],
  );

  return (
    <View ref={block}>
      <Pressable
        ref={boxRef}
        style={styles.row}
        onPress={() => {
          if (!busy) onChange(!on);
        }}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on, disabled: busy }}
        accessibilityLabel={ADULT.confirm}
        accessibilityHint={said ?? undefined}
        testID={testID}
      >
        <View style={[styles.box, on && styles.boxOn, said != null && styles.boxWrong]}>
          {on && <Glyph name="tick" size={15} ink={tokens.colorInkOnDark} weight={3} />}
        </View>
        <Text size={tokens.typeBody.size} weight="medium" accessible={false} style={styles.words}>
          {ADULT.confirm}
        </Text>
      </Pressable>
      {said != null && (
        <Text size={tokens.typeBody.size} style={styles.said} testID={`${testID}.said`}>
          {said}
        </Text>
      )}
    </View>
  );
}

/** The host's line before they add or invite anyone (sc-206778): nothing to answer. */
export function AdultGuidance({ testID }: { testID: string }) {
  return (
    <Text size={tokens.typeBody.size} testID={testID}>
      {ADULT.guidance}
    </Text>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    minHeight: 48,
  },
  words: { flex: 1, minWidth: 0 },
  /** CheckMark's box: the build gives CheckMark a `wrong` and uses it. Its file loads expo-clipboard, which Welcome.test.tsx cannot. */
  box: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: tokens.colorFieldBorder,
    backgroundColor: tokens.colorCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccent },
  boxWrong: { borderColor: tokens.colorBroken },
  said: { color: tokens.colorBrokenText },
});
