// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { PaneBar } from './GuestPageMenu.tsx';
import { SpeechProvider } from './GuestPageSpeech.tsx';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const aloud = vi.hoisted(() => ({ said: [] as (string | null)[] }));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('../../components/ReadOut.tsx', () => ({
  useReadOut: (words: string | null) => aloud.said.push(words),
}));
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/SummaryOverlays.tsx', () => ({ AnchoredMenu: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../guestList/GuestListParts.tsx', () => ({ ToGuests: () => null }));
vi.mock('./GuestPageParts.tsx', async () => ({
  CARD_SIDE: 16,
  ActionMark: () => null,
  FittedWords: (await drawn()).Drawn,
  useRoom: () => (points: number) => points,
}));

const GUEST = 'Dr Emeka Nwosu';

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  aloud.said = [];
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const draw = (language: Language, bar: { alone?: boolean; outside?: boolean } = {}) =>
  act(() =>
    root.render(
      <SpeechProvider language={language}>
        <PaneBar
          alone={false}
          outside={false}
          guest={GUEST}
          passed={false}
          side={0}
          opener={{ current: null }}
          open={false}
          onClose={() => undefined}
          onActions={() => undefined}
          {...bar}
        />
      </SpeechProvider>,
    ),
  );
const get = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
const heard = (testID: string) => get(testID)?.getAttribute('aria-label');

describe('the bar over a guest’s page beside the list (sc-190518)', () => {
  it.each([
    ['en', 'Actions', 'Actions for Dr Emeka Nwosu'],
    ['es', 'Acciones', 'Acciones para Dr Emeka Nwosu'],
    ['fr', 'Actions', 'Actions pour Dr Emeka Nwosu'],
    ['pt', 'Ações', 'Ações para Dr Emeka Nwosu'],
  ] as const)(
    'says whose actions they are, and still shows one word, %s',
    (language, shows, said) => {
      draw(language);

      expect(get('demo.guestPage.actions')?.textContent).toBe(shows);
      expect(heard('demo.guestPage.actions')).toBe(said);
    },
  );

  it('is as it was where the page stands alone', () => {
    draw('en', { alone: true });

    expect(heard('demo.guestPage.actions')).toBe('Actions for this guest');
  });

  it.each([
    ['en', 'Not in results', 'Dr Emeka Nwosu is not in the current results.'],
    ['es', 'Fuera de los resultados', 'Dr Emeka Nwosu no aparece en los resultados actuales.'],
    ['fr', 'Hors résultats', 'Dr Emeka Nwosu ne figure pas dans les résultats actuels.'],
    ['pt', 'Fora dos resultados', 'Dr Emeka Nwosu não aparece nos resultados atuais.'],
  ] as const)(
    'marks a guest the list leaves out, and says so with their name, %s',
    (language, shows, said) => {
      draw(language);
      expect(get('demo.guestPage.outside')).toBeNull();
      expect(aloud.said).toEqual([]);
      draw(language, { outside: true });

      expect(get('demo.guestPage.outside')?.textContent).toBe(shows);
      expect(heard('demo.guestPage.outside')).toBe(said);
      expect(new Set(aloud.said)).toEqual(new Set([said]));
      expect(heard('demo.guestPage.close')).not.toContain(GUEST);
    },
  );
});
