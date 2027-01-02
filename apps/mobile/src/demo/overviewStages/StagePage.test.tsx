// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, act, useEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { EditPart, PartProps } from '../editPart/EditPart.tsx';
import { serverOf } from '../editPart/partFlow.ts';
import { latestOf, refusedNow } from '../editPart/partLatest.ts';
import type { OverviewPageScreen } from '../overviewHome/OverviewHomeScreen.tsx';
import type { FormsStart } from './StageForms.tsx';
import { StagePage } from './StagePage.tsx';
import type { StageState } from './overviewStagesRules.ts';
import { TOLD, type Told } from './overviewStagesSample.ts';
import { arrive, arriveAs, eventOf, listedIn, visitNow } from './overviewStagesVisit.ts';

const drawn = vi.hoisted(() => ({
  page: null as unknown,
  form: null as unknown,
  covered: false,
  said: [] as string[],
  line: '',
  focus: [] as unknown[],
  href: null as string | null,
  blur: () => {},
}));

vi.mock('react-native', () => ({ StyleSheet: { create: (styles: unknown) => styles } }));
vi.mock('expo-router', () => ({
  router: {
    push: (href: string) => (drawn.href = href),
    dismissTo: (href: string) => (drawn.href = href),
  },
  useFocusEffect: (run: () => () => void) => {
    useEffect(() => {
      drawn.blur = run();
    }, [run]);
  },
}));
vi.mock('../../components/keyboardWatch.ts', () => ({ putKeysAway: () => undefined }));
vi.mock('../../components/ReadOut.tsx', () => ({
  sayThenMove: (words: string, move: () => void) => {
    drawn.said.push(words);
    move();

    return () => undefined;
  },
}));
vi.mock('../../components/Screen.tsx', () => ({ SETTLED_MS: 300 }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveKeysBack: (view: unknown) => drawn.focus.push(view),
}));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({
    layout: 'phone',
    tell: (words: string) => {
      drawn.line = words;
      if (words !== '') drawn.said.push(words);
    },
  }),
}));
vi.mock('../addingGuests/AddingGuestsFilled.tsx', () => ({
  FilledNotice: ({ title, lines }: { title: string; lines: { words: string }[] }) => (
    <p>{[title, ...lines.map(({ words }) => words)].join(' | ')}</p>
  ),
}));
vi.mock('../Behind.tsx', () => ({
  Behind: ({ covered, children }: { covered: boolean; children: ReactNode }) => {
    drawn.covered = covered;

    return children;
  },
}));
vi.mock('../events/Route.tsx', () => ({
  EventsShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../editPart/EditPart.tsx', () => ({
  EditPart: (props: ComponentProps<typeof EditPart>) => {
    drawn.form = props;

    return null;
  },
}));
vi.mock('../editPart/EditReplyBy.tsx', () => ({
  EditReplyBy: (props: PartProps) => {
    drawn.form = { ...props, part: 'replyBy' };

    return null;
  },
}));
vi.mock('../overviewHome/OverviewHomeScreen.tsx', () => ({
  OverviewPageScreen: (props: ComponentProps<typeof OverviewPageScreen>) => {
    drawn.page = props;

    return <main>{props.notice}</main>;
  },
}));

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(drawn, {
    page: null,
    form: null,
    covered: false,
    said: [],
    line: '',
    focus: [],
    href: null,
  });
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const page = () => drawn.page as ComponentProps<typeof OverviewPageScreen>;
const form = () => drawn.form as PartProps & { part: string };
const draw = (state: StageState, forms?: FormsStart) => {
  if (forms == null) arrive(state, null);
  act(() => root.render(<StagePage page="about" state={state} {...(forms && { forms })} />));
};
const row = { isConnected: true } as never;
const press = (way: keyof NonNullable<ReturnType<typeof page>['ways']>, from = row) =>
  act(() => page().ways?.[way]?.(from));
const save = (change: (last: Told) => Told) => act(() => form().onSaved(change));
const settle = () => act(() => vi.advanceTimersByTime(400));
const dated = () => host.querySelector('p')?.textContent ?? null;

describe('the forms behind This event (sc-190512)', () => {
  it.each([
    ['people-hosts', 'hosts'],
    ['people-add-host', 'hosts'],
    ['allDates', 'dates'],
    ['about-reply-by', 'replyBy'],
    ['about-venue', 'venue'],
    ['about-name', 'name'],
    ['about-type', 'type'],
    ['about-currency', 'currency'],
  ] as const)('opens from %s: %s', (way, part) => {
    draw('planning');
    expect(drawn.covered).toBe(false);
    press(way);

    expect([form().part, form().told.event.id]).toEqual([part, eventOf('planning')]);
    expect(drawn.covered).toBe(true);
  });

  it.each([
    ['en', 'Currency', 'Nigerian Naira (NGN)', 'Euro (EUR)'],
    ['es', 'Moneda', 'naira nigeriano (NGN)', 'euro (EUR)'],
    ['fr', 'Devise', 'naira nigérian (NGN)', 'euro (EUR)'],
    ['pt', 'Moeda', 'naira nigeriana (NGN)', 'euro (EUR)'],
  ] as const)('names the currency as its form does in %s', (language, label, naira, euro) => {
    const currency = (code: string) => (last: Told) => ({
      ...last,
      event: { ...last.event, currency: code },
    });
    arriveAs('planning', currency('NGN'));
    draw('planning', { language, server: serverOf(), part: null, dated: false });
    const row = () => [page().shown.event.currencyLabel, page().shown.event.currency];
    expect(row()).toEqual([label, naira]);

    press('about-currency');
    act(() => form().onClose());
    settle();
    expect(row()).toEqual([label, naira]);

    press('about-currency');
    save(currency('EUR'));
    settle();
    expect(row()).toEqual([label, euro]);
  });

  it('says what was saved on the page, on Events and on the Overview, and changes nothing else', () => {
    draw('planning');
    const { guests, unseated } = TOLD.planning;
    press('about-name');
    save((last) => ({ ...last, event: { ...last.event, name: 'Adaeze & Tunde, at last' } }));
    settle();

    expect(drawn.covered).toBe(false);
    expect(drawn.said).toEqual(['Saved']);
    expect(drawn.focus).toEqual([row]);
    expect(page().shown.event.name).toBe('Adaeze & Tunde, at last');
    expect(page().shown.event.team).toHaveLength(5);
    const left = listedIn(visitNow()).find(({ told }) => told.event.id === eventOf('planning'));
    expect(left?.told).toMatchObject({
      event: { name: 'Adaeze & Tunde, at last' },
      guests,
      unseated,
    });
  });

  it('says a part was saved until another opens, and no more after that one is left', () => {
    draw('planning');
    press('about-name');
    save((last) => last);
    settle();
    expect(drawn.line).toBe('Saved');
    press('about-type');
    expect(drawn.line).toBe('');
    act(() => form().onClose());
    settle();

    expect(drawn.line).toBe('');
  });

  it('gives a member who only views no form, and the People page no team to change', () => {
    draw('canView');

    expect(page().shown.edits).toBe(false);
    for (const way of ['allDates', 'about-venue', 'people-hosts'] as const)
      expect(page().ways?.[way]).toBeUndefined();
    press('people-team');
    expect(drawn.href).toBe('/demo/event-area?event=evt-wed-4&area=people');
  });

  it('opens on its own event when its link is opened alone', () => {
    arrive('planning', null);
    act(() => root.render(<StagePage page="people" state="small" />));

    expect(page().shown.event.name).toBe(TOLD.small.event.name);
    expect(visitNow().events[eventOf('small')]).toBeDefined();
  });
});

describe('Reply by, saved (sc-190515)', () => {
  const FRIDAY = 'Saved | Replies close on Friday 30 October at 23:59, London time.';

  it('moves the reply date alone, and says so on the page until it is left', () => {
    draw('planning');
    press('about-reply-by');
    save((last) => ({ ...last, replyBy: '2026-10-30' }));
    expect(dated()).toBe(FRIDAY);
    expect(page().fromTop).toBe(1);
    settle();

    expect(page().shown.event.replyBy).toBe('Fri 30 Oct');
    expect(visitNow().events[eventOf('planning')]?.told.event).toBe(TOLD.planning.event);
    expect(drawn.said).toEqual([FRIDAY.replace(' | ', '. ')]);
    expect(drawn.focus).toEqual([row]);
    act(() => drawn.blur());
    expect(dated()).toBeNull();
  });

  it('says it for a start that took Reply by with it', () => {
    draw('planning');
    press('allDates');
    save((last) => ({ ...last, replyBy: '2026-10-30' }));

    expect(dated()).toBe(FRIDAY);
  });

  it('is said until another form opens, and no more after that one is left', () => {
    draw('planning');
    press('about-reply-by');
    save((last) => ({ ...last, replyBy: '2026-10-30' }));
    press('about-venue');
    expect(dated()).toBeNull();
    act(() => form().onClose());
    settle();

    expect(dated()).toBeNull();
  });

  it('can be set again once it was removed', () => {
    draw('planning');
    press('about-reply-by');
    save((last) => ({ ...last, replyBy: null }));

    expect(dated()).toBe('Saved | Replies stay open until the event starts.');
    expect(page().shown.event.replyBy).toBe('Replies stay open until the event starts');
  });
});

describe('an event whose dates are past changing (sc-190515)', () => {
  it.each([
    [refusedNow('ended'), 'This event is over, so its start, end and time zone can’t be changed.'],
    [
      latestOf('calledOff'),
      'This event was called off, so its start, end and time zone can’t be changed.',
    ],
  ])('says why on their row', (change, words) => {
    arriveAs('planning', change);
    act(() => root.render(<StagePage page="about" state="planning" />));

    expect(page().shown.locked).toBe(words);
  });

  it('sends the reader to the row once its form has closed on it', () => {
    draw('planning');
    const locked = { isConnected: true };
    Object.assign(page().datesRef as object, { current: locked });
    press('allDates', { isConnected: false } as never);
    act(() => form().onTold(refusedNow('ended')));
    act(() => form().onClose());
    settle();

    expect(page().shown.locked).toBeTruthy();
    expect(drawn.focus).toEqual([locked]);
  });
});

it('hands the page the row just saved, to keep clear of its toast, until a form opens (sc-190508)', () => {
  draw('planning');
  press('about-currency');
  expect(page().savedRow).toBeNull();
  save((last) => last);
  expect(page().savedRow?.row()).toBe(row);

  press('about-currency');
  expect(page().savedRow).toBeNull();
});

it('opens as its link has it, and leaves for this demo’s Events', () => {
  arrive('planning', null);
  const server = serverOf(['gone']);
  draw('planning', { language: 'fr', server, part: 'type', opens: { search: 'x' }, dated: false });

  expect(form()).toMatchObject({ part: 'type', language: 'fr', opens: { search: 'x' } });
  expect(form().server).toBe(server);
  act(() => form().onEvents());
  expect(drawn.href).toBe('/demo/overview-stages-events');
});
