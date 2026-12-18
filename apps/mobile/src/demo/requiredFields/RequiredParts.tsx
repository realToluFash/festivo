import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { SelectBox } from '../../components/EventEdits.tsx';
import { EventNotice } from '../../components/EventNotice.tsx';
import { FieldError } from '../../components/Field.tsx';
import { Legend, SheetBody, SheetLayer } from '../../components/FormLayers.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { type Summary, spokenLabel } from './requiredFieldsRules.ts';

/** The one required mark every shared field label draws: the word in the pill Optional used to sit in. */
export function RequiredMark() {
  return (
    <View style={styles.mark} accessible={false} importantForAccessibility="no-hide-descendants">
      <Text size={tokens.typePill.size} weight="semibold" style={styles.markWords}>
        Required
      </Text>
    </View>
  );
}

/** The label row: the field's name, and the mark where the form's rules need a value now. */
export function RequiredHead({ label, required }: { label: string; required: boolean }) {
  return (
    <View style={styles.head} accessible accessibilityLabel={spokenLabel(label, required)}>
      <Text size={14} weight="semibold" accessible={false} style={styles.label}>
        {label}
      </Text>
      {required && <RequiredMark />}
    </View>
  );
}

export function MarkedField({
  label,
  required,
  error = null,
  help,
  children,
}: {
  label: string;
  required: boolean;
  error?: string | null;
  help?: string | undefined;
  children: ReactNode;
}) {
  return (
    <View style={styles.field}>
      <RequiredHead label={label} required={required} />
      {children}
      {error != null ? (
        <FieldError message={error} />
      ) : (
        help != null && (
          <Text size={13.5} weight="medium" style={[styles.secondary, styles.hint]}>
            {help}
          </Text>
        )
      )}
    </View>
  );
}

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

/** A date and a time in two boxes; the demo picks its sample moment where the product opens its picker. */
export function MomentField({
  label,
  required,
  date,
  time,
  onDate,
  onTime,
  testID,
}: {
  label: string;
  required: boolean;
  date: string | null;
  time: string | null;
  onDate: () => void;
  onTime: () => void;
  testID: string;
}) {
  return (
    <MarkedField label={label} required={required}>
      <View style={styles.moment}>
        <View style={styles.grow}>
          <SelectBox
            label={spokenLabel(`${label} date`, required)}
            value={date}
            placeholder="Date"
            onPress={onDate}
            testID={`${testID}.date`}
          />
        </View>
        <View style={styles.time}>
          <SelectBox
            label={spokenLabel(`${label} time`, required)}
            value={time}
            placeholder="Time"
            onPress={onTime}
            testID={`${testID}.time`}
          />
        </View>
      </View>
    </MarkedField>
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
  field: { gap: 7 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceSm },
  label: { lineHeight: 14 * 1.3 },
  mark: {
    minHeight: tokens.sizePill,
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceMd,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorInset,
  },
  markWords: { color: tokens.colorInk },
  secondary: { color: tokens.colorInkSecondary },
  hint: { lineHeight: 13.5 * 1.4 },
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
