import { type RefObject, useRef, useState } from 'react';
import { Pressable, StyleSheet, type TextInputInstance, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { FieldBox, KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { HintedField } from '../HintedField.tsx';
import { useTextScale } from '../overviewStages/StageMarks.tsx';
import type { Speech } from '../replyBy/replyByWords.ts';

const INK2 = tokens.colorInkSecondary;
/** As the lists of Guests and Write to guests grow theirs. */
const LARGEST = 1.6;

export function PartSearch({
  label,
  typed,
  onTyped,
  off = false,
  fieldRef,
  speech,
  testID,
}: {
  label: string;
  typed: string;
  onTyped: (typed: string) => void;
  off?: boolean;
  fieldRef?: RefObject<TextInputInstance | null>;
  speech: Speech;
  testID: string;
}) {
  const mine = useRef<TextInputInstance>(null);
  const field = fieldRef ?? mine;
  const [focused, setFocused] = useState(false);
  const size = 17 * Math.min(useTextScale(), LARGEST);

  return (
    <FieldBox>
      <View
        style={[styles.box, focused && styles.focused, off && styles.off]}
        accessibilityRole="search"
      >
        <KitMark name="search" size={20} ink={INK2} weight={2.2} />
        <HintedField
          ref={field}
          value={typed}
          onChangeText={onTyped}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          hint={label}
          size={size}
          ink={INK2}
          editable={!off}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          allowFontScaling={false}
          style={[styles.field, { fontSize: size }]}
          accessibilityLabel={label}
          testID={testID}
        />
        {typed !== '' && !off && (
          <Pressable
            onPress={() => {
              onTyped('');
              field.current?.focus();
            }}
            style={({ pressed }) => [styles.clear, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={speech.t('eventsSearch.clearSearch')}
            testID={`${testID}.clear`}
          >
            <KitMark name="x" size={16} ink={INK2} weight={2.4} />
          </Pressable>
        )}
      </View>
    </FieldBox>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  off: { opacity: 0.5 },
  box: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 14,
    borderWidth: 2,
    borderColor: 'transparent',
    borderRadius: 12,
    backgroundColor: LOOK.soft,
  },
  focused: { borderColor: tokens.colorAccent },
  field: {
    minHeight: 40,
    paddingVertical: 0,
    paddingHorizontal: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: tokens.colorInk,
  },
  clear: { width: 44, height: 40, alignItems: 'center', justifyContent: 'center' },
});
