import { describe, expect, it } from 'vitest';

import { OVERVIEW_HOME_BOARDS } from './OverviewHomeBoards.ts';
import {
  DESTINATIONS,
  MANAGE,
  PAGES,
  PAGE_ORDER,
  bannerLine,
  destinationHref,
  destinationOf,
  hrefOf,
  manageFor,
  menuOpenOf,
  nextBesideLinks,
  opensSentence,
  overviewPageOf,
  overviewStateOf,
  pageHref,
  sampleOf,
  whatsNext,
} from './overviewHomeRules.ts';

describe('the event overview as a short home', () => {
  it('reads its state, page and menu from the route', () => {
    expect(overviewStateOf('draft')).toBe('draft');
    expect(overviewStateOf('dayOf')).toBe('dayOf');
    expect(overviewStateOf('nope')).toBe('populated');
    expect(overviewPageOf('settings')).toBe('settings');
    expect(overviewPageOf(undefined)).toBe('people');
    expect(menuOpenOf('open')).toBe(true);
    expect(menuOpenOf(undefined)).toBe(false);
  });

  it('links its three pages in the order the AC gives', () => {
    expect(PAGE_ORDER.map((page) => PAGES[page].title)).toEqual([
      'Guests, hosts and team',
      'About this event',
      'Event settings',
    ]);
    expect(pageHref('about', 'draft')).toBe('/demo/overview-home-page?page=about&state=draft');
  });

  it('leaves the draft’s missing values off the banner', () => {
    expect(bannerLine(sampleOf('populated'))).toBe('Sat, Jun 13 · 14:00 to 23:30 · The Glasshouse');
    expect(bannerLine(sampleOf('draft'))).toBe('Sat, Aug 8 · 18:00');
    expect(sampleOf('draft').countdown).toBeNull();
  });

  it('leads What’s next with setup in a draft and the day-of tools on the day', () => {
    expect(whatsNext('draft')[0]?.rows[0]?.label).toBe('Add a venue');
    expect(whatsNext('dayOf')[0]?.rows.map((row) => row.label)).toEqual([
      'Your night',
      'Kitchen station',
      'Floor',
    ]);
    expect(whatsNext('populated').map((card) => card.heading)).toEqual(['Needs you', 'Coming up']);
  });

  it('ends What’s next with All dates in every state', () => {
    for (const state of ['populated', 'dayOf', 'draft'] as const) {
      expect(whatsNext(state).at(-1)?.rows.at(-1)?.to).toBe('allDates');
    }
  });

  it('puts What’s next beside the links only on an iPad', () => {
    expect(nextBesideLinks('phone')).toBe(false);
    expect(nextBesideLinks('tabletPortrait')).toBe(true);
    expect(nextBesideLinks('tabletLandscape')).toBe(true);
  });

  it('offers Manage by the product’s rule for the phase', () => {
    expect(manageFor('draft')).toEqual(['duplicate', 'delete']);
    expect(manageFor('populated')).toEqual(['duplicate', 'pause', 'callOff', 'delete']);
  });

  it('sends each Manage row where the demo opens it', () => {
    expect(hrefOf(MANAGE.duplicate.to)).toBe('/demo/events/evt-wed-4?state=duplicate');
    expect(hrefOf(MANAGE.pause.to)).toBe('/demo/overview-home-to?what=settings-pause');
    expect(hrefOf('allDates')).toBe('/demo/all-dates');
  });

  it('names what was tapped on its stand-in page', () => {
    expect(destinationOf('tile-guests')).toBe('tile-guests');
    expect(destinationOf('hasOwnProperty')).toBeNull();
    expect(destinationHref('bell')).toBe('/demo/overview-home-to?what=bell');
    expect(opensSentence('people-team')).toBe(
      'In the product, Team opens People, this event’s team, as it does from today’s Overview.',
    );
  });

  it('writes no em dash', () => {
    const words = [
      ...Object.values(DESTINATIONS).flatMap((to) => [to.title, to.thing, to.opens]),
      ...Object.values(MANAGE).flatMap((row) => [row.label, row.line]),
      ...Object.values(PAGES).flatMap((page) => [page.title, page.line]),
      ...OVERVIEW_HOME_BOARDS.flatMap((board) => [board.title, board.what]),
    ];
    expect(words.filter((word) => word.includes('—'))).toEqual([]);
  });

  it('links every state from the demo’s list', () => {
    expect(OVERVIEW_HOME_BOARDS).toHaveLength(10);
  });
});
