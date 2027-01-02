// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { AddingGuestsScreen } from './AddingGuestsScreen.tsx';
import type { StateKey } from './addingGuestsStates.ts';
import { shell } from './drawnForTests.tsx';

const drawn = vi.hoisted(() => () => import('./drawnForTests.tsx'));
const went = vi.hoisted(() => ({ reader: [] as HTMLElement[], keys: [] as HTMLElement[] }));

vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('expo-router', async () => (await drawn()).ROUTER);
vi.mock('../../motion.ts', () => ({ glide: () => ({ start: () => {}, stop: () => {} }) }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../components/Field.tsx', async () => (await drawn()).FIELD);
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ListPicker.tsx', () => ({ ListPicker: () => null }));
vi.mock('../../components/ReadOut.tsx', async () => {
  const { READ_OUT, Drawn } = await drawn();

  return { ...READ_OUT, ReadOut: Drawn };
});
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/Title.tsx', async () => (await drawn()).TITLE);
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 0, tabBarFoot: () => 0 }));
vi.mock('../../components/backToField.ts', () => ({ backToField: () => undefined }));
vi.mock('../../components/focusedFieldInSight.ts', async () => (await drawn()).IN_SIGHT);
vi.mock('../../components/keyboardWatch.ts', () => ({ useKeysUp: () => false }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveFocusBack: () => undefined,
  moveScreenReaderFocus: (view: HTMLElement | null) => {
    if (view != null) went.reader.push(view);
  },
  moveTabletKeys: (view: HTMLElement) => went.keys.push(view),
}));
vi.mock('../../components/UnseenName.tsx', () => ({ UnseenName: () => null }));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../automaticMessages/AutomaticParts.tsx', async () => (await drawn()).AUTOMATIC);
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../events/Route.tsx', async () => (await drawn()).EVENTS_SHELL);
vi.mock('../guestList/GuestListParts.tsx', async () => (await drawn()).LIST_PARTS);
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../guestPage/GuestPageScreen.tsx', () => ({
  Guests: () => <div data-testid="list" />,
  GuestsShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../WholeLine.tsx', async () => (await drawn()).WHOLE_LINE);

const REVIEW = 'demo.addingGuests.review';
const LEAVE = 'demo.addingGuests.leave';
const CANCEL = `${REVIEW}.cancel`;
const RETURN = `${REVIEW}.return`;

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  Object.assign(shell, { layout: 'phone', systemBack: [] });
  Object.assign(went, { reader: [], keys: [] });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const draw = (state: StateKey) => {
  act(() => root.render(<AddingGuestsScreen state={state} language="en" />));
  settles();
};
const settles = () => act(() => vi.advanceTimersByTime(600));
const find = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);

function get(testID: string): HTMLElement {
  const found = find(testID);
  if (found == null) throw new Error(`${testID} is not drawn.`);

  return found;
}

const press = (testID: string) => {
  act(() => get(testID).click());
  settles();
};
const unheard = (testID: string) => get(testID).closest('[data-unheard="true"]') != null;
const readerOn = () => went.reader.at(-1);

it.each([
  ['many-unconfirmed', CANCEL],
  ['many-no-retry', RETURN],
  ['many-no-retry', CANCEL],
] as const)(
  'is the only thing in reach, and gives the focus back to what opened it: %s, %s (AG-09)',
  (state, opener) => {
    draw(state);
    press(opener);
    expect(get(LEAVE).dataset.modal).toBe('true');
    expect([CANCEL, `${REVIEW}.summary`, 'list'].map(unheard)).toEqual([true, true, true]);
    expect(unheard(LEAVE)).toBe(false);
    expect(readerOn()?.textContent).toBe('Leave this review?');
    press(`${LEAVE}.keep`);

    expect([find(LEAVE), unheard(opener)]).toEqual([null, false]);
    expect(readerOn()).toBe(get(opener));
  },
);

it.each([
  ['leave-many-unconfirmed', CANCEL],
  ['leave-many-no-retry', RETURN],
] as const)('goes to the way out where the link or Back opened it: %s', (state, wayOut) => {
  draw(state);
  press(`${LEAVE}.keep`);
  expect(readerOn()).toBe(get(wayOut));
  act(() => shell.systemBack.at(-1)?.());
  settles();
  expect(find(LEAVE)).not.toBeNull();
  act(() => shell.systemBack.at(-1)?.());
  settles();

  expect([find(LEAVE), readerOn()]).toEqual([null, get(wayOut)]);
});

it('leaves the focus on the open question as the late answer comes', () => {
  draw('leave-late');
  const before = went.reader.length;
  act(() => vi.advanceTimersByTime(20_000));

  expect(went.reader).toHaveLength(before);
  expect(readerOn()?.textContent).toBe('Leave this review?');
});

it('gives an iPad’s keyboard back to it, and not a phone’s', () => {
  draw('many-unconfirmed');
  press(CANCEL);
  press(`${LEAVE}.keep`);
  expect(went.keys).toEqual([]);
  shell.layout = 'landscape';
  press(CANCEL);
  press(`${LEAVE}.keep`);

  expect(went.keys).toEqual([get(CANCEL)]);
});
