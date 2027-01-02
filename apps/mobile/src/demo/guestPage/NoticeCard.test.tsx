// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { shell } from '../addingGuests/drawnForTests.tsx';
import { NoticeCard } from './GuestPageParts.tsx';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('../../components/Text.tsx', async () => {
  const { createContext } = await import('react');

  return { TitleCap: createContext(null) };
});
vi.mock('../../components/Title.tsx', () => ({ CappedWholeWords: () => null }));
vi.mock('../../components/titleWidth.ts', () => ({ titleWithInkRoom: () => 0 }));
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../WholeLine.tsx', () => {
  const Whole = ({ children }: { children: string }) => <q>{children}</q>;

  return { WholeLine: Whole, Wording: Whole };
});

let host: HTMLElement;
let root: Root;
const whole = () => [...host.querySelectorAll('q')].map((words) => words.textContent);

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  shell.textScale = 1;
  vi.unstubAllGlobals();
});

it('keeps the words of both its sentences whole', () => {
  act(() =>
    root.render(<NoticeCard look="ruby" title="Not saved." line="Try again." testID="notice" />),
  );

  expect(whole()).toEqual(['Not saved.', 'Try again.']);
});

it('keeps the words of its button whole at the largest text', () => {
  shell.textScale = 3;
  const fix = { label: 'Retour aux événements', onPress: () => undefined, testID: 'notice.fix' };
  act(() =>
    root.render(<NoticeCard look="ruby" title="Indisponible." fix={fix} testID="notice" />),
  );

  expect(whole()).toContain('Retour aux événements');
});
