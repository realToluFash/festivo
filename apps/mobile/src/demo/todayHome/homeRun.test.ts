import { describe, expect, it } from 'vitest';

import { type RunItem, minutesOf, trackView } from '../runView/runViewModel.ts';
import { type HomeRunLink, homeRunHref, homeRunOf } from './homeRun.ts';
import { type Cue, type Panel, leadOf, panelOf } from './todayHomeRules.ts';
import { hourAt, speechIn } from './todayHomeSpeech.ts';
import { STATES, type StateName } from './todayHomeStates.ts';

const MINUTE = 60_000;
const NAMES = Object.keys(STATES) as StateName[];
const EN = speechIn('en');

const paramsOf = (href: string): HomeRunLink =>
  Object.fromEntries(new URL(href, 'https://demo.invalid').searchParams);

function shownAt(state: StateName, after = 0) {
  const now = new Date(Date.parse(STATES[state].at) + after * MINUTE);

  return { now, panel: panelOf(STATES[state].events, now) };
}

function opened(state: StateName, after = 0) {
  const { now, panel } = shownAt(state, after);
  const today = homeRunOf(paramsOf(homeRunHref(state, panel!.event, now)))!;
  const [track, ...others] = today.run.tracks;

  return { today, others, view: trackView(track!, today.run.clock) };
}

const hasRun = (panel: Panel | null): panel is Panel =>
  panel != null && panel.leads.kind !== 'event';
const nextOn = ({ leads, next }: Panel): Cue | null => (leads.kind === 'next' ? leads.cue : next);
const titles = (items: readonly { item: RunItem }[]) => items.map(({ item }) => item.title);

const WITH_A_RUN = NAMES.flatMap((state) =>
  [0, 1, 25, 95]
    .filter((after) => hasRun(shownAt(state, after).panel))
    .map((after) => [state, after] as const),
);

describe('the Run view Today opens (sc-203809)', () => {
  it('is there for every state whose event has a run, from the first of them to the Friday', () => {
    expect(new Set(WITH_A_RUN.map(([state]) => state))).toEqual(
      new Set([
        'live',
        'late',
        'longCue',
        'between',
        'beforeFirst',
        'allDone',
        'foldedNow',
        'foldedLong',
        'foldedNext',
        'offline',
        'arriving',
        'crowded',
        'crowdedFolded',
        'starting',
        'twoLive',
        'threeLive',
        'twoLiveLong',
        'twoLiveOffline',
        'otherEnding',
        'nextTomorrow',
      ]),
    );
  });

  it.each(WITH_A_RUN)('of %s, %d min on, has what Today has', (state, after) => {
    const { now, panel } = shownAt(state, after);
    const { event, leads, figure } = panel!;
    const { today, others, view } = opened(state, after);
    const hour = (at: string) => hourAt(at, event.zone, EN).time;
    const next = nextOn(panel!);

    expect(others).toEqual([]);
    expect(today.run.clock).toBe(hour(now.toISOString()));
    expect(titles(view.now)).toEqual(leads.kind === 'now' ? [leads.title] : []);
    expect(view.figure).toEqual(figure);
    expect(view.next && [view.next.item.title, view.next.item.planned, view.next.expected]).toEqual(
      next && [next.title, hour(next.planned), hour(next.expected)],
    );
    expect(view.rows.map(({ item }) => item.planned)).toEqual(
      panel!.stops.map(({ at }) => hour(at)),
    );
    expect(today.event).toMatchObject({
      id: event.id,
      name: event.name,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      phase: 'happening_now',
    });
    expect(today.now).toEqual(now);
  });

  it('has the speeches on and the first dance 12 minutes late', () => {
    const { today, view } = opened('late');

    expect(today.run.clock).toBe('20:42');
    expect(view.now[0]?.item).toMatchObject({
      title: 'Speeches',
      planned: '19:50',
      started: '20:04',
    });
    expect(view.figure).toEqual({ kind: 'behind', minutes: 12 });
    expect(view.next).toMatchObject({
      item: { title: 'First dance', planned: '20:30' },
      expected: '20:42',
    });
  });

  it('stays on the first night once midnight has passed', () => {
    const { today, view } = opened('nextTomorrow', 25);

    expect(today.run.clock).toBe('00:05');
    expect(minutesOf(today.run.clock)).toBeGreaterThan(minutesOf('23:55'));
    expect(titles(view.now)).toEqual(['Last orders']);
    expect(view.next).toMatchObject({ item: { planned: '23:55' }, expected: '00:15' });
  });

  it('opens at the state’s own hour for a link with none', () => {
    const link = { today: 'late', event: 'evt-wed-4' };

    expect(homeRunOf(link)?.run.clock).toBe('20:42');
    expect(homeRunOf({ ...link, at: 'x' })?.run.clock).toBe('20:42');
  });

  it('leaves the Run view’s own links, and an event with no run, alone', () => {
    const { event } = shownAt('oneDay').panel!;

    expect(homeRunOf({})).toBeNull();
    expect(homeRunOf({ today: 'behind' })).toBeNull();
    expect(leadOf(STATES.oneDay.events, new Date(STATES.oneDay.at))).toBe(event);
    expect(homeRunOf({ today: 'oneDay', event: event.id })).toBeNull();
  });
});
