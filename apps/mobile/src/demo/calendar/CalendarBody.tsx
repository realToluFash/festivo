import type { CalendarMonth } from '@soirely/domain';
import { type ReactNode, type RefObject, useMemo } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { monthKey } from '../../kit/calendar.ts';
import { useShell } from '../../components/settingsShell.ts';
import type { CoverLayout } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import { FirstEventCard } from '../FirstEventCard.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { FootScroll } from '../phoneFoot.tsx';
import { NoEventsYet } from '../todayHome/HomeFirst.tsx';
import { speechIn as todayIn } from '../todayHome/todayHomeSpeech.ts';
import { monthOfBlock } from './agendaRules.ts';
import { CalendarAgenda } from './CalendarAgenda.tsx';
import { type DayHeld, DayPanel, type DayProps } from './CalendarDay.tsx';
import { MonthKey } from './CalendarMarks.tsx';
import { type MonthHandle, MonthGrid, MonthWhole, WaitingMonth } from './CalendarMonth.tsx';
import type { Speech } from './calendarSpeech.ts';
import type { WeekSkin } from './CalendarWeek.tsx';
import type { AgendaHandle, AgendaPlace } from './useAgendaPlace.ts';
import type { CalendarHeld } from './useCalendar.ts';
import { type WeekPlan, keyOf, marksIn, weekPlan, weeksOf } from './weekRules.ts';

const PAD_FADE = 56;

export interface BodyProps {
  calendar: CalendarHeld;
  speech: Speech;
  layout: CoverLayout;
  /** The page is too short for its tools to stay while the rest scrolls. */
  whole: boolean;
  /** The title and what it holds, over whatever is shown. */
  tools: ReactNode;
  skin: WeekSkin;
  plans: readonly WeekPlan[];
  /** Where Agenda opens. */
  lands: string;
  /** The last week in sight. */
  foot: number;
  day: DayHeld | null;
  dayAnswers: Omit<DayProps, keyof DayHeld>;
  /** What the phone's tabs take of the page's foot. */
  bar: number;
  side: number;
  gap: number;
  organisation: string;
  creates: boolean;
  grid: RefObject<MonthHandle | null>;
  agenda: RefObject<AgendaHandle | null>;
  /** Where the reader left Agenda, for when it is drawn again. */
  leftRef: RefObject<AgendaPlace | null>;
  onNode: (day: string, node: ViewInstance | null) => void;
  onSeen: (top: number, foot: number) => void;
  renderEmpty: (month: CalendarMonth) => ReactNode;
}

/** What the Calendar shows under its tools: the month with a day beside it or in its place, the agenda, or why there is neither. */
export function CalendarBody({
  calendar,
  speech,
  layout,
  whole,
  tools,
  skin,
  plans,
  lands,
  foot,
  day,
  dayAnswers,
  bar,
  side,
  gap,
  organisation,
  creates,
  grid,
  agenda,
  leftRef,
  onNode,
  onSeen,
  renderEmpty,
}: BodyProps) {
  const { tell } = useShell();
  const insets = useSafeAreaInsets();
  const { month, view, show, load, days, diary, now, today, firstDay, topWeek, open } = calendar;
  const phone = layout === 'phone';
  const { big } = skin;
  const first = load === 'ready' && calendar.none;
  const clear = phone ? bar + tokens.sizeHit : tokens.space6xl + tokens.spaceSm;
  const own = useMemo(
    () => weeksOf(month, firstDay).map((week) => weekPlan(week, days, skin.look, now)),
    [month, firstDay, days, skin, now],
  );
  const kinds = keyOf(
    {
      events: diary.events.length > 0,
      milestones: diary.milestones.length > 0,
      meetings: diary.meetings.length > 0,
    },
    show,
  );
  const inSight = whole ? own : plans.slice(topWeek, foot + 1);
  const key = kinds.length > 0 && (phone || big || marksIn(inSight)) && (
    <MonthKey kinds={kinds} big={big} speech={speech} />
  );
  const held = { skin, firstDay, now, today, open, speech, onDay: calendar.openDay };
  const page = (children: ReactNode) => (
    <FootScroll
      foot={clear}
      style={styles.grow}
      contentContainerStyle={{ paddingHorizontal: side, gap }}
      scrollsToTop={phone}
      testID="calendar.page"
    >
      {tools}
      {children}
    </FootScroll>
  );

  if (first)
    return page(
      creates ? (
        <FirstEventCard
          wide={!phone}
          last={speech.story('seeItHere')}
          t={speech.t}
          onCreate={() => tell('Create an event has its own design.')}
          testID="calendar.first"
        />
      ) : (
        <NoEventsYet organisation={organisation} speech={todayIn(speech.language)} />
      ),
    );
  if (load !== 'ready')
    return page(
      load === 'waits' && view === 'month' && (
        <WaitingMonth plans={plans.slice(topWeek)} {...{ skin, firstDay, today, speech }} />
      ),
    );
  const { landing, blocks } = calendar;
  const [oldest] = blocks;
  const atTop =
    whole &&
    !landing.asked &&
    !landing.focuses &&
    oldest != null &&
    monthKey(monthOfBlock(oldest)) === monthKey(month);
  if (view === 'agenda')
    return (
      <View style={styles.grow}>
        {!whole && <View style={{ paddingHorizontal: side, paddingBottom: gap }}>{tools}</View>}
        <CalendarAgenda
          key={whole ? 'whole' : 'split'}
          ref={agenda}
          leftRef={leftRef}
          blocks={blocks}
          from={atTop ? null : lands}
          focuses={landing.focuses}
          opening={landing.opening ?? false}
          head={whole ? tools : null}
          foot={clear}
          side={side}
          phone={phone}
          reading={dayAnswers.reading}
          hiddenOf={calendar.hiddenOf}
          renderEmpty={renderEmpty}
          onMonth={calendar.seen}
          onOpen={dayAnswers.onOpen}
          onShowAll={dayAnswers.onShowAll}
        />
        {!phone && <View style={styles.padFade} pointerEvents="none" />}
      </View>
    );
  const instead = layout === 'landscape' && big && day != null;
  if (whole && !instead)
    return page(
      <>
        <MonthWhole {...held} plans={own} onNode={onNode} />
        {key}
      </>,
    );
  const ends = phone
    ? bar + tokens.spaceLg
    : Math.max(tokens.space4xl, insets.bottom + tokens.spaceSm);

  return (
    <View style={[styles.grow, { gap, paddingHorizontal: side, paddingBottom: ends }]}>
      {tools}
      {instead ? (
        <DayPanel key={open} whole {...day} {...dayAnswers} />
      ) : (
        <View style={styles.across}>
          <View style={[styles.grow, styles.column]}>
            <MonthGrid ref={grid} {...held} plans={plans} from={topWeek} onSeen={onSeen} />
            {key}
          </View>
          {layout === 'landscape' && day != null && (
            <DayPanel key={open} whole={false} {...day} {...dayAnswers} />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minHeight: 0, minWidth: 0 },
  across: {
    flex: 1,
    minHeight: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceXl,
  },
  column: { alignSelf: 'stretch', gap: tokens.spaceMd },
  padFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: PAD_FADE,
    backgroundImage: BOARD.footFade,
  },
});
