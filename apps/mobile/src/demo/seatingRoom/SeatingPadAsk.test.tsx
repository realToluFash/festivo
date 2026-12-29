// @vitest-environment jsdom
import { act, type ReactNode, type Ref } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Pad, Step } from './seatingPad.ts';
import { DeleteAsk } from './SeatingPadSettings.tsx';
import { padPlayed, padStartOf } from './seatingPadStates.ts';
import { SpeechProvider } from './SeatingRoomSpeech.tsx';
import { table } from './seatingRoomSample.ts';
import { LANGUAGES, type Language } from './seatingRoomWords.ts';

const keys = vi.hoisted(() => ({ on: null as string | null, escape: () => undefined as void }));

vi.mock('react-native', () => {
  interface Props {
    children?: ReactNode;
    ref?: Ref<HTMLButtonElement>;
    testID?: string;
    onPress?: () => void;
    onAccessibilityEscape?: () => void;
  }
  const Box = ({ children, ref, testID, onPress, onAccessibilityEscape }: Props) => {
    if (onAccessibilityEscape != null) keys.escape = onAccessibilityEscape;

    return onPress == null ? (
      <div>{children}</div>
    ) : (
      <button ref={ref} data-testid={testID} onClick={onPress}>
        {children}
      </button>
    );
  };

  return {
    Platform: { OS: 'ios' },
    StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
    View: Box,
    Pressable: Box,
    ScrollView: Box,
  };
});
vi.mock('../../components/Screen.tsx', () => ({ SETTLED_MS: 10 }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveTabletKeys: (button: HTMLElement | null) => {
    keys.on = button?.dataset.testid ?? null;
  },
}));
vi.mock('../../components/keyboardWatch.ts', () => ({ putKeysAway: () => undefined }));
vi.mock('../../components/focusedField.ts', () => ({ useFocusedFieldWatch: () => ({}) }));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/seating/SeatingMarks.tsx', () => ({ SeatIcon: () => null }));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => 'landscape' }));
vi.mock('../layerHooks.ts', () => ({ useArrival: () => null }));
vi.mock('../HintedField.tsx', () => ({ HintedField: () => null }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  KitMark: () => null,
  LOOK: {},
  Notice: () => null,
  jewelled: () => ({}),
}));
vi.mock('../overviewStages/StageMarks.tsx', () => {
  const Words = ({ children }: { children: ReactNode }) => <span>{children}</span>;

  return { Words, PillWords: Words, useMarkSize: (size: number) => size };
});
vi.mock('../writeToGuests/WriteParts.tsx', () => ({ ErrorLine: () => null }));
vi.mock('./SeatingPadPopover.tsx', () => ({ PickRow: () => null, Swatch: () => null }));
vi.mock('./SeatingPadWords.tsx', () => ({ usePadGrown: () => false }));
vi.mock('./SeatingRoomBar.tsx', () => ({ TWICE: 2 }));
vi.mock('./SeatingRoomSheet.tsx', () => ({ Sheet: () => null }));
vi.mock('./SeatingRoomStart.tsx', () => ({}));

let host: HTMLElement;
let root: Root;
let pad: Pad;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(keys, { on: null });
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function draw(language: Language) {
  root.render(
    <SpeechProvider language={language}>
      <DeleteAsk
        pad={pad}
        plan={pad.floor.plan!}
        act={(step) => {
          pad = padPlayed(pad, step);
          draw(language);
        }}
      />
    </SpeechProvider>,
  );
}

function asked(ask: Extract<Step, { pad: 'ask' }>['ask'], language: Language = 'en') {
  pad = padPlayed(padStartOf('room', language).pad, { pad: 'ask', ask });
  act(() => draw(language));
  act(() => vi.runAllTimers());

  return [...host.querySelectorAll('span')].map(({ textContent }) =>
    textContent.replaceAll('\u00a0', ' '),
  );
}

const occupied = { kind: 'delete', id: table(3) } as const;
const seatedAt = (id: string) => pad.floor.plan?.guests.filter(({ seat }) => seat?.id === id);

describe('deleting a table with guests at it (sc-190524)', () => {
  it('says how many lose their seat, and that it cannot be undone', () => {
    expect(asked(occupied)).toEqual([
      'Delete Table 3?',
      '8 guests are seated here. They go back to Without a seat.',
      'You can’t undo this.',
      'Delete Table 3',
      'Cancel',
    ]);
  });

  it('says so in each language', () => {
    expect(LANGUAGES.map((language) => asked(occupied, language)[2])).toEqual([
      'You can’t undo this.',
      'Esta acción no se puede deshacer.',
      'Cette action est irréversible.',
      'Esta ação não pode ser anulada.',
    ]);
  });

  it('starts the keyboard on Cancel, which leaves the table and its guests', () => {
    asked(occupied);
    expect(keys.on).toBe('demo.seatingPad.ask.keep');
    act(() => host.querySelector<HTMLElement>(`[data-testid="${keys.on}"]`)?.click());

    expect(host.textContent).toBe('');
    expect(seatedAt(table(3))).toHaveLength(8);
  });

  it('is left with Escape', () => {
    asked(occupied);
    act(() => keys.escape());

    expect(host.textContent).toBe('');
    expect(seatedAt(table(3))).toHaveLength(8);
  });

  it('keeps every other question as it is', () => {
    expect(asked({ kind: 'delete', id: table(7) })).toHaveLength(4);
    expect(asked({ kind: 'deletePlan' })).toHaveLength(4);
    expect(keys.on).toBeNull();
  });
});
