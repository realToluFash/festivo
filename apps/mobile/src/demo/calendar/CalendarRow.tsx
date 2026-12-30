import { StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  AtFirstLine,
  Chevron,
  DottedParts,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { BOARD, jewelFill } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { Wording } from '../WholeLine.tsx';
import { dayInTwo, rowHours, shortDay } from './calendarSpeech.ts';
import type { Row } from './dayRules.ts';
import { type Reading, type RowWords, rowWords } from './rowWords.ts';

const colourOf = (row: Row) =>
  row.kind === 'event'
    ? row.event.colour
    : row.kind === 'milestone'
      ? row.milestone.event.colour
      : tokens.colorAccent;

/** The hours' column. */
const HOUR = 52;

function Chip({ words, look }: NonNullable<RowWords['chip']>) {
  const now = look === 'now';
  const ink = now
    ? tokens.colorInkOnDark
    : look === 'yours'
      ? BOARD.colorReplyMaybeInk
      : tokens.colorInkSecondary;

  return (
    <View
      style={[
        styles.chip,
        now ? jewelFill('ruby') : look === 'yours' ? styles.chipYours : styles.chipQuiet,
      ]}
    >
      {now && <View style={styles.nowDot} />}
      <Words size={12.5} line={1.2} weight={now ? 'bold' : 'semibold'} ink={ink}>
        {words}
      </Words>
    </View>
  );
}

/** When it is: at the head of the row, or over its title at the largest text, where it is one line. */
function Hour({ row, reading }: { row: Row; reading: Reading }) {
  const { speech, today } = reading;
  const width = useMarkSize(HOUR);
  const look = { size: 14, line: 1.4, weight: 'bold', figures: true } as const;
  if (useStacked()) {
    const words =
      row.clock == null && row.kind !== 'event'
        ? shortDay(row.day, today, speech.language)
        : rowHours(row, speech);

    return <Words {...look}>{words}</Words>;
  }
  const until = row.kind === 'event' ? row.until : null;
  if (row.clock != null)
    return (
      <View style={{ width }}>
        <Words {...look}>{row.clock}</Words>
        {until != null && (
          <Words {...look} weight="medium" ink={tokens.colorInkSecondary}>
            {until}
          </Words>
        )}
      </View>
    );
  if (row.kind === 'event')
    return (
      <View style={{ width }}>
        <Words {...look} style={styles.close}>
          {speech.t('todayScreen.allDay').replace(' ', '\n')}
        </Words>
      </View>
    );

  return (
    <View style={{ width }}>
      {dayInTwo(row.day, speech.language).map((part) => (
        <Words key={part} {...look} numberOfLines={1} style={styles.close}>
          {part}
        </Words>
      ))}
    </View>
  );
}

function YourHours({
  yours: { city, words, single },
  narrow,
}: {
  yours: NonNullable<RowWords['yours']>;
  narrow: boolean;
}) {
  const globe = useMarkSize(13);

  return (
    <View style={styles.yours}>
      <AtFirstLine on words={13} line={1.35} mark={globe}>
        <Glyph name="globe" size={globe} ink={tokens.colorInkSecondary} weight={2.2} />
      </AtFirstLine>
      <Wording size={13} line={1.35} weight="medium" figures style={styles.shrink}>
        {`${city}${single && narrow ? '\n' : ' · '}${words}`}
      </Wording>
    </View>
  );
}

function Due({ due: { words, late } }: { due: NonNullable<RowWords['due']> }) {
  const clock = useMarkSize(14);
  const stacked = useStacked();
  const ink = late ? tokens.colorBrokenText : tokens.colorInk;
  if (!late && !stacked)
    return (
      <View style={styles.today}>
        <Words size={12.5} line={1.2} weight="bold">
          {words}
        </Words>
      </View>
    );

  return (
    <View style={styles.due}>
      {late && (
        <AtFirstLine on words={13.5} line={1.35} mark={clock}>
          <Glyph name="clock" size={clock} ink={tokens.colorBrokenText} weight={2.4} />
        </AtFirstLine>
      )}
      <Words size={13.5} line={1.35} weight="semibold" ink={ink} figures style={styles.shrink}>
        {words}
      </Words>
    </View>
  );
}

/** One thing on a day: when it is, whose colour it wears, what it says, and the way to it. */
export function CalendarRow({
  row,
  first,
  narrow,
  reading,
  onOpen,
}: {
  row: Row;
  first: boolean;
  /** A phone, or the panel beside the month: the reader's own hour goes under its city. */
  narrow: boolean;
  reading: Reading;
  onOpen: (row: Row) => void;
}) {
  const stacked = useStacked();
  const people = useMarkSize(16);
  const { title, chip, below, after, due, yours, aloud } = rowWords(row, reading);
  const under = [below, after].filter((part) => part != null);

  return (
    <Pressable
      onPress={() => onOpen(row)}
      style={({ pressed }) => [styles.row, !first && styles.ruled, pressed && styles.pressed]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={aloud}
      testID={`calendar.row.${row.key}`}
    >
      {!stacked && <Hour row={row} reading={reading} />}
      <View style={[styles.stripe, { backgroundColor: colourOf(row) }]} />
      <View style={styles.words}>
        {stacked && <Hour row={row} reading={reading} />}
        <View style={styles.titles}>
          <View style={styles.title}>
            {row.kind === 'meeting' && (
              <AtFirstLine on words={15} line={1.35} mark={people}>
                <Glyph name="users" size={people} ink={tokens.colorAccent} weight={2.4} />
              </AtFirstLine>
            )}
            <Wording size={15} line={1.35} weight="semibold" style={styles.shrink}>
              {title}
            </Wording>
          </View>
          {chip != null && <Chip {...chip} />}
        </View>
        {under.length > 0 && (
          <DottedParts
            parts={under}
            size={13}
            after={row.kind === 'event' ? 'semibold' : 'medium'}
          />
        )}
        {yours != null && <YourHours yours={yours} narrow={narrow} />}
        {due != null && <Due due={due} />}
      </View>
      <View style={styles.chevron}>
        <Chevron />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceSm,
  },
  ruled: { borderTopWidth: 1, borderTopColor: BOARD.colorHairline },
  close: { marginRight: -tokens.spaceSm },
  stripe: { width: 3, alignSelf: 'stretch', borderRadius: 2 },
  words: { flex: 1, minWidth: 0, gap: 1 },
  titles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceSm,
    rowGap: tokens.spaceHair,
  },
  title: { flexDirection: 'row', maxWidth: '100%', flexShrink: 1, gap: tokens.spaceXs },
  chip: {
    minHeight: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: tokens.spaceSm,
    borderRadius: 11,
  },
  chipQuiet: { backgroundColor: tokens.colorNeutralFill },
  chipYours: { backgroundColor: BOARD.colorReplyMaybeFill },
  nowDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: tokens.colorInkOnDark },
  yours: { flexDirection: 'row', gap: 5, marginTop: tokens.spaceHair },
  due: { flexDirection: 'row', gap: tokens.spaceXxs },
  today: {
    alignSelf: 'flex-start',
    minHeight: 22,
    justifyContent: 'center',
    marginTop: tokens.spaceHair,
    paddingHorizontal: tokens.spaceSm,
    borderRadius: 11,
    backgroundColor: tokens.colorNeutralFill,
  },
  chevron: { alignSelf: 'center' },
});
