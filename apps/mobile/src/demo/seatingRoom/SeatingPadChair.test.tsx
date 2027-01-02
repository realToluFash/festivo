// @vitest-environment jsdom
import type { SeatingChair, SeatingPlan } from '@soirely/api-client';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Pad, padOf } from './seatingPad.ts';
import { padAnswered } from './seatingPadAnswers.ts';
import { padBarOf } from './seatingPadBar.ts';
import { ChairPopover } from './SeatingPadChair.tsx';
import { chairSaid } from './seatingPadSaid.ts';
import { padPlayed } from './seatingPadStates.ts';
import { chairsIn } from './seatingRoomChairs.ts';
import { refreshed } from './seatingRoomFlow.ts';
import { rowOf } from './seatingRoomRows.ts';
import { settled } from './seatingRoomRules.ts';
import { ROW, SINGLE, WEDDING, WITH_ROW_AND_SEAT, table } from './seatingRoomSample.ts';
import { SeatsSheet } from './SeatingRoomSeats.tsx';
import { SpeechProvider } from './SeatingRoomSpeech.tsx';
import { elsewhere, floorOf, putIn } from './seatingRoomStates.ts';
import { changeTable } from './seatingRoomTables.ts';
import { LANGUAGES, type Language, namesIn, speechIn } from './seatingRoomWords.ts';

vi.mock('react-native', () => {
  interface Props {
    children?: ReactNode;
    accessibilityLabel?: string;
    disabled?: boolean;
    onPress?: () => void;
  }
  const Box = ({ children, accessibilityLabel, disabled, onPress }: Props) =>
    onPress == null ? (
      <div>{children}</div>
    ) : (
      <button aria-label={accessibilityLabel} disabled={disabled} onClick={onPress}>
        {children}
      </button>
    );

  return {
    Animated: { Value: vi.fn(), View: Box },
    Platform: { OS: 'ios' },
    StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
    View: Box,
    Pressable: Box,
    ScrollView: Box,
  };
});
vi.mock('react-native-svg', () => ({
  default: ({ children }: { children: ReactNode }) => <svg>{children}</svg>,
  Circle: () => null,
  G: () => <g data-testid="wheelchair" />,
  Path: () => null,
  Rect: () => null,
}));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/Screen.tsx', () => ({ SETTLED_MS: 0 }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/seating/SeatingMarks.tsx', () => ({
  ChairMark: () => null,
  SeatIcon: () => null,
}));
vi.mock('../../components/keyboardWatch.ts', () => ({ putKeysAway: () => undefined }));
vi.mock('../../components/focusedField.ts', () => ({ useFocusedFieldWatch: () => ({}) }));
vi.mock('../HintedField.tsx', () => ({ HintedField: () => null }));
vi.mock('../layerHooks.ts', () => ({ useArrival: () => null }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  KitMark: () => null,
  LOOK: {},
  jewelled: () => ({}),
}));
vi.mock('../overviewStages/StageMarks.tsx', () => {
  const Words = ({ children }: { children: ReactNode }) => <span>{children}</span>;

  return {
    AtFirstLine: ({ children }: { children: ReactNode }) => children,
    PillWords: Words,
    Words,
    useMarkSize: (size: number) => size,
    useStacked: () => false,
    useTextScale: () => 1,
  };
});
vi.mock('../writeToGuests/WriteLayer.tsx', () => ({ StayingBar: () => null }));
vi.mock('../writeToGuests/WriteParts.tsx', () => ({ ErrorLine: () => null }));
vi.mock('./SeatingPadWords.tsx', () => {
  const Words = ({ children }: { children: ReactNode }) => <span>{children}</span>;

  return { PadFacts: Words, PadWords: Words, usePadGrown: () => false };
});
vi.mock('./SeatingRoomBar.tsx', () => ({ useResultRoom: () => 0 }));
vi.mock('./SeatingRoomPlaces.tsx', () => ({ sectionInk: () => null }));
vi.mock('./SeatingRoomSheet.tsx', () => ({
  Sheet: ({ children }: { children: ReactNode }) => <section>{children}</section>,
}));

const MAKE = 'Make a wheelchair space';
const BACK = 'Put a chair back';
const at = (seat: number, n = 3) => ({ kind: 'table', id: table(n), seat }) as const;
const open = (chair: SeatingChair, plan = WEDDING, more = {}) =>
  padPlayed(padOf(floorOf(plan, more)), { pad: 'tapChair', chair });

let host: HTMLElement;
let root: Root;
let pad: Pad;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

function draws(children: ReactNode, language: Language = 'en') {
  act(() => root.render(<SpeechProvider language={language}>{children}</SpeechProvider>));
}

function menu(chair: SeatingChair, from: Pad) {
  pad = from;
  draws(
    <ChairPopover
      pad={from}
      plan={from.floor.plan!}
      row={rowOf(from.floor.plan!, chair.id)!}
      chair={chair}
      place={() => null}
      waits={false}
      act={(step) => {
        pad = padPlayed(pad, step);
      }}
    />,
  );
}

const words = () => [...host.querySelectorAll('span')].map(({ textContent }) => textContent);
const buttons = () => [...host.querySelectorAll('button')].map(({ ariaLabel }) => ariaLabel);
const press = (label: string) =>
  act(() => host.querySelector<HTMLElement>(`[aria-label="${label}"]`)?.click());
const said = (from: Pad) => padBarOf(speechIn('en'), from, { room: 910, scale: 1 })?.words;
const spacesOf = (plan: SeatingPlan | null) =>
  plan?.tables.find(({ id }) => id === table(3))?.wheelchairSpaces;
const refusedBy = (change: (plan: SeatingPlan) => SeatingPlan) => {
  const from = open(at(10));
  const late = { ...from, floor: elsewhere(from.floor, change) };

  return padPlayed(late, { pad: 'space', chair: at(10) });
};

describe('a wheelchair space (sc-190524)', () => {
  it('is made from the chair’s menu, which then says so and puts the chair back', () => {
    menu(at(10), open(at(10)));
    expect(buttons()).toContain(MAKE);

    press(MAKE);
    expect(pad.open).toEqual({ kind: 'chair', chair: at(10) });
    menu(at(10), pad);
    expect(words()).toEqual(
      expect.arrayContaining(['Table 3 · Seat 10', 'Wheelchair space · Empty']),
    );
    expect(buttons()).not.toContain(MAKE);

    press(BACK);
    expect(spacesOf(pad.floor.plan)).toEqual([]);
    menu(at(10), pad);
    expect(words()).toContain('Empty');
  });

  it('is the same seat of a table with as many seats and guests', () => {
    const before = rowOf(WEDDING, table(3))!;
    const { plan } = padPlayed(open(at(10)), { pad: 'space', chair: at(10) }).floor;
    const row = rowOf(plan!, table(3))!;

    expect([row.taken, row.free, row.seats]).toEqual([before.taken, before.free, before.seats]);
    expect(chairSaid(speechIn('en').t, row, chairsIn(plan!, row.item)[9]!)).toBe(
      'Table 3, Seat 10, Wheelchair space · Empty',
    );
    expect(changeTable(plan!, table(3), { unusableSeats: [10] })).toMatchObject({ kind: 'done' });
  });

  it('is offered on a table’s free chairs alone, to somebody who may change them', () => {
    const offered = (chair: SeatingChair, from = open(chair, WITH_ROW_AND_SEAT)) => {
      menu(chair, from);

      return buttons().includes(MAKE);
    };
    const cocktail = changeTable(WEDDING, table(7), { shape: 'cocktail', seats: 4 });
    if (cocktail.kind !== 'done') throw new Error(cocktail.kind);

    expect(offered(at(9))).toBe(true);
    expect(offered(at(8, 5))).toBe(false);
    expect(offered(at(10, 10))).toBe(false);
    expect(offered({ kind: 'row', id: ROW, seat: 1 })).toBe(false);
    expect(offered({ kind: 'seat', id: SINGLE, seat: 1 })).toBe(false);
    expect(offered(at(1, 7))).toBe(true);
    expect(offered(at(1, 7), open(at(1, 7), cocktail.plan))).toBe(false);
    expect(
      offered(at(9), open(at(9), WEDDING, { may: { manageSeating: false, manageGuests: false } })),
    ).toBe(false);
  });

  it('asks for a guest to be moved first, and leaves them and their chair', () => {
    menu(at(4), open(at(4)));
    press(MAKE);

    expect(said(pad)).toBe('Marta Silva is in this seat. Move them first.');
    expect(pad.floor.plan).toEqual(WEDDING);
  });

  it('is refused where somebody else took the seat first, by name only if they have one', () => {
    const taken = refusedBy(putIn('Amaka Eze', [table(3), 10]));
    expect(said(taken)).toBe('Amaka Eze is in this seat. Move them first.');

    const held = refusedBy((plan) => {
      const companion = plan.guests.find(({ seat, fullName }) => seat != null && fullName == null);

      return settled({
        ...plan,
        guests: plan.guests.map((guest) =>
          guest.id === companion?.id ? { ...guest, seat: at(10) } : guest,
        ),
      });
    });
    expect(said(held)).toBe('This change was not saved.');
    expect([taken, held].map(({ floor }) => spacesOf(floor.plan))).toEqual([[], []]);
  });

  it('is not made while there is no connection', () => {
    const from = open(at(10));
    const offline = padPlayed(from, { act: 'online', online: false });
    menu(at(10), offline);
    press(MAKE);

    expect(spacesOf(padAnswered(pad, namesIn(speechIn('en'))).floor.plan)).toEqual([]);
  });

  it.each([
    ['en', 'Seat 10, Wheelchair space · Empty'],
    ['es', 'Asiento 10, Espacio para silla de ruedas · Libre'],
    ['fr', 'Place 10, Place pour fauteuil roulant · Libre'],
    ['pt', 'Lugar 10, Espaço para cadeira de rodas · Livre'],
  ] as const)('is said in a phone’s Seats, once refreshed, in %s', (language, label) => {
    expect(LANGUAGES).toContain(language);
    const made = changeTable(WEDDING, table(3), { wheelchairSpaces: [10] });
    if (made.kind !== 'done') throw new Error(made.kind);
    const floor = refreshed(elsewhere(floorOf(WEDDING), () => made.plan));
    const row = rowOf(floor.plan!, table(3))!;
    draws(
      <SeatsSheet
        floor={floor}
        plan={floor.plan!}
        row={row}
        held={0}
        sheet={{ kind: 'seats', placeId: table(3), shown: null, chosen: null }}
        covered={false}
        bar={null}
        act={() => undefined}
      />,
      language,
    );

    expect(buttons()).toContain(label);
    expect(host.querySelectorAll('[data-testid="wheelchair"]')).toHaveLength(1);
  });
});
