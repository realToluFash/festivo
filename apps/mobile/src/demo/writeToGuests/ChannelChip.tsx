import type { ComponentProps } from 'react';
import { StyleSheet } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { PillWords } from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { TickBox } from './WriteParts.tsx';

/** A channel to tell guests by, ticked or not. */
export function ChannelChip({
  word,
  spoken = word,
  on,
  alone = false,
  over = false,
  reason,
  ...press
}: Omit<ComponentProps<typeof Pressable>, 'style' | 'children'> & {
  word: string;
  /** The word aloud, where what is drawn has more in it. */
  spoken?: string;
  on: boolean;
  /** In a card of its own, with no line of a form around it. */
  alone?: boolean;
  /** Its box stands over its word, which has the whole width. */
  over?: boolean;
  /** Why it stays ticked. As its value, which is read with hints off too. */
  reason?: string | undefined;
}) {
  return (
    <Pressable
      hitSlop={{ top: 2, bottom: 2 }}
      {...press}
      style={({ pressed }) => [
        styles.chip,
        alone && styles.chipAlone,
        over && styles.chipOver,
        on && styles.chipOn,
        alone && on && styles.chipFilled,
        pressed && styles.pressed,
      ]}
      accessibilityRole="checkbox"
      accessibilityLabel={spoken}
      {...(reason != null && { accessibilityValue: { text: reason } })}
      accessibilityState={{ checked: on, ...(press.disabled === true && { disabled: true }) }}
    >
      <TickBox on={on} small />
      <PillWords
        size={alone ? 15 : 14}
        line={1.25}
        weight="semibold"
        ink={on ? tokens.colorAccent : tokens.colorInk}
      >
        {word}
      </PillWords>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  chip: {
    minHeight: 43,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingLeft: 10,
    paddingRight: 12,
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  chipAlone: {
    minHeight: 44,
    gap: 7,
    paddingLeft: 11,
    paddingRight: 11,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  chipOver: {
    maxWidth: '100%',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 6,
    paddingVertical: 10,
  },
  chipOn: { borderColor: '#DBD4FC', backgroundColor: tokens.colorAccentTint },
  chipFilled: { borderColor: tokens.colorAccentTint },
});
