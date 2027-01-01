// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { View, device, settle } from '../laidOutForTests.tsx';
import { GrowsUp, NextList } from './NextList.tsx';

const parts = vi.hoisted(() => () => import('../serviceForTests.tsx'));
vi.mock('react-native', () => import('../laidOutForTests.tsx'));
vi.mock('../../components/intoView.ts', async () => (await parts()).intoView);
vi.mock('../../components/Screen.tsx', async () => (await parts()).screen);
vi.mock('../../components/screenReaderFocus.ts', async () => (await parts()).screenReaderFocus);

let host: HTMLElement;
let root: Root;

const draw = (as: string, tall: number, of = 'the table') => {
  act(() =>
    root.render(
      <View style={{ height: device.height }}>
        <NextList foot={0} from={200} style={{ height: device.height }} testID="list">
          <GrowsUp as={as} of={of}>
            <View style={{ height: tall }} />
          </GrowsUp>
          <View style={{ height: 2000 }} testID="rows" />
        </NextList>
      </View>,
    ),
  );
  settle((told) => act(told));
};
const rows = () => host.querySelector('[data-testid="rows"]')?.getBoundingClientRect().top;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it('leaves the rows where they are as the lines over them grow, and as they shrink again', () => {
  draw('going', 60);
  const before = rows();
  draw('paused', 96);
  expect(rows()).toBe(before);
  draw('going', 60);
  expect(rows()).toBe(before);
});

it('stays where it is when other lines take their place', () => {
  draw('going', 60);
  const before = rows() ?? 0;
  draw('paused', 96, 'the next table');
  expect(rows()).toBe(before + 36);
});
