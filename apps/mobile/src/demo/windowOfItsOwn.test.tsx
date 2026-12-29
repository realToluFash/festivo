// @vitest-environment jsdom
import { act, type Ref, useImperativeHandle } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useWindowBody } from './windowOfItsOwn.ts';

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('../components/focusedFieldInSight.ts', () => ({
  useFocusedFieldInSight: () => ({ hold: () => undefined }),
}));
vi.mock('../components/Screen.tsx', () => ({
  SETTLED_MS: 500,
  useBodyScreenScroll: () => ({}),
  useFocusOnAnswer: () => ({}),
}));
vi.mock('../components/Sheet.tsx', () => ({ useUnnamedWindow: () => false }));

const scrollTo = vi.fn();
let root: Root;

function Page({ toTop, topAt }: { toTop: number; topAt: { current: number } | undefined }) {
  const { body } = useWindowBody(toTop, false, topAt);
  useImperativeHandle(body.ref as Ref<unknown>, () => ({ scrollTo }));

  return null;
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  scrollTo.mockClear();
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it.each([
  ['what stands for its top', { current: 60 }, 60],
  ['its very top when nothing does', undefined, 0],
])('goes back to %s each time it is sent there (sc-190510)', (_to, topAt, y) => {
  act(() => root.render(<Page toTop={0} topAt={topAt} />));
  expect(scrollTo).not.toHaveBeenCalled();
  act(() => root.render(<Page toTop={1} topAt={topAt} />));
  expect(scrollTo.mock.calls).toEqual([[{ y, animated: true }]]);
});
