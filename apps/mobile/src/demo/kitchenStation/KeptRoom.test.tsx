// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { View } from '../laidOutForTests.tsx';
import { pageForTests } from '../serviceForTests.tsx';
import { KeptRoom } from './KeptRoom.tsx';

vi.mock('react-native', () => import('../laidOutForTests.tsx'));

const { begin, draw, end, topOf } = pageForTests();
const show = (tall: number | null) =>
  draw(
    <View>
      <KeptRoom>{tall != null && <View style={{ height: tall }} />}</KeptRoom>
      <View testID="under" />
    </View>,
    'phone',
  );

beforeEach(begin);
afterEach(end);

it('keeps the room of what grew in it once that has gone', () => {
  show(60);
  show(90);
  expect(topOf('under')).toBe(90);
  show(30);
  show(null);

  expect(topOf('under')).toBe(90);
});
