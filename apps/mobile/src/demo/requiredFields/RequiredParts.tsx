import {
  type ReactNode,
  type RefObject,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Keyboard, Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { SelectBox } from '../../components/EventEdits.tsx';
import { EventNotice } from '../../components/EventNotice.tsx';
import { EventField } from '../../components/EventField.tsx';
import { FocusEdge } from '../../components/Field.tsx';
import {
  fieldFocused,
  fieldLeft,
  fieldReshaped,
  focusedField,
  useFocusedFieldWatch,
  watchFocusedFieldTyped,
} from '../../components/focusedField.ts';
import { Legend, SheetBody, SheetLayer } from '../../components/FormLayers.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { keyboardTopNow } from '../../components/keyboardWatch.ts';
import { ScreenScroll, type ScreenScrollView, bothRefs } from '../../components/Screen.tsx';
import { Text } from '../../components/Text.tsx';
import { type InContent, shownAboveKeys } from '../../kit/keyboard.ts';
import { tokens } from '../../theme/tokens.ts';
import { offsetShowingRefused } from './formErrorRules.ts';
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

interface FieldAround {
  view: RefObject<ViewInstance | null>;
  /** Called as the whole field changes shape: its error came or went. */
  laid: Set<() => void>;
}

const Around = createContext<FieldAround | null>(null);

/** The whole field, label to error, which a refusal brings into view (sc-190501): the product's field takes no ref, so the demo measures this. */
export function Shown({
  shown,
  children,
}: {
  shown: RefObject<ViewInstance | null> | ((view: ViewInstance | null) => void) | undefined;
  children: ReactNode;
}) {
  const view = useRef<ViewInstance>(null);
  const [laid] = useState(() => new Set<() => void>());
  const around = useMemo(() => ({ view, laid }), [laid]);

  return (
    <View
      ref={bothRefs(view, shown)}
      collapsable={false}
      onLayout={() => laid.forEach((changed) => changed())}
    >
      <Around.Provider value={around}>{children}</Around.Provider>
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

/** The box typed in: the keys keep its whole field in sight, label to error, where the room above them holds it, else the box alone. */
export function TypedBox({ children }: { children: ReactNode }) {
  const box = useRef<ViewInstance>(null);
  const watch = useFocusedFieldWatch(box);
  const around = useContext(Around);
  const scroll = useContext(ScreenScroll);
  const typing = useRef(false);

  useEffect(() => {
    const whole = around?.view.current ?? null;
    const choose = () => {
      keepWhatFits(scroll, whole, box.current, typing);
    };
    const reshaped = () => {
      choose();
      fieldReshaped(whole);
    };
    const keys = [
      Keyboard.addListener('keyboardDidShow', choose),
      Keyboard.addListener('keyboardDidHide', choose),
    ];
    around?.laid.add(reshaped);
    scroll?.resized.add(choose);

    return () => {
      keys.forEach((key) => key.remove());
      around?.laid.delete(reshaped);
      scroll?.resized.delete(choose);
      fieldLeft(whole);
    };
  }, [around, scroll]);

  return (
    <View
      ref={box}
      {...watch}
      onFocus={(event) => {
        event.stopPropagation();
        typing.current = true;
        const whole = around?.view.current ?? box.current;
        keepWhatFits(scroll, whole, box.current, typing);
        if (focusedField() !== whole && focusedField() !== box.current) fieldFocused(whole);
      }}
      onBlur={(event) => {
        event.stopPropagation();
        typing.current = false;
        fieldLeft(around?.view.current ?? null);
        watch.onBlur();
      }}
    >
      {children}
    </View>
  );
}

/** Hands the keys' lift the whole field where it fits the sight above them, else its box. */
function keepWhatFits(
  scroll: ScreenScrollView | null,
  whole: ViewInstance | null,
  box: ViewInstance | null,
  typing: RefObject<boolean>,
): void {
  const view = scroll?.ref.current;
  const content = view?.getInnerViewRef();
  const host = view?.getNativeScrollRef();
  if (scroll == null || content == null || host == null || whole == null) return;
  whole.measureLayout(
    content,
    (_x, _y, _w, field) =>
      host.measureInWindow((_sx, y, _sw, height) => {
        const shown = shownAboveKeys(keyboardTopNow(scroll.origin.current), { y, height });
        const kept = field <= shown ? whole : box;
        if (typing.current && kept !== focusedField()) fieldFocused(kept);
      }),
    () => {},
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
  /** Shown with the field where both fit: the summary at the form's top. */
  summary: RefObject<ViewInstance | null>;
  /** The keys are going down, so the sight is measured only once they have: measured sooner, a field they cover would scroll when it need not. */
  closing?: boolean;
  settled: () => void;
}

/** How long a refusal keeps bringing its field back: past the keys closing or opening, and the error line growing the field. */
const FOLLOW_MS = 900;
const SETTLE_MS = 450;

/** Brings a refused field into sight above the keys, measured again once they have finished closing or opening. Each pass reckons from where the form sat as it was pressed, since an earlier pass, or the screen's own for the focused field, may have moved it (sc-190501). */
export function BringRefused({ refusal }: { refusal: Refusal | null }) {
  const scroll = useContext(ScreenScroll);

  useEffect(() => {
    if (refusal == null || scroll == null) return;
    const from = scroll.offset.current;
    const bring = () => bringRefused(scroll, refusal, from);
    const keys = [
      Keyboard.addListener('keyboardDidHide', bring),
      Keyboard.addListener('keyboardDidShow', bring),
    ];
    const first = refusal.closing === true ? null : requestAnimationFrame(bring);
    const settled = setTimeout(() => {
      bring();
      refusal.settled();
    }, SETTLE_MS);
    const done = setTimeout(() => keys.forEach((key) => key.remove()), FOLLOW_MS);

    return () => {
      if (first != null) cancelAnimationFrame(first);
      clearTimeout(settled);
      clearTimeout(done);
      keys.forEach((key) => key.remove());
    };
  }, [refusal, scroll]);

  return null;
}

function bringRefused(scroll: ScreenScrollView, { shown, summary }: Refusal, from: number): void {
  const view = scroll.ref.current;
  const content = view?.getInnerViewRef();
  const host = view?.getNativeScrollRef();
  const field = shown.current;
  if (view == null || content == null || host == null || field == null) return;
  const placed = (part: ViewInstance | null, then: (at: InContent | null) => void) =>
    part == null
      ? then(null)
      : part.measureLayout(
          content,
          (_x, contentY, _w, height) => then({ contentY, height }),
          () => then(null),
        );

  placed(field, (at) => {
    if (at == null) return;
    placed(summary.current, (above) =>
      host.measureInWindow((_x, y, _w, height) => {
        const to = offsetShowingRefused(
          {
            ...at,
            offset: from,
            shown: shownAboveKeys(keyboardTopNow(scroll.origin.current), { y, height }),
            margin: tokens.spaceLg,
          },
          above,
        );
        if (to != null && Math.abs(to - scroll.offset.current) > 1)
          view.scrollTo({ y: to, animated: true });
      }),
    );
  });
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
