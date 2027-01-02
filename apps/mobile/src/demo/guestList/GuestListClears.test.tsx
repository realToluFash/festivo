// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { LANGUAGES, type Language } from '../addingGuests/addingGuestsWords.ts';
import { shell } from '../addingGuests/drawnForTests.tsx';
import { FOOT_FADE } from './footFade.ts';
import { GuestListPage } from './GuestListScreen.tsx';
import {
  type Choice,
  type Layout,
  type StateKey,
  countsOf,
  startOf,
  stateOf,
} from './guestListRules.ts';
import { SORTED } from './guestListSample.ts';
import { listWords } from './guestListWords.ts';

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
vi.mock('./GuestListGuest.tsx', () => ({
  GuestStandIn: ({ onClose }: { onClose: () => void }) => (
    <button data-testid="close" onClick={onClose} />
  ),
}));
vi.mock('../layerHooks.ts', () => ({ hiddenBehind: () => ({}) }));
vi.mock('./GuestListFrame.tsx', async () => {
  const { PhoneFoot } = await import('../phoneFoot.tsx');

  return {
    phoneFoot: () => device.foot,
    sideOf: () => 0,
    GuestListFrame: ({ layout, children }: { layout: Layout; children: ReactNode }) => (
      <PhoneFoot tall={layout === 'phone' ? FOOT_FADE : null}>{children}</PhoneFoot>
    ),
  };
});

const FIRST_ACCESSIBILITY_SIZE = 1.786;
const LARGEST = 3.571;
const NOBODY = 'okonkwo-smith';
const LAYOUTS = ['phone', 'portrait', 'landscape'] as const;
const counts = countsOf(SORTED);

const CARD = 'demo.guestList.noMatch';
const CARD_CLEAR = `${CARD}.clear`;
const FILTER_CLEAR = 'demo.guestList.clearFilter';
const COUNT = 'demo.guestList.shown';
const REMINDER = 'demo.guestList.reminder';
const NOT_REPLIED = 'demo.guestList.notReplied';
const SEARCH = 'demo.guestList.search.field';

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  shell.textScale = 1;
  Object.assign(device, { reader: false, foot: 0 });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const draw = (state: StateKey, layout: Layout, language: Language = 'en') => {
  shell.layout = layout;
  act(() =>
    root.render(
      <GuestListPage
        within={{
          start: startOf(state, layout),
          guests: state === 'empty' ? [] : SORTED,
          ways: {},
          language,
        }}
      />,
    ),
  );
};
const all = (testID: string) => [
  ...host.querySelectorAll<HTMLElement>(`[data-testid="${testID}"]`),
];

function get(testID: string): HTMLElement {
  const found = all(testID).at(-1);
  if (found == null) throw new Error(`${testID} is not drawn.`);

  return found;
}

const press = (testID: string) => act(() => get(testID).click());
const type = (words: string) =>
  act(() => {
    const field = get(SEARCH);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, words);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
const stands = () => ({
  filter: get('demo.guestList.filter').getAttribute('aria-label'),
  typed: (get(SEARCH) as HTMLInputElement).value,
  shown: get(COUNT).textContent,
});
const pill = (choice: Choice, language: Language = 'en') => {
  const { WORDS, pillWords } = listWords(language);

  return `${WORDS.show}: ${pillWords(choice, counts)}`;
};
const before = (first: string, then: string) =>
  (get(first).compareDocumentPosition(get(then)) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

describe('clearing a search and a filter, each by its own name (sc-190518)', () => {
  it.each(LAYOUTS)('clears the search from the card and leaves the filter, %s', (layout) => {
    draw('noMatchBoth', layout);
    expect(get(CARD).textContent).toContain(
      `You searched for “${NOBODY}” and filtered by No reply.`,
    );
    expect(get(CARD_CLEAR).textContent).toBe('Clear search');
    press(CARD_CLEAR);

    expect(stands()).toEqual({ filter: pill('noReply'), typed: '', shown: '214 of 1,000 shown' });
  });

  it.each(LAYOUTS)('clears the filter beside the count and leaves the search, %s', (layout) => {
    draw('noMatchBoth', layout);
    expect(get(FILTER_CLEAR).textContent).toBe('Clear filter');
    press(FILTER_CLEAR);

    expect(stands()).toEqual({ filter: pill('all'), typed: NOBODY, shown: '0 of 1,000 shown' });
    expect(all(FILTER_CLEAR)).toEqual([]);
    expect(get(CARD).textContent).toContain(`You searched for “${NOBODY}”.`);
  });

  it.each(LAYOUTS)('has the card alone clear a filter with nobody in it, %s', (layout) => {
    draw('noMatchFilter', layout);
    expect(all(FILTER_CLEAR)).toEqual([]);
    expect(get(CARD).textContent).toContain('You filtered by Walk-in.');
    expect(get(CARD_CLEAR).textContent).toBe('Clear filter');
    press(CARD_CLEAR);

    expect(get('demo.guestList.filter').getAttribute('aria-label')).toBe(pill('all'));
    expect([all(CARD), all(COUNT)]).toEqual([[], []]);
  });

  it.each(LAYOUTS)(
    'leaves a search that finds somebody to the cross in its field, %s',
    (layout) => {
      draw('found', layout);
      expect(all(FILTER_CLEAR)).toEqual([]);
      press('demo.guestList.search.clear');

      expect((get(SEARCH) as HTMLInputElement).value).toBe('');
      expect(all(COUNT)).toEqual([]);
    },
  );

  it.each(LANGUAGES)('says what was searched and filtered in %s', (language) => {
    const { WORDS, CHOICE } = listWords(language);
    draw('noMatchBoth', 'phone', language);
    const line = get(`${CARD}.line`).textContent ?? '';

    expect(line).toContain(NOBODY);
    expect(line).toContain(CHOICE.noReply);
    expect(line).not.toContain('{{');
    expect(get(CARD_CLEAR).textContent).toBe(WORDS.clearTyped);
    expect(get(FILTER_CLEAR).textContent).toBe(WORDS.clearFilter);
  });
});

describe('nobody matches, at the accessibility sizes (sc-190518)', () => {
  it.each(LAYOUTS)('puts the action between the title and the sentence, %s', (layout) => {
    draw('noMatchBoth', layout);
    expect(before(`${CARD}.line`, CARD_CLEAR)).toBe(true);

    for (const scale of [FIRST_ACCESSIBILITY_SIZE, LARGEST]) {
      shell.textScale = scale;
      draw('noMatchBoth', layout);
      expect(get(CARD).firstElementChild?.textContent).toBe('No guests match');
      expect(before(CARD_CLEAR, `${CARD}.line`)).toBe(true);
    }
  });
});

describe('Prepare reminder on an iPad at the accessibility sizes (sc-190518)', () => {
  it.each(['portrait', 'landscape'] as const)(
    'stands under the count and Clear filter while the search is empty, %s',
    (layout) => {
      for (const scale of [FIRST_ACCESSIBILITY_SIZE, LARGEST]) {
        shell.textScale = scale;
        draw('noReply', layout);
        expect(before(FILTER_CLEAR, REMINDER)).toBe(true);
        expect(get(REMINDER).parentElement?.contains(get(COUNT))).toBe(false);
        type('a');
        expect(all(REMINDER)).toEqual([]);
        type('');
        expect(get(REMINDER).textContent).toBe('Prepare reminder (214)');
      }
    },
  );

  it('is gone from the list beside an open guest, and back once they are closed', () => {
    shell.textScale = FIRST_ACCESSIBILITY_SIZE;
    draw('noReply', 'landscape');
    press(`demo.guestList.guest.${SORTED.find((one) => stateOf(one) === 'noReply')?.id}`);
    const beside = get('demo.guestList.open');
    expect(beside.contains(get(FILTER_CLEAR))).toBe(true);
    for (const gone of [REMINDER, NOT_REPLIED])
      expect(all(gone).filter((one) => beside.contains(one))).toEqual([]);
    press('close');

    expect(all('demo.guestList.open')).toEqual([]);
    expect(all(REMINDER)).toHaveLength(1);
  });
});

describe('whom the No reply group is waiting for (sc-190518)', () => {
  const said = '230 haven’t replied (214 guests and 16 companions).';

  it.each(
    LAYOUTS.flatMap((layout) =>
      [1, FIRST_ACCESSIBILITY_SIZE].map((scale) => [layout, scale] as const),
    ),
  )('is said in people over the reminder that counts guests, %s, text ×%d', (layout, scale) => {
    shell.textScale = scale;
    draw('noReply', layout);

    expect(all(NOT_REPLIED).map((one) => one.textContent)).toEqual([said]);
    expect(get(REMINDER).textContent).toBe('Prepare reminder (214)');
    expect(before(NOT_REPLIED, REMINDER)).toBe(true);
  });

  it.each(LAYOUTS)('goes with a search, and with another filter, %s', (layout) => {
    draw('noReply', layout);
    type('a');
    expect(all(NOT_REPLIED)).toEqual([]);
    type('');
    expect(get(NOT_REPLIED).textContent).toBe(said);
    press(FILTER_CLEAR);
    expect(all(NOT_REPLIED)).toEqual([]);
  });

  it.each(LAYOUTS)('stands for a member who cannot send the reminder, %s', (layout) => {
    draw('noReplyPlain', layout);
    expect([all(REMINDER).length, get(NOT_REPLIED).textContent]).toEqual([0, said]);
  });

  it.each(LANGUAGES)('is in the app’s own words in %s', (language) => {
    draw('noReply', 'phone', language);
    const line = get(NOT_REPLIED).textContent ?? '';
    for (const figure of ['230', '214', '16']) expect(line).toContain(figure);
    expect(line).not.toContain('{{');
  });
});

describe('closing a guest the list leaves out (sc-190518)', () => {
  it.each(['guestFiltered', 'guestSearched'] as const)(
    'keeps the search and the filter, and goes back to Find a guest, %s',
    (state) => {
      draw(state, 'landscape');
      const left = stands();
      press('close');
      act(() => vi.runOnlyPendingTimers());

      expect(stands()).toEqual(left);
      expect(moveScreenReaderFocus).toHaveBeenLastCalledWith(get(SEARCH));
    },
  );
});

describe('where a phone’s list ends (sc-217228)', () => {
  it.each([
    ['top', 'demo.guestList.list', 130],
    ['top', 'demo.guestList.list', 96],
    ['empty', 'demo.guestList.nobody', 130],
    ['empty', 'demo.guestList.nobody', 96],
  ] as const)(
    'is under the tab bar, and over the fade while a screen reader is on: %s, %s, %d',
    (state, testID, foot) => {
      const ends = () => {
        const { under, foot: room } = get(testID).dataset;

        return [under, room].map(Number);
      };
      device.foot = foot;
      draw(state, 'phone');
      expect(ends()).toEqual([0, foot]);
      device.reader = true;
      draw(state, 'phone');

      expect(ends()).toEqual([FOOT_FADE, Math.max(0, foot - FOOT_FADE)]);
    },
  );
});
