// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, expect, it, vi } from 'vitest';

import type { AreaKey } from '../events/EventsSample.ts';
import type { Shown } from '../events/EventsModel.ts';
import { GUESTS, type SampleGuest } from '../guests/GuestsSample.ts';
import { type Leave, areaPress } from '../guests/HeldDraft.ts';
import { SeatingGuest } from './SeatingGuest.tsx';
import { startOf } from './SeatingStart.ts';

const waiting = vi.hoisted((): { go: (() => void) | null } => ({ go: null }));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/SummaryRows.tsx', () => ({
  Row: ({ trail }: { trail: ReactNode }) => <div>{trail}</div>,
  TextAction: ({ testID, onPress }: { testID: string; onPress: () => void }) => (
    <button data-testid={testID} onClick={onPress} />
  ),
}));
vi.mock('./SeatingSheets.tsx', () => ({ tile: () => null }));
vi.mock('../guests/GuestsParts.tsx', () => ({ BlockHead: () => null }));
// The Guests screen with a draft held: whatever goes through `leave` waits for the answer.
vi.mock('../guests/GuestsScreen.tsx', () => ({
  GuestsScreen: ({
    openOn,
    openArea = 'guests',
    onArea,
    renderSeat,
  }: {
    openOn: string;
    openArea?: AreaKey;
    onArea: (area: AreaKey) => void;
    renderSeat: (guest: SampleGuest, leave: Leave) => ReactNode;
  }) => {
    const leave: Leave = (go) => {
      waiting.go = go;
    };
    const guest = GUESTS.find((one) => one.key === openOn);
    return (
      <>
        {(['guests', 'seating'] as const).map((area) => (
          <button
            key={area}
            data-testid={area}
            onClick={() => areaPress(openArea, onArea, leave)(area)}
          />
        ))}
        {guest != null && renderSeat(guest, leave)}
      </>
    );
  },
}));

beforeEach(() => {
  waiting.go = null;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});

it.each([
  ['noSeat', 'seating.guest.seat', { type: 'fromGuest', seated: false }],
  ['seat', 'seating.guest.change', { type: 'fromGuest', seated: true }],
  ['noSeat', 'seating', { type: 'closeGuest' }],
  ['noSeat', 'guests', 'guests'],
] as const)(
  'asks before %s’s %s leaves Seating’s guest with a draft waiting (sc-202199)',
  (which, press, then) => {
    const go = vi.fn();
    const onArea = vi.fn();
    const m = { ...startOf('guestSeat', 'landscape'), guest: which };
    const host = document.createElement('div');
    const root = createRoot(host);
    act(() =>
      root.render(
        <SeatingGuest
          m={m}
          go={go}
          event={{} as Shown}
          now={new Date()}
          more={false}
          onMore={vi.fn()}
          onArea={onArea}
          onRemind={vi.fn()}
        />,
      ),
    );

    act(() => host.querySelector<HTMLElement>(`[data-testid="${press}"]`)?.click());
    expect(go).not.toHaveBeenCalled();
    expect(onArea).not.toHaveBeenCalled();
    expect(waiting.go).not.toBeNull();

    waiting.go?.();
    if (typeof then === 'string') expect(onArea).toHaveBeenCalledWith(then);
    else expect(go).toHaveBeenCalledWith(expect.objectContaining(then));
    act(() => root.unmount());
  },
);
