// @vitest-environment jsdom
import { floorItems } from '@soirely/domain';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { ChosenFrame, RoomGround } from './SeatingPadDrawing.tsx';
import { padStartOf } from './seatingPadStates.ts';

const laid = vi.hoisted((): Record<string, unknown>[] => []);

vi.mock('react-native', () => ({
  Platform: { OS: 'ios', select: ({ ios }: { ios: unknown }) => ios },
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  View: ({ children, style }: { children?: ReactNode; style?: unknown }) => {
    if (children != null) laid.push(Object.assign({}, ...[style].flat(3)));

    return <div>{children}</div>;
  },
}));
vi.mock('react-native-svg', () => {
  const Mark = ({ children }: { children?: ReactNode }) => <i>{children}</i>;

  return { default: Mark, Circle: Mark, G: Mark, Path: Mark, Rect: Mark, Text: Mark };
});
vi.mock('../../components/seating/SeatingRoomLayers.tsx', () => ({
  AtScale: ({ children }: { children: ReactNode }) => children,
  Upright: ({ children }: { children: ReactNode }) => children,
  toPixels: () => null,
}));
vi.mock('../../components/seating/SeatingMarks.tsx', () => ({ SECTION_INK: {} }));

it('draws inside views of 1 by 1 that turn about their corner, as iOS cuts what a view of no size holds (sc-190526)', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const { plan } = padStartOf('tables', 'en').pad.floor;
  const table = plan == null ? undefined : floorItems(plan).find(({ kind }) => kind === 'table');
  if (plan == null || table == null) throw new Error('The room has no table');
  const root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      <>
        <ChosenFrame item={table} s={0.4} handles={[0, 1, 2, 3, 'turn']} />
        <RoomGround plan={plan} view={{ s: 0.4, ox: 0, oy: 0 }} language="en" scale={1} />
      </>,
    ),
  );
  const small = { width: 1, height: 1, transformOrigin: 'top left' };
  const [frame, ...chips] = laid.filter(({ width }) => typeof width !== 'number' || width <= 1);

  expect(frame).toMatchObject({ ...small, transform: [{ rotate: expect.any(String) }] });
  expect(chips.length).toBeGreaterThan(0);
  for (const chip of chips) expect(chip).toMatchObject(small);
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
