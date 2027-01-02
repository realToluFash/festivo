import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

import { OrganisationStep } from './OrganisationStep.tsx';

const text = vi.hoisted(() => ({ scale: 1 }));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
vi.mock('../../layout/useWindowDimensions.ts', () => ({
  useWindowDimensions: () => ({ width: 375, height: 667, scale: 2, fontScale: text.scale }),
}));
vi.mock('./OrganisationBar.tsx', () => ({ OrganisationBar: () => <>bar </> }));
vi.mock('../DemoScreen.tsx', () => ({
  DemoScreen: (props: {
    nav?: ReactNode;
    foot?: ReactNode;
    waiting?: boolean;
    children: ReactNode;
  }) => (
    <>
      [{props.nav}]({props.children})[{props.foot}]{props.waiting && ' waiting'}
    </>
  ),
}));

function drawnAt(scale: number, step: ReactNode): string {
  text.scale = scale;

  return renderToStaticMarkup(step);
}

const entry = <OrganisationStep foot="Continue">fields </OrganisationStep>;

it('docks the bar and the foot at standard text', () => {
  expect(drawnAt(1, entry)).toBe('[bar ](fields )[Continue]');
});

it('puts the bar before the fields and the foot after them, once each, from the first accessibility size', () => {
  expect(drawnAt(1.786, entry)).toBe('[](bar fields Continue)[]');
});

it('keeps the bar over the loading indicator at every size', () => {
  const loading = <OrganisationStep waiting>Loading</OrganisationStep>;

  expect(drawnAt(1, loading)).toBe('[bar ](Loading)[] waiting');
  expect(drawnAt(3.119, loading)).toBe('[](bar Loading)[] waiting');
});
