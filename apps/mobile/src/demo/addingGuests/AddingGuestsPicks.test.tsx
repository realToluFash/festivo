// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { PickerStandIn } from './AddingGuestsPicks.tsx';
import { shell } from './drawnForTests.tsx';

const drawn = vi.hoisted(() => () => import('./drawnForTests.tsx'));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('../../components/Field.tsx', async () => (await drawn()).FIELD);
vi.mock('../../components/RadioMark.tsx', () => ({ RadioMark: () => null }));
vi.mock('../../components/ReadOut.tsx', async () => (await drawn()).READ_OUT);
vi.mock('../../components/focusedField.ts', () => ({ useFocusedFieldWatch: () => ({}) }));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../layerHooks.ts', () => ({ useArrival: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('./AddingGuestsLayer.tsx', () => ({}));
vi.mock('./AddingGuestsParts.tsx', () => ({ QUIET: '' }));

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  shell.textScale = 1;
  vi.unstubAllGlobals();
});

it.each([
  ['one', 1, 'One person at a time', 'Many people at once'],
  ['many', 6, 'Many people at once', 'One person at a time'],
] as const)('marks and explains a picker that gives %s', (gives, marked, says, never) => {
  act(() =>
    root.render(
      <PickerStandIn gives={gives} onCancel={() => undefined} onDone={() => undefined} />,
    ),
  );

  expect(host.querySelectorAll('[data-testid="demo.addingGuests.picker.picked"]')).toHaveLength(
    marked,
  );
  expect(host.textContent).toContain(says);
  expect(host.textContent).not.toContain(never);
});

it.each([
  ['over the rows at the standard sizes', 1.35, false],
  ['before the rows at the accessibility sizes', 3.1, true],
] as const)('keeps its note in the part that scrolls, %s (AG-15)', (_where, textScale, leads) => {
  shell.textScale = textScale;
  act(() =>
    root.render(<PickerStandIn gives="one" onCancel={() => undefined} onDone={() => undefined} />),
  );
  const part = (name: string) =>
    host.querySelector(`[data-testid="demo.addingGuests.picker.${name}"]`)!;
  const note = part('note');

  expect(part('body').contains(note)).toBe(true);
  expect(part('body').contains(part('cancel'))).toBe(false);
  expect(note.textContent).toContain('Soirely sees only the person picked.');
  expect(
    (note.compareDocumentPosition(part('picked')) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
  ).toBe(leads);
});
