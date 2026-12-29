// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { Measured } from './Measured.tsx';

const drawn = vi.hoisted(() => ({ views: [] as Record<string, unknown>[] }));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children, ...props }: { children: ReactNode }) => {
    drawn.views.push(props);

    return <div>{children}</div>;
  },
}));
vi.mock('./layerHooks.ts', () => ({
  hiddenBehind: (covered: boolean) => ({ accessibilityElementsHidden: covered }),
}));

it('cuts all it holds as one view, which Android then gives no keyboard focus (sc-190522, WG-11)', () => {
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<Measured>Cancel</Measured>));

  expect(drawn.views).toMatchObject([
    {
      removeClippedSubviews: true,
      collapsable: false,
      accessibilityElementsHidden: true,
      style: { height: 0, opacity: 0 },
    },
    { collapsable: false },
  ]);
  act(() => root.unmount());
});
