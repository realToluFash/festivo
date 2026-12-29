// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SeatingPadCurrent } from './SeatingPadCurrent.tsx';
import { FoundRow as PadFoundRow } from './SeatingPadGuestRows.tsx';
import { CurrentSeats } from './SeatingRoomCurrent.tsx';
import type { Act, Floor } from './seatingRoomFlow.ts';
import { WEDDING, guestId, table } from './seatingRoomSample.ts';
import { SpeechProvider } from './SeatingRoomSpeech.tsx';
import { elsewhere, leaves, played, putIn, startOf, without } from './seatingRoomStates.ts';
import { FoundRow } from './SeatingRoomTray.tsx';
import { LANGUAGES, type Language } from './seatingRoomWords.ts';

const heard = vi.hoisted(() => ({ last: null as string | null }));

vi.mock('react-native', () => {
  interface Props {
    children?: ReactNode;
    accessibilityLabel?: string;
    onPress?: () => void;
  }
  const Box = ({ children, accessibilityLabel, onPress }: Props) =>
    onPress == null ? (
      <div aria-label={accessibilityLabel}>{children}</div>
    ) : (
      <button aria-label={accessibilityLabel} onClick={onPress}>
        {children}
      </button>
    );

  return {
    Animated: { View: Box },
    Platform: { OS: 'ios' },
    StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
    View: Box,
    Pressable: Box,
    ScrollView: Box,
  };
});
vi.mock('react-native-gesture-handler', () => ({ GestureDetector: () => null }));
vi.mock('react-native-reanimated', () => ({ default: { View: () => null } }));
vi.mock('../../components/ReadOut.tsx', () => ({
  useReadOut: (words: string) => {
    heard.last = words;
  },
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/seating/SeatingMarks.tsx', () => ({ SeatIcon: () => null }));
vi.mock('../../components/keyboardWatch.ts', () => ({ putKeysAway: () => undefined }));
vi.mock('../../components/focusedField.ts', () => ({ useFocusedFieldWatch: () => ({}) }));
vi.mock('../HintedField.tsx', () => ({ HintedField: () => null }));
vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('../layerHooks.ts', () => ({
  hiddenBehind: () => ({}),
  useArrival: () => null,
  usePullToClose: () => ({}),
  useRise: () => 0,
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  KitMark: () => null,
  LOOK: {},
  jewelled: () => ({}),
}));
vi.mock('../guestList/GuestListParts.tsx', () => ({ Avatar: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', () => {
  const Words = ({ children }: { children: ReactNode }) => <span>{children}</span>;

  return {
    AtFirstLine: ({ children }: { children: ReactNode }) => children,
    Mark: () => null,
    PillWords: Words,
    Words,
    useMarkSize: (size: number) => size,
    useStacked: () => false,
    useTextScale: () => 1,
  };
});
vi.mock('../writeToGuests/WriteParts.tsx', () => ({ ErrorLine: () => null }));
vi.mock('./SeatingPadDrawing.tsx', () => ({ hidden: {} }));
vi.mock('./SeatingPadWords.tsx', () => {
  const Words = ({ children }: { children: ReactNode }) => <span>{children}</span>;

  return { PadFacts: Words, PadWords: Words, usePadGrown: () => false };
});
vi.mock('./SeatingRoomSheet.tsx', () => ({
  Sheet: ({ title, children }: { title: string; children: ReactNode }) => (
    <section aria-label={title}>{children}</section>
  ),
}));
vi.mock('./useGuestDrag.ts', () => ({}));

const MARTA = 'Marta Silva';
const HALIMA = 'Halima Yusuf';
const REVIEW: Act = { act: 'review' };

let host: HTMLElement;
let root: Root;
let pressed: unknown[];

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
  pressed = [];
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

function drawn(children: ReactNode, language: Language = 'en') {
  act(() => root.render(<SpeechProvider language={language}>{children}</SpeechProvider>));
}

const buttons = () => [...host.querySelectorAll('button')].map((one) => one.ariaLabel);
const reviewed = (change = putIn(MARTA, [table(5), 9])) =>
  played(elsewhere(startOf('swapped', 'en').floor, change), { act: 'undo' }, REVIEW);

const LISTS = [
  ['a phone', false],
  ['an iPad', true],
] as const;

function list({ plan, sheet }: Floor, onPad: boolean) {
  if (plan == null || sheet?.kind !== 'current') throw new Error('no list is open');
  const props = { plan, people: sheet.people, act: (one: unknown) => pressed.push(one) };

  return onPad ? (
    <SeatingPadCurrent {...props} upright={false} tall={300} style={null} />
  ) : (
    <CurrentSeats {...props} />
  );
}

describe.each(LISTS)('Current seats on %s (sc-190524)', (_, onPad) => {
  const shows = () => buttons().filter((one) => one?.startsWith('Show seat'));

  it('has a way to each chair, read with the name of who sits there', () => {
    drawn(list(reviewed(), onPad));
    expect(shows()).toEqual([`Show seat, ${HALIMA}`, `Show seat, ${MARTA}`]);

    act(() => host.querySelector<HTMLElement>(`[aria-label="Show seat, ${MARTA}"]`)?.click());
    expect(pressed).toEqual([{ act: 'showSeat', guestId: guestId(MARTA) }]);
  });

  it('has none for somebody removed or without a seat, and says which', () => {
    drawn(list(reviewed(without(HALIMA)), onPad));
    expect(shows()).toEqual([`Show seat, ${MARTA}`]);
    expect(host.textContent).toContain('No longer on the guest list');

    drawn(list(reviewed(leaves(MARTA)), onPad));
    expect(shows()).toEqual([`Show seat, ${HALIMA}`]);
    expect(heard.last).toContain(`${MARTA}, Without a seat`);
  });
});

it('reads Show seat the same in Find a guest, in each language', () => {
  const guest = WEDDING.guests.find(({ id }) => id === guestId(MARTA))!;
  const row = { plan: WEDDING, guest, ends: true, onShow: () => undefined };
  const said = (children: ReactNode, language: Language) => {
    drawn(children, language);

    return buttons()[0];
  };

  expect(LANGUAGES.map((language) => said(<FoundRow {...row} />, language))).toEqual([
    'Show seat, Marta Silva',
    'Ver asiento, Marta Silva',
    'Voir la place, Marta Silva',
    'Ver lugar, Marta Silva',
  ]);
  for (const language of LANGUAGES)
    expect(said(<PadFoundRow {...row} wide={false} grown={false} />, language)).toBe(
      said(<FoundRow {...row} />, language),
    );
});
