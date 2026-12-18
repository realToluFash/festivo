import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { SelectBox } from '../../components/EventEdits.tsx';
import { EventNotice } from '../../components/EventNotice.tsx';
import { EventField } from '../../components/EventField.tsx';
import { Legend, SheetBody, SheetLayer } from '../../components/FormLayers.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { type Summary, markOf } from './requiredFieldsRules.ts';

/** At the form's top after a refused save; each save mounts it again, so a screen reader hears it every time. */
export function MissingSummary({ summary, attempt }: { summary: Summary; attempt: number }) {
  return (
    <View testID="required.summary">
      <EventNotice
        key={attempt}
        tone="broken"
        words={summary.title}
        body={summary.body}
        interrupts
      />
    </View>
  );
}

export function Part({ head, children }: { head: string; children: ReactNode }) {
  return (
    <View style={styles.part}>
      <Legend text={head} />
      {children}
    </View>
  );
}

/** A date and a time in two boxes under the product's EventField; the demo picks its sample moment where the product opens its picker. */
export function MomentField({
  label,
  required,
  date,
  time,
  error,
  onDate,
  onTime,
  testID,
}: {
  label: string;
  required: boolean;
  date: string | null;
  time: string | null;
  error: string | null;
  onDate: () => void;
  onTime: () => void;
  testID: string;
}) {
  return (
    <EventField label={label} optional={markOf(required)} error={error}>
      <View style={styles.moment}>
        <View style={styles.grow}>
          <SelectBox
            label={`${label}, Date`}
            value={date}
            placeholder="Date"
            wrong={error != null}
            onPress={onDate}
            testID={`${testID}.date`}
          />
        </View>
        <View style={styles.time}>
          <SelectBox
            label={`${label}, Time`}
            value={time}
            placeholder="Time"
            wrong={error != null}
            onPress={onTime}
            testID={`${testID}.time`}
          />
        </View>
      </View>
    </EventField>
  );
}

/** A picker's sheet over the focused screen: a tap picks and closes it, as a select does. */
export function choiceSheet(
  title: string,
  choices: readonly string[],
  value: string | null,
  onPick: (choice: string) => void,
  onClose: () => void,
): { layer: ReactNode; onClose: () => void } {
  return {
    layer: (
      <SheetLayer onClose={onClose} label="Cancel">
        <SheetBody
          title={title}
          close="Cancel"
          onClose={onClose}
          closeTestID="required.sheet.close"
        >
          <View>
            {choices.map((choice) => {
              const on = choice === value;

              return (
                <Pressable
                  key={choice}
                  onPress={() => onPick(choice)}
                  style={({ pressed }) => [
                    styles.option,
                    on && styles.lit,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={choice}
                  testID={`required.choice.${choice}`}
                >
                  <Text size={16} weight="semibold" accessible={false} style={styles.grow}>
                    {choice}
                  </Text>
                  {on && <Glyph name="tick" size={18} ink={tokens.colorAccentText} weight={2.6} />}
                </Pressable>
              );
            })}
          </View>
        </SheetBody>
      </SheetLayer>
    ),
    onClose,
  };
}

const styles = StyleSheet.create({
  part: { gap: tokens.spaceLg },
  moment: { flexDirection: 'row', gap: tokens.spaceSm },
  grow: { flex: 1, minWidth: 0 },
  time: { width: 120 },
  option: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: -10,
    paddingHorizontal: 10,
    borderRadius: tokens.radiusRow,
  },
  lit: { backgroundColor: tokens.colorAccentTint },
  pressed: { opacity: tokens.opacityPressed },
});
