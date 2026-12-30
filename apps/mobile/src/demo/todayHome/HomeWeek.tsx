import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useState } from 'react';

import { Text } from '../../components/Text.tsx';
import { useMeasuredAt } from '../../components/Title.tsx';
import { fitWidest } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import {
  AtFirstLine,
  CardHeading,
  Chevron,
  Hairline,
  StageCard,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { BOARD, jewelFill } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { Wording } from '../WholeLine.tsx';
import { CardLink, EventMark, SoftLine, StatePill, unheard } from './HomeParts.tsx';
import type { Opens } from './homePlaces.ts';
import {
  type AgendaDay,
  type AgendaRow,
  type Bar,
  type StripDay,
  agendaDone,
  agendaOf,
  nextToStart,
  stripOf,
} from './todayHomeRules.ts';
import type { HomeEvent } from './todayHomeSample.ts';
import type { Speech } from './todayHomeSpeech.ts';
import { barWords, dayHeadWords, nextUpWords, rowWords, stripDayWords } from './todayHomeWords.ts';

const SECONDARY = tokens.colorInkSecondary;
const DAYS = 7;
const DAY_LABEL = 12;
const DAY_LABEL_LEAST = 9;
const TIME_COLUMN = 52;
/** A long word may run this far into the room before the rule. */
const TIME_RUNS_ON = 4;
/** Between a name and its day, half of it before the dot. */
const DOT_ROOM = 12;
const DOT_GROWS = 3;
const LABELS = new Map<string, number>();

function Strip({
  days,
  bars,
  speech,
}: {
  days: readonly StripDay[];
  bars: readonly Bar[];
  speech: Speech;
}) {
  const { fontScale } = useWindowDimensions();
  const [wide, setWide] = useState(0);
  const side = useMarkSize(34);
  const words = days.map((day, index) => stripDayWords(day, index, bars, speech));
  const labels = words.map(({ label }) => label.toLocaleUpperCase());
  const start = DAY_LABEL * fontScale;
  const { widths, measure } = useMeasuredAt(start, labels, LABELS);
  const slot = wide / DAYS - tokens.spaceHair;
  const measured = wide > 0 && widths.every((width) => width != null);
  const size = measured
    ? fitWidest(DAY_LABEL_LEAST, start, Math.max(...widths.map(Number)), slot, 0)
    : DAY_LABEL;
  const circle = wide > 0 ? Math.min(side, slot) : side;

  return (
    <View style={styles.strip} onLayout={(event) => setWide(event.nativeEvent.layout.width)}>
      {measure}
      <View style={styles.days} testID="demo.todayHome.strip">
        {days.map(({ day, dots }, index) => {
          const today = index === 0;

          return (
            <View
              key={day}
              style={styles.day}
              accessible
              accessibilityLabel={words[index]?.said}
              testID={`demo.todayHome.strip.${day}`}
            >
              <Text
                size={size}
                weight="semibold"
                allowFontScaling={false}
                numberOfLines={1}
                accessible={false}
                style={{
                  color: today ? tokens.colorAccent : SECONDARY,
                  letterSpacing: size * 0.04,
                }}
              >
                {labels[index]}
              </Text>
              <View
                style={[
                  styles.number,
                  { width: circle, height: circle, borderRadius: circle / 2 },
                  today && jewelFill('violet'),
                ]}
              >
                <Words
                  size={16}
                  line={1.2}
                  weight="bold"
                  ink={today ? tokens.colorInkOnDark : tokens.colorInk}
                  figures
                  maxFontSizeMultiplier={circle / 34}
                >
                  {words[index]?.number}
                </Words>
              </View>
              <View style={styles.dots}>
                {dots.map(({ id, colours: [colour] }) => (
                  <View key={id} style={[styles.dot, { backgroundColor: colour }]} />
                ))}
              </View>
            </View>
          );
        })}
      </View>
      {bars.map((bar) => (
        <DaysBar key={bar.event.id} bar={bar} speech={speech} />
      ))}
    </View>
  );
}

/** The days an event of several lasts. Too large to be read in a day's width, its words are left to the rows. */
function DaysBar({ bar, speech }: { bar: Bar; speech: Speech }) {
  const big = useStacked();
  const tall = useMarkSize(24);
  const { event, start, span } = bar;
  const [colour] = event.colours;
  const { name, count } = barWords(bar, speech);
  const thin = count == null || big;

  return (
    <View {...unheard} style={styles.barLine} testID={`demo.todayHome.days.${event.id}`}>
      <View style={{ flex: start }} />
      <View
        style={[
          styles.bar,
          { flex: span },
          thin
            ? [styles.thin, { backgroundColor: colour }]
            : [
                styles.named,
                { minHeight: tall, borderLeftColor: colour, backgroundColor: `${colour}24` },
              ],
        ]}
      >
        {!thin && name != null && (
          <Words size={12.5} line={1.35} weight="semibold" numberOfLines={1} style={styles.shrink}>
            {name}
          </Words>
        )}
        {!thin && (
          <Words
            size={12.5}
            line={1.35}
            weight={name == null ? 'semibold' : 'medium'}
            ink={name == null ? tokens.colorInk : SECONDARY}
            figures
            numberOfLines={1}
            style={name != null && styles.fixed}
          >
            {name == null ? count : `· ${count}`}
          </Words>
        )}
      </View>
      <View style={{ flex: DAYS - start - span }} />
    </View>
  );
}

function DayHead({
  day,
  now,
  speech,
  opens,
}: {
  day: AgendaDay;
  now: Date;
  speech: Speech;
  opens: Opens;
}) {
  const big = useStacked();
  const { name, rest } = dayHeadWords(day, now, speech);

  return (
    <View
      ref={opens.from(`day.${day.day}`)}
      style={big ? styles.headStacked : styles.head}
      accessible
      accessibilityRole="header"
      accessibilityLabel={`${name}, ${rest}`}
    >
      <Words
        size={14}
        weight="bold"
        ink={day.days === 0 ? tokens.colorAccent : tokens.colorInk}
        figures
      >
        {name}
      </Words>
      <Words size={13} ink={SECONDARY} figures style={styles.shrink}>
        {big ? rest : `· ${rest}`}
      </Words>
    </View>
  );
}

/** Whose row it is, and which of its days. Where the day goes to the next line its dot is left out of sight. */
function Whose({ event, dayOf }: { event: string; dayOf: string | null }) {
  const lead = Math.round(DOT_ROOM * Math.min(Math.max(useTextScale(), 1), DOT_GROWS));
  const words = { size: 13, line: 1.35, ink: SECONDARY } as const;

  return (
    <View style={styles.whose}>
      <View style={[styles.wraps, { marginLeft: -lead }]}>
        <View style={[styles.whole, { paddingLeft: lead }]}>
          <Words {...words}>{event}</Words>
        </View>
        {dayOf != null && (
          <View style={[styles.whole, { paddingLeft: lead }]}>
            <Words {...words} weight="semibold" style={[styles.dayDot, { left: lead / 2 }]}>
              ·
            </Words>
            <Words {...words} weight="semibold" figures>
              {dayOf}
            </Words>
          </View>
        )}
      </View>
    </View>
  );
}

function Item({
  row,
  now,
  speech,
  opens,
}: {
  row: AgendaRow;
  now: Date;
  speech: Speech;
  opens: Opens;
}) {
  const big = useStacked();
  const column = useMarkSize(TIME_COLUMN);
  const { when, title, automatic, passed, event, dayOf, said } = rowWords(row, now, speech);
  const ink = passed == null ? tokens.colorInk : SECONDARY;
  const time = (
    <View style={big ? undefined : { width: column }}>
      <View style={!big && { width: column + TIME_RUNS_ON }}>
        {(big ? [when.join(' ')] : when).map((line) => (
          <Words key={line} size={14} line={1.4} weight="bold" ink={ink} figures>
            {line}
          </Words>
        ))}
      </View>
    </View>
  );

  return (
    <View
      ref={opens.from(`row.${row.key}`)}
      style={styles.item}
      accessible
      accessibilityLabel={said}
      testID={`demo.todayHome.row.${row.key}`}
    >
      {!big && time}
      <View style={[styles.rule, { backgroundColor: row.event.colours[0] }]} />
      <View style={styles.words}>
        {big && time}
        <View style={styles.title}>
          <Wording size={15} line={1.35} weight="semibold" ink={ink} style={styles.whole}>
            {title}
          </Wording>
          {automatic != null && <StatePill tone="plain">{automatic}</StatePill>}
          {passed != null && <StatePill tone="plain">{passed}</StatePill>}
        </View>
        <Whose event={event} dayOf={dayOf} />
      </View>
    </View>
  );
}

function NextUp({
  next,
  now,
  speech,
  opens,
}: {
  next: NonNullable<ReturnType<typeof nextToStart>>;
  now: Date;
  speech: Speech;
  opens: Opens;
}) {
  const big = useStacked();
  const mark = useMarkSize(36);
  const { name, when, said } = nextUpWords(next, now, speech);

  return (
    <Pressable
      ref={opens.from('nextUp')}
      onPress={() => opens.event(next.event, 'nextUp')}
      style={({ pressed }) => [styles.next, big && styles.fromTop, pressed && styles.pressed]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={said}
      testID="demo.todayHome.nextUp"
    >
      <AtFirstLine on={big} words={12} mark={mark}>
        <EventMark event={next.event} side={36} round={11} />
      </AtFirstLine>
      <View style={styles.words}>
        <Words size={12} weight="bold" ink={SECONDARY} tracking={0.05}>
          {speech.t('todayScreen.nextUp').toLocaleUpperCase()}
        </Words>
        {big ? (
          <Wording size={16} line={1.35} weight="semibold">
            {name}
          </Wording>
        ) : (
          <Words size={16} line={1.35} weight="semibold" numberOfLines={1}>
            {name}
          </Words>
        )}
        <Words size={14} line={1.35} ink={SECONDARY} figures>
          {when}
        </Words>
      </View>
      {!big && <Chevron />}
    </Pressable>
  );
}

/** Today and the six days after it: the strip, then what each day holds. */
export function HomeWeek({
  events,
  now,
  speech,
  opens,
}: {
  events: readonly HomeEvent[];
  now: Date;
  speech: Speech;
  opens: Opens;
}) {
  const { t, story } = speech;
  const agenda = agendaOf(events, now);
  const { days, bars } = stripOf(agenda, now);
  const empty = agenda.every(({ rows }) => rows.length === 0);
  const next = empty ? nextToStart(events, now) : null;
  const done = agendaDone(events, agenda, now);

  return (
    <StageCard testID="demo.todayHome.week">
      <CardHeading
        glyph="calendar"
        title={story('soon')}
        end={
          <CardLink
            label={t('todayScreen.tab.calendar')}
            onPress={opens.calendar}
            testID="demo.todayHome.calendar"
          />
        }
      />
      <Strip {...{ days, bars, speech }} />
      {empty && <SoftLine>{story('emptyWeek')}</SoftLine>}
      {!empty &&
        agenda.map((day) => (
          <View key={day.day} testID={`demo.todayHome.day.${day.day}`}>
            <DayHead {...{ day, now, speech, opens }} />
            {day.rows.map((row, index) => (
              <View key={row.key}>
                {index > 0 && <Hairline />}
                <Item {...{ row, now, speech, opens }} />
              </View>
            ))}
            {day.rows.length === 0 && <SoftLine>{t('todayScreen.nothingToday')}</SoftLine>}
            {day.days === 0 && done && (
              <SoftLine under testID="demo.todayHome.noMore">
                {story('noMore')}
              </SoftLine>
            )}
          </View>
        ))}
      {next != null && <NextUp {...{ next, now, speech, opens }} />}
    </StageCard>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1, minWidth: 0 },
  fixed: { flexShrink: 0 },
  whole: { maxWidth: '100%' },
  pressed: { opacity: tokens.opacityPressed },
  words: { flex: 1, minWidth: 0, gap: 1 },
  strip: { paddingTop: tokens.spaceXxs, paddingBottom: tokens.spaceMd },
  days: { flexDirection: 'row' },
  day: { flex: 1, alignItems: 'center', gap: tokens.spaceXxs },
  number: { alignItems: 'center', justifyContent: 'center' },
  dots: { height: 6, flexDirection: 'row', gap: 3 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  barLine: { flexDirection: 'row', marginTop: tokens.spaceXxs },
  bar: { minWidth: 0 },
  thin: { height: 8, borderRadius: 4 },
  named: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: tokens.spaceSm,
    borderLeftWidth: 3,
    borderRadius: tokens.radiusSmall,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'baseline',
    columnGap: tokens.spaceXs,
    paddingTop: tokens.spaceMd,
    paddingBottom: tokens.spaceHair,
  },
  headStacked: { paddingTop: tokens.spaceMd, paddingBottom: tokens.spaceHair },
  item: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceLg,
    paddingVertical: 7,
  },
  rule: { width: 3, alignSelf: 'stretch', borderRadius: 2 },
  title: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceSm,
    rowGap: tokens.spaceHair,
  },
  whose: { overflow: 'hidden', paddingBottom: tokens.spaceHair },
  wraps: { flexDirection: 'row', flexWrap: 'wrap' },
  dayDot: { position: 'absolute', top: 0 },
  next: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceSm,
    borderTopWidth: 1,
    borderTopColor: BOARD.colorHairline,
  },
  fromTop: { alignItems: 'flex-start' },
});
