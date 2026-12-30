import type { HoursRow } from '@soirely/api-client';
import { type Ref, type RefObject, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';

import { TextField } from '../../components/Field.tsx';
import { useFocusedFieldWatch } from '../../components/focusedField.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { type TimeProblem, type TimesDraft } from '../../kit/staffHours.ts';
import { tokens } from '../../theme/tokens.ts';
import { FormHeading, PlainCard } from '../addingGuests/AddingGuestsFormParts.tsx';
import { KitMark } from '../coverEditor/CoverEditorKit.tsx';
import { said } from '../guestPage/GuestPageParts.tsx';
import { Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { fieldDay } from '../replyBy/replyByLines.ts';
import type { Speech } from '../replyBy/replyByWords.ts';
import { Wording } from '../WholeLine.tsx';
import { ErrorLine, HelpLine } from '../writeToGuests/WriteParts.tsx';
import { type Side, dateAt, recordedLines, timeAt } from './hoursWords.ts';

const INK2 = tokens.colorInkSecondary;
const NARROW = 380;
/** On a narrow phone a day with its year keeps to one line beside it. */
const TIME_WIDE = { narrow: 108, usual: 120 };

/** `held` while a save is on its way: what has the cursor keeps it and takes nothing. `waits` until the latest times are read. */
export type Hold = 'none' | 'held' | 'waits';

export function TimeGroup({
  side,
  row,
  draft,
  problem,
  hold,
  unavailable = false,
  speech,
  heading,
  dateBox,
  timeBox,
  onDate,
  onTime,
  onReturn,
  testID,
}: {
  side: Side;
  row: HoursRow;
  draft: TimesDraft;
  problem: TimeProblem | null;
  hold: Hold;
  /** Recorded since, at a time not read yet. */
  unavailable?: boolean;
  speech: Speech;
  heading?: Ref<TextHandle>;
  dateBox: RefObject<ViewInstance | null>;
  timeBox: RefObject<TextInputInstance | null>;
  onDate: () => void;
  onTime: (time: string) => void;
  onReturn: () => void;
  testID: string;
}) {
  const { t } = speech;
  const stacked = useStacked();
  const block = useRef<ViewInstance>(null);
  const watch = useFocusedFieldWatch(block);
  const mark = useMarkSize(18);
  const { width } = useWindowDimensions();
  const wide = useMarkSize(width < NARROW ? TIME_WIDE.narrow : TIME_WIDE.usual);
  const [first] = useState(() => timeAt(draft, side));
  const name = t(side === 'in' ? 'staffHours.clockIn' : 'staffHours.clockOut');
  const recorded = recordedLines(speech, row, unavailable)[side];
  const error = problem == null ? null : t(`staffHours.${problem}`);
  const atDate = problem === 'long' ? error : null;
  const atTime = problem === 'long' ? null : error;
  const day = fieldDay(speech, dateAt(draft, side));
  const help = t('staffHours.timeHelp');

  return (
    <PlainCard>
      <FormHeading glyph="clock" title={name} titleRef={heading} />
      <View style={styles.recorded}>
        <Wording size={13} line={1.4} ink={INK2} accessible>
          {recorded}
        </Wording>
      </View>
      <View style={[styles.pair, stacked && styles.pairStacked]}>
        <View style={[styles.part, !stacked && styles.grow]}>
          <Wording size={15} weight="semibold">
            {t('staffHours.date')}
          </Wording>
          <Pressable
            ref={dateBox}
            onPress={onDate}
            disabled={hold !== 'none'}
            style={({ pressed }) => [
              styles.box,
              atDate != null && styles.boxWrong,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`${t('staffHours.dateLabel', { field: name })}, ${day}`}
            {...(atDate != null && { accessibilityHint: atDate })}
            accessibilityState={{ disabled: hold !== 'none' }}
            testID={`${testID}.date`}
          >
            <Words size={17} line={1.2} figures style={styles.grow}>
              {day}
            </Words>
            <KitMark name="calendar" size={mark} ink={INK2} weight={2} />
          </Pressable>
          {atDate != null && <ErrorLine words={atDate} testID={`${testID}.date.error`} />}
        </View>
        <View
          ref={block}
          {...watch}
          collapsable={false}
          style={[styles.part, !stacked && { width: wide }]}
        >
          <Wording size={15} weight="semibold">
            {t('staffHours.time')}
          </Wording>
          <TextField
            ref={timeBox}
            value={timeAt(draft, side)}
            onChangeText={onTime}
            wrong={atTime != null}
            submitting={hold === 'held'}
            editable={hold !== 'waits'}
            keyboardType="numbers-and-punctuation"
            autoCorrect={false}
            spellCheck={false}
            selectTextOnFocus={first !== ''}
            returnKeyType={side === 'in' ? 'next' : 'done'}
            submitBehavior={side === 'in' ? 'submit' : 'blurAndSubmit'}
            onSubmitEditing={onReturn}
            accessibilityLabel={`${name}, ${t('staffHours.time')}`}
            accessibilityHint={said([atTime, recorded, help])}
            style={[styles.typed, atTime != null && styles.typedWrong]}
            testID={`${testID}.time`}
          />
          {atTime == null ? (
            <HelpLine words={help} />
          ) : (
            <ErrorLine words={atTime} testID={`${testID}.time.error`} />
          )}
        </View>
      </View>
    </PlainCard>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  recorded: { paddingTop: 6 },
  pair: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingTop: 8 },
  pairStacked: { flexDirection: 'column', alignItems: 'stretch', gap: 16 },
  part: { gap: 6 },
  box: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: tokens.colorFieldBorder,
    borderRadius: tokens.radiusField,
    backgroundColor: tokens.colorCard,
  },
  boxWrong: { borderWidth: 2, paddingHorizontal: 12, borderColor: tokens.colorBroken },
  typed: {
    minHeight: 48,
    paddingVertical: 8,
    paddingHorizontal: 13,
    borderColor: tokens.colorFieldBorder,
    borderRadius: tokens.radiusField,
    backgroundColor: tokens.colorCard,
    fontSize: 17,
    fontVariant: ['tabular-nums'],
  },
  typedWrong: { borderWidth: 2, paddingHorizontal: 12, borderColor: tokens.colorBroken },
});
