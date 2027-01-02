// @vitest-environment jsdom
import { act, type ReactNode, useEffect, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { ScrollViewInstance, ViewInstance } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { barOf, pressWords } from './seatingRoomBar.ts';
import { StayingBar } from './SeatingRoomBar.tsx';
import { type Act, type Floor, pickedNeeds } from './seatingRoomFlow.ts';
import { PickedNeeds } from './SeatingRoomNeeds.tsx';
import { SpeechProvider } from './SeatingRoomSpeech.tsx';
import { elsewhere, played, startOf, without } from './seatingRoomStates.ts';
import { type Language, speechIn } from './seatingRoomWords.ts';
import { useListPlaces } from './useListPlaces.ts';

vi.mock('react-native', () => {
  interface Props {
    children?: ReactNode;
    accessibilityLabel?: string;
    disabled?: boolean;
    onPress?: () => void;
  }
  const Box = ({ children, accessibilityLabel, disabled, onPress }: Props) =>
    onPress == null ? (
      <div aria-label={accessibilityLabel}>{children}</div>
    ) : (
      <button aria-label={accessibilityLabel} disabled={disabled} onClick={onPress}>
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
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => false }));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/Screen.tsx', () => ({ SETTLED_MS: 0 }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/seating/SeatingMarks.tsx', () => ({ SeatIcon: () => null }));
vi.mock('../../components/keyboardWatch.ts', () => ({ putKeysAway: () => undefined }));
vi.mock('../../components/focusedField.ts', () => ({ useFocusedFieldWatch: () => ({}) }));
vi.mock('../HintedField.tsx', () => ({ HintedField: () => null }));
vi.mock('../underKeys.ts', () => ({ useStepsAsideForKeys: () => false }));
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
vi.mock('./SeatingRoomSheet.tsx', () => ({
  Sheet: ({ title, back, onClose, children }: SheetProps) => (
    <section aria-label={title}>
      <button aria-label={back} onClick={onClose} />
      {children}
    </section>
  ),
}));
vi.mock('./usePassing.ts', () => ({ usePassing: () => ({ style: {}, touches: {} }) }));

interface SheetProps {
  title: string;
  back: string;
  onClose: () => void;
  children: ReactNode;
}

const LEAD = 'Chief Mrs Folasade Okonkwo-Williams';
const SHOW: Act = { act: 'needs' };
const CLOSE: Act = { act: 'close' };
const choosing = () => startOf('needs', 'en').floor;

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const labels = (kind: 'button' | 'div') =>
  [...host.querySelectorAll(`${kind}[aria-label]`)].map(({ ariaLabel }) => ariaLabel);

describe('where the List stands while a table is chosen (sc-190527)', () => {
  const FRAME = 700;
  let offset: number;
  let scrolled: number | null;
  let places: ReturnType<typeof useListPlaces>;

  function List({ rows }: { rows: Readonly<Record<string, readonly [number, number]>> }) {
    const at = useRef(offset);
    const scroll = useRef({
      scrollTo: ({ y }: { y: number }) => {
        scrolled = y;
      },
    } as unknown as ScrollViewInstance);
    const list = useListPlaces(scroll, at);
    useEffect(() => {
      const view = (top: number, tall: number) =>
        ({
          measureInWindow: (then: (...box: number[]) => void) => then(0, top, 0, tall),
        }) as unknown as ViewInstance;
      list.frame.current = view(100, FRAME);
      for (const [key, [top, bottom]] of Object.entries(rows))
        list.hold(key)(view(100 + top - offset, bottom - top));
      places = list;
    });

    return null;
  }
  const lies = (rows: Readonly<Record<string, readonly [number, number]>>, from = 0) => {
    offset = from;
    scrolled = null;
    act(() => root.render(<List rows={rows} />));
  };
  const away = () => {
    let known: boolean | null = null;
    places.isAway('needs', (now) => {
      known = now;
    });

    return known;
  };

  it('knows the needs are out of sight above it, under its soft edge, in part, or not drawn', () => {
    const needs = { needs: [300, 380] } as const;
    lies(needs);
    expect(away()).toBe(false);
    lies(needs, 340);
    expect(away()).toBe(true);
    lies(needs, 900);
    expect(away()).toBe(true);
    lies({ needs: [600, 680] });
    expect(away()).toBe(true);
    lies({});
    expect(away()).toBe(true);
  });

  it('rests with the filters whole, and no soft edge over a table’s buttons', () => {
    const tabs = [400, 468] as const;
    lies({ tabs: tabs, 'act.t1': [900, 944], 'seats.t1': [900, 944] });
    places.toTables('whole');
    expect(scrolled).toBe(412);

    lies({ tabs: tabs, 'act.t1': [1060, 1104], 'seats.t1': [1060, 1104] });
    places.toTables('whole');
    expect(scrolled).toBe(360);

    places.toTables('past');
    expect(scrolled).toBe(1104 - (FRAME - 28));
  });

  it('keeps both of a row’s buttons clear where they stand one over the other', () => {
    lies({ tabs: [400, 468], 'act.t1': [1030, 1074], 'seats.t1': [1084, 1128] });
    places.toTables('past');

    expect(scrolled).toBe(1128 - (FRAME - 28));
  });

  it('goes on after a pick until the last table’s buttons are clear, and stays where they are', () => {
    const row = { 'party.p': [300, 360], 'place.t1': [420, 560], 'act.t1': [500, 544] } as const;
    lies({ ...row, 'act.t2': [655, 699] });
    places.onPick('party.p', 'place.t1');
    expect(scrolled).toBe(27);

    lies({ ...row, 'act.t2': [610, 654] });
    places.onPick('party.p', 'place.t1');
    expect(scrolled).toBeNull();
  });
});

describe('Show needs (sc-190527)', () => {
  const presses = (floor: Floor, needsAway: boolean) =>
    barOf(speechIn('en'), floor, needsAway)?.presses;

  it('stands beside Cancel only while the needs are out of sight', () => {
    expect(presses(choosing(), false)).toEqual(['cancel']);
    expect(presses(choosing(), true)).toEqual(['needs', 'cancel']);
    expect(presses(played(choosing(), { act: 'cancel' }), true)).toBeUndefined();
  });

  it('has nothing to show without both permissions, or for a party that saved no need', () => {
    const hidden = startOf('needs-hidden', 'en').floor;
    const nobody = startOf('picked', 'en').floor;

    expect([hidden, nobody].map((floor) => pickedNeeds(floor))).toEqual([[], []]);
    expect([hidden, nobody].map((floor) => played(floor, SHOW).sheet)).toEqual([null, null]);
  });

  it.each([
    ['en', ['Show needs', 'Cancel']],
    ['es', ['Ver necesidades', 'Cancelar']],
    ['fr', ['Voir les besoins', 'Annuler']],
    ['pt', ['Ver necessidades', 'Cancelar']],
  ] as const)('is pressed on the prompt, in %s', (language, words) => {
    const pressed: string[] = [];
    act(() =>
      root.render(
        <SpeechProvider language={language}>
          <StayingBar
            bar={barOf(speechIn(language), choosing(), true)!}
            busy={false}
            saving={false}
            bottom={0}
            onPress={(press) => pressed.push(press)}
            onTall={() => undefined}
          />
        </SpeechProvider>,
      ),
    );
    expect(labels('button')).toEqual(words);

    act(() => host.querySelector('button')?.click());
    expect(pressed).toEqual(['needs']);
  });

  it('names each person over what they need, an unnamed companion by their guest', () => {
    const acts: Act[] = [];
    const drawn = (language: Language) =>
      act(() =>
        root.render(
          <SpeechProvider language={language}>
            <PickedNeeds cues={pickedNeeds(choosing())} act={(one) => acts.push(one)} />
          </SpeechProvider>,
        ),
      );
    drawn('en');
    expect(host.querySelector('section')?.ariaLabel).toBe('Access needs');
    expect(labels('div')).toEqual([
      `${LEAD}, A seat near an exit`,
      `Guest of ${LEAD}, Space for a wheelchair at the table`,
    ]);

    act(() => host.querySelector('button')?.click());
    expect(acts).toEqual([CLOSE]);
  });

  it('goes back to the same pick, search and filter', () => {
    const before = choosing();
    const open = played(before, SHOW);

    expect(open.sheet).toEqual({ kind: 'needs' });
    expect(played(open, CLOSE)).toEqual(before);
  });

  it('closes once the picked guest is no longer on the guest list', () => {
    const open = played(choosing(), { act: 'online', online: false }, SHOW);
    const back = played(elsewhere(open, without(LEAD)), { act: 'online', online: true });

    expect([back.sheet, back.picked, back.said?.kind]).toEqual([null, null, 'guestGone']);
  });

  it('waits for a save on its way, as Cancel does', () => {
    const { t } = speechIn('en');
    expect(pressWords(t, 'needs')).toBe('Show needs');
    act(() =>
      root.render(
        <SpeechProvider language="en">
          <StayingBar
            bar={barOf(speechIn('en'), choosing(), true)!}
            busy
            saving
            bottom={0}
            onPress={() => undefined}
            onTall={() => undefined}
          />
        </SpeechProvider>,
      ),
    );

    expect([...host.querySelectorAll('button')].map(({ disabled }) => disabled)).toEqual([
      true,
      true,
    ]);
  });
});
