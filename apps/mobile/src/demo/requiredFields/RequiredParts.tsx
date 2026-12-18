import { type ReactNode, type RefObject, useContext, useEffect } from 'react';
import { Keyboard, Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { SelectBox } from '../../components/EventEdits.tsx';
import { EventNotice } from '../../components/EventNotice.tsx';
import { EventField } from '../../components/EventField.tsx';
import { Legend, SheetBody, SheetLayer } from '../../components/FormLayers.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { bringIntoView } from '../../components/intoView.ts';
import { ScreenScroll } from '../../components/Screen.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { type Summary, markOf } from './requiredFieldsRules.ts';

/** At the form's top after a refused save; each save mounts it again, so a screen reader hears it every time. */
export function MissingSummary({
  summary,
  attempt,
  shown,
}: {
  summary: Summary;
  attempt: number;
  shown?: RefObject<ViewInstance | null>;
}) {
  return (
    <View ref={shown} collapsable={false} testID="required.summary">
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

/** The whole field, label to error, which a refusal brings into view (sc-190501): the product's field takes no ref, so the demo measures this. */
export function Shown({
  shown,
  children,
}: {
  shown: RefObject<ViewInstance | null> | ((view: ViewInstance | null) => void) | undefined;
  children: ReactNode;
}) {
  return (
    <View ref={shown} collapsable={false}>
      {children}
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
  ring = null,
  shown,
  dateBox,
  timeBox,
  testID,
}: {
  label: string;
  required: boolean;
  date: string | null;
  time: string | null;
  error: string | null;
  onDate: () => void;
  onTime: () => void;
  ring?: 'date' | 'time' | null;
  shown?: RefObject<ViewInstance | null> | ((view: ViewInstance | null) => void) | undefined;
  dateBox?: RefObject<ViewInstance | null> | undefined;
  timeBox?: RefObject<ViewInstance | null> | undefined;
  testID: string;
}) {
  return (
    <Shown shown={shown}>
      <EventField label={label} optional={markOf(required)} error={error}>
        <View style={styles.moment}>
          <View style={styles.grow}>
            <Ringed on={ring === 'date'}>
              <SelectBox
                {...(dateBox == null ? {} : { ref: dateBox })}
                label={`${label}, Date`}
                value={date}
                placeholder="Date"
                wrong={error != null}
                onPress={onDate}
                testID={`${testID}.date`}
              />
            </Ringed>
          </View>
          <View style={styles.time}>
            <Ringed on={ring === 'time'}>
              <SelectBox
                {...(timeBox == null ? {} : { ref: timeBox })}
                label={`${label}, Time`}
                value={time}
                placeholder="Time"
                wrong={error != null}
                onPress={onTime}
                testID={`${testID}.time`}
              />
            </Ringed>
          </View>
        </View>
      </EventField>
    </Shown>
  );
}

/** The focus ring on a picker a refusal focused: 2pt accent, outside its red edge with 2pt between, so the refusal's red still shows (sc-190501). */
export function Ringed({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <View>
      {children}
      {on && <View pointerEvents="none" style={styles.ring} testID="refused.ring" />}
    </View>
  );
}

export interface Refusal {
  shown: RefObject<ViewInstance | null>;
  /** Kept in sight with the field where both fit: the summary at the form's top. */
  keep: RefObject<ViewInstance | null>;
  settled: () => void;
}

/** How long a refusal keeps bringing its field back: past the keys closing or opening, and the error line growing the field. */
const FOLLOW_MS = 900;
const SETTLE_MS = 450;

/** Brings a refused field wholly into sight above the keys, measured again once the keys have finished closing or opening, which the first measure cannot wait for (sc-190501). A field already wholly in sight holds the scroll. */
export function BringRefused({ refusal }: { refusal: Refusal | null }) {
  const scroll = useContext(ScreenScroll);

  useEffect(() => {
    if (refusal == null || scroll == null) return;
    const bring = () =>
      bringIntoView(scroll, refusal.shown.current, true, {
        aboveKeys: true,
        keep: refusal.keep.current,
      });
    const keys = [
      Keyboard.addListener('keyboardDidHide', bring),
      Keyboard.addListener('keyboardDidShow', bring),
    ];
    const first = requestAnimationFrame(bring);
    const settled = setTimeout(() => {
      bring();
      refusal.settled();
    }, SETTLE_MS);
    const done = setTimeout(() => keys.forEach((key) => key.remove()), FOLLOW_MS);

    return () => {
      cancelAnimationFrame(first);
      clearTimeout(settled);
      clearTimeout(done);
      keys.forEach((key) => key.remove());
    };
  }, [refusal, scroll]);

  return null;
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
  ring: {
    position: 'absolute',
    top: -4,
    right: -4,
    bottom: -4,
    left: -4,
    borderWidth: 2,
    borderRadius: tokens.radiusField + 4,
    borderColor: tokens.colorAccent,
  },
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
