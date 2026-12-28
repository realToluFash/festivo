// @vitest-environment jsdom
import { act, type ReactNode, type Ref } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { focusedField } from '../../components/focusedField.ts';
import type { Layout } from '../guestList/guestListRules.ts';
import { listWords } from '../guestList/guestListWords.ts';
import { LayerBody } from './AddingGuestsLayer.tsx';
import { AddingGuestsScreen } from './AddingGuestsScreen.tsx';
import type { Judged } from './addingGuestsRules.ts';
import type { StateKey } from './addingGuestsStates.ts';
import { speechIn } from './addingGuestsWords.ts';

const { WORDS } = listWords('en');

const shell = vi.hoisted(() => ({
  layout: 'phone' as Layout,
  bottom: 0,
  systemBack: [] as (() => boolean)[],
}));

interface DrawnProps {
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
  style?: unknown;
  contentContainerStyle?: unknown;
  pointerEvents?: string;
  accessibilityElementsHidden?: boolean;
  accessibilityViewIsModal?: boolean;
  accessibilityState?: { checked?: boolean };
  onPress?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  testID?: string;
}

interface TypedProps {
  value: string;
  onChangeText: (typed: string) => void;
  testID: string;
}

function flat(style: unknown): Record<string, unknown> {
  return Array.isArray(style)
    ? Object.assign({}, ...style.map(flat))
    : ((style || {}) as Record<string, unknown>);
}

const { Drawn, Typed } = vi.hoisted(() => {
  function Drawn(props: DrawnProps) {
    return (
      <div
        ref={props.ref}
        data-testid={props.testID}
        data-unseen={flat(props.style).opacity === 0}
        data-pointers={props.pointerEvents}
        data-foot={flat(props.contentContainerStyle).paddingBottom}
        data-unheard={props.accessibilityElementsHidden}
        data-modal={props.accessibilityViewIsModal}
        data-checked={props.accessibilityState?.checked}
        onClick={props.onPress}
        onFocus={props.onFocus}
        onBlur={props.onBlur}
      >
        {props.children}
      </div>
    );
  }
  function Typed({ value, onChangeText, testID }: TypedProps) {
    return (
      <input
        data-testid={testID}
        value={value}
        onChange={(event) => onChangeText(event.target.value)}
      />
    );
  }

  return { Drawn, Typed };
});

vi.mock('react-native', () => ({
  Animated: { Value: class {}, View: Drawn },
  BackHandler: {
    addEventListener: (_name: string, heard: () => boolean) => {
      shell.systemBack.push(heard);

      return { remove: () => shell.systemBack.splice(shell.systemBack.indexOf(heard), 1) };
    },
  },
  Keyboard: {
    dismiss: () => undefined,
    isVisible: () => false,
    addListener: () => ({ remove: () => undefined }),
  },
  KeyboardAvoidingView: Drawn,
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Platform: { OS: 'ios' },
  Pressable: Drawn,
  ScrollView: Drawn,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  View: Drawn,
  useWindowDimensions: () => ({ width: 375, height: 812, fontScale: 1 }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: shell.bottom, left: 0 }),
}));
vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');

  return { useFocusEffect: (run: () => undefined | (() => void)) => useEffect(run, [run]) };
});
vi.mock('../../motion.ts', () => ({ glide: () => ({ start: () => {}, stop: () => {} }) }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../components/EventEdits.tsx', () => ({ NoteBox: Typed }));
vi.mock('../../components/Field.tsx', () => ({ TextField: Typed }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ListPicker.tsx', () => ({ ListPicker: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/Screen.tsx', async () => {
  const { createContext } = await import('react');

  return {
    SETTLED_MS: 0,
    ScreenScroll: createContext(null),
    useBodyScreenScroll: () => ({
      answeringNow: () => false,
      resized: new Set(),
      scrolled: new Set(),
    }),
    useWindowOrigin: () => 0,
  };
});
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 0, tabBarFoot: () => 0 }));
vi.mock('../../components/focusedFieldInSight.ts', () => ({ useFocusedFieldInSight: () => ({}) }));
vi.mock('../../components/keyboardWatch.ts', () => ({ useKeysUp: () => false }));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: shell.layout, tell: () => undefined }),
  useShellLayout: () => shell.layout,
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  Helper: Drawn,
  KitMark: () => null,
  LOOK: {},
  Notice: () => null,
  jewelled: () => ({}),
}));
vi.mock('../events/Route.tsx', () => ({
  EventsShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  Chevron: () => null,
  Hairline: () => null,
  Mark: () => null,
  PillWords: Drawn,
  Tile: () => null,
  TintDisc: () => null,
  Words: Drawn,
  useMarkSize: (size: number) => size,
  useStacked: () => false,
  useTextScale: () => 1,
}));
vi.mock('../guestList/GuestListScreen.tsx', () => ({
  GuestListPage: ({ within }: { within: { ways: Readonly<Record<string, () => void>> } }) =>
    Object.entries(within.ways).map(([way, open]) => (
      <button key={way} data-testid={way} onClick={open} />
    )),
}));
vi.mock('../WholeLine.tsx', () => ({ WholeLine: Drawn }));
vi.mock('./AddingGuestsPicks.tsx', () => ({
  ChoosePeople: () => null,
  NumberSheet: () => null,
  PickerStandIn: ({ onCancel, onDone }: { onCancel: () => void; onDone: () => void }) => (
    <>
      <button data-testid="picker.cancel" onClick={onCancel} />
      <button data-testid="picker.done" onClick={onDone} />
    </>
  ),
}));
vi.mock('./AddingGuestsReview.tsx', () => ({
  Review: (props: {
    all: readonly Judged[];
    onRemove: (key: string) => void;
    onAdd: () => void;
    onCancel: () => void;
  }) => (
    <div data-testid="review">
      <button data-testid="review.cancel" onClick={props.onCancel} />
      <button data-testid="review.add" onClick={props.onAdd} />
      <button
        data-testid="review.removeAll"
        onClick={() => props.all.forEach(({ row }) => props.onRemove(row.key))}
      />
    </div>
  ),
}));

const FORM = 'demo.addingGuests.form';
const NAME = `${FORM}.name`;
const NOTE = `${FORM}.note`;
const STEP_FREE = `${FORM}.access.step_free`;
const DISCARD = 'demo.addingGuests.leave.leave';

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  shell.systemBack.length = 0;
  shell.bottom = 0;
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const draw = (state: StateKey, layout: Layout = 'phone') => {
  shell.layout = layout;
  act(() => root.render(<AddingGuestsScreen state={state} language="en" />));
};
const find = <T extends HTMLElement>(testID: string) =>
  host.querySelector<T>(`[data-testid="${testID}"]`);

function get<T extends HTMLElement>(testID: string): T {
  const found = find<T>(testID);
  if (found == null) throw new Error(`${testID} is not drawn.`);

  return found;
}

const press = (testID: string) => act(() => get(testID).click());
const systemBack = () => act(() => shell.systemBack.at(-1)?.());
const type = (testID: string, words: string) =>
  act(() => {
    const field = get<HTMLInputElement>(testID);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, words);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });

function writeRuth(): void {
  type(NAME, 'Ruth Example');
  type(NOTE, 'Sits near the door');
  press(STEP_FREE);
  get(`${FORM}.body`).scrollTop = 640;
}

const formInSight = () => find(FORM) != null && find(FORM)?.closest('[data-unseen="true"]') == null;

function expectRuth(): void {
  expect(formInSight()).toBe(true);
  expect(get<HTMLInputElement>(NAME).value).toBe('Ruth Example');
  expect(get<HTMLInputElement>(NOTE).value).toBe('Sits near the door');
  expect(get(STEP_FREE).dataset.checked).toBe('true');
  expect(get(`${FORM}.body`).scrollTop).toBe(640);
}

const WAYS = {
  contacts: () => {
    press(`${FORM}.contacts`);
    press('picker.done');
  },
  paste: () => press(`${FORM}.paste`),
} as const;

describe('a guest half written while a batch is looked at (AG-02)', () => {
  it.each([
    ['contacts', 'phone'],
    ['contacts', 'portrait'],
    ['contacts', 'landscape'],
    ['paste', 'phone'],
    ['paste', 'portrait'],
    ['paste', 'landscape'],
  ] as const)('is as it was once the batch from %s is discarded, on %s', (way, layout) => {
    draw('form', layout);
    writeRuth();
    WAYS[way]();
    expect(find('review')).not.toBeNull();
    press('review.cancel');
    press(DISCARD);

    expect(find('review')).toBeNull();
    expectRuth();
  });

  it('is as it was once the picker is closed, by Cancel or by the system’s Back', () => {
    draw('form');
    writeRuth();
    press(`${FORM}.contacts`);
    press('picker.cancel');
    expectRuth();
    press(`${FORM}.contacts`);
    systemBack();

    expect(find('picker.done')).toBeNull();
    expectRuth();
  });

  it('is as it was once the review is closed by the system’s Back', () => {
    draw('form');
    writeRuth();
    WAYS.contacts();
    systemBack();
    systemBack();
    expect(find(DISCARD)).toBeNull();
    expect(find('review')).not.toBeNull();
    systemBack();
    press(DISCARD);

    expectRuth();
  });

  it('is as it was once a review with nobody left is closed', () => {
    draw('form');
    writeRuth();
    WAYS.contacts();
    press('review.removeAll');
    press('review.cancel');

    expect(find(DISCARD)).toBeNull();
    expectRuth();
  });

  it('is neither seen, pressed nor read out behind the review', () => {
    draw('form', 'landscape');
    WAYS.contacts();
    const form = get(FORM);
    const layer = form.closest<HTMLElement>('[data-unseen="true"]');

    expect(layer?.dataset).toMatchObject({ pointers: 'none', unheard: 'true' });
    expect(form.dataset.modal).toBe('false');
  });

  it('is still there at the next + after the batch is saved, and gone after its own Cancel', () => {
    draw('form');
    writeRuth();
    WAYS.contacts();
    press('review.add');
    act(() => vi.advanceTimersByTime(2000));
    expect([find('review'), formInSight()]).toEqual([null, false]);
    press(WORDS.add);
    expectRuth();
    press(`${FORM}.cancel`);
    expect(find(FORM)).toBeNull();
    press(WORDS.add);

    expect(get<HTMLInputElement>(NAME).value).toBe('');
  });
});

describe('a review opened from the list', () => {
  it('returns to the list, with a half-written guest kept or not', () => {
    draw('top');
    press(WORDS.paste);
    press('review.cancel');
    press(DISCARD);
    expect([find('review'), find(FORM)]).toEqual([null, null]);
    press(WORDS.add);
    writeRuth();
    WAYS.paste();
    press('review.add');
    act(() => vi.advanceTimersByTime(2000));
    press(WORDS.paste);
    press('review.cancel');
    press(DISCARD);

    expect([find('review'), formInSight()]).toEqual([null, false]);
  });
});

describe('the private note above the keys', () => {
  it('is one field with the line under it, so a lift shows both', () => {
    draw('form');
    act(() => get(NOTE).focus());
    const field = focusedField() as unknown as HTMLElement | null;

    expect(field?.contains(get(NOTE))).toBe(true);
    expect(field?.textContent).toBe(speechIn('en').t('guestNeeds.noteHint'));
  });
});

describe('the end of a body with no foot under it', () => {
  it.each([
    ['a phone with no bar of its own', 'phone', 0, true, 24],
    ['a phone with a home indicator', 'phone', 34, true, 44],
    ['a phone with three buttons', 'phone', 48, true, 58],
    ['a sheet, clear of the edge', 'landscape', 34, true, 24],
    ['a body with a foot, which clears the bar itself', 'phone', 34, false, 24],
  ] as const)('is clear of the phone’s own bar: %s', (_name, layout, bottom, fades, clear) => {
    Object.assign(shell, { layout, bottom });
    act(() =>
      root.render(
        <LayerBody foot={24} fades={fades} testID="body">
          {null}
        </LayerBody>,
      ),
    );

    expect(get('body').dataset.foot).toBe(String(clear));
  });
});
