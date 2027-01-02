import DateTimePicker from '@react-native-community/datetimepicker';
import { formatEventDate } from '@soirely/domain';
import { type ComponentProps, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type LayoutChangeEvent,
  Pressable as Scrim,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DayChoiceView } from '../../../modules/day-choice/index.ts';
import {
  AWAY,
  BUTTON_LEAST,
  OVER_BUTTON,
  SIDE,
  type Size,
  type Tall,
  bandsOf,
  breakable,
  calendarExpected,
  columnsOf,
  isBeside,
  layOut,
  longestDay,
  overCalendar,
  partsOf,
} from '../../kit/datePicker.ts';
import { pickedDate, pickedInto, pickerValue } from '../../kit/eventForm.ts';
import { longestWordAt } from '../../kit/longestWord.ts';
import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { tokens } from '../../theme/tokens.ts';
import { Measured } from '../Measured.tsx';
import type { Picking } from '../MomentPick.tsx';
import { useReadOut } from '../ReadOut.tsx';
import { useScreenReaderOn } from '../screenReaderFocus.ts';
import { useShellLayout } from '../settingsShell.ts';
import { useNoSwipeBack } from '../swipeBackHold.ts';
import { TapPressable } from '../TapPressable.tsx';
import { Text, TitleCap } from '../Text.tsx';
import { Covers, Edges, useScrolled } from './CalendarScroll.tsx';
import { focusOpener } from './opener.ts';
import { useMonthInView } from './useMonthInView.ts';

/** What a design demo opens the calendar on, in place of what its form would. */
export interface Begins {
  /** Pressed already. */
  day?: string;
  title?: string;
  /** Scrolled to its end. */
  atEnd?: true;
}

const ID = 'datePicker';
const TITLE = 18;
const TITLE_LINE = 1.25;
const WORDS = 15;
const WORDS_LINE = 1.2;
const SHOWN_BY_MS = 500;

type WordsProps = Omit<ComponentProps<typeof Text>, 'size' | 'weight' | 'wholeLines' | 'style'>;

function Title(props: WordsProps) {
  return (
    <Text size={TITLE} wholeLines={TITLE_LINE} weight="bold" style={styles.title} {...props} />
  );
}

function Day({ children, ...props }: Omit<WordsProps, 'children'> & { children: string }) {
  return (
    <Text
      size={WORDS}
      wholeLines={WORDS_LINE}
      weight="semibold"
      style={styles.figures}
      accessibilityLabel={children}
      {...props}
    >
      {breakable(children)}
    </Text>
  );
}

function DoneWords() {
  const { t } = useTranslation();

  return (
    <Text
      size={WORDS}
      wholeLines={WORDS_LINE}
      weight="semibold"
      accessible={false}
      style={styles.doneWords}
    >
      {t('eventForm.pickerDone')}
    </Text>
  );
}

/** iOS’s own calendar over a form’s date, given as much width as its card has and no more: what iOS lays out in that is all in the card. */
export function DatePickerCard({
  picking,
  locale,
  onClose,
  begins = null,
}: {
  picking: Picking;
  locale: string;
  onClose: () => void;
  begins?: Begins | null;
}) {
  const { t } = useTranslation();
  const { field, opensOn = field } = picking;
  const from = field.date === '' ? opensOn : field;
  const [held, setHeld] = useState(() =>
    pickerValue(begins?.day ?? from.date, from.time, new Date()),
  );
  const [chosen, setChosen] = useState(begins?.day != null);
  const next = pickedInto('date', held, from);
  const keeps = chosen || next.date === field.date;
  const done = () => {
    picking.take(next);
    onClose();
  };
  const dismiss = keeps ? done : onClose;
  const write = (day: string) =>
    picking.written?.(day) ?? formatEventDate(`${day}T12:00:00Z`, 'UTC', locale);
  const title = begins?.title ?? picking.title;

  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const screen = { width, height, insets, tablet: useShellLayout() !== 'phone' };
  const [given, setGiven] = useState<Size | null>(null);
  const calendar = given ?? calendarExpected(screen, fontScale);
  const [talls, setTalls] = useState<Readonly<Record<string, number>>>({});
  const line = TITLE * fontScale * TITLE_LINE;
  const columns = columnsOf(screen, fontScale, calendar.width);
  const turned = isBeside(screen);
  const [longest] = useState(() => longestDay(Number(next.date.slice(0, 4)), write));
  const tallOf = (part: string) => talls[part] ?? 0;
  const measured: Tall[] = columns.map((wide) => ({
    title: tallOf(`title.${wide}`),
    // On its side the title’s place is the same for every day, or choosing one could move the calendar.
    day: Math.max(tallOf(`day.${wide}`), turned ? tallOf(`longest.${wide}`) : 0),
    button: tallOf(`button.${wide}`),
    breaks:
      longestWordAt(TITLE * fontScale, title) > wide ||
      longestWordAt(WORDS * fontScale, partsOf(longest)) > wide,
  }));
  const overWide = overCalendar(fontScale);
  const laid = layOut(screen, calendar, measured, line, tallOf('title.over'));
  const { beside, titleScrolls, scrolls, pad, gap, shows, writesDay } = laid;
  const settled =
    given != null &&
    measured.every((tall) => tall.title > 0 && tall.button > 0) &&
    (!turned || tallOf('title.over') > 0);
  const [shown, setShown] = useState(false);
  if (settled && !shown) setShown(true);
  const month = useMonthInView(next.date, locale, calendar);
  const over = !titleScrolls ? 0 : beside ? tallOf('title.over') : (measured[0]?.title ?? 0);
  const content = (over === 0 ? 0 : over + gap) + calendar.height;
  const bands = bandsOf({
    title: over,
    gap,
    line,
    calendar: calendar.height,
    weeks: month.weeks,
  });
  const scroll = useRef<ScrollViewInstance>(null);
  const scrolled = useScrolled();
  const { moveTo } = scrolled;
  const placed = useRef('');
  const [said, setSaid] = useState<string | null>(null);
  const covered = scrolls && given != null && !month.wheels;
  // A screen reader scrolls to what it is on, and turns the month with no touch to follow it by.
  const reader = useScreenReaderOn();
  const end = begins?.atEnd === true && scrolls && shows != null ? content - shows : 0;

  useReadOut(said, { quietAtMount: true });
  useNoSwipeBack();
  useEffect(() => {
    const late = setTimeout(() => setShown(true), SHOWN_BY_MS);

    return () => clearTimeout(late);
  }, []);
  useEffect(() => focusOpener, []);
  useEffect(() => {
    const place = `${beside}.${scrolls}.${titleScrolls}`;
    if (!settled || placed.current === place) return;
    const y = placed.current === '' ? end : 0;
    placed.current = place;
    moveTo(y);
    scroll.current?.scrollTo({ y, animated: false });
  }, [settled, beside, scrolls, titleScrolls, end, moveTo]);

  const tell =
    (part: string) =>
    ({ nativeEvent }: LayoutChangeEvent) => {
      const { height: tall } = nativeEvent.layout;
      setTalls((was) => (was[part] === tall ? was : { ...was, [part]: tall }));
    };
  const picker = (
    <DateTimePicker
      value={held}
      mode="date"
      display="inline"
      timeZoneName="UTC"
      locale={locale}
      style={{ maxWidth: laid.calendarMost }}
      onChange={(_event, picked) => {
        if (picked == null) return;
        const day = pickedDate(picked);
        setHeld(picked);
        month.toDay(day);
        if (writesDay && day !== next.date) setSaid(write(day));
        if (DayChoiceView == null) setChosen(true);
      }}
    />
  );
  const heading = (
    <Title
      accessible
      accessibilityRole="header"
      accessibilityLanguage={picking.lang}
      testID={`${ID}.title`}
    >
      {title}
    </Title>
  );

  return (
    <TitleCap.Provider value={null}>
      <View
        style={[StyleSheet.absoluteFill, styles.scrim]}
        accessibilityViewIsModal
        onAccessibilityEscape={dismiss}
        testID={ID}
      >
        <Scrim
          style={StyleSheet.absoluteFill}
          onPress={dismiss}
          onAccessibilityTap={dismiss}
          accessibilityRole="button"
          accessibilityLabel={t(keeps ? 'eventForm.pickerDone' : 'toast.close')}
          testID={`${ID}.outside`}
        />
        <View style={[styles.space, { minHeight: insets.top + AWAY }]} pointerEvents="none" />
        <View
          style={[
            styles.card,
            { width: laid.width, paddingVertical: pad, gap },
            beside && styles.cardBeside,
            !shown && styles.unsettled,
          ]}
          collapsable={false}
          testID={`${ID}.card`}
        >
          {/* One calendar whichever way up the phone is: made again, it would open on the chosen day’s month. */}
          <View
            style={[
              beside ? { width: Math.min(calendar.width, laid.calendarMost) } : styles.across,
              shows != null && { height: shows },
            ]}
            collapsable={false}
          >
            <ScrollView
              ref={scroll}
              style={styles.scroll}
              contentContainerStyle={{ gap }}
              scrollEnabled={scrolls}
              bounces={false}
              showsVerticalScrollIndicator={false}
              scrollEventThrottle={16}
              onScroll={({ nativeEvent }) => moveTo(nativeEvent.contentOffset.y)}
              testID={`${ID}.scroll`}
            >
              {titleScrolls && (
                <View style={beside ? { width: overWide } : styles.sides}>{heading}</View>
              )}
              <View
                key="calendar"
                style={styles.calendar}
                collapsable={false}
                onLayout={({ nativeEvent: { layout } }) => {
                  if (layout.height === 0) return;
                  setGiven((was) =>
                    was?.width === layout.width && was.height === layout.height
                      ? was
                      : { width: layout.width, height: layout.height },
                  );
                }}
                {...month.touches}
                testID={`${ID}.calendar`}
              >
                {DayChoiceView == null ? (
                  picker
                ) : (
                  <DayChoiceView onChooseDay={() => setChosen(true)}>{picker}</DayChoiceView>
                )}
              </View>
              {covered && !reader && (
                <Covers {...{ bands, scrolled }} room={shows ?? 0} testID={`${ID}.cover`} />
              )}
            </ScrollView>
            <Edges
              {...{ bands, scrolled }}
              on={covered}
              room={shows ?? 0}
              content={content}
              testID={ID}
            />
          </View>
          <View style={beside ? styles.column : [styles.foot, { gap }]}>
            {!titleScrolls && (
              <ScrollView
                style={[styles.scroll, laid.titleMost != null && { maxHeight: laid.titleMost }]}
                scrollEnabled={(measured[laid.column]?.title ?? 0) > (laid.titleMost ?? 0)}
                testID={`${ID}.titleRoom`}
              >
                {heading}
              </ScrollView>
            )}
            <View style={beside ? styles.dayAndButton : { gap }}>
              {writesDay && (
                <Day accessible testID={`${ID}.day`}>
                  {write(next.date)}
                </Day>
              )}
              <TapPressable
                onPress={done}
                style={({ pressed }) => [styles.done, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={t('eventForm.pickerDone')}
                testID="events.pick.done"
              >
                <DoneWords />
              </TapPressable>
            </View>
          </View>
        </View>
        <View style={[styles.space, { minHeight: insets.bottom + AWAY }]} pointerEvents="none" />
        <Measured>
          {columns.map((wide, at) => (
            <View key={wide} style={{ width: wide }}>
              <View onLayout={tell(`title.${wide}`)} testID={`${ID}.measured.title.${at}`}>
                <Title>{title}</Title>
              </View>
              <View onLayout={tell(`day.${wide}`)} testID={`${ID}.measured.day.${at}`}>
                <Day>{write(next.date)}</Day>
              </View>
              <View onLayout={tell(`longest.${wide}`)} testID={`${ID}.measured.longest.${at}`}>
                <Day>{longest}</Day>
              </View>
              <View
                style={styles.done}
                onLayout={tell(`button.${wide}`)}
                testID={`${ID}.measured.button.${at}`}
              >
                <DoneWords />
              </View>
            </View>
          ))}
          {turned && (
            <View
              style={{ width: overWide }}
              onLayout={tell('title.over')}
              testID={`${ID}.measured.title.over`}
            >
              <Title>{title}</Title>
            </View>
          )}
        </Measured>
      </View>
    </TitleCap.Provider>
  );
}

const styles = StyleSheet.create({
  scrim: { alignItems: 'center', backgroundColor: tokens.scrimDialog },
  space: { flexGrow: 1, flexBasis: 0 },
  card: {
    flexShrink: 0,
    borderRadius: tokens.space3xl,
    backgroundColor: tokens.colorCard,
    boxShadow: '0 24px 60px rgba(13,13,18,0.28)',
  },
  cardBeside: { flexDirection: 'row-reverse', paddingHorizontal: SIDE },
  unsettled: { opacity: 0 },
  across: { alignSelf: 'stretch' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  sides: { paddingHorizontal: SIDE },
  calendar: { alignSelf: 'center' },
  column: { flex: 1, minWidth: 0, justifyContent: 'space-between', gap: 12 },
  foot: { paddingHorizontal: SIDE },
  dayAndButton: { gap: OVER_BUTTON, marginTop: 'auto' },
  done: {
    minHeight: BUTTON_LEAST,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    paddingHorizontal: SIDE,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorAccent,
  },
  doneWords: { color: tokens.colorInkOnDark, textAlign: 'center' },
  title: { letterSpacing: TITLE * -0.01 },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
});
