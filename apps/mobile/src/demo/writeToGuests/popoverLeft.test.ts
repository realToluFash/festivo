import { expect, it } from 'vitest';

import { popoverLeft } from './popoverLeft.ts';

it('starts at what opened it, and is whole on the screen from Change at the end of a row', () => {
  expect([popoverLeft(420, 380, 1010), popoverLeft(940, 380, 1010)]).toEqual([420, 630]);
});
