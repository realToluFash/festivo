import { type ReactNode, type RefObject, useContext, useEffect, useRef } from 'react';
import {
  Keyboard,
  Pressable,
  StyleSheet,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';

import { SelectBox } from '../../components/EventEdits.tsx';
import { EventNotice } from '../../components/EventNotice.tsx';
import { EventField } from '../../components/EventField.tsx';
import { FocusEdge } from '../../components/Field.tsx';
import {
  fieldReshaped,
  focusedField,
  useFocusedFieldWatch,
  watchFocusedFieldTyped,
} from '../../components/focusedField.ts';
import { Legend, SheetBody, SheetLayer } from '../../components/FormLayers.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { keyboardTopNow } from '../../components/keyboardWatch.ts';
import { ScreenScroll, type ScreenScrollView } from '../../components/Screen.tsx';
import { Text } from '../../components/Text.tsx';
import { type InContent, shownAboveKeys } from '../../kit/keyboard.ts';
import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { type Summary, markOf, refusedOffset } from './requiredFieldsRules.ts';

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

/** Focus on a picker a refusal focused, drawn on its own edge by the kit, red because it is refused (sc-190501, sc-28849). */
export function Ringed({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <View>
      {children}
      {on && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="refused.ring">
          <FocusEdge wrong />
        </View>
      )}
    </View>
  );
}

/** At the accessibility text sizes a field with its label and help is taller than what the keys leave, so its box alone is kept in sight there; the help would come in its place. */
export function TypedBox({ children }: { children: ReactNode }) {
  const box = useRef<ViewInstance>(null);
  const watch = useFocusedFieldWatch(box);
  const alone = atAccessibilitySizes(useWindowDimensions().fontScale);

  return (
    <View
      ref={box}
      onLayout={watch.onLayout}
      onFocus={(event) => {
        if (!alone) return;
        event.stopPropagation();
        watch.onFocus();
      }}
      onBlur={(event) => {
        if (!alone) return;
        event.stopPropagation();
        watch.onBlur();
      }}
    >
      {children}
    </View>
  );
}

/** How long after a character the form may still be changing height for it. */
const TYPED_MS = 400;

/** For the form's onContentSizeChange: typing that clears an error shortens the notice above the field, which moves it without laying it out again. A pick made elsewhere moves nothing. */
export function useTypedStaysInSight(): () => void {
  const typedAt = useRef(-Infinity);
  useEffect(
    () =>
      watchFocusedFieldTyped(() => {
        typedAt.current = Date.now();
      }),
    [],
  );

  return () => {
    if (Date.now() - typedAt.current <= TYPED_MS) fieldReshaped(focusedField());
  };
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

type Laid = (at: InContent | null) => void;

function bringBoth(scroll: ScreenScrollView, { shown, keep }: Refusal, offset: number): void {
  const view = scroll.ref.current;
  const content = view?.getInnerViewRef();
  const host = view?.getNativeScrollRef();
  if (view == null || content == null || host == null) return;
  const lay = (part: ViewInstance | null, then: Laid) =>
    part == null
      ? then(null)
      : part.measureLayout(
          content,
          (_x, contentY, _w, height) => then({ contentY, height }),
          () => then(null),
        );

  lay(shown.current, (field) =>
    lay(keep.current, (summary) =>
      host.measureInWindow((_x, y, _w, height) => {
        if (field == null) return;
        const to = refusedOffset(
          {
            ...field,
            offset,
            shown: shownAboveKeys(keyboardTopNow(scroll.origin.current), { y, height }),
            margin: tokens.spaceLg,
          },
          summary,
        );
        if (to != null) view.scrollTo({ y: to, animated: true });
      }),
    ),
  );
}

/** Brings a refused field wholly into sight above the keys, measured again once the keys have finished closing or opening, which the first measure cannot wait for (sc-190501). A field already wholly in sight holds the scroll. */
export function BringRefused({ refusal }: { refusal: Refusal | null }) {
  const scroll = useContext(ScreenScroll);

  useEffect(() => {
    if (refusal == null || scroll == null) return;
    // Focus scrolls to the field by itself, and a field already in sight would leave the summary above it.
    const offset = scroll.offset.current;
    const bring = () => bringBoth(scroll, refusal, offset);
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
