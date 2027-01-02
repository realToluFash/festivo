import { expect, it } from 'vitest';

import { linkArrived, pagesChanged, withOutside } from './fromOutside.ts';
import { screenUnder, stagesListUnder, wordsUnder } from './openedFrom.ts';

const LINK = 'soirely:///demo/guest-list?event=evt-wed-4';
const WEDDING = 'soirely:///demo/events/evt-wed-4';
const page = (key: string, name: string, params?: object) => ({ key, name, params });
const wedding = (key: string, params?: object) =>
  page(key, 'events/[id]', { id: 'evt-wed-4', ...params });

it('takes the page a bare link opens for one from outside, whatever was open before (sc-190507)', () => {
  const open = [page('a1', 'today')];
  linkArrived(LINK, open);
  const after = withOutside([...open, page('a2', 'guest-list')]);

  expect(screenUnder(after)).toBeNull();
  expect(screenUnder(withOutside([...after, page('a3', 'event-area')]))).toBeNull();
});

it('leaves a page the app opens with its opener, before the link and after it', () => {
  const open = [page('b1', 'today'), page('b2', 'guest-list')];
  expect(screenUnder(withOutside(open))).toEqual({ screen: 'today', pages: 1 });
  linkArrived('soirely:///demo/write-to-guests?event=evt-wed-4', open);
  withOutside([...open, page('b3', 'write-to-guests')]);

  expect(screenUnder(withOutside([page('b1', 'today'), page('b4', 'guest-list')]))).toEqual({
    screen: 'today',
    pages: 1,
  });
});

it('takes the page in front where the link opens that one again', () => {
  const open = [page('c1', 'calendar'), page('c2', 'guest-list')];
  linkArrived(LINK, open);

  expect(screenUnder(withOutside(open))).toBeNull();
});

it('keeps a list opened by a link as the opener of what is opened from it', () => {
  const open = [page('d1', 'today')];
  linkArrived('soirely:///demo/overview-stages-events', open);
  const after = [...open, page('d2', 'overview-stages-events'), page('d3', 'overview-stages')];

  expect(stagesListUnder(withOutside(after))).toBe(true);
});

it('leaves an event opened from a list that a link opened again with that list (sc-190507)', () => {
  const list = page('e1', 'events/index', { words: 'fr' });
  linkArrived('soirely:///demo/events?words=fr', [page('e1', 'events/index')]);
  const after = withOutside([list, wedding('e2')]);

  expect(screenUnder(after)).toEqual({ screen: 'events', pages: 1 });
  expect(wordsUnder(after)).toBe('fr');
});

it('leaves an event opened from Today after two links to the same event (sc-190507)', () => {
  const today = page('f1', 'today');
  linkArrived(`${WEDDING}?from=today&area=guests`, [today]);
  const first = withOutside([today, wedding('f2', { from: 'today' })]);
  expect(screenUnder(first)).toBeNull();
  linkArrived(`${WEDDING}?from=calendar&area=guests`, first);
  expect(screenUnder(withOutside([today, wedding('f2', { from: 'calendar' })]))).toBeNull();

  expect(screenUnder(withOutside([today, wedding('f3')]))).toEqual({ screen: 'today', pages: 1 });
});

it('takes another event a link opens over the one in front for one from outside', () => {
  const open = [page('g1', 'today'), page('g2', 'events/[id]', { id: 'evt-other' })];
  linkArrived(WEDDING, open);

  expect(screenUnder(withOutside([...open, wedding('g3')]))).toBeNull();
});

it.each([
  ['a page outside the demo', 'soirely:///events/evt-wed-4'],
  ['another page of the demo, refused by a form', LINK],
])('leaves the next page opened with its opener after a link to %s', (_, link) => {
  const today = page('h1', 'today');
  linkArrived(link, [today]);

  expect(screenUnder(withOutside([today, wedding('h2')]))).toEqual({ screen: 'today', pages: 1 });
});

it('ends the wait for a refused link once the pages change, even for the page it named', () => {
  const today = page('i1', 'today');
  const form = page('i2', 'new-event');
  linkArrived(WEDDING, [today, form]);
  expect(withOutside([today, form])).toHaveLength(2);
  pagesChanged([today]);

  expect(screenUnder(withOutside([today, wedding('i3')]))).toEqual({ screen: 'today', pages: 1 });
});

it('takes a page for the link’s where the change of pages is heard before it is drawn', () => {
  const open = [page('j1', 'today')];
  linkArrived(WEDDING, open);
  const after = [...open, wedding('j2')];
  pagesChanged(after);

  expect(screenUnder(withOutside(after))).toBeNull();
});
