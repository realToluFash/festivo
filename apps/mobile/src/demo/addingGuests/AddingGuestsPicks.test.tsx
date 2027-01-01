// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { PickerStandIn } from './AddingGuestsPicks.tsx';

const drawn = vi.hoisted(() => () => import('./drawnForTests.tsx'));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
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
