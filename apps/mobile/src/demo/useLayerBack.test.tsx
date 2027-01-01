// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useLayerBack } from './useLayerBack.ts';

const backs = vi.hoisted(() => new Set<() => boolean>());
vi.mock('react-native', () => ({
  BackHandler: {
    addEventListener: (_: string, heard: () => boolean) => {
      backs.add(heard);

      return { remove: () => void backs.delete(heard) };
    },
  },
}));

function Layer({ open, close }: { open: boolean; close: () => void }) {
  useLayerBack(open, close);

  return null;
}

let root: Root;
const draw = (open: boolean, close: () => void) =>
  act(() => root.render(<Layer {...{ open, close }} />));
const key = (pressed: string) =>
  window.dispatchEvent(new KeyboardEvent('keydown', { key: pressed }));

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  root = createRoot(document.createElement('div'));
});
afterEach(() => act(() => root.unmount()));

it('closes the open layer on Back and on Escape, and leaves both alone with none open', () => {
  const [first, latest] = [vi.fn(), vi.fn()];
  draw(false, first);
  key('Escape');
  expect(backs.size).toBe(0);

  draw(true, first);
  draw(true, latest);
  expect([...backs].map((back) => back())).toEqual([true]);
  key('Escape');
  key('Enter');
  expect(latest).toHaveBeenCalledTimes(2);
  expect(first).not.toHaveBeenCalled();

  draw(false, latest);
  key('Escape');
  expect(backs.size).toBe(0);
  expect(latest).toHaveBeenCalledTimes(2);
});
