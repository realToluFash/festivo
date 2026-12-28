// @vitest-environment jsdom
import { type ReactNode, type Ref, act, useImperativeHandle } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SORTED } from '../guestList/guestListSample.ts';
import type { BodyHandle } from './AddingGuestsLayer.tsx';
import { Review } from './AddingGuestsReview.tsx';
import { listedOf } from './addingGuestsRules.ts';
import { STARTS, type StateKey } from './addingGuestsStates.ts';
import { SpeechProvider } from './AddingGuestsSpeech.tsx';
import { useReview } from './useReview.ts';

interface DrawnProps {
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
  onPress?: () => void;
  accessibilityLabel?: string;
  testID?: string;
}

const seen = vi.hoisted(() => ({
  column: true as boolean | null,
  went: [] as string[],
  read: [] as (HTMLElement | null)[],
  said: [] as string[],
}));

const { Drawn, Typed } = vi.hoisted(() => ({
  Drawn: ({ ref, testID, accessibilityLabel, onPress, children }: DrawnProps) => (
    <div ref={ref} data-testid={testID} aria-label={accessibilityLabel} onClick={onPress}>
      {children}
    </div>
  ),
  Typed: (props: {
    ref?: Ref<HTMLInputElement>;
    value: string;
    onChangeText: (typed: string) => void;
    accessibilityLabel: string;
    testID: string;
  }) => (
    <input
      ref={props.ref}
      data-testid={props.testID}
      aria-label={props.accessibilityLabel}
      value={props.value}
      onChange={(event) => props.onChangeText(event.target.value)}
    />
  ),
}));

vi.mock('react-native', () => ({
  Keyboard: { dismiss: () => undefined, isVisible: () => false },
  Pressable: Drawn,
  StyleSheet: { create: (styles: unknown) => styles },
  View: Drawn,
}));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../components/Field.tsx', () => ({
  TextField: Typed,
  focusChecked: (field: { current: HTMLElement | null }) => {
    seen.went.push(`focus ${field.current?.dataset.testid}`);
  },
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ListPicker.tsx', () => ({ ListPicker: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({
  ReadOut: Drawn,
  moveThenSay: (words: string, move: () => void) => {
    seen.said.push(words);
    setTimeout(move);

    return () => undefined;
  },
  useReadOut: () => undefined,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveFocusBack: (view: HTMLElement | null) => seen.read.push(view),
  moveScreenReaderFocus: (view: HTMLElement | null) => seen.read.push(view),
}));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => 'phone' }));
vi.mock('../layerHooks.ts', () => ({ useArrival: () => ({ current: null }) }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  Helper: Drawn,
  KitMark: () => null,
  LOOK: {},
  Notice: Drawn,
  jewelled: () => ({}),
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  Chevron: () => null,
  Mark: () => null,
  PillWords: Drawn,
  Words: Drawn,
  useMarkSize: (size: number) => size,
  useStacked: () => true,
  useTextScale: () => 3,
}));
vi.mock('../overviewStages/overviewStagesTokens.ts', () => ({ BOARD: {} }));
vi.mock('./AddingGuestsLayer.tsx', () => ({
  Bar: ({ title }: { title: string | null }) => <div data-testid="bar">{title}</div>,
  Foot: ({ children }: { children: ReactNode }) => <div data-testid="foot">{children}</div>,
  Layer: Drawn,
  LayerBody: ({ handle, children }: { handle: Ref<BodyHandle>; children: ReactNode }) => {
    useImperativeHandle(handle, () => ({
      toRow: () => undefined,
      land: (tops) => seen.went.push(`land ${tops.filter((top) => top != null).length}`),
      toStart: () => seen.went.push('start'),
      toEnd: () => seen.went.push('end'),
    }));

    return <div data-testid="body">{children}</div>;
  },
}));
vi.mock('../WholeLine.tsx', () => ({ WholeLine: Drawn, Wording: Drawn }));
vi.mock('./AddingGuestsColumn.tsx', () => ({
  useReviewColumn: () => ({ column: seen.column, measure: null }),
  NextButton: ({ onPress, testID }: { onPress: () => void; testID: string }) => (
    <button data-testid={testID} onClick={onPress} />
  ),
}));

const REVIEW = 'demo.addingGuests.review';
const LISTED = listedOf(SORTED);
const row = (place: number, part: string) => `demo.addingGuests.row.${place}.${part}`;

function Reviewing({ state }: { state: StateKey }) {
  const { review, onUse, openPicked, openPasted, close, ...rest } = useReview(
    STARTS[state].review,
    LISTED,
    () => 'saved',
    () => undefined,
  );
  if (review == null) return null;

  return (
    <Review
      {...rest}
      source={review.source}
      picked={review.reading.picked}
      lastKept={review.reading.lastKept}
      tried={review.tried}
      gone={review.gone}
      startAt={null}
      covered={false}
      arrives={false}
      onCancel={() => undefined}
      onLeave={() => undefined}
      onPickAgain={() => undefined}
    />
  );
}

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  Object.assign(seen, { column: true, went: [], read: [], said: [] });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const draw = (state: StateKey) =>
  act(() =>
    root.render(
      <SpeechProvider language="en">
        <Reviewing state={state} />
      </SpeechProvider>,
    ),
  );
const find = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);

function get(testID: string): HTMLElement {
  const found = find(testID);
  if (found == null) throw new Error(`${testID} is not drawn.`);

  return found;
}

const press = (testID: string) => {
  act(() => get(testID).click());
  act(() => vi.advanceTimersByTime(50));
};
const type = (testID: string, words: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
      get(testID),
      words,
    );
    get(testID).dispatchEvent(new Event('input', { bubbles: true }));
  });
const ends = () =>
  [1, 2, 3, 4, 5, 6].flatMap((place) =>
    ['next', 'skip'].filter((end) => find(row(place, end)) != null).map((end) => `${place} ${end}`),
  );
const isBefore = (one: string, other: string) =>
  (get(one).compareDocumentPosition(get(other)) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

describe('the review as one column (AG-01)', () => {
  it('leaves Cancel alone in the bar, and the title, the count and the button go with the page', () => {
    draw('review');

    expect([find('foot'), get('bar').textContent]).toEqual([null, '']);
    expect(get('body').contains(get(`${REVIEW}.add`))).toBe(true);
    expect(isBefore(row(6, 'name'), `${REVIEW}.add`)).toBe(true);
    expect(get('body').textContent).toMatch(/^From contacts/u);
  });

  it('keeps the bar and the foot otherwise, with plain labels and no jump', () => {
    seen.column = false;
    draw('review');

    expect(get('bar').textContent).toBe('From contacts');
    expect(get('foot').contains(get(`${REVIEW}.add`))).toBe(true);
    expect([find(`${REVIEW}.skip`), ends()]).toEqual([null, []]);
    expect(get(row(3, 'number')).getAttribute('aria-label')).toBe('Mobile number');
  });

  it('says in each field’s name whose it is, and follows a removal', () => {
    draw('review');
    const named = (testID: string) => get(testID).getAttribute('aria-label');
    expect(named(row(3, 'number'))).toBe('Mobile number, 3 of 6, Hannah Weber');
    expect(named(row(6, 'name'))).toBe('Full name, 6 of 6');
    press(row(3, 'remove'));

    expect(named(row(4, 'email'))).toBe('Email address, 4 of 5, Mariam Diallo');
  });

  it.each([true, false])(
    'puts the cursor in the first field to fix at a press on Add',
    (column) => {
      seen.column = column;
      draw('review');
      press(`${REVIEW}.add`);

      expect(seen.went).toEqual([`focus ${row(3, 'number')}`, 'land 4']);
    },
  );

  it('goes on from the row whose Next is pressed, wherever the last press was', () => {
    draw('review');
    expect(ends()).toEqual(['3 next', '5 next', '6 next']);
    const heads = [5, 3].map((place) => {
      press(row(place, 'next'));

      return seen.read
        .at(-1)
        ?.getAttribute('aria-label')
        ?.match(/(\d) of 6/u)?.[1];
    });

    expect(heads).toEqual(['6', '5']);
  });

  it.each([
    ['review', 'email', '', 'name', 'Grace Thompson'],
    ['pasted-to-fix', 'number', '161 496 0233', 'number', '141 496 0745'],
  ] as const)(
    'keeps a fixed row’s way on while others wait: %s',
    (state, fifth, fifthTyped, sixth, sixthTyped) => {
      draw(state);
      expect(ends()).toEqual(['3 next', '5 next', '6 next']);
      type(row(3, 'number'), '151 496 0151');
      expect(ends()).toEqual(['3 next', '5 next', '6 next']);
      press(row(3, 'next'));
      expect(seen.read.at(-1)?.getAttribute('aria-label')).toMatch(/5 of 6/u);
      type(row(5, fifth), fifthTyped);
      expect(ends()).toEqual(['3 next', '5 next', '6 skip']);
      press(row(5, 'next'));
      expect(seen.read.at(-1)?.getAttribute('aria-label')).toMatch(/6 of 6/u);
      type(row(6, sixth), sixthTyped);

      expect(ends()).toEqual(['6 skip']);
    },
  );

  it('ends the last row to fix with the way to the end, and keeps it once it is fixed', () => {
    draw('one-to-fix');
    expect(ends()).toEqual(['3 skip']);
    type(row(3, 'number'), '151 496 0151');
    expect(ends()).toEqual(['3 skip']);
    press(row(3, 'skip'));

    expect(seen.went).toEqual(['end']);
    expect(seen.read.at(-1)?.textContent).toMatch(/^7 people/u);
  });

  it('skips from above the first row to the count, or to the button where there is none', () => {
    draw('review');
    expect(isBefore(`${REVIEW}.skip`, 'demo.addingGuests.row.1')).toBe(true);
    press(row(1, 'open'));
    press(row(1, 'fewer'));
    press(row(1, 'fewer'));
    press(`${REVIEW}.skip`);

    expect(seen.went).toEqual(['end']);
    expect(seen.read.at(-1)).toBe(get(`${REVIEW}.add`));
  });

  it('has the button and its count straight under the notice of a save not confirmed, and no jump', () => {
    draw('unconfirmed');
    expect(isBefore(`${REVIEW}.unconfirmed`, `${REVIEW}.add`)).toBe(true);
    expect(isBefore(`${REVIEW}.add`, 'demo.addingGuests.row.1')).toBe(true);
    expect(get('body').textContent).toMatch(/Add 5 guests7 people/u);
    expect(find(`${REVIEW}.skip`)).toBeNull();
    act(() => root.unmount());
    root = createRoot(host);
    draw('no-retry');

    expect(isBefore(`${REVIEW}.return`, 'demo.addingGuests.row.1')).toBe(true);
    expect(get('body').textContent).not.toMatch(/people:/u);
  });

  it('goes back to the top as a save is answered, where its notice is', () => {
    draw('still-running');
    press(`${REVIEW}.add`);
    expect(seen.went).toEqual([]);
    act(() => vi.advanceTimersByTime(2000));

    expect(seen.went).toEqual(['start']);
  });
});

describe('a removed row, and Undo (AG-08)', () => {
  const GONE = `${REVIEW}.removed`;
  const UNDO = `${REVIEW}.undo`;
  const heard = () => seen.read.at(-1)?.getAttribute('aria-label');

  it.each([true, false])('stands where the row stood, is said once and rests on Undo', (column) => {
    seen.column = column;
    draw('review');
    press(row(1, 'open'));
    press(row(3, 'remove'));

    expect(get(GONE).textContent).toBe('Hannah Weber removed.Undo');
    expect(isBefore(row(2, 'open'), GONE)).toBe(true);
    expect(isBefore(GONE, 'demo.addingGuests.row.3')).toBe(true);
    expect(seen.said).toEqual(['Hannah Weber removed.']);
    expect(heard()).toBe('Undo removing Hannah Weber');
    expect(get('body').textContent).toMatch(/^From contacts5 people|^5 people/u);
  });

  it('puts the row back as it was, and moves to it', () => {
    draw('review');
    type(row(3, 'number'), '151 496 0151');
    press(row(3, 'more'));
    press(row(3, 'remove'));
    press(UNDO);

    expect(find(GONE)).toBeNull();
    expect((get(row(3, 'number')) as HTMLInputElement).value).toBe('151 496 0151');
    expect(get('body').textContent).toMatch(/8 people: 5 guests and 3 places/u);
    expect(heard()).toMatch(/^Hannah Weber, 3 of 6/u);
  });

  it('gives way to the next removal, and stays through a press on Add that finds a row to fix', () => {
    draw('review');
    press(row(3, 'remove'));
    press(`${REVIEW}.add`);
    expect(get(GONE).textContent).toMatch(/^Hannah Weber/u);
    press(row(5, 'remove'));

    expect(host.querySelectorAll(`[data-testid="${GONE}"]`)).toHaveLength(1);
    expect(get(GONE).textContent).toMatch(/^Row 5 removed/u);
    expect(isBefore('demo.addingGuests.row.4', GONE)).toBe(true);
    expect(heard()).toBe('Undo removing row 5');
  });

  it('goes as a save is sent, and is not back after a refusal', () => {
    draw('failed');
    press(row(4, 'remove'));
    expect(find(GONE)).not.toBeNull();
    press(`${REVIEW}.add`);

    expect(find(GONE)).toBeNull();
  });

  it.each([
    ['undo-last', 'Kwame Mensah removed. Everyone you picked has been removed. Nobody was added.'],
    ['undo-pasted-last', 'Dr Kofi Asante removed. Every row has been removed. Nobody was added.'],
  ] as const)(
    'brings the review back from nobody left, and says both together: %s',
    (state, said) => {
      draw(state);
      expect(isBefore(GONE, `${REVIEW}.nobodyLeft`)).toBe(true);
      press(UNDO);
      expect(find(`${REVIEW}.nobodyLeft`)).toBeNull();
      expect(heard()).toMatch(/, 1 of 1/u);
      if (find(row(1, 'remove')) == null) press(row(1, 'open'));
      press(row(1, 'remove'));

      expect(seen.said).toEqual([said]);
      expect(isBefore(GONE, `${REVIEW}.nobodyLeft`)).toBe(true);
    },
  );
});
