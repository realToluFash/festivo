import { expect, it } from 'vitest';

import { linkArrived, withOutside } from './fromOutside.ts';
import { screenUnder, stagesListUnder } from './openedFrom.ts';

const LINK = 'soirely:///demo/guest-list?event=evt-wed-4';
const page = (key: string, name: string) => ({ key, name });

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
