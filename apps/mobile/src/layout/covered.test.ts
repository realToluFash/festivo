import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

import { SEE_THROUGH, covered } from './covered.ts';

const stack = (names: string[], index = names.length - 1) => ({
  index,
  routes: names.map((name) => ({ key: name, name })),
});

it('is covered only by a screen in front that fills the window', () => {
  expect(covered(stack(['index', 'events/index']), 'index')).toBe(true);
  expect(covered(stack(['index', 'events/index']), 'events/index')).toBe(false);
  expect(covered(stack(['index', 'due/[reminderId]']), 'index')).toBe(false);
  expect(covered(stack(['index', 'events/index', 'due/[reminderId]']), 'index')).toBe(true);
});

it('is not covered by a screen loaded ahead, or once it has left the stack', () => {
  expect(covered(stack(['index', 'events/index'], 0), 'index')).toBe(false);
  expect(covered(stack(['index']), 'gone')).toBe(false);
});

it('names every root screen a phone draws see-through', () => {
  const root = readFileSync(new URL('../../app/_layout.tsx', import.meta.url), 'utf8');
  const always = [
    ...root.matchAll(/name="([^"]+)"\s+options=\{\{ presentation: 'transparentModal'/gu),
  ];

  expect(always.map(([, name]) => name)).toEqual(SEE_THROUGH);
});
