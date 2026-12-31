// @vitest-environment jsdom
import { type ReactNode, type RefObject, act, useLayoutEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { visitNow } from '../overviewStages/overviewStagesVisit.ts';
import { CalendarScreen } from './CalendarScreen.tsx';
import type { StateName } from './calendarStates.ts';
import type { Row } from './dayRules.ts';

const shell = vi.hoisted(() => ({ layout: 'phone', short: false }));
const landed = vi.hoisted(() => [] as string[]);
const reader = vi.hoisted(() => [] as unknown[]);
const keys = vi.hoisted(() => [] as unknown[]);
const went = vi.hoisted(() => [] as string[]);
const told = vi.hoisted(() => [] as string[]);

vi.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
  Platform: { OS: 'ios' },
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children, onLayout }: { children: ReactNode; onLayout?: (event: object) => void }) => {
    useLayoutEffect(() => {
      if (shell.short) onLayout?.({ nativeEvent: { layout: { height: 300 } } });
    });

    return <div>{children}</div>;
  },
  useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
}));
vi.mock('expo-router', () => ({
  router: { push: (href: string) => went.push(href) },
  useFocusEffect: () => undefined,
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock('../../components/intoView.ts', () => ({ SETTLED_MS: 400 }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveKeysBack: (node: unknown) => keys.push(node),
  moveScreenReaderFocus: (node: unknown) => reader.push(node),
}));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: shell.layout, tell: (words: string) => told.push(words) }),
}));
vi.mock('../../components/Summary.tsx', () => ({
  TurningMark: () => null,
  anchorUnder: (_: unknown, then: (at: object) => void) => then({}),
  useAnchorFollowsTurn: () => undefined,
}));
vi.mock('../../components/Text.tsx', () => ({
  TitleCap: { Provider: ({ children }: { children: ReactNode }) => children },
}));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 64, tabBarFoot: () => 0 }));
vi.mock('../../components/useSystemBack.ts', () => ({ useSystemBack: () => undefined }));
vi.mock('../../layout/textSize.ts', () => ({ titleSize: (size: number) => size }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => false }));
vi.mock('../Behind.tsx', () => ({
  Behind: ({ covered, children }: { covered: boolean; children: ReactNode }) => (
    <main data-covered={covered}>{children}</main>
  ),
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  Notice: () => null,
  PillButton: () => null,
}));
vi.mock('../events/EventsModel.ts', () => ({
  eventHref: (id: string, { area = '' } = {}) => `/event/${id}/${area}`,
}));
vi.mock('../events/opener.ts', () => ({ withFrom: (href: string) => href }));
vi.mock('../OrgSwitcher.tsx', () => ({
  useCurrentPlace: () => ({ id: 'org-ire-events', name: 'Ire Events', role: 'Owner' }),
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({ Words: () => null, useStacked: () => false }));
vi.mock('../phoneFoot.tsx', () => ({
  PhoneFoot: ({ children }: { children: ReactNode }) => children,
  TabFade: () => null,
}));
vi.mock('../settings/Frame.tsx', () => ({
  Landscape: ({
    events,
    onEvent,
    children,
  }: {
    events: readonly { id: string }[];
    onEvent: (id: string) => void;
    children: ReactNode;
  }) => (
    <>
      {events.map(({ id }) => (
        <Button key={id} id={`side.${id}`} onPress={() => onEvent(id)} />
      ))}
      {children}
    </>
  ),
}));
vi.mock('../TopBars.tsx', () => ({
  PhoneTabs: () => null,
  PhoneTop: () => null,
  TopBell: () => null,
  UprightTop: () => null,
}));

type Press = () => void;
const Button = ({ id, onPress }: { id: string; onPress: Press }) => (
  <button type="button" data-testid={id} onClick={onPress} />
);
const Named = ({ heldRef, name }: { heldRef: RefObject<unknown>; name: unknown }) => {
  useLayoutEffect(() => {
    heldRef.current = name;
  });

  return null;
};
interface Answers {
  onOpen: (row: Row) => void;
  onShowAll: Press;
  onClose: Press;
}
interface DayProps extends Answers {
  day: string;
  rows: readonly Row[];
}
const Day = ({ day, rows, ...on }: DayProps) => (
  <section data-day={day}>
    {rows.map((row) => (
      <Button key={row.key} id={row.kind} onPress={() => on.onOpen(row)} />
    ))}
    <Button id="close" onPress={on.onClose} />
    <Button id="day.showAll" onPress={on.onShowAll} />
  </section>
);

vi.mock('./CalendarDay.tsx', () => ({ DayLayer: (props: DayProps) => <Day {...props} /> }));
vi.mock('./CalendarBody.tsx', () => ({
  CalendarBody: ({
    tools,
    calendar,
    grid,
    agenda,
    from,
    day,
    dayAnswers,
    layout,
  }: {
    tools: ReactNode;
    calendar: { view: string; openDay: (day: string) => void };
    grid: RefObject<unknown>;
    agenda: RefObject<unknown>;
    from: string | null;
    day: { day: string; rows: readonly Row[] } | null;
    dayAnswers: Answers;
    layout: string;
  }) => (
    <>
      {tools}
      <Named heldRef={grid} name={{ toWeek: () => undefined, dayAt: (at: string) => at }} />
      {calendar.view === 'agenda' && (
        <article data-from={from ?? 'top'}>
          <Named heldRef={agenda} name={{ land: (day: string) => landed.push(day) }} />
        </article>
      )}
      {['2026-10-30', '2026-11-02', '2026-11-05'].map((at) => (
        <Button key={at} id={at} onPress={() => calendar.openDay(at)} />
      ))}
      {layout === 'landscape' && day != null && <Day {...day} {...dayAnswers} />}
    </>
  ),
}));
vi.mock('./CalendarTools.tsx', () => ({
  EmptyLine: ({ next, onNext }: { next: string; onNext: Press }) => (
    <>
      <p>{next}</p>
      <Button id="next" onPress={onNext} />
    </>
  ),
  HiddenLine: ({ words, onShowAll }: { words: string; onShowAll: Press }) => (
    <>
      <p>{words}</p>
      <Button id="showAll" onPress={onShowAll} />
    </>
  ),
  ShowMenu: () => null,
  TitleRow: (props: { subscribeRef: RefObject<unknown>; onSubscribe: Press }) => (
    <>
      <Named heldRef={props.subscribeRef} name="Subscribe" />
      <Button id="subscribe" onPress={props.onSubscribe} />
    </>
  ),
  Toolbar: (props: {
    month: string;
    showRef: RefObject<unknown>;
    onView: (view: string) => void;
    onToday: Press;
  }) => (
    <h2>
      <Named heldRef={props.showRef} name="Show" />
      <Button id="agenda" onPress={() => props.onView('agenda')} />
      <Button id="today" onPress={props.onToday} />
      {props.month}
    </h2>
  ),
}));
vi.mock('./CalendarSubscribe.tsx', () => ({
  CalendarSubscribe: ({ onClose }: { onClose: Press }) => (
    <Button id="feed.close" onPress={onClose} />
  ),
  feedOf: () => ({}),
}));

const box = document.createElement('div');
let root: Root;

const open = (state: StateName, layout = 'phone') => {
  shell.layout = layout;
  act(() => root.render(<CalendarScreen key={state} state={state} language="en" />));
};
const press = (id: string) =>
  act(() => {
    box.querySelector<HTMLElement>(`[data-testid="${id}"]`)?.click();
  });
const settles = () => act(() => vi.advanceTimersByTime(400));
const dayOpen = () => box.querySelector('[data-day]')?.getAttribute('data-day') ?? null;
const agendaFrom = () => box.querySelector('article')?.dataset.from;
const covered = () => box.querySelector('main')?.dataset.covered;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  root = createRoot(box);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  for (const list of [reader, keys, went, told, landed]) list.length = 0;
  shell.short = false;
});

it('covers the page with an open day, and gives the reader back to its cell', () => {
  open('month');
  press('2026-10-30');
  expect([dayOpen(), covered()]).toEqual(['2026-10-30', 'true']);
  press('close');
  settles();
  expect([dayOpen(), covered(), reader]).toEqual([null, 'false', ['2026-10-30']]);
});

it('opens a day beside the month on an iPad on its side, and gives the keys back to its cell', () => {
  open('month', 'landscape');
  press('2026-10-30');
  expect([dayOpen(), covered()]).toEqual(['2026-10-30', 'false']);
  press('close');
  settles();
  expect([dayOpen(), keys]).toEqual([null, ['2026-10-30']]);
});

it.each(['day.showAll', 'showAll'])(
  'shows everything from %s, keeps the day and goes to Show',
  (id) => {
    open('eventsOnlyDay');
    expect(box.textContent).toContain('Milestones are hidden.');
    press(id);
    settles();
    expect(box.textContent).not.toContain('hidden');
    expect([dayOpen(), reader]).toEqual(['2026-10-24', ['Show']]);
  },
);

it('goes from an empty month to the next date with something on it, and opens it', () => {
  open('december');
  expect(box.textContent).toContain('Next: Sat, 9 Jan 2027');
  press('next');
  settles();
  expect(box.textContent).toBe('January 2027');
  expect(dayOpen()).toBe('2027-01-09');
});

it('opens what a row is of', () => {
  open('secondBooking');
  press('2026-11-05');
  press('event');
  press('close');
  press('2026-11-02');
  press('meeting');
  expect(went).toEqual([
    '/demo/overview-stages?event=evt-wed-4&list=upcomingTab',
    '/demo/consultations?state=oneEarly',
  ]);
  expect(told).toEqual([]);
});

it('says so where the demo has no page for a row’s event, and opens nothing', () => {
  open('secondBooking');
  press('2026-11-02');
  press('event');
  press('milestone');
  const what = 'Ifeoma at 50, Marlowe Hall, London, Sat 31 Oct at 19:30.';
  expect(told).toEqual([
    `The demo has no page for ${what}`,
    `The demo has no schedule for ${what}`,
  ]);
  expect(went).toEqual([]);
});

it('says so of an event of the sidebar too', () => {
  open('secondBooking', 'landscape');
  press('side.evt-ifeoma');
  expect(told).toEqual([
    'The demo has no page for Ifeoma at 50, Marlowe Hall, London, Sat 31 Oct at 19:30.',
  ]);
  expect(went).toEqual([]);
});

it('opens an event of the sidebar, and keeps one visit through them', () => {
  open('month', 'landscape');
  press('side.evt-wed-4');
  press('side.evt-draft-4');
  expect(went).toEqual([
    '/demo/overview-stages?event=evt-wed-4&list=upcomingTab',
    '/demo/overview-stages?event=evt-draft-4&list=upcomingTab',
  ]);
  const { list, events } = visitNow();
  expect(list).toEqual({ state: 'upcomingTab' });
  expect(Object.keys(events)).toEqual(['evt-wed-4', 'evt-draft-4']);
});

it('opens an event with the tasks of the calendar it is pressed on, whichever opened it before', () => {
  const tasksFrom = (state: StateName) => {
    open(state, 'landscape');
    press('side.evt-ireti-2');

    return visitNow().events['evt-ireti-2']?.told.tasks.map(({ key }) => key);
  };
  expect(tasksFrom('month')).toEqual(['finalNumbers', 'tables']);
  expect(tasksFrom('needsShared')).toEqual(['finalNumbers']);
  expect(tasksFrom('needsNothingLate')).toEqual([]);
  expect(tasksFrom('month')).toEqual(['finalNumbers', 'tables']);
});

it('gives the reader back to Subscribe when its sheet closes', () => {
  open('month');
  press('subscribe');
  expect(covered()).toBe('true');
  press('feed.close');
  settles();
  expect([covered(), reader]).toEqual(['false', ['Subscribe']]);
});

it('keeps the page at its top when Agenda is pressed where the tools scroll with the list', () => {
  shell.short = true;
  open('month');
  press('agenda');
  expect([agendaFrom(), landed]).toEqual(['top', []]);
  press('today');
  expect(landed).toEqual(['2026-10-24']);
});

it('goes to today when Agenda is pressed where the tools stay', () => {
  open('month');
  press('agenda');
  expect([agendaFrom(), landed]).toEqual(['2026-10-24', ['2026-10-24']]);
});
