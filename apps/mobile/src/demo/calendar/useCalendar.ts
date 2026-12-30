import {
  type CalendarMonth,
  firstDayOfWeek,
  monthOfDay,
  shiftMonth,
  wallDay,
} from '@soirely/domain';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { firstOf, monthKey } from '../../kit/calendar.ts';
import type { Place } from '../OrgSwitcherModel.ts';
import { useTodayClock } from '../todayHome/useTodayClock.ts';
import { agendaOf } from './agendaRules.ts';
import { diaryAt, placesOf } from './calendarPlaces.ts';
import { DATES, type Speech, rowTitle } from './calendarSpeech.ts';
import { type Answer, type StateName, type View, startOf } from './calendarStates.ts';
import {
  type Days,
  type Show,
  daysIn,
  daysOf,
  hiddenOn,
  nextAfter,
  sharedNames,
} from './dayRules.ts';
import type { Reading } from './rowWords.ts';
import { weekOf, weeksAround } from './weekRules.ts';

export const ANSWERS_MS = 900;
/** A wait opened by its own link stays long enough to be looked at. */
export const HELD_MS = 8000;
/** Reports of the way to a month the reader asked for are not the reader scrolling. */
const ASKED_MS = 700;
/** The lines about a month wait for the scroll to rest, so that the page does not move under it. */
const RESTS_MS = 250;

/** Where Agenda is to go: a month, at the place that suits what is shown, or one of its days. */
export interface Landing {
  month: CalendarMonth;
  day: string | null;
  focuses: boolean;
  /** Pressed for, rather than where Agenda happens to open. */
  asked: boolean;
  /** A link's own opening: near the end of the list its day stands under what comes before it. */
  opening?: true;
}

const same = (a: CalendarMonth, b: CalendarMonth) => monthKey(a) === monthKey(b);

export function useCalendar(state: StateName, speech: Speech, place: Place | null) {
  const start = startOf(state);
  const now = useTodayClock(start.now);
  const today = wallDay(now, start.reader);
  const locale = DATES[speech.language];
  const firstDay = firstDayOfWeek(locale);
  const [weeks] = useState(() => weeksAround(monthOfDay(today), firstDay));
  const [month, setMonth] = useState(() => monthOfDay(start.at ?? today));
  const [rested, setRested] = useState(month);
  const [gone, setGone] = useState<CalendarMonth | null>(null);
  const [view, setView] = useState<View>(start.view);
  const [show, setShow] = useState<Show>(start.show);
  const [open, setOpen] = useState(start.open);
  const [landing, setLanding] = useState<Landing>(() => ({
    month,
    day: start.at === firstOf(month) ? null : start.at,
    focuses: start.show === 'needs',
    asked: start.at != null,
    opening: true,
  }));
  const [load, setLoad] = useState<Answer>(start.calendar);
  const [held, setHeld] = useState(start.calendar === 'waits');
  const home = placesOf(state)[0]?.id;
  const [at, setAt] = useState(place?.id === home ? home : null);
  const [topWeek, setTopWeek] = useState(() => weekOf(weeks, start.at ?? today));
  const asked = useRef(0);

  if (place != null && place.id !== at && (at != null || place.id === home)) {
    setAt(place.id);
    if (at != null) {
      setLoad('waits');
      setHeld(false);
      setOpen(null);
      setGone(month);
      setLanding({ month, day: null, focuses: show === 'needs', asked: false });
    }
  }

  useEffect(() => {
    if (load !== 'waits') return undefined;
    const wait = setTimeout(() => setLoad('ready'), held ? HELD_MS : ANSWERS_MS);

    return () => clearTimeout(wait);
  }, [load, held]);

  useEffect(() => {
    const wait = setTimeout(() => setRested(month), RESTS_MS);

    return () => clearTimeout(wait);
  }, [month]);

  const diary = diaryAt(at == null ? null : place, state, start.diary);
  const every: Days = useMemo(
    () => daysOf(diary, 'all', (row) => rowTitle(row, speech), locale),
    [diary, speech, locale],
  );
  const days: Days = useMemo(
    () => (show === 'all' ? every : daysOf(diary, show, (row) => rowTitle(row, speech), locale)),
    [diary, every, show, speech, locale],
  );
  const shared = useMemo(() => sharedNames(diary), [diary]);
  const blocks = useMemo(() => agendaOf(days, today, gone), [days, today, gone]);
  const reading: Reading = useMemo(
    () => ({ speech, show, now, today, reader: start.reader, shared }),
    [speech, show, now, today, start.reader, shared],
  );

  const seen = useCallback((next: CalendarMonth) => {
    if (Date.now() < asked.current) return;
    setMonth((was) => (same(was, next) ? was : next));
  }, []);
  /** Turns to a month, at one of its days where that is asked for, and gives the week it opens on. */
  const goTo = (next: CalendarMonth, day: string | null = null, focuses = false) => {
    asked.current = Date.now() + ASKED_MS;
    setMonth(next);
    setRested(next);
    setGone(next);
    setLanding({ month: next, day, focuses, asked: true });
    const from = day ?? (same(next, monthOfDay(today)) ? today : firstOf(next));
    const week = weekOf(weeks, from);
    setTopWeek(week);

    return week;
  };
  const meetsIn = (day: string) => every.get(day)?.some(({ kind }) => kind === 'meeting') ?? false;

  return {
    start,
    now,
    today,
    firstDay,
    weeks,
    month,
    rested,
    view,
    show,
    open,
    load,
    diary,
    days,
    blocks,
    reading,
    landing,
    topWeek,
    seen,
    setTopWeek,
    goTo,
    step: (by: -1 | 1) => goTo(shiftMonth(month, by), null, show === 'needs'),
    toToday: () => goTo(monthOfDay(today), today, show === 'needs'),
    choose: (next: Show) => {
      setShow(next);
      if (next === 'needs' && view === 'agenda')
        setLanding({ month, day: null, focuses: true, asked: true });
    },
    look: (next: View) => {
      if (next === view) return;
      setView(next);
      setOpen(null);
      goTo(month);
      setLanding({ month, day: null, focuses: show === 'needs', asked: false });
    },
    openDay: setOpen,
    retry: () => {
      setHeld(false);
      setLoad('waits');
    },
    none: diary.events.length === 0 && diary.meetings.length === 0,
    empty: daysIn(rested, days).length === 0,
    /** The month on show has consultations, which a narrower choice leaves out. */
    meets: daysIn(rested, every).some(meetsIn),
    nextFrom: (from: CalendarMonth) => nextAfter(from, days),
    hiddenOf: (day: string) => hiddenOn(day, every, days),
  };
}

export type CalendarHeld = ReturnType<typeof useCalendar>;
