// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { NO_VISIT, keepVisit, startVisit } from '../overviewStages/overviewStagesVisit.ts';
import { shell } from '../addingGuests/drawnForTests.tsx';
import { FOOT_FADE } from '../guestList/footFade.ts';
import { GuestListPage } from '../guestList/GuestListScreen.tsx';
import { type Layout, type StateKey, startOf } from '../guestList/guestListRules.ts';
import { ANSWER_ARRIVES_MS } from './newDatesRules.ts';
import { newDatesAt, newDatesGuests } from './newDatesSample.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const device = vi.hoisted(() => ({ reader: false, foot: 0 }));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('react-native-svg', () => ({
  default: () => null,
  Circle: () => null,
  G: () => null,
  Path: () => null,
  Rect: () => null,
}));
vi.mock('expo-router', async () => ({ ...(await drawn()).ROUTER, useNavigation: () => ({}) }));
vi.mock('../../offline.ts', () => ({ usePullToRefresh: () => ({}) }));
vi.mock('../../components/Field.tsx', async () => (await drawn()).FIELD);
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ReadOut.tsx', async () => (await drawn()).READ_OUT);
vi.mock('../../components/Refreshing.tsx', () => ({ Refreshing: () => null }));
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/SummaryOverlays.tsx', () => ({
  AnchoredMenu: () => null,
  anchorUnder: () => null,
  useAnchorFollowsTurn: () => undefined,
}));
vi.mock('../../components/SummaryRows.tsx', () => ({ TextAction: () => null }));
vi.mock('../../components/Text.tsx', async () => {
  const { createContext } = await import('react');

  return { Text: (await drawn()).Drawn, TitleCap: createContext(null) };
});
vi.mock('../../components/Title.tsx', async () => {
  const { Drawn } = await drawn();

  return {
    CappedWholeWords: Drawn,
    WholeWords: Drawn,
    useWholeWords: () => ({ measure: null, drawnAtStart: true }),
  };
});
vi.mock('../../components/focusedField.ts', () => ({ useFocusedFieldWatch: () => undefined }));
vi.mock('../../components/keyboardWatch.ts', () => ({
  keyboardTopNow: () => null,
  putKeysAway: () => undefined,
  useKeyboardTopAhead: () => null,
  useKeysUp: () => false,
  useWindowKeysCover: () => 0,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: vi.fn(),
  useScreenReaderOn: () => device.reader,
}));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../makeLiveQuestion/MakeLiveQuestion.tsx', () => ({ MakeLiveQuestion: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../guestList/GuestListGuest.tsx', () => ({
  GuestStandIn: ({ onClose }: { onClose: () => void }) => (
    <button data-testid="close" onClick={onClose} />
  ),
}));
vi.mock('../layerHooks.ts', () => ({ hiddenBehind: () => ({}) }));
vi.mock('../guestList/GuestListFrame.tsx', async () => {
  const { PhoneFoot } = await import('../phoneFoot.tsx');

  return {
    phoneFoot: () => device.foot,
    sideOf: () => 0,
    GuestListFrame: ({ layout, children }: { layout: Layout; children: ReactNode }) => (
      <PhoneFoot tall={layout === 'phone' ? FOOT_FADE : null}>{children}</PhoneFoot>
    ),
  };
});

const CARD = 'demo.newDates.card';
const ALL = 'demo.newDates.showAll';
const focused = vi.mocked(moveScreenReaderFocus);
let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  focused.mockClear();
  Object.assign(HTMLElement.prototype, {
    measureInWindow: (told: (...at: number[]) => void) => told(0, 0, 0, 0),
  });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  Reflect.deleteProperty(HTMLElement.prototype, 'measureInWindow');
  keepVisit(NO_VISIT);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const all = (id: string) => [...host.querySelectorAll<HTMLElement>(`[data-testid^="${id}"]`)];
const press = (id: string) =>
  act(() => all(id)[0]?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
const rows = () => all('demo.newDates.guest.');

function draw(state: StateKey, layout: Layout) {
  shell.layout = layout;
  const start = startOf(state, layout);
  if (start.dates == null) throw new Error(`${state} has no new dates`);
  const seen = startVisit(
    newDatesAt(start.dates, start.stage, start.member),
    newDatesGuests(start.dates),
  );
  act(() =>
    root.render(<GuestListPage within={{ start, ways: {}, language: 'en' }} seen={seen} />),
  );
}

describe.each(['phone', 'portrait', 'landscape'] as const)('the new dates on a %s', (layout) => {
  it('puts the figures and the list over Find a guest', () => {
    draw('newDates', layout);
    const words = host.textContent ?? '';

    expect(words).toContain('Coming (people): 5 of 8 invited');
    expect(words).toContain('2 guest parties confirmed for the new dates');
    expect(rows()).toHaveLength(2);
    const find = all('demo.guestList.search.field')[0];
    expect(all(CARD)[0]?.compareDocumentPosition(find as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('has the headcount alone before the question', () => {
    draw('newDatesNotAsked', layout);

    expect(host.textContent).toContain('5 coming of 8 invited');
    expect(all(CARD)).toEqual([]);
    expect(all('demo.newDates.confirmed')).toEqual([]);
  });

  it('shows all five and moves the focus to the third', () => {
    draw('newDatesMany', layout);
    expect(rows()).toHaveLength(2);
    press(ALL);

    expect(rows()).toHaveLength(5);
    expect(all(ALL)).toEqual([]);
    expect(focused).toHaveBeenLastCalledWith(rows()[2]);
  });

  it('comes back from a guest to their row in the list it was opened from', () => {
    draw('newDates', layout);
    press('demo.newDates.guest.');
    press('close');
    act(() => vi.advanceTimersByTime(1000));

    expect(focused).toHaveBeenLastCalledWith(rows()[0]);
  });

  it('takes off a guest who confirms, and comes back to the heading where they have gone', () => {
    draw('newDatesAnswer', layout);
    press('demo.newDates.guest.');
    act(() => vi.advanceTimersByTime(ANSWER_ARRIVES_MS));
    press('close');
    act(() => vi.advanceTimersByTime(1000));

    expect(host.textContent).toContain('3 guest parties confirmed for the new dates');
    expect(host.textContent).toContain('Coming (people): 5 of 8 invited');
    expect(rows()).toHaveLength(1);
    expect(focused).toHaveBeenLastCalledWith(all('demo.newDates.heading')[0]);
  });
});
