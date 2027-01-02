import {
  EVENTS_PRESETS,
  EVENT_TYPES,
  type EventsFilters,
  type EventsWhen,
  NO_EVENTS_FILTERS,
  filtered,
  wallDay,
  whenSpan,
  withHostToggled,
  withTypeToggled,
} from '@soirely/domain';
import { type ReactNode, type Ref, type RefObject, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glyph } from '../../components/Glyph.tsx';
import { SETTLED_MS } from '../../components/intoView.ts';
import { useReadOut } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import {
  type Anchor,
  AnchoredMenu,
  useAnchorFollowsTurn,
} from '../../components/SummaryOverlays.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { PickerLayer, type Picking, pick, rememberOpener } from '../datePicker/MomentPick.tsx';
import { useArrival } from '../layerHooks.ts';
import {
  AtFirstLine,
  Hairline,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { READER_ZONE } from '../todayHome/todayHomeRules.ts';
import { type Speech, shortDay } from '../todayHome/todayHomeSpeech.ts';
import { Wording } from '../WholeLine.tsx';
import { LayerBody, Over } from '../writeToGuests/WriteLayer.tsx';
import { BarPill, SheetBar } from '../writeToGuests/WriteParts.tsx';
import { type RangeFault, rangeFault } from './eventsHomeRules.ts';
import type { Level } from './eventsHomeStates.ts';
import { filterWords, stillWords, story } from './eventsHomeWords.ts';
import { RAISED, TextAction, useWidest } from './EventsParts.tsx';

type Down = Exclude<Level, 'top'>;

const TITLE = {
  top: 'eventsSearch.filter',
  type: 'eventsSearch.type',
  when: 'eventsSearch.when',
  hosts: 'eventsSearch.hostedBy',
} as const satisfies Record<Level, string>;

const PRESET_WORDS = {
  any: 'eventsSearch.anyTime',
  week: 'eventsSearch.thisWeek',
  month: 'eventsSearch.thisMonth',
  next3: 'eventsSearch.next3Months',
} as const;

const PRESETS = ['any', ...EVENTS_PRESETS] as const;
const FIRST_DAY = 1;
const MENU_WIDE = 272;
const MENU_PAD = tokens.spaceXs;
const SHEET_FOOT = 28;

export interface Dates {
  from: string;
  to: string;
}

const datesOf = (when: EventsWhen): Dates | null =>
  when.kind === 'between' ? { from: when.from, to: when.to } : null;

/** What the filter is asked for: the level it is at, and the dates typed for Between dates, which apply only once they make a range. */
function useFilterParts({
  filters,
  level: opensAt,
  typed,
  now,
  onFilters,
}: {
  filters: EventsFilters;
  level: Level;
  typed: Dates | null;
  now: Date;
  onFilters: (filters: EventsFilters) => void;
}) {
  const [level, setLevel] = useState(opensAt);
  const [cameFrom, setCameFrom] = useState<Down | null>(null);
  const [dates, setDates] = useState(() => typed ?? datesOf(filters.when));
  const today = wallDay(now, READER_ZONE);
  const put = (next: Dates) => {
    setDates(next);
    if (rangeFault(next.from, next.to) == null)
      onFilters({ ...filters, when: { kind: 'between', ...next } });
  };

  return {
    level,
    cameFrom,
    dates,
    today,
    fault: dates == null ? null : rangeFault(dates.from, dates.to),
    open: (to: Down) => {
      setCameFrom(null);
      setLevel(to);
    },
    back: () => {
      setCameFrom(level === 'top' ? null : level);
      setLevel('top');
    },
    preset: (kind: (typeof PRESETS)[number]) => {
      setDates(null);
      onFilters({ ...filters, when: { kind } });
    },
    between: () => {
      if (dates == null) put(whenSpan(filters.when, today, FIRST_DAY) ?? { from: '', to: '' });
    },
    put,
    clear: () => {
      setDates(null);
      onFilters(NO_EVENTS_FILTERS);
    },
  };
}

type Parts = ReturnType<typeof useFilterParts>;

function TopRow({
  title,
  value,
  chosen,
  sheet,
  placed,
  onPress,
  testID,
}: {
  title: string;
  value: string;
  chosen: boolean;
  sheet: boolean;
  placed: Ref<ViewInstance>;
  onPress: () => void;
  testID: string;
}) {
  const big = useStacked();
  const chevron = useMarkSize(16);

  return (
    <Pressable
      ref={placed}
      onPress={onPress}
      style={({ pressed }) => [
        styles.top,
        { minHeight: sheet ? 56 : 52 },
        big && styles.topStacked,
        pressed && styles.pressed,
      ]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${value}`}
      testID={testID}
    >
      <Wording size={sheet ? 17 : 16} weight="semibold">
        {title}
      </Wording>
      <View style={[styles.value, big && styles.valueStacked]}>
        <Words
          size={sheet ? 15.5 : 14.5}
          line={1.35}
          weight="medium"
          ink={chosen ? tokens.colorAccent : tokens.colorInkSecondary}
          figures
          style={!big && styles.valueWords}
        >
          {value}
        </Words>
        {!big && <Glyph name="chevron" size={chevron} ink={tokens.colorInkTertiary} weight={2.2} />}
      </View>
    </Pressable>
  );
}

function PickRow({
  name,
  on,
  one = false,
  sheet,
  onPress,
  testID,
}: {
  name: string;
  on: boolean;
  /** One of several, in a ring; any number of them otherwise, in a box. */
  one?: boolean;
  sheet: boolean;
  onPress: () => void;
  testID: string;
}) {
  const side = useMarkSize(22);
  const [tick, dot] = [useMarkSize(14), useMarkSize(8)];
  const size = sheet ? 16.5 : 15.5;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.pick,
        { minHeight: sheet ? 54 : 48 },
        pressed && styles.pressed,
      ]}
      accessible
      accessibilityRole={one ? 'radio' : 'checkbox'}
      accessibilityLabel={name}
      accessibilityState={{ checked: on }}
      testID={testID}
    >
      <AtFirstLine on={useStacked()} words={size} mark={side}>
        <View
          style={[
            styles.box,
            { width: side, height: side, borderRadius: one ? side / 2 : 7 },
            on ? jewelled('violet', 6) : styles.boxOff,
          ]}
        >
          {on &&
            (one ? (
              <View style={[styles.dot, { width: dot, height: dot, borderRadius: dot / 2 }]} />
            ) : (
              <Glyph name="tick" size={tick} ink={tokens.colorInkOnDark} weight={3} />
            ))}
        </View>
      </AtFirstLine>
      <Wording size={size} weight={on ? 'semibold' : 'medium'} style={styles.grow}>
        {name}
      </Wording>
    </Pressable>
  );
}

const DAY = 14.5;
const DAY_MARK = 15;
const DAY_SIDES = 2 * tokens.spaceSm + tokens.spaceXxs;

function DayBox({
  label,
  words,
  none,
  whole,
  bad,
  line,
  onPress,
  placed,
  testID,
}: {
  label: string;
  words: string;
  none: boolean;
  whole: boolean;
  bad: boolean;
  line: string | null;
  onPress: () => void;
  placed: RefObject<ViewInstance | null>;
  testID: string;
}) {
  const mark = useMarkSize(DAY_MARK);

  return (
    <View style={[styles.day, whole && styles.dayWhole]}>
      <Words size={13} weight="semibold" ink={tokens.colorInkSecondary}>
        {label}
      </Words>
      <Pressable
        ref={placed}
        onPress={onPress}
        style={({ pressed }) => [styles.dayBox, bad && styles.dayBad, pressed && styles.pressed]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${words}`}
        {...(line != null && { accessibilityHint: line })}
        aria-invalid={bad}
        testID={testID}
      >
        <Glyph name="calendar" size={mark} ink={tokens.colorInkSecondary} weight={2.1} />
        <Wording
          size={DAY}
          line={1.25}
          weight="semibold"
          ink={none ? tokens.colorInkSecondary : tokens.colorInk}
          figures
          style={styles.shrink}
        >
          {words}
        </Wording>
      </Pressable>
    </View>
  );
}

/** From and To, side by side while each date is whole there, and under them what is wrong with the two and what goes on applying until they are right. */
function Between({
  dates,
  fault,
  applied,
  today,
  now,
  speech,
  onPick,
}: {
  dates: Dates;
  fault: RangeFault | null;
  applied: EventsWhen;
  today: string;
  now: Date;
  speech: Speech;
  onPick: (end: keyof Dates, opener: RefObject<ViewInstance | null>) => void;
}) {
  const { t } = speech;
  const big = useStacked();
  const alert = useMarkSize(14);
  const [from, to] = [useRef<ViewInstance>(null), useRef<ViewInstance>(null)];
  const wrong = fault === 'backwards' ? story('backwards', speech) : null;
  const still = fault == null ? null : stillWords(applied, now, speech);
  useReadOut(wrong == null ? null : `${wrong} ${still}`);
  const [row, setRow] = useState(0);
  const mark = useMarkSize(DAY_MARK);
  const words = (day: string) =>
    day === '' ? t('eventForm.notChosen') : shortDay(day, today, speech);
  const { widest, measure } = useWidest([words(dates.from), words(dates.to)], DAY, 'semibold');
  const each = (row - tokens.spaceMd) / 2;
  const under = big || (row > 0 && widest != null && DAY_SIDES + mark + widest > each);

  return (
    <View style={styles.between} testID="demo.eventsHome.filter.dates">
      {measure}
      <View
        style={[styles.days, under && styles.daysStacked]}
        onLayout={({ nativeEvent }) => setRow(nativeEvent.layout.width)}
        testID="demo.eventsHome.filter.days"
      >
        {(['from', 'to'] as const).map((end) => {
          const opener = end === 'from' ? from : to;

          return (
            <DayBox
              key={end}
              label={t(`eventsSearch.${end}`)}
              words={words(dates[end])}
              none={dates[end] === ''}
              whole={under}
              bad={end === 'to' && wrong != null}
              line={end === 'to' ? wrong : null}
              placed={opener}
              onPress={() => onPick(end, opener)}
              testID={`demo.eventsHome.filter.${end}`}
            />
          );
        })}
      </View>
      {still != null && (
        <View
          style={styles.still}
          accessible
          accessibilityLabel={wrong == null ? still : `${wrong} ${still}`}
          testID="demo.eventsHome.filter.still"
        >
          {wrong != null && (
            <AtFirstLine on words={13.5} line={1.35} mark={alert}>
              <Glyph name="warn" size={alert} ink={tokens.colorBrokenText} weight={2.4} />
            </AtFirstLine>
          )}
          <View style={styles.stillWords}>
            {wrong != null && (
              <Words size={13.5} line={1.35} weight="semibold" ink={tokens.colorBrokenText}>
                {wrong}
              </Words>
            )}
            <Words size={13.5} line={1.35} weight="medium" ink={tokens.colorInkSecondary} figures>
              {still}
            </Words>
          </View>
        </View>
      )}
    </View>
  );
}

function Ruled({ children }: { children: readonly ReactNode[] }) {
  return children
    .filter((child) => child !== false)
    .map((child, index) => (
      <View key={index}>
        {index > 0 && <Hairline />}
        {child}
      </View>
    ));
}

function LevelRows({
  parts,
  filters,
  hosts,
  now,
  sheet,
  speech,
  rows,
  onFilters,
  onPick,
}: {
  parts: Parts;
  filters: EventsFilters;
  hosts: readonly string[];
  now: Date;
  sheet: boolean;
  speech: Speech;
  rows: Record<Down, RefObject<ViewInstance | null>>;
  onFilters: (filters: EventsFilters) => void;
  onPick: (end: keyof Dates, opener: RefObject<ViewInstance | null>) => void;
}) {
  const { t } = speech;
  const { level, dates, today, fault } = parts;
  if (level === 'top') {
    const { types, when, hosts: named } = filterWords(filters, now, speech);
    const row = (down: Down, value: string, chosen: boolean) => (
      <TopRow
        key={down}
        title={t(TITLE[down])}
        placed={rows[down]}
        onPress={() => parts.open(down)}
        testID={`demo.eventsHome.filter.${down}`}
        {...{ value, chosen, sheet }}
      />
    );

    return (
      <Ruled>
        {[
          row('type', types, filters.types.length > 0),
          row('when', when, filters.when.kind !== 'any'),
          row('hosts', named, filters.hosts.length > 0),
          filtered(filters) && (
            <View style={styles.clear}>
              <TextAction
                label={t('eventsSearch.clearFilters')}
                onPress={parts.clear}
                testID="demo.eventsHome.filter.clear"
              />
            </View>
          ),
        ]}
      </Ruled>
    );
  }
  if (level === 'type')
    return (
      <Ruled>
        {EVENT_TYPES.map((type) => (
          <PickRow
            key={type}
            name={t(`eventTypes.${type}`)}
            on={filters.types.includes(type)}
            sheet={sheet}
            onPress={() => onFilters(withTypeToggled(filters, type))}
            testID={`demo.eventsHome.filter.type.${type}`}
          />
        ))}
      </Ruled>
    );
  if (level === 'hosts')
    return (
      <Ruled>
        {hosts.map((host, index) => (
          <PickRow
            key={host}
            name={host}
            on={filters.hosts.includes(host)}
            sheet={sheet}
            onPress={() => onFilters(withHostToggled(filters, host, hosts))}
            testID={`demo.eventsHome.filter.host.${index}`}
          />
        ))}
      </Ruled>
    );

  return (
    <Ruled>
      {[
        ...PRESETS.map((kind) => (
          <PickRow
            key={kind}
            one
            name={t(PRESET_WORDS[kind])}
            on={dates == null && filters.when.kind === kind}
            sheet={sheet}
            onPress={() => parts.preset(kind)}
            testID={`demo.eventsHome.filter.when.${kind}`}
          />
        )),
        <PickRow
          key="between"
          one
          name={t('eventsSearch.between')}
          on={dates != null}
          sheet={sheet}
          onPress={parts.between}
          testID="demo.eventsHome.filter.when.between"
        />,
        dates != null && (
          <Between {...{ dates, fault, today, now, speech, onPick }} applied={filters.when} />
        ),
      ]}
    </Ruled>
  );
}

/** Focus follows the levels: to the title of the one that opened, and back to the row that opened it. */
function useLevelFocus(
  { level, cameFrom }: Parts,
  title: RefObject<ViewInstance | TextHandle | null>,
  rows: Record<Down, RefObject<ViewInstance | null>>,
) {
  const shown = useRef(level);
  useEffect(() => {
    if (shown.current === level) return undefined;
    shown.current = level;
    const to = level === 'top' && cameFrom != null ? rows[cameFrom] : title;
    const wait = setTimeout(() => moveScreenReaderFocus(to.current), SETTLED_MS);

    return () => clearTimeout(wait);
  }, [level, cameFrom, title, rows]);
}

export interface FilterProps {
  filters: EventsFilters;
  level: Level;
  /** Dates a state opens with, which do not make a range. */
  typed: Dates | null;
  hosts: readonly string[];
  now: Date;
  speech: Speech;
  onFilters: (filters: EventsFilters) => void;
  onClose: () => void;
}

function useFilter({ filters, level, typed, hosts, now, speech, onFilters }: FilterProps) {
  const parts = useFilterParts({ filters, level, typed, now, onFilters });
  const [type, when, host] = [
    useRef<ViewInstance>(null),
    useRef<ViewInstance>(null),
    useRef<ViewInstance>(null),
  ];
  const [rows] = useState(() => ({ type, when, hosts: host }));
  const [picking, setPicking] = useState<Picking | null>(null);
  const { dates, today, put } = parts;
  const onPick = (end: keyof Dates, opener: RefObject<ViewInstance | null>) => {
    if (dates == null) return;
    rememberOpener(opener);
    pick(
      {
        title: speech.t(`eventsSearch.${end}`),
        mode: 'date',
        field: { date: dates[end], time: '12:00' },
        opensOn: { date: today, time: '12:00' },
        written: (day) => shortDay(day, today, speech),
        take: ({ date }) => put({ ...dates, [end]: date }),
      },
      setPicking,
    );
  };

  return {
    parts,
    rows,
    picker: picking != null && (
      <PickerLayer picking={picking} locale={speech.locale} onClose={() => setPicking(null)} />
    ),
    picking: picking != null,
    body: (sheet: boolean) => (
      <LevelRows {...{ parts, filters, hosts, now, sheet, speech, rows, onFilters, onPick }} />
    ),
  };
}

/** The filter on a phone: a sheet from the foot. A choice takes effect at once, so all it ends with is Done. */
export function FilterSheet(props: FilterProps) {
  const { speech, onClose } = props;
  const { t } = speech;
  const stacked = useStacked();
  const { bottom } = useSafeAreaInsets();
  const { parts, rows, picker, picking, body } = useFilter(props);
  const title = useArrival(picking);
  useLevelFocus(parts, title, rows);
  const { level } = parts;
  const words = t(TITLE[level]);
  const testID = 'demo.eventsHome.filter.sheet';

  return (
    <>
      <Over
        form="panel"
        covered={picking}
        onClose={onClose}
        head={
          <SheetBar
            title={words}
            titleSaid={
              level === 'top'
                ? words
                : t('eventsSearch.choice', { title: t('eventsSearch.filter'), value: words })
            }
            titleRef={title}
            back={level === 'top' ? null : `‹ ${t('eventsSearch.filter')}`}
            onBack={parts.back}
            end={
              <BarPill
                label={t('eventForm.pickerDone')}
                onPress={onClose}
                testID="demo.eventsHome.filter.done"
              />
            }
            stacked={stacked}
            gutter={tokens.spaceXxl}
            testID={testID}
          />
        }
        testID={testID}
      >
        <LayerBody key={level} foot={Math.max(bottom - MENU_PAD, 0) + SHEET_FOOT} hugs>
          <View style={styles.sheetRoom}>
            <View style={styles.sheetCard}>{body(true)}</View>
          </View>
        </LayerBody>
      </Over>
      {picker}
    </>
  );
}

function MenuBack({
  title,
  speech: { t },
  placed,
  onPress,
}: {
  title: string;
  speech: Speech;
  placed: RefObject<ViewInstance | null>;
  onPress: () => void;
}) {
  const back = useMarkSize(18);

  return (
    <Pressable
      ref={placed}
      onPress={onPress}
      style={({ pressed }) => [styles.menuBack, pressed && styles.pressed]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={t('eventsSearch.backFrom', { title })}
      testID="demo.eventsHome.filter.back"
    >
      <Glyph name="back" size={back} ink={tokens.colorInk} weight={2.4} />
      <Words size={15} weight="bold" style={styles.shrink}>
        {title}
      </Words>
    </Pressable>
  );
}

/** The filter on an iPad: a menu under its button, one level at a time. */
export function FilterMenu({
  at,
  opener,
  onAt,
  ...props
}: FilterProps & {
  at: Anchor | null;
  opener: RefObject<ViewInstance | null>;
  onAt: (at: Anchor | null) => void;
}) {
  const { speech, onClose } = props;
  const { parts, rows, picker, body } = useFilter(props);
  const head = useRef<ViewInstance>(null);
  useLevelFocus(parts, head, rows);
  useAnchorFollowsTurn(opener, at != null, onAt);
  const { level } = parts;
  const [top, setTop] = useState({ y: 0 });
  const [from, setFrom] = useState(level);
  if (from !== level) {
    setFrom(level);
    setTop({ y: 0 });
  }

  return (
    <AnchoredMenu
      at={at}
      onClose={onClose}
      opener={opener}
      first={level === 'top' ? rows.type : head}
      width={MENU_WIDE}
      align="end"
      below={tokens.spaceSm}
      bringTo={top}
      over={picker}
      testID="demo.eventsHome.filter.menu"
    >
      <View style={styles.menu}>
        {level !== 'top' && (
          <MenuBack
            title={speech.t(TITLE[level])}
            speech={speech}
            placed={head}
            onPress={parts.back}
          />
        )}
        {body(false)}
      </View>
    </AnchoredMenu>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceSm,
    paddingLeft: tokens.spaceXl,
    paddingRight: tokens.spaceLg,
  },
  topStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: tokens.spaceHair },
  value: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  valueStacked: { flex: 0, alignSelf: 'stretch' },
  valueWords: { flex: 1, minWidth: 0, textAlign: 'right' },
  clear: { paddingVertical: tokens.spaceHair, paddingHorizontal: tokens.spaceXl },
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXl,
  },
  box: { flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  boxOff: { backgroundColor: tokens.colorNeutralFill },
  dot: { backgroundColor: tokens.colorInkOnDark },
  between: {
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceMd,
    paddingBottom: tokens.spacePillEnd,
    paddingHorizontal: tokens.spaceXl,
  },
  days: { flexDirection: 'row', gap: tokens.spaceMd },
  daysStacked: { flexDirection: 'column' },
  day: { flex: 1, minWidth: 0, gap: tokens.spaceXxs },
  dayWhole: { flex: 0 },
  dayBox: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXxs,
    paddingVertical: tokens.spaceXxs,
    paddingHorizontal: tokens.spaceSm,
    borderRadius: 12,
    backgroundColor: tokens.colorNeutralFill,
  },
  dayBad: { boxShadow: `inset 0 0 0 2px ${tokens.colorBroken}` },
  still: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  stillWords: { flex: 1, minWidth: 0, gap: tokens.spaceHair },
  sheetRoom: { paddingTop: tokens.spaceXs, paddingHorizontal: tokens.spaceXxl },
  sheetCard: {
    borderRadius: 20,
    backgroundColor: tokens.colorCard,
    boxShadow: RAISED,
    overflow: 'hidden',
  },
  menu: { marginVertical: -MENU_PAD },
  menuBack: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingVertical: tokens.spaceXs,
    paddingHorizontal: tokens.spaceLg,
    backgroundColor: tokens.colorNeutralFill,
  },
});
