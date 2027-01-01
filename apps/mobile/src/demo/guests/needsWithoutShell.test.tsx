// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

import { NO_NEEDS, NW } from './GuestNeeds.ts';
import { NeedsSection } from './GuestNeedsParts.tsx';

vi.mock('react-native', () => import('../laidOutForTests.tsx'));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaFrame: () => ({ width: 393, height: 852 }),
}));
vi.mock('../../components/Field.tsx', () => ({
  Field: () => null,
  FieldError: () => null,
  TextField: () => null,
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: () => undefined,
}));
vi.mock('../../components/Summary.tsx', () => ({
  Row: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock('../../components/AccountCard.tsx', () => ({ LineIcon: () => null }));
vi.mock('../../components/Text.tsx', () => ({
  Text: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock('./useOtherCursor.ts', () => ({
  useOtherCursor: (_on: boolean, _field: unknown, onTick: unknown) => onTick,
}));
vi.mock('../requiredFields/RequiredParts.tsx', () => ({
  Shown: ({ children }: { children?: ReactNode }) => children,
  TypedBox: ({ children }: { children?: ReactNode }) => children,
}));

it.each([false, true])('draws in a form with no shell around it, open %s', (open) => {
  const drawn = renderToString(
    <NeedsSection
      title={NW.needs}
      needs={NO_NEEDS}
      onChange={() => {}}
      open={open}
      onToggle={() => {}}
      lines={{}}
      testID="needs"
    />,
  );

  expect(drawn).toContain(NW.needs);
  expect(drawn.includes(NW.allergies)).toBe(open);
});
