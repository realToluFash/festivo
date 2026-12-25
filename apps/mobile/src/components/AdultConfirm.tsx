import { type RefObject, useContext, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { tokens } from '../theme/tokens.ts';
import { answerIntoView } from './intoView.ts';
import { ScreenScroll } from './Screen.tsx';
import { CheckMark } from './SecurityTwoFactor.tsx';
import { Text } from './Text.tsx';

/** The required 18-or-older box over Send code (sc-206778). The step holds its state and reads the refusal out: the foot it sits in remounts as the keys move it. */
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
  const { t } = useTranslation();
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
        accessibilityLabel={t('staffAge.confirm')}
        accessibilityHint={said ?? undefined}
        testID={testID}
      >
        <CheckMark on={on} wrong={said != null} />
        <Text size={tokens.typeBody.size} weight="medium" accessible={false} style={styles.words}>
          {t('staffAge.confirm')}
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
  const { t } = useTranslation();

  return (
    <Text size={tokens.typeBody.size} testID={testID}>
      {t('staffAge.guidance')}
    </Text>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    minHeight: tokens.sizeHitPhonePrimary,
  },
  words: { flex: 1, minWidth: 0 },
  said: { color: tokens.colorBrokenText },
});
