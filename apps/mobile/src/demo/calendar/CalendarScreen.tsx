import { type CalendarMonth, monthOfDay } from '@soirely/domain';
import { type Href, router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type LayoutChangeEvent,
  StyleSheet,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SETTLED_MS } from '../../components/intoView.ts';
import { moveKeysBack, moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import {
  type Anchor,
  TurningMark,
  anchorUnder,
  useAnchorFollowsTurn,
} from '../../components/Summary.tsx';
import { TitleCap } from '../../components/Text.tsx';
import { PHONE_TAB_BAR, tabBarFoot } from '../../components/TodayCover.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { monthKey } from '../../kit/calendar.ts';
import { titleSize } from '../../layout/textSize.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { Behind } from '../Behind.tsx';
import { Notice, PillButton } from '../coverEditor/CoverEditorKit.tsx';
import { eventHref } from '../events/EventsModel.ts';
import { sampleEvent } from '../events/EventsSample.ts';
import { withFrom } from '../events/opener.ts';
import { overviewNow } from '../overviewStages/overviewWay.ts';
import { newEventFrom } from '../newEvent/newEventStates.ts';
import { useCurrentPlace } from '../OrgSwitcher.tsx';
import { Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { PhoneFoot, TabFade } from '../phoneFoot.tsx';
import { Landscape } from '../settings/Frame.tsx';
import { PhoneTabs, PhoneTop, TopBell, UprightTop } from '../TopBars.tsx';
import { useLeftAt } from '../useLeftAt.ts';
import { landingOn, monthOfBlock } from './agendaRules.ts';
import { CalendarBody } from './CalendarBody.tsx';
import { DayLayer } from './CalendarDay.tsx';
import type { MonthHandle } from './CalendarMonth.tsx';
import { besideOf, mayCreate } from './calendarPlaces.ts';
import type { CalEvent } from './calendarSample.ts';
import {
  type Language,
  emptyMonthSaid,
  hiddenHere,
  monthSaid,
  shortDay,
  speechIn,
} from './calendarSpeech.ts';
import type { StateName, SubscribeAt } from './calendarStates.ts';
import { CalendarSubscribe, type Feed, feedOf } from './CalendarSubscribe.tsx';
import { EmptyLine, HiddenLine, ShowMenu, TitleRow, Toolbar } from './CalendarTools.tsx';
import type { Row } from './dayRules.ts';
import type { AgendaHandle, AgendaPlace } from './useAgendaPlace.ts';
import { useCalendar } from './useCalendar.ts';
import { WEEK_LOOKS, monthAtTop, weekPlan } from './weekRules.ts';

const TAB_FADE = 112;
/** A month's weeks in sight before it has said how many there are room for. */
const ROOM_FOR = 6;
const KEY_ROOM = 40;
/** With less room than this under its tools, the page scrolls as one with them. */
const LEAST = { month: 136, agenda: 260 } as const;
const LEAST_BIG = { month: 136, agenda: 420 } as const;

function eventWay(event: CalEvent, now: Date): string {
  return overviewNow(event, now) ?? withFrom(eventHref(event.id), 'calendar');
}

function hrefOf(row: Row, now: Date): string {
  if (row.kind === 'event') return eventWay(row.event, now);
  if (row.kind === 'milestone')
    return withFrom(eventHref(row.milestone.event.id, { area: 'schedule' }), 'calendar');

  return `/demo/consultations?state=${row.meeting.opens}`;
}

/** /demo/calendar in the approved look. */
export function CalendarScreen({ state, language }: { state: StateName; language: Language }) {
  const speech = useMemo(() => speechIn(language), [language]);
  const { t, story } = speech;
  const { layout, tell } = useShell();
  const place = useCurrentPlace();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const reduced = useReducedMotion();
  const big = useStacked();
  const calendar = useCalendar(state, speech, place);
  const { start, now, today, weeks, month, rested, view, show, open, load, days } = calendar;
  const { landing, reading, topWeek, setTopWeek, seen } = calendar;
  const phone = layout === 'phone';
  const left = useLeftAt(phone);
  const landscape = layout === 'landscape';
  const ready = load === 'ready';
  const first = ready && calendar.none;

  const [menuAt, setMenuAt] = useState<Anchor | null>(null);
  const [subscribed, setSubscribed] = useState<SubscribeAt | null>(start.subscribe);
  const [feed, setFeed] = useState(() => feedOf(start.link, start.subscribe));
  const changeFeed = useCallback(
    (change: Partial<Feed>) => setFeed((was) => ({ ...was, ...change })),
    [],
  );
  const [body, setBody] = useState<number | null>(null);
  const [head, setHead] = useState<number | null>(null);
  const [foot, setFoot] = useState(topWeek + ROOM_FOR);
  const tall = (set: (height: number) => void) => (event: LayoutChangeEvent) =>
    set(event.nativeEvent.layout.height);

  const showRef = useRef<ViewInstance>(null);
  const subscribeRef = useRef<ViewInstance>(null);
  const grid = useRef<MonthHandle | null>(null);
  const agenda = useRef<AgendaHandle | null>(null);
  const leftRef = useRef<AgendaPlace | null>(null);
  const cells = useRef(new Map<string, ViewInstance>());

  const side = phone ? tokens.spaceXxl : tokens.space5xl;
  const gap = phone ? tokens.spaceLg : tokens.spaceXl;
  const bar = tabBarFoot(insets.bottom) + PHONE_TAB_BAR;
  const least = (big ? LEAST_BIG : LEAST)[view];
  const under = view === 'month' ? (phone ? bar : insets.bottom) + KEY_ROOM : 0;
  const whole = body != null && head != null && body - head - gap - under < least;
  const beside = landscape && !big;
  const instead = landscape && big && open != null && view === 'month';

  const narrowed = beside && open != null;
  const skin = useMemo(
    () => ({
      look: {
        ...WEEK_LOOKS[big ? 'big' : phone ? 'phone' : 'wide'],
        titles: !phone && !big && !narrowed,
        abreast: big ? 1 : 2,
      },
      wide: !phone,
      big,
    }),
    [phone, big, narrowed],
  );
  const plans = useMemo(
    () => weeks.map((week) => weekPlan(week, days, skin.look, now)),
    [weeks, days, skin, now],
  );

  useAnchorFollowsTurn(showRef, menuAt != null, setMenuAt);
  useEffect(() => {
    if (!start.menu) return undefined;
    const wait = setTimeout(() => anchorUnder(showRef, setMenuAt), SETTLED_MS);

    return () => clearTimeout(wait);
  }, [start.menu]);

  const lands = landing.day ?? landingOn(landing.month, days, show, today, now);
  const [oldest] = calendar.blocks;
  const atTop =
    whole &&
    !landing.asked &&
    !landing.focuses &&
    oldest != null &&
    monthKey(monthOfBlock(oldest)) === monthKey(month);
  const placed = useRef(landing);
  useEffect(() => {
    if (placed.current === landing) return;
    placed.current = landing;
    leftRef.current = null;
    if (!atTop) agenda.current?.land(lands, { animated: !reduced, focuses: landing.focuses });
  }, [landing, lands, reduced, atTop]);

  const focusLater = (on: () => ViewInstance | null) =>
    setTimeout(() => (phone ? moveScreenReaderFocus : moveKeysBack)(on()), SETTLED_MS);
  const closeDay = () => {
    if (open == null) return;
    const day = open;
    calendar.openDay(null);
    focusLater(() => grid.current?.dayAt(day) ?? cells.current.get(day) ?? null);
  };
  const move = (week: number) => grid.current?.toWeek(week, !reduced);
  const showAll = () => {
    calendar.choose('all');
    focusLater(() => showRef.current);
  };
  const toDay = (day: string) => {
    move(calendar.goTo(monthOfDay(day), day, true));
    if (view === 'month') calendar.openDay(day);
  };
  useSystemBack(landscape && open != null, closeDay);

  const onSeen = useCallback(
    (top: number, last: number) => {
      setTopWeek(top);
      setFoot(last);
      const week = weeks[top];
      if (week != null) seen(monthAtTop(week));
    },
    [weeks, seen, setTopWeek],
  );
  const onNode = useCallback((day: string, node: ViewInstance | null) => {
    if (node == null) cells.current.delete(day);
    else cells.current.set(day, node);
  }, []);

  const emptyLine = (of: CalendarMonth) => {
    const next = calendar.nextFrom(of);

    return (
      <EmptyLine
        words={emptyMonthSaid(of, show, speech)}
        next={next == null ? null : story('nextOn', { date: shortDay(next, today, language) })}
        onNext={() => next != null && toDay(next)}
      />
    );
  };
  const hidden = ready ? hiddenHere(show, calendar.meets, speech) : null;
  const tools = (
    <View style={{ gap }} onLayout={tall(setHead)}>
      <TitleRow
        phone={phone}
        speech={speech}
        subscribeRef={subscribeRef}
        end={landscape ? <TopBell /> : undefined}
        onSubscribe={() => setSubscribed('open')}
      />
      {!first && (
        <Toolbar
          {...{ phone, view, show, speech, showRef }}
          month={monthSaid(month, language)}
          menuOpen={menuAt != null}
          onView={calendar.look}
          onMenu={() => anchorUnder(showRef, setMenuAt)}
          onStep={(by) => move(calendar.step(by))}
          onToday={() => move(calendar.toToday())}
        />
      )}
      {!first && hidden != null && (
        <HiddenLine words={hidden} speech={speech} onShowAll={showAll} />
      )}
      {!first && ready && view === 'month' && !instead && calendar.empty && emptyLine(rested)}
      {load === 'waits' && (
        <View style={styles.loading} accessible accessibilityLabel={t('calendar.loading')}>
          <TurningMark side={18} />
          <Words
            size={14}
            line={1.4}
            weight="medium"
            ink={tokens.colorInkSecondary}
            style={styles.shrink}
          >
            {t('calendar.loading')}
          </Words>
        </View>
      )}
      {load === 'fails' && (
        <>
          <Notice kind="fail" words={story('failed')} whole testID="calendar.failed" />
          <View style={styles.start}>
            <PillButton
              label={t('calendar.retry')}
              kind="primary"
              glyph="refresh"
              onPress={calendar.retry}
              testID="calendar.retry"
            />
          </View>
        </>
      )}
    </View>
  );

  const day =
    open == null || view !== 'month' || !ready || first
      ? null
      : { day: open, rows: days.get(open) ?? [], hidden: calendar.hiddenOf(open) };
  const openEvent = ({ id, name }: { id: string; name: string }, href: string) => {
    if (sampleEvent(id) == null) tell(`The demo has no page for ${name}.`);
    else router.push(href as Href);
  };
  const openRow = (row: Row) => {
    const href = hrefOf(row, now);
    if (row.kind === 'meeting') router.push(href as Href);
    else openEvent(row.kind === 'event' ? row.event : row.milestone.event, href);
  };
  const answers = { reading, onOpen: openRow, onShowAll: showAll, onClose: closeDay };

  const over = subscribed != null || (day != null && !landscape);
  const split = view === 'month' && !whole && ready && !first;
  const shown = (
    <View style={[styles.grow, styles.page, landscape && styles.fromTop]} onLayout={tall(setBody)}>
      <CalendarBody
        {...{ calendar, speech, layout, whole, tools, skin, plans, foot, day }}
        from={atTop ? null : lands}
        {...{ grid, agenda, leftRef, onNode, onSeen }}
        dayAnswers={answers}
        bar={bar}
        side={side}
        gap={gap}
        organisation={place?.name ?? ''}
        creates={start.creates && mayCreate(place)}
        createRef={left.from('create')}
        onCreate={() => left.go(newEventFrom('calendar'), 'create')}
        renderEmpty={emptyLine}
      />
    </View>
  );

  return (
    <TitleCap.Provider value={titleSize(phone ? 28 : 30, fontScale)}>
      <View style={[styles.grow, styles.page]}>
        <Behind covered={over} style={styles.grow}>
          {phone ? (
            <PhoneFoot tall={split ? null : TAB_FADE}>
              <View style={{ paddingTop: insets.top }}>
                <PhoneTop />
              </View>
              {shown}
              <TabFade testID="calendar.fade" />
              <PhoneTabs at="Calendar" bottom={tabBarFoot(insets.bottom)} />
            </PhoneFoot>
          ) : (
            <Landscape
              column={null}
              at="Calendar"
              {...(place != null && { role: place.role })}
              events={besideOf(calendar.diary, now)}
              onEvent={(id) => {
                const event = calendar.diary.events.find((one) => one.id === id);
                if (event != null) openEvent(event, eventWay(event, now));
              }}
              uprightTop={landscape ? undefined : <UprightTop at="Calendar" />}
            >
              {shown}
            </Landscape>
          )}
        </Behind>
        {day != null && !landscape && <DayLayer key={open} phone={phone} {...day} {...answers} />}
        {subscribed != null && (
          <CalendarSubscribe
            phone={phone}
            upright={!landscape}
            organisation={place?.name ?? ''}
            speech={speech}
            at={subscribed}
            refuses={
              start.subscribe === 'refused' ? 'copy' : start.subscribe === 'noApp' ? 'app' : null
            }
            feed={feed}
            onFeed={changeFeed}
            onAppOpened={() => {
              setSubscribed(null);
              tell('Your calendar app has its own design.');
            }}
            onClose={() => {
              setSubscribed(null);
              focusLater(() => subscribeRef.current);
            }}
          />
        )}
        <ShowMenu
          at={menuAt}
          show={show}
          speech={speech}
          opener={showRef}
          onShow={calendar.choose}
          onClose={() => setMenuAt(null)}
        />
      </View>
    </TitleCap.Provider>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minHeight: 0, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  page: { backgroundColor: BOARD.colorPage },
  start: { alignItems: 'flex-start' },
  fromTop: { paddingTop: tokens.spaceXxl },
  loading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    marginVertical: -tokens.spaceXxs,
  },
});
