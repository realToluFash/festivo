import {
  type ReactNode,
  type Ref,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
} from 'react';
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';

import type { TextFieldProps } from '../../components/Field.tsx';
import { readOut, sayThenMove } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { Words, useMarkSize, useStacked, useTextScale } from '../overviewStages/StageMarks.tsx';
import { PickBox } from '../replyBy/PickBox.tsx';
import { fieldDay } from '../replyBy/replyByLines.ts';
import type { Speech } from '../replyBy/replyByWords.ts';
import { Shown, TypedBox } from '../requiredFields/wholeField.tsx';
import { Wording } from '../WholeLine.tsx';
import { Card, ErrorLine, HelpLine, LinkButton } from '../writeToGuests/WriteParts.tsx';
import { DrawnField } from '../DrawnField.tsx';
import type { FormProps, Hold, Sent } from './partForm.ts';
import type { Field } from './partRules.ts';

const INK2 = tokens.colorInkSecondary;

export const FIELD_GAP = 6;

export const requiredWord = ({ t }: Speech): string => t('sso.requiredWord');

export function PartCard({
  dim = false,
  heading,
  children,
  testID,
}: {
  dim?: boolean;
  heading?: ReactNode;
  children: ReactNode;
  testID?: string;
}) {
  return (
    <Card
      style={[styles.card, heading != null && styles.headed, dim && styles.dim]}
      {...(testID != null && { testID })}
    >
      {heading}
      {children}
    </Card>
  );
}

/** Each field from its label to its error, for a page that brings a refused one into sight whole. */
export const FieldViews = createContext<Map<Field, ViewInstance> | null>(null);

function useFieldView(field: Field | undefined) {
  const views = useContext(FieldViews);

  return useCallback(
    (view: ViewInstance | null) => {
      if (views == null || field == null) return;
      if (view == null) views.delete(field);
      else views.set(field, view);
    },
    [views, field],
  );
}

export function Group({
  field,
  children,
  style,
}: {
  /** The field it is all of, where that is a box to press: one typed in keeps its own. */
  field?: Field;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const view = useFieldView(field);

  return (
    <View ref={view} collapsable={field == null} style={[styles.group, style]}>
      {children}
    </View>
  );
}

/** Read as one line where the boxes under it say no more than their own part, and by the field itself everywhere else. */
export function LabelRow({
  label,
  required = false,
  reads = false,
  onHigh,
  speech,
}: {
  label: string;
  required?: boolean;
  reads?: boolean;
  onHigh?: ((high: number) => void) | undefined;
  speech: Speech;
}) {
  const stacked = useStacked();
  const needed = requiredWord(speech);

  return (
    <View
      accessible={reads}
      onLayout={({ nativeEvent }) => onHigh?.(nativeEvent.layout.height)}
      {...(reads && { accessibilityLabel: required ? `${label}, ${needed}` : label })}
      style={[styles.label, stacked && styles.labelStacked]}
    >
      <View style={stacked ? styles.across : styles.grow}>
        <Wording size={15} weight="semibold">
          {label}
        </Wording>
      </View>
      {required && (
        <View style={styles.required}>
          <Words size={12} line={1.2} weight="semibold" ink={INK2}>
            {needed}
          </Words>
        </View>
      )}
    </View>
  );
}

export const sentTo = (sent: Sent | null, field: Field, first = false) =>
  sent != null && (sent.field === field || (first && sent.field === 'first')) ? sent : null;

export function useSentToBox(
  to: Sent | null,
  box: RefObject<ViewInstance | null>,
  show: FormProps['show'],
) {
  useEffect(() => {
    if (to == null) return undefined;
    show(box.current);
    const move = () => moveScreenReaderFocus(box.current);
    if (to.words != null) return sayThenMove(to.words, move);
    move();

    return undefined;
    // Only a new place to go to is news, not another way of scrolling there.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to]);
}

export function TypedField({
  field,
  first = false,
  sent,
  label,
  says = label,
  required = false,
  value,
  onChange,
  error = null,
  help,
  count,
  hold,
  bare = false,
  onLabel,
  fieldRef,
  speech,
  testID,
  ...rest
}: {
  field: Field;
  /** The top of its form. */
  first?: boolean;
  sent: Sent | null;
  label: string;
  says?: string;
  required?: boolean;
  value: string;
  onChange: (typed: string) => void;
  error?: string | null;
  help?: ReactNode;
  count?: string;
  hold: Hold;
  /** Its card says what it is. */
  bare?: boolean;
  onLabel?: (high: number) => void;
  fieldRef?: RefObject<TextInputInstance | null>;
  speech: Speech;
  testID: string;
} & Pick<
  TextFieldProps,
  | 'grows'
  | 'multiline'
  | 'placeholder'
  | 'autoCorrect'
  | 'autoCapitalize'
  | 'returnKeyType'
  | 'onSubmitEditing'
  | 'submitBehavior'
>) {
  const stacked = useStacked();
  const mine = useRef<TextInputInstance>(null);
  const own = fieldRef ?? mine;
  const to = sentTo(sent, field, first);
  const last = useRef(sent);
  const view = useFieldView(field);
  useEffect(() => {
    // A row brought back by Undo is not sent there again.
    if (sent === last.current) return undefined;
    last.current = sent;
    if (to == null) return undefined;
    if (to.words == null) {
      moveScreenReaderFocus(own.current);
      return undefined;
    }
    own.current?.focus();

    return readOut(to.words, { interrupts: true });
  }, [sent, to, own]);

  return (
    <>
      <Shown shown={view} style={styles.typed}>
        <TypedBox>
          <View style={styles.typed}>
            {!bare && (
              <LabelRow label={label} required={required} onHigh={onLabel} speech={speech} />
            )}
            <DrawnField
              {...rest}
              ref={own}
              value={value}
              onChangeText={onChange}
              placeholderTextColor={INK2}
              wrong={error != null}
              submitting={hold === 'held'}
              editable={hold !== 'locked'}
              accessibilityLabel={required ? `${says}, ${requiredWord(speech)}` : says}
              {...(error != null && { accessibilityHint: error })}
              {...(rest.multiline === true && { up: 12, style: styles.tall })}
              testID={testID}
            />
          </View>
        </TypedBox>
        {(error != null || count != null) && (
          <View style={[styles.under, stacked && styles.underStacked]}>
            {error != null && (
              <View style={!stacked && styles.grow}>
                <ErrorLine words={error} testID={`${testID}.error`} />
              </View>
            )}
            {count != null && (
              <View style={styles.count}>
                <Words
                  size={13}
                  line={1.4}
                  ink={INK2}
                  figures
                  accessible
                  testID={`${testID}.count`}
                >
                  {count}
                </Words>
              </View>
            )}
          </View>
        )}
      </Shown>
      {error == null && (typeof help === 'string' ? <HelpLine words={help} /> : help)}
    </>
  );
}

const NARROW = 380;
/** On a narrow phone every day of the year keeps to one line beside it. */
const TIME_WIDE = { narrow: 96, usual: 108 };
/** On a phone a day written in figures alone would break beside a time from here. */
const APART_FROM = 1.3;
const BOTH = { date: true, time: true };

export function MomentBoxes({
  field,
  sent,
  show,
  label,
  at,
  error = null,
  wrong = BOTH,
  hold,
  dateBox,
  timeBox,
  onDate,
  onTime,
  speech,
  testID,
}: {
  field: 'starts' | 'ends';
  label: string;
  at: { date: string; time: string };
  error?: string | null;
  wrong?: Readonly<Record<'date' | 'time', boolean>>;
  hold: Hold;
  dateBox: RefObject<ViewInstance | null>;
  timeBox: RefObject<ViewInstance | null>;
  onDate: () => void;
  onTime: () => void;
  testID: string;
} & Pick<FormProps, 'sent' | 'show' | 'speech'>) {
  const { t } = speech;
  const phone = useShellLayout() === 'phone';
  const large = useTextScale() > APART_FROM;
  const stacked = useStacked() || (phone && large);
  const { width } = useWindowDimensions();
  const wide = useMarkSize(width < NARROW ? TIME_WIDE.narrow : TIME_WIDE.usual);
  useSentToBox(
    sentTo(sent, field, field === 'starts'),
    error != null && !wrong.date ? timeBox : dateBox,
    show,
  );
  const box = (key: 'date' | 'time', part: string, shown: string | null) => ({
    says: `${label}, ${part}, ${shown ?? t('eventForm.notChosen')}`,
    shown,
    hint: part,
    error: wrong[key] ? error : null,
    off: hold !== 'none',
    greys: hold === 'held',
  });

  return (
    <View style={[styles.pair, stacked && styles.pairStacked]}>
      <PickBox
        ref={dateBox}
        {...box('date', t('eventForm.date'), at.date === '' ? null : fieldDay(speech, at.date))}
        glyph="calendar"
        onPress={onDate}
        style={!stacked && styles.grow}
        testID={`${testID}.date`}
      />
      <PickBox
        ref={timeBox}
        {...box('time', t('eventForm.time'), at.time || null)}
        glyph="clock"
        onPress={onTime}
        style={!stacked && { width: wide }}
        testID={`${testID}.time`}
      />
    </View>
  );
}

/** What a form did of its own accord, told where it did it. */
export function MovedLine({ words, testID }: { words: string; testID: string }) {
  return (
    <Words size={13} line={1.4} weight="semibold" figures accessible testID={testID}>
      {words}
    </Words>
  );
}

export interface Choice {
  key: string;
  title: string;
  line?: string | null;
}

export function ChoiceList({
  rows,
  value,
  least = 44,
  off = false,
  chosenRef,
  onPick,
  testID,
}: {
  rows: readonly Choice[];
  value: string;
  least?: number;
  off?: boolean;
  chosenRef?: Ref<ViewInstance>;
  onPick: (key: string) => void;
  testID: string;
}) {
  const mark = useMarkSize(20);

  return (
    <Card style={styles.list}>
      <View accessibilityRole="radiogroup">
        {rows.map(({ key, title, line }, at) => {
          const on = key === value;

          return (
            <View key={key} ref={on ? chosenRef : undefined} collapsable={false}>
              {at > 0 && <View style={styles.hair} />}
              <Pressable
                onPress={() => onPick(key)}
                disabled={off}
                style={({ pressed }) => [
                  styles.choice,
                  { minHeight: least },
                  pressed && styles.pressed,
                ]}
                accessibilityRole="radio"
                accessibilityLabel={line == null ? title : `${title}, ${line}`}
                accessibilityState={{ checked: on, disabled: off }}
                testID={`${testID}.${key}`}
              >
                <View style={[styles.grow, styles.said]}>
                  <Wording
                    size={17}
                    weight={on ? 'semibold' : 'regular'}
                    ink={off && !on ? INK2 : tokens.colorInk}
                  >
                    {title}
                  </Wording>
                  {line != null && (
                    <Wording size={13} line={1.4} ink={INK2}>
                      {line}
                    </Wording>
                  )}
                </View>
                {on && (
                  <KitMark
                    name="tick"
                    size={mark}
                    ink={off ? INK2 : tokens.colorAccent}
                    weight={2.4}
                  />
                )}
              </Pressable>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

export function NothingFound({
  words,
  clear,
  onClear,
  testID,
}: {
  words: string;
  clear: string;
  onClear: () => void;
  testID: string;
}) {
  const stacked = useStacked();

  return (
    <View style={[styles.nothing, stacked && styles.nothingStacked]} testID={testID}>
      <View style={!stacked && styles.shrink}>
        <Wording size={15} line={1.4} ink={INK2} accessible>
          {words}
        </Wording>
      </View>
      <LinkButton label={clear} onPress={onClear} testID={`${testID}.clear`} />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  pressed: { opacity: tokens.opacityPressed },
  card: { paddingTop: 8, paddingHorizontal: 15, paddingBottom: 6 },
  headed: { paddingTop: 14 },
  dim: { opacity: 0.55 },
  group: { gap: FIELD_GAP, paddingTop: 8, paddingBottom: 12 },
  typed: { gap: FIELD_GAP },
  label: { minHeight: 22, flexDirection: 'row', alignItems: 'center', gap: 8 },
  across: { alignSelf: 'stretch' },
  labelStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
  required: {
    flexShrink: 0,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 11,
    backgroundColor: LOOK.hair,
  },
  tall: { minHeight: 114, textAlignVertical: 'top' },
  under: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  underStacked: { flexDirection: 'column' },
  count: { marginLeft: 'auto' },
  pair: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  pairStacked: { flexDirection: 'column' },
  list: { paddingVertical: 4, paddingHorizontal: 15 },
  hair: { height: 1, backgroundColor: LOOK.hair },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  said: { gap: 2 },
  nothing: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 4,
  },
  nothingStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
});
