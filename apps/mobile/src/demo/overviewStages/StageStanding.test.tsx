// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { homeOf } from '../eventsHome/eventsHomeRules.ts';
import { type StateName, startOf } from '../eventsHome/eventsHomeStates.ts';
import { seenOf } from '../eventsHome/eventsHomeTold.ts';
import { useVisitEvent } from './StageCovering.tsx';
import { StageStanding, useResume } from './StageStanding.tsx';
import { staged } from './overviewStagesSample.ts';
import { openListed, visitNow } from './overviewStagesVisit.ts';

const page = vi.hoisted(() => ({
  said: [] as (string | undefined)[],
  announced: [] as string[],
  focus: 0,
  keys: 0,
  readerOn: false,
  spot: [] as string[],
  bar: null as string | null,
  fronts: new Set<() => void | (() => void)>(),
  leaves: [] as (() => void)[],
}));

const { announce, spot } = vi.hoisted(() => ({
  announce: (words: string) => page.announced.push(words),
  spot: {
    hold: () => page.spot.push('hold'),
    giveWay: () => page.spot.push('giveWay'),
    drop: () => page.spot.push('drop'),
  },
}));

vi.mock('expo-router', () => ({
  useFocusEffect: (run: () => void | (() => void)) =>
    useEffect(() => {
      page.fronts.add(run);
      const leave = run();
      if (leave != null) page.leaves.push(leave);

      return () => {
        page.fronts.delete(run);
        leave?.();
      };
    }, [run]),
}));
vi.mock('./StageCoverPanel.tsx', () => ({}));
vi.mock('./StageCoverWindow.tsx', () => ({}));
vi.mock('../../components/ReadOut.tsx', () => ({
  onceSendingSaid: () => Promise.resolve(),
  useSendingWords: (words: string | undefined) => page.said.push(words),
  useAnnounce: () => announce,
}));
vi.mock('../../components/Screen.tsx', () => ({ SETTLED_MS: 300 }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveKeysBack: () => (page.focus += 1),
  moveTabletKeys: () => (page.keys += 1),
  screenReaderHolds: () => Promise.resolve(page.readerOn),
}));
vi.mock('./useHeldSpot.tsx', () => ({
  useHeldSpot: () => ({ page: {}, button: {}, around: {}, held: null, spot }),
}));
vi.mock('../../components/settingsShell.ts', () => ({ useShell: () => ({ layout: 'phone' }) }));
vi.mock('../addingGuests/AddingGuestsFilled.tsx', () => ({
  FilledNotice: ({
    kind,
    lines,
    action,
  }: {
    kind: string;
    lines: { words: string }[];
    action?: {
      label: string;
      busy: boolean;
      onPress: () => void;
      onFocus: () => void;
      onBlur: () => void;
    };
  }) => (
    <section data-kind={kind}>
      <p>{lines.map(({ words }) => words).join(' ')}</p>
      {action != null && (
        <button
          disabled={action.busy}
          onClick={action.onPress}
          onFocus={action.onFocus}
          onBlur={action.onBlur}
        >
          {action.label}
        </button>
      )}
    </section>
  ),
}));

const IRETI = 'evt-ireti-2';
const REUNION = 'evt-past-reunion';

let host: HTMLElement;
let root: Root;

function openedFrom(state: StateName, id: string) {
  const { events, at, reads, can, resumeFails } = startOf(state);
  const now = new Date(at);
  const { upcoming, past } = homeOf(events, now, 'en-GB');
  const event = [...upcoming, ...past].find((one) => one.id === id);
  if (event == null) throw new Error(`${id} is not on the list`);

  return openListed({ state }, seenOf(event, { now, reads, can, resumeFails }));
}

function Page({ from }: { from: ReturnType<typeof openedFrom> }) {
  const { told, setTold, bar, setBar } = useVisitEvent(from);
  const { resume } = useResume(told.event.id, setTold, setBar);
  useEffect(() => {
    page.bar = bar?.words ?? null;
  }, [bar]);
  const event = staged(told);

  return (
    <>
      <h1>{event.pills.map(({ word }) => word).join(' · ')}</h1>
      <StageStanding event={event} resume={resume} />
    </>
  );
}

const draw = (state: StateName, id: string) =>
  act(() => root.render(<Page from={openedFrom(state, id)} />));
const cover = () => host.querySelector('h1')?.textContent;
const notice = () => host.querySelector('p')?.textContent;
const button = () => host.querySelector('button');
const press = () => act(() => button()?.click());
const toAnother = () => act(() => page.leaves.splice(0).forEach((leave) => leave()));
const back = () =>
  act(() =>
    page.fronts.forEach((front) => {
      const leave = front();
      if (leave != null) page.leaves.push(leave);
    }),
  );
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(page, { said: [], announced: [], spot: [], leaves: [] });
  Object.assign(page, { focus: 0, keys: 0, readerOn: false, bar: null });
  page.fronts.clear();
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a paused event, opened from Events (sc-204075, 331 to 336)', () => {
  it('says what the pause means, and resumes as Resume is pressed', async () => {
    draw('pausedLead', IRETI);
    expect(cover()).toBe('Paused · In 6 days');
    expect(notice()).toBe('Guests cannot reply or change anything until the event resumes.');

    press();
    expect([button()?.textContent, button()?.disabled]).toEqual(['Resuming…', true]);
    expect(page.said).toContain('Resuming…');

    await wait(1200);
    expect(cover()).toBe('Live · In 6 days');
    expect(host.querySelector('section')).toBeNull();
    await wait(300);
    expect([page.announced, page.focus, page.keys, page.bar]).toEqual([['Live'], 0, 0, null]);
  });

  it('takes a screen reader that was on Resume to the cover, which says Live, and announces nothing', async () => {
    page.readerOn = true;
    draw('pausedLead', IRETI);
    press();
    await wait(1500);

    expect([page.focus, page.announced]).toEqual([1, []]);
  });

  it('takes a keyboard that was on Resume to the cover, and still announces Live', async () => {
    const focus = (type: string) =>
      act(() => button()?.dispatchEvent(new FocusEvent(type, { bubbles: true })));
    draw('pausedLead', IRETI);
    press();
    focus('focusin');
    await wait(1500);

    expect([page.keys, page.focus, page.announced]).toEqual([1, 0, ['Live']]);
  });

  it('holds the place of Resume from its press, until what rose there may be pressed', async () => {
    draw('pausedLead', IRETI);
    press();
    expect(page.spot).toEqual(['hold']);

    await wait(1200);
    expect(page.spot).toEqual(['hold', 'giveWay']);
  });

  it('stays paused where Resume did not land, and lands on the next press', async () => {
    draw('resumeFailsOnce', IRETI);
    press();
    await wait(1200);
    expect(page.bar).toBe('Not resumed. Try again in a moment.');
    expect([cover(), button()?.textContent]).toEqual(['Paused · In 6 days', 'Resume']);
    expect([page.focus, visitNow().events[IRETI]?.resumeFails]).toEqual([0, 0]);
    expect([page.spot, page.announced]).toEqual([['hold', 'drop'], []]);

    press();
    expect(page.bar).toBeNull();
    await wait(1200);
    expect(cover()).toBe('Live · In 6 days');
  });

  it('is live on the way back where Resume landed behind another page', async () => {
    draw('pausedLead', IRETI);
    press();
    toAnother();
    await wait(1200);
    expect(visitNow().events[IRETI]?.told.event.status).toBe('live');

    await wait(300);
    back();
    expect([cover(), button(), page.focus]).toEqual(['Live · In 6 days', null, 0]);
  });

  it('says on the way back that a Resume behind another page did not land', async () => {
    draw('resumeFailsOnce', IRETI);
    press();
    toAnother();
    await wait(1200);
    expect(page.bar).toBeNull();

    back();
    expect([cover(), page.bar]).toEqual([
      'Paused · In 6 days',
      'Not resumed. Try again in a moment.',
    ]);
  });

  it('lands after its page has closed, and on the page opened again meanwhile', async () => {
    const seen = () => visitNow().events[IRETI];
    draw('pausedLead', IRETI);
    press();
    act(() => root.unmount());
    await wait(600);

    root = createRoot(host);
    const again = seen();
    if (again?.first == null) throw new Error('the visit has lost it');
    const from = { ...again, first: again.first };
    act(() => root.render(<Page from={from} />));
    expect([button()?.textContent, button()?.disabled]).toEqual(['Resuming…', true]);
    await wait(600);
    expect([cover(), seen()?.told.event.status]).toEqual(['Live · In 6 days', 'live']);
  });

  it('gives somebody who may only look the notice and nothing to press', () => {
    draw('pausedViewed', IRETI);

    expect(notice()).toBe('Guests cannot reply or change anything until the event resumes.');
    expect(button()).toBeNull();
  });
});

describe('an event called off, opened from Past (sc-204075, 337)', () => {
  it('says the day it was called off and what guests are told, with no way back', () => {
    draw('pastTab', REUNION);

    expect(cover()).toBe('Called off');
    expect(notice()).toBe(
      'Called off on Wed 9 Sep, before it started. Guests following their link are told it won’t go ahead.',
    );
    expect(button()).toBeNull();
  });

  it('has the days it was planned for, and no figure, date or task left', () => {
    const { when, venue, figures, coming, needs, people } = staged(
      openedFrom('pastTab', REUNION).told,
    );

    expect([when, venue]).toEqual(['Planned for Fri 25 to Sun 27 Sep', 'Calloway House, London']);
    expect([figures, coming, needs.rows]).toEqual([[], [], []]);
    expect(people.line).toBe('Hosts · Oluwaseun Adebayo-Williams and family');
  });
});

describe('Ireti’s own page (331, 336)', () => {
  const lines = (state: StateName) => {
    const { figures, needs, coming } = staged(openedFrom(state, IRETI).told);

    return {
      figures: figures.map(({ label, value, line }) => [label, value, line]),
      needs: needs.rows.map(({ line }) => line),
      coming: coming.map(({ title, day }) => [title, day]),
    };
  };
  const SHARED = {
    figures: [
      ['Coming', '31', 'of 60 invited'],
      ['No reply', '22', 'of 60 invited'],
    ],
    coming: [
      ['Ireti at 40 starts', '2026-10-30'],
      ['Ireti at 40 ends', '2026-10-31'],
    ],
  };

  it('has the figures of its row, its late task first and the task of the day', () => {
    expect(lines('pausedLead')).toEqual({
      ...SHARED,
      needs: ['2 days overdue · on the web', 'Due today · on the web'],
    });
  });

  it('asks nothing of somebody who may only look', () => {
    expect(lines('pausedViewed')).toEqual({ ...SHARED, needs: [] });
  });
});
