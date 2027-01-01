// @vitest-environment jsdom
import { type ComponentProps, act, useState } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { shell } from '../addingGuests/drawnForTests.tsx';
import { RepeatingList } from './RepeatingList.tsx';
import { type Host, LIST_WORDS, type ListDraft, draftOf, removedAt } from './repeatingListRules.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const heard = vi.hoisted(() => [] as string[]);

type Pan = Partial<Record<'onPanResponderRelease', (event: null, move: { dy: number }) => void>>;
const pans = vi.hoisted(() => [] as Pan[]);
vi.mock('react-native', async () => ({
  ...(await drawn()).REACT_NATIVE,
  PanResponder: {
    create: (pan: Pan) => {
      pans.push(pan);
      return { panHandlers: {} };
    },
  },
}));
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('react-native-svg', () => ({
  default: () => null,
  Circle: () => null,
  Path: () => null,
  SvgXml: () => null,
}));
vi.mock('../../components/ReadOut.tsx', () => ({
  readOut: (words: string) => heard.push(words),
}));
vi.mock('../../components/SummaryRows.tsx', async () => {
  const { Pressable } = (await drawn()).REACT_NATIVE;

  return {
    TextAction: ({
      label,
      off,
      glyph,
      ...rest
    }: {
      label: string;
      off?: boolean;
      glyph?: string;
    }) => (
      <Pressable disabled={off === true} {...rest}>
        {label}
        {glyph != null && <i title={glyph} />}
      </Pressable>
    ),
  };
});
vi.mock('../../components/Text.tsx', async () => ({ Text: (await drawn()).REACT_NATIVE.View }));
vi.mock('../../motion.ts', () => ({ glide: () => ({ start: () => undefined }) }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../WholeLine.tsx', async () => (await drawn()).WHOLE_LINE);
vi.mock('../writeToGuests/WriteParts.tsx', async () => {
  const { Pressable, View } = (await drawn()).REACT_NATIVE;

  return {
    Card: View,
    LinkButton: ({ label, off, ...rest }: { label: string; off?: boolean }) => (
      <Pressable disabled={off === true} {...rest}>
        {label}
      </Pressable>
    ),
  };
});

const THREE = draftOf<Host>([
  { key: 1, name: 'Adaeze Obi' },
  { key: 2, name: 'Tunde Bakare' },
  { key: 3, name: 'Chief Obi' },
]);
const ONE = draftOf<Host>([{ key: 1, name: 'Adaeze Obi' }]);
const FRENCH = {
  ...LIST_WORDS,
  undo: 'Annuler',
  undoBelow: 'Annuler se trouve sous la liste.',
  removeNamed: (name: string) => `Retirer ${name}`,
};

let host: HTMLElement;
let root: Root;
let now: ListDraft<Host>;

type Drawing = Partial<ComponentProps<typeof RepeatingList<Host>>>;

function Owner({ from, ...more }: Drawing & { from: ListDraft<Host> }) {
  const [draft, setDraft] = useState(from);

  return (
    <RepeatingList<Host>
      draft={draft}
      onDraft={(next) => {
        now = next;
        setDraft(next);
      }}
      nameOf={(one) => one.name}
      removedWords={(one) => `${one.name} removed.`}
      renderItem={(one) => <p>{one.name}</p>}
      addLabel="Add a host"
      onAdd={() => setDraft((last) => ({ ...last, items: [...last.items, { key: 9, name: '' }] }))}
      most={6}
      mostWords="Six at most"
      onDragging={() => undefined}
      testID="list"
      {...more}
    />
  );
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  heard.length = 0;
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const draw = (from: ListDraft<Host>, more: Drawing = {}) => {
  now = from;
  act(() => root.render(<Owner from={from} {...more} />));
};
const at = (id: string) => host.querySelector<HTMLElement>(`[data-testid="list.${id}"]`);
const press = (id: string) => act(() => at(id)?.click());
const says = () => host.textContent ?? '';

describe.each([
  ['as it was', {}],
  ['with its marks beside the fields', { fieldAt: 28 }],
])('the shared list, %s', (_, look) => {
  it('takes a row away and brings it back', () => {
    draw(THREE, look);
    press('row.2.remove');
    expect(now.items).toHaveLength(2);
    expect(says()).toContain('Chief Obi removed.');
    expect(heard.at(-1)).toBe('Chief Obi removed. Undo is under the list.');
    press('undo.action');
    expect(now.items.map((one) => one.name)).toEqual(['Adaeze Obi', 'Tunde Bakare', 'Chief Obi']);
    expect(heard.at(-1)).toBe('Chief Obi is back');
  });

  it('keeps a last row that has to stay, and says why', () => {
    draw(ONE, { ...look, lastStays: 'It needs a host.' });
    expect(at('row.0.remove')).toBeNull();
    expect(at('row.0.swipeRemove')).toBeNull();
    expect(says()).toContain('It needs a host.');
    press('add');
    expect(at('row.0.remove')).not.toBeNull();
    expect(says()).not.toContain('It needs a host.');
  });

  it('says there are none yet, until there is one', () => {
    draw(draftOf<Host>([]), { ...look, none: 'No hosts yet' });
    expect(says()).toContain('No hosts yet');
    press('add');
    expect(says()).not.toContain('No hosts yet');
  });

  it('answers nothing while it is off', () => {
    draw(removedAt(THREE, 2, 'Chief Obi'), { ...look, off: true });
    const was = now;
    ['row.0.remove', 'add', 'undo.action'].forEach(press);
    expect(now).toBe(was);
    expect(at('row.0.swipeRemove')).toBeNull();
    expect(says()).not.toContain('Six at most');
    expect(host.querySelectorAll('p')).toHaveLength(2);
  });

  it('takes its words from whoever draws it', () => {
    draw(THREE, { ...look, words: FRENCH });
    expect(at('row.1.remove')?.getAttribute('aria-label')).toBe('Retirer Tunde Bakare');
    press('row.1.remove');
    expect(says()).toContain('Annuler');
    expect(heard).toEqual(['Tunde Bakare removed. Annuler se trouve sous la liste.']);
  });

  it('says how many it takes in place of adding more', () => {
    draw(THREE, { ...look, most: 3 });
    expect(at('add')).toBeNull();
    expect(at('most')?.textContent).toBe('Six at most');
  });
});

it.each([
  ['with marks as it was', {}, ['arrowUp', 'down']],
  ['in words alone beside the fields', { fieldAt: 28 }, [undefined, undefined]],
])('offers a row’s moves %s', (_, look, marks) => {
  pans.length = 0;
  draw(THREE, look);
  // Each row makes its swipe, then its handle.
  act(() => pans[3]?.onPanResponderRelease?.(null, { dy: 0 }));
  const moves = [at('row.1.moveUp'), at('row.1.moveDown')];
  expect(moves.map((one) => one?.textContent)).toEqual(['Move up', 'Move down']);
  expect(moves.map((one) => one?.querySelector('i')?.title)).toEqual(marks);
});

it('stands without a heading where its page has said what it is', () => {
  draw(THREE);
  expect(host.querySelector('[role="header"]')).toBeNull();
  draw(THREE, { heading: 'Hosted by' });
  expect(says()).toContain('Hosted by');
});

it('calls a row’s removal by its own words where it is given them', () => {
  draw(THREE, { removeLabel: () => 'Remove Nadia Bello’s guest' });
  expect(at('row.0.remove')?.getAttribute('aria-label')).toBe('Remove Nadia Bello’s guest');
  expect(at('row.0.swipeRemove')?.getAttribute('aria-label')).toBe('Remove Nadia Bello’s guest');
});

it('gives the confirmation and the count lines of their own at the largest text', () => {
  const inRow = (view: Element | null | undefined) => view?.getAttribute('data-in-row');
  const removed = removedAt(THREE, 2, 'Chief Obi');
  draw(removed, { heading: 'Companions', aside: '2 of 10' });
  const head = () =>
    [...host.querySelectorAll('div')].find((one) => one.textContent === 'Companions2 of 10');
  expect([inRow(at('undo')), inRow(head())]).toEqual(['true', 'true']);
  shell.stacked = true;
  draw(removed, { heading: 'Companions', aside: '2 of 10' });
  expect([inRow(at('undo')), inRow(head())]).toEqual(['false', 'false']);
  shell.stacked = false;
});
