// @vitest-environment jsdom
import { type ComponentProps, act, useEffect, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { SORTED } from '../guestList/guestListSample.ts';
import { fullAt, fullGuests, roomOf } from './addingGuestsNaming.ts';
import { Review } from './AddingGuestsReview.tsx';
import { listedOf } from './addingGuestsRules.ts';
import { STARTS, type StateKey } from './addingGuestsStates.ts';
import { SpeechProvider } from './AddingGuestsSpeech.tsx';
import type { Drawn } from './drawnForTests.tsx';
import { useReview } from './useReview.ts';

const drawn = vi.hoisted(() => () => import('./drawnForTests.tsx'));
/** How tall the bar and each foot are. The screen is 812 tall. */
const high = vi.hoisted(() => ({ bar: 100, fix: 0, short: 0, count: 0 }));

vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('react-native', async () => {
  const { REACT_NATIVE, Drawn: Plain } = await drawn();
  const tall = (words: string) => {
    if (words.includes('to continue.')) return high.fix;
    if (words.includes('Make room for')) return high.short;

    return words.includes('people: ') ? high.count : high.bar;
  };
  const View = ({ onLayout, ...props }: ComponentProps<typeof Drawn>) => {
    const at = useRef<HTMLDivElement>(null);
    useEffect(() => {
      const height = tall(at.current?.textContent ?? '');
      onLayout?.({ nativeEvent: { layout: { width: 375, height } } });
      // Laid out once: its handler is new on every draw.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
      <div ref={at}>
        <Plain {...props} />
      </div>
    );
  };

  return { ...REACT_NATIVE, View };
});
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('../../motion.ts', () => ({ glide: () => ({ start: () => {}, stop: () => {} }) }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../components/Field.tsx', async () => (await drawn()).FIELD);
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ListPicker.tsx', () => ({ ListPicker: () => null }));
vi.mock('../../components/ReadOut.tsx', async () => {
  const { READ_OUT, Drawn: Plain } = await drawn();

  return { ...READ_OUT, ReadOut: Plain };
});
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/Title.tsx', async () => (await drawn()).TITLE);
vi.mock('../../components/backToField.ts', () => ({ backToField: () => undefined }));
vi.mock('../../components/focusedFieldInSight.ts', async () => (await drawn()).IN_SIGHT);
vi.mock('../../components/keyboardWatch.ts', () => ({ useKeysUp: () => false }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveFocusBack: () => undefined,
  moveScreenReaderFocus: () => undefined,
}));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../automaticMessages/AutomaticParts.tsx', async () => (await drawn()).AUTOMATIC);
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../WholeLine.tsx', async () => (await drawn()).WHOLE_LINE);

const LISTED = listedOf(SORTED);
const NAMING = roomOf(fullAt('naming').told.event, fullGuests('naming'));

function Reviewing({ limited, state }: { limited: boolean; state: StateKey }) {
  const { review, onUse, openPicked, openPasted, openAgain, close, ...rest } = useReview(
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
      event={undefined}
      part={review.part}
      lastKept={review.reading.lastKept}
      room={limited ? NAMING : null}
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
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const draw = (state: StateKey, limited: boolean) =>
  act(() =>
    root.render(
      <SpeechProvider language="en">
        <Reviewing limited={limited} state={state} />
      </SpeechProvider>,
    ),
  );

/** Only one column has the way to the end over its rows. */
function isOneColumn(limited: boolean): boolean {
  draw('no-room', limited);

  return host.querySelector('[data-testid="demo.addingGuests.review.skip"]') != null;
}

it.each([
  ['the rows to fix', { fix: 473, short: 300, count: 200 }, true],
  ['the people and how many too many', { fix: 300, short: 473, count: 200 }, true],
  [
    'the people and how many too many, which just fits',
    { fix: 300, short: 472, count: 200 },
    false,
  ],
])('keeps 240 for the list over the tallest foot: %s', (_foot, feet, column) => {
  Object.assign(high, feet);

  expect(isOneColumn(true)).toBe(column);
});

it('measures the count of people where the plan has no limit', () => {
  Object.assign(high, { fix: 300, short: 0, count: 473 });

  expect(isOneColumn(false)).toBe(true);
});

it('keeps the height of a locked row’s heading, whose badge would lie over the name', () => {
  draw('many-no-retry', false);
  const headings = [...host.querySelectorAll<HTMLElement>('[data-basis]')].filter(
    ({ textContent }) => textContent === '4 of 250Name on guest list',
  );

  expect(headings.map(({ dataset }) => dataset.basis)).toEqual(['auto']);
});
