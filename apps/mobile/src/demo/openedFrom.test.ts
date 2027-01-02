import { describe, expect, it, vi } from 'vitest';

import {
  type Under,
  openedFrom,
  screenUnder,
  stagesListUnder,
  upTo,
  withOver,
  wordsUnder,
} from './openedFrom.ts';

const routes = (...names: string[]) => names.map((name) => ({ name }));

describe('the top screen an event was opened from', () => {
  it('is the nearest one under it, and how far back that is', () => {
    expect(screenUnder(routes('index', 'events/index'))).toEqual({ screen: 'events', pages: 0 });
    expect(screenUnder(routes('today', 'overview-stages', 'guest-list'))).toEqual({
      screen: 'today',
      pages: 2,
    });
    expect(screenUnder(routes('today', 'calendar', 'overview-stages'))).toEqual({
      screen: 'calendar',
      pages: 1,
    });
  });

  it('is none where none is open, or where the overview’s own list is nearer', () => {
    expect(screenUnder(routes('index', 'overview-stages'))).toBeNull();
    expect(screenUnder(routes('today', 'overview-stages-events', 'overview-stages'))).toBeNull();
  });

  it.each(['notifications', 'event'] as const)(
    'is the %s it was opened over, from every tab',
    (over) => {
      const opened = { name: 'guest-list', params: { over } };
      const behind = routes('today', 'overview-stages');

      expect(screenUnder([...behind, opened])).toEqual({ screen: over, pages: 1 });
      expect(screenUnder([...behind, opened, ...routes('event-area')])).toEqual({
        screen: over,
        pages: 2,
      });
    },
  );

  it('is the page’s own, whatever event is opened over that page (sc-190507)', () => {
    const open = [
      { key: 'a', name: 'today' },
      { key: 'b', name: 'event-area' },
      { key: 'c', name: 'overview-stages', params: { over: 'event' } },
    ];

    expect(screenUnder(upTo(open, 'b'))).toEqual({ screen: 'today', pages: 1 });
    expect(screenUnder(upTo(open, 'c'))).toEqual({ screen: 'event', pages: 1 });
    expect(upTo(open, undefined)).toBe(open);
  });

  it('is none for a link from outside, with Today open under it or not (sc-190507)', () => {
    const link = { name: 'guest-list', params: { over: 'outside' } };
    const bell = { name: 'overview-stages', params: { over: 'event' } };

    expect(screenUnder([link, ...routes('event-area')])).toBeNull();
    expect(screenUnder([...routes('today'), link, ...routes('event-area')])).toBeNull();
    expect(screenUnder([...routes('today'), link, bell])).toEqual({ screen: 'event', pages: 1 });
  });

  it('is the overview’s own list only for an event opened there', () => {
    expect(stagesListUnder(routes('today', 'overview-stages-events', 'overview-stages'))).toBe(
      true,
    );
    expect(stagesListUnder(routes('overview-stages-events', 'events/index', 'guest-list'))).toBe(
      false,
    );
    expect(stagesListUnder(routes('overview-stages'))).toBe(false);
  });

  it('is named in the link, and left out where there is none', () => {
    expect(withOver('/demo/overview-stages', 'event')).toBe('/demo/overview-stages?over=event');
    expect(withOver('/demo/guest-list?event=x', null)).toBe('/demo/guest-list?event=x');
  });
});

describe('the language an event is read in (sc-190507)', () => {
  const list = (words?: string) => ({ name: 'events/index', params: { words } });
  const area = (words?: string) => ({ name: 'event-area', params: { words } });

  it('is that of the list it was opened from, on every tab', () => {
    expect(wordsUnder([list('fr'), ...routes('overview-stages', 'people')])).toBe('fr');
    expect(wordsUnder([list('fr'), list(), ...routes('overview-stages')])).toBeNull();
  });

  it('is a page’s own where its link has one, and the next page’s after it', () => {
    expect(wordsUnder([list(), area('pt'), ...routes('people')])).toBe('pt');
  });

  it('is never that of a list under a link from outside', () => {
    const link = { name: 'guest-list', params: { over: 'outside' } };

    expect(wordsUnder([list('es'), link, area()])).toBeNull();
  });
});

describe('going back to it', () => {
  const keeper = (under: Under | null) => ({ under: () => under, back: vi.fn() });

  it('goes only while a screen is kept, and through the last one kept', () => {
    expect(openedFrom.goBack()).toBe(false);
    const first = keeper({ screen: 'today', pages: 1 });
    const second = keeper({ screen: 'events', pages: 2 });
    const letFirstGo = openedFrom.keep(first);
    const letSecondGo = openedFrom.keep(second);

    expect(openedFrom.screen()).toBe('events');
    expect(openedFrom.goBack()).toBe(true);
    expect(second.back).toHaveBeenCalledExactlyOnceWith(2);

    letSecondGo();
    expect(openedFrom.screen()).toBe('today');
    expect(openedFrom.goBack()).toBe(true);
    expect(first.back).toHaveBeenCalledExactlyOnceWith(1);

    letFirstGo();
    expect(openedFrom.screen()).toBeNull();
    expect(openedFrom.goBack()).toBe(false);
  });

  it('leaves alone a screen the way back does not name, and closes nothing on the screen itself', () => {
    const today = keeper({ screen: 'today', pages: 1 });
    const letTodayGo = openedFrom.keep(today);
    expect(openedFrom.goBack('events')).toBe(false);
    expect(today.back).not.toHaveBeenCalled();
    letTodayGo();

    const here = keeper({ screen: 'events', pages: 0 });
    const letHereGo = openedFrom.keep(here);
    expect(openedFrom.goBack('events')).toBe(true);
    expect(here.back).not.toHaveBeenCalled();
    letHereGo();
  });
});
