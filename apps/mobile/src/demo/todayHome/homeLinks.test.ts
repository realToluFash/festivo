import { describe, expect, it } from 'vitest';

import { OLDER, homeStateOf } from './homeLinks.ts';
import { TODAY_HOME_BOARDS } from './TodayHomeBoards.ts';
import { STATES } from './todayHomeStates.ts';

const linkOf = (href: string) =>
  Object.fromEntries(new URL(href, 'https://demo.invalid').searchParams);

describe('what a link to Today opens (sc-203809)', () => {
  it('opens the planning day with nothing said', () => {
    expect(homeStateOf({}, true)).toBe('planning');
    expect(homeStateOf({ words: 'fr', n: '4' }, true)).toBe('planning');
  });

  it.each(OLDER)('keeps the older look for a link with ?%s=', (name) => {
    expect(homeStateOf({ [name]: 'x' }, true)).toBeNull();
  });

  it('keeps the older look for a state of its own, and for nobody in an organisation', () => {
    expect(homeStateOf({ state: 'invitations' }, true)).toBeNull();
    expect(homeStateOf({}, false)).toBeNull();
    expect(homeStateOf({ state: 'live' }, false)).toBe('live');
  });

  it('has a board for every state there is, each at a link of its own', () => {
    const opened = TODAY_HOME_BOARDS.map(({ href }) => homeStateOf(linkOf(href), true));

    expect(new Set(opened)).toEqual(new Set(Object.keys(STATES)));
    expect(new Set(TODAY_HOME_BOARDS.map(({ href }) => href)).size).toBe(TODAY_HOME_BOARDS.length);
    expect(new Set(TODAY_HOME_BOARDS.map(({ title }) => title)).size).toBe(
      TODAY_HOME_BOARDS.length,
    );
  });
});
