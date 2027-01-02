// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AddingGuestsScreen } from './AddingGuestsScreen.tsx';
import { shell } from './drawnForTests.tsx';

const said = vi.hoisted(() => [] as string[]);
const drawn = vi.hoisted(() => () => import('./drawnForTests.tsx'));

vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('react-native', async () => ({
  ...(await drawn()).REACT_NATIVE,
  AccessibilityInfo: {
    addEventListener: () => ({ remove: () => undefined }),
    announceForAccessibilityWithOptions: (words: string) => said.push(words),
  },
}));
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('expo-router', async () => (await drawn()).ROUTER);
vi.mock('../../motion.ts', () => ({ glide: () => ({ start: () => {}, stop: () => {} }) }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../components/Field.tsx', async () => (await drawn()).FIELD);
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ListPicker.tsx', () => ({ ListPicker: () => null }));
vi.mock('../../components/ReplyMark.tsx', () => ({ DoorGlyph: () => null }));
vi.mock('../../components/Screen.tsx', async () => ({
  ...(await drawn()).SCREEN,
  useFocusOnAnswer: () => ({ shown: null, read: null }),
}));
vi.mock('../../components/Summary.tsx', () => ({ TurningMark: () => null }));
vi.mock('../../components/Text.tsx', async () => ({ Text: (await drawn()).Drawn }));
vi.mock('../../components/Title.tsx', async () => (await drawn()).TITLE);
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 0, tabBarFoot: () => 0 }));
vi.mock('../../components/backToField.ts', () => ({ backToField: () => undefined }));
vi.mock('../../components/focusedFieldInSight.ts', async () => (await drawn()).IN_SIGHT);
vi.mock('../../components/keyboardWatch.ts', () => ({
  useKeysUp: () => true,
  useOnScreenKeysUp: () => true,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../automaticMessages/AutomaticParts.tsx', async () => (await drawn()).AUTOMATIC);
vi.mock('../events/Route.tsx', async () => (await drawn()).EVENTS_SHELL);
vi.mock('../guestList/GuestListParts.tsx', async () => (await drawn()).LIST_PARTS);
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../guestPage/GuestPageScreen.tsx', () => ({
  Guests: () => null,
  GuestsShell: () => null,
}));
vi.mock('../WholeLine.tsx', async () => (await drawn()).WHOLE_LINE);
vi.mock('./AddingGuestsPicks.tsx', () => ({
  ChoosePeople: () => null,
  NumberSheet: () => null,
  PickerStandIn: () => null,
}));
vi.mock('./AddingGuestsReview.tsx', () => ({ Review: () => null }));

const FORM = 'demo.addingGuests.form';
const SHEET = 'demo.addingGuests.companion';

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  shell.layout = 'phone';
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() => root.render(<AddingGuestsScreen state="form" language="en" />));
  settle();
  said.length = 0;
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const settle = () => act(() => vi.advanceTimersByTime(1000));

function get<T extends HTMLElement>(testID: string): T {
  const found = host.querySelector<T>(`[data-testid="${testID}"]`);
  if (found == null) throw new Error(`${testID} is not drawn.`);

  return found;
}

function press(testID: string): void {
  act(() => get(testID).click());
  settle();
}

function type(testID: string, words: string): void {
  act(() => {
    const field = get<HTMLInputElement>(testID);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, words);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  settle();
}

/** Each time the summary was said, without the reason a field says for itself. */
const summaries = () => said.filter((words) => /missing|Nothing was saved/.test(words));

describe('a refused press said aloud (sc-190500)', () => {
  it('says the summary again for a second Add with nothing changed', () => {
    const summary = '1 required field is missing. Full name.';
    press(`${FORM}.add`);
    expect(summaries()).toEqual([summary]);
    press(`${FORM}.add`);

    expect(summaries()).toEqual([summary, summary]);
  });

  it('says nothing more as a field is typed in, and what is left at the next Add', () => {
    type(`${FORM}.email`, 'ruth');
    press(`${FORM}.add`);
    expect(summaries()).toHaveLength(1);
    type(`${FORM}.name`, 'Ruth Example');
    expect(summaries()).toHaveLength(1);
    press(`${FORM}.add`);

    expect(summaries()).toHaveLength(2);
    expect(summaries()[1]).not.toContain('Full name');
  });

  it('says it again for a second Done in a companion’s sheet', () => {
    const summary = 'One field needs fixing. Nothing was saved.';
    press(`${FORM}.companions.add`);
    type(`${SHEET}.name`, 'a'.repeat(1000));
    press(`${SHEET}.done`);
    expect(summaries()).toEqual([summary]);
    press(`${SHEET}.done`);

    expect(summaries()).toEqual([summary, summary]);
  });
});

describe('the field under a ticked Other (sc-190500)', () => {
  const OTHERS = [
    ['allergy', 'Which allergy?'],
    ['diet', 'Which diet?'],
    ['access', 'What else do they need?'],
  ] as const;

  const marks = () => host.textContent?.match(/Required/g)?.length ?? 0;
  const hint = (testID: string) => get(testID).getAttribute('aria-description');

  function comesAndGoes(at: string, group: string, label: string): void {
    const before = marks();
    press(`${at}.${group}.other`);
    expect(host.textContent).toContain(`${label}Required`);
    expect(hint(`${at}.${group}.which`)).toBe('Required');
    expect(marks()).toBe(before + 1);
    press(`${at}.${group}.other`);

    expect(host.textContent).not.toContain(label);
    expect(marks()).toBe(before);
  }

  it.each(OTHERS)('is marked Required while %s has Other ticked', (group, label) => {
    comesAndGoes(FORM, group, label);
  });

  it.each(OTHERS)('is marked in a companion’s sheet for %s too', (group, label) => {
    press(`${FORM}.companions.add`);

    comesAndGoes(SHEET, group, label);
  });

  it('stays marked once refused, with the reason after it', () => {
    type(`${FORM}.name`, 'Ruth Example');
    press(`${FORM}.allergy.other`);
    press(`${FORM}.add`);

    expect(host.textContent).toContain('Which allergy?Required');
    expect(hint(`${FORM}.allergy.which`)).toBe('Required. Say which');
  });
});
