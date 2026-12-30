// @vitest-environment jsdom
import { act, useLayoutEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { monthOfBlock } from './agendaRules.ts';
import { placesOf } from './calendarPlaces.ts';
import { speechIn } from './calendarSpeech.ts';
import type { StateName } from './calendarStates.ts';
import { rowPhase } from './dayRules.ts';
import { rowWords } from './rowWords.ts';
import { type CalendarHeld, useCalendar } from './useCalendar.ts';

const app = vi.hoisted(() => ({ back: () => {} }));

vi.mock('react-native', () => ({
  AppState: {
    addEventListener: (_: string, then: (state: string) => void) => {
      app.back = () => then('active');

      return { remove: () => undefined };
    },
  },
}));

const speech = speechIn('en');
let root: Root;
let held: CalendarHeld;

function Page({ state, at = 0 }: { state: StateName; at?: number }) {
  const calendar = useCalendar(state, speech, placesOf(state)[at] ?? null);
  useLayoutEffect(() => {
    held = calendar;
  });

  return null;
}

const open = (state: StateName, at = 0) => act(() => root.render(<Page state={state} at={at} />));
const after = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const press = (change: () => unknown) =>
  act(() => {
    change();
  });
const listed = () =>
  held.blocks.flatMap((block) => (block.kind === 'day' ? [block.day] : [])).slice(0, 3);
const phases = (id: string) =>
  [...held.days.values()]
    .flat()
    .flatMap((row) =>
      row.kind === 'event' && row.event.id === id ? [rowPhase(row, held.now)] : [],
    );

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the clock, with the page left open (sc-204992)', () => {
  it('moves Today on at midnight and leaves the month, the day and the view alone', () => {
    open('needsBeforeMidnight');
    press(() => held.openDay('2026-10-30'));
    expect(held.today).toBe('2026-10-24');
    after(15_000);
    expect(held.today).toBe('2026-10-25');
    expect(listed()).toContain('2026-10-25');
    expect([held.month, held.view, held.show, held.open]).toEqual([
      { year: 2026, month: 10 },
      'agenda',
      'needs',
      '2026-10-30',
    ]);
  });

  it('says Happening now from the start, moves it at the booking’s midnight, then Finished on both', () => {
    open('beforeStart');
    expect(phases('evt-ireti-2')).toEqual(['published', 'published']);
    after(15_000);
    expect(phases('evt-ireti-2')).toEqual(['happening', null]);
    act(() => root.unmount());
    root = createRoot(document.createElement('div'));
    open('beforeMidnight');
    after(15_000);
    expect(phases('evt-ireti-2')).toEqual([null, 'happening']);
    after(60 * 60_000);
    expect(phases('evt-ireti-2')).toEqual(['finished', 'finished']);
  });

  it('reads the hour again when the app comes back to the front', () => {
    open('beforeFinish');
    vi.setSystemTime(new Date('2026-01-01T00:20:00Z'));
    expect(phases('evt-ireti-2')).toEqual([null, 'happening']);
    press(() => app.back());
    expect(phases('evt-ireti-2')).toEqual(['finished', 'finished']);
  });
});

describe('going through the months', () => {
  it('steps from the month asked for, whatever the scroll reports on its way there', () => {
    open('month');
    press(() => held.step(1));
    press(() => held.seen({ year: 2026, month: 10 }));
    expect(held.month).toEqual({ year: 2026, month: 11 });
    press(() => held.step(1));
    expect(held.month).toEqual({ year: 2026, month: 12 });
    after(700);
    press(() => held.seen({ year: 2026, month: 11 }));
    expect(held.month).toEqual({ year: 2026, month: 11 });
  });

  it('waits for the scroll to rest before it says a month has nothing', () => {
    open('november');
    after(700);
    press(() => held.seen({ year: 2026, month: 12 }));
    expect([held.month.month, held.empty]).toEqual([12, false]);
    after(250);
    expect(held.empty).toBe(true);
    expect(held.nextFrom(held.rested)).toBe('2027-01-09');
  });

  it('has nowhere to go on to once nothing later needs the reader', () => {
    open('needsDecember');
    expect(held.empty).toBe(true);
    expect(held.nextFrom(held.rested)).toBeNull();
  });

  it('goes back to today', () => {
    open('december');
    press(() => held.toToday());
    expect(held.month).toEqual({ year: 2026, month: 10 });
    expect(held.landing).toEqual({
      month: { year: 2026, month: 10 },
      day: '2026-10-24',
      focuses: false,
      asked: true,
    });
    expect(held.weeks[held.topWeek]).toBe('2026-10-19');
  });
});

describe('a choice in Show', () => {
  it('keeps the month, the view and the open day', () => {
    open('consultationMixed');
    press(() => held.choose('events'));
    expect([held.month.month, held.view, held.open]).toEqual([11, 'month', '2026-11-02']);
    expect(held.meets).toBe(true);
    press(() => held.choose('all'));
    expect([held.show, held.open]).toEqual(['all', '2026-11-02']);
  });

  it('sends Agenda to what is late, and to today where nothing is', () => {
    open('agenda');
    press(() => held.choose('needs'));
    expect(held.landing).toMatchObject({ day: null, focuses: true });
    press(() => held.toToday());
    expect(held.landing.day).toBe('2026-10-24');
  });

  it('stays on as the view changes, and the day does not', () => {
    open('needsDay');
    press(() => held.look('agenda'));
    expect([held.show, held.view, held.open]).toEqual(['needs', 'agenda', null]);
    expect(held.landing).toMatchObject({ focuses: true, asked: false });
  });
});

it('opens Agenda at a day where its link names one, and at the month where it names that', () => {
  open('eventMidnight');
  expect(held.landing).toMatchObject({ day: '2026-10-30', month: { year: 2026, month: 10 } });
  act(() => root.unmount());
  root = createRoot(document.createElement('div'));
  open('agendaNovember');
  expect(held.landing).toMatchObject({ day: null, month: { year: 2026, month: 11 } });
});

describe('another organisation', () => {
  it('waits for its calendar, with the month, the view and the choice kept', () => {
    open('needsMonth');
    press(() => held.step(1));
    open('needsMonth', 1);
    expect([held.load, held.open]).toEqual(['waits', null]);
    after(900);
    expect([held.load, held.month.month, held.show]).toEqual(['ready', 11, 'needs']);
    expect(held.diary.meetings).toHaveLength(1);
    expect(held.none).toBe(false);
  });

  it('opens Agenda again at the month scrolled to, and lists it', () => {
    open('agenda');
    after(700);
    press(() => held.seen({ year: 2026, month: 12 }));
    open('agenda', 1);
    after(900);
    expect(held.month).toEqual({ year: 2026, month: 12 });
    expect(held.landing).toMatchObject({ month: held.month, day: null });
    expect(held.blocks.map(monthOfBlock)).toContainEqual(held.month);
  });

  it('has nothing yet in one the reader sees nothing of', () => {
    open('month');
    open('month', 2);
    expect(held.none).toBe(true);
  });

  it('keeps the day a link opens at, though the last visit was elsewhere', () => {
    open('consultationOnly', 1);
    expect(held.diary.meetings).toHaveLength(1);
    open('consultationOnly');
    expect([held.load, held.open]).toEqual(['ready', '2026-11-19']);
  });
});

it('reads again after it did not load, and keeps what was chosen', () => {
  open('failed');
  press(() => held.choose('events'));
  press(() => held.step(1));
  press(() => held.retry());
  after(900);
  expect([held.load, held.show, held.month.month]).toEqual(['ready', 'events', 11]);
});

it('lists the month gone to in Agenda even where it has nothing', () => {
  open('needsAgenda');
  press(() => held.step(1));
  press(() => held.step(1));
  expect(held.blocks.map(monthOfBlock)).toContainEqual({ year: 2026, month: 12 });
});

it('keeps the You pill to the view that shows everything', () => {
  open('needsAgenda');
  const [row] = held.days.get('2026-10-24') ?? [];
  if (row == null) throw new Error('Nothing is due today.');
  expect(rowWords(row, held.reading).chip).toBeNull();
  press(() => held.choose('all'));
  expect(rowWords(row, held.reading).chip?.words).toBe('You');
});
