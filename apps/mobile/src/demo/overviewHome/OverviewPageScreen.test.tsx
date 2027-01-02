// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TOLD } from '../overviewStages/overviewStagesSample.ts';
import { pageShownOf } from '../overviewStages/overviewStagesPages.ts';
import type { Language } from '../replyBy/replyByWords.ts';
import { OverviewPageScreen } from './OverviewHomeScreen.tsx';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));

vi.mock('react-native', async () => ({ ...(await drawn()).REACT_NATIVE, Switch: () => null }));
vi.mock('expo-router', () => ({ router: {} }));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/Summary.tsx', () => ({}));
vi.mock('../../components/Buttons.tsx', () => ({}));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/Field.tsx', () => ({}));
vi.mock('../../components/StatusMark.tsx', () => ({}));
vi.mock('../../components/Title.tsx', async () => ({
  BodyTitle: (await drawn()).REACT_NATIVE.View,
  GrownWords: (await drawn()).REACT_NATIVE.View,
}));
vi.mock('../../components/Text.tsx', async () => ({ Text: (await drawn()).REACT_NATIVE.View }));
vi.mock('../../layout/useLayout.ts', () => ({ useLayout: () => ({ kind: 'phone' }) }));
vi.mock('../menuSettles.ts', () => ({}));
vi.mock('../pagePattern/PagePatternScreen.tsx', () => ({
  PatternPage: ({ children }: { children: (side: number, tablet: boolean) => unknown }) =>
    children(20, false),
}));
vi.mock('./OverviewHomeParts.tsx', () => ({ ManageRow: () => null }));

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const at = (id: string) => host.querySelector(`[data-testid="demo.overviewHome.about.${id}"]`);
const draw = (locked: string | null) =>
  act(() =>
    root.render(
      <OverviewPageScreen
        page="about"
        shown={{ ...pageShownOf(TOLD.planning), locked }}
        notice={<p>Saved</p>}
      />,
    ),
  );

it('opens Dates and Reply by while they can be changed (sc-190515)', () => {
  draw(null);

  expect([at('dates'), at('replyBy'), at('datesLocked')]).toEqual([
    expect.anything(),
    expect.anything(),
    null,
  ]);
});

it('reads both once the event is past changing, and Dates says why (sc-190515)', () => {
  draw('This event is over.');

  expect([at('dates'), at('replyBy')]).toEqual([null, null]);
  expect(at('datesLocked')?.getAttribute('aria-label')).toBe(
    'Dates, Thu 5 Nov, 18:00 to Sat 7 Nov, 15:00. This event is over.',
  );
  expect(host.textContent).toContain('Wed 4 Nov');
  expect(at('venue')).not.toBeNull();
});

it('says what was saved under the page’s name, before its cards (sc-190515)', () => {
  draw(null);

  expect(host.textContent).toMatch(/^About this event.*?Saved.*When and where/su);
});

it('lists three hosts as one sentence (sc-190515)', () => {
  const { event, ...rest } = pageShownOf(TOLD.planning);
  const hosts = ['Tunde Bakare', 'Adaeze Obi', 'Chief Obi'];
  act(() =>
    root.render(
      <OverviewPageScreen page="people" shown={{ ...rest, event: { ...event, hosts } }} />,
    ),
  );

  expect(host.textContent).toContain('Tunde Bakare, Adaeze Obi and Chief Obi');
});

it('draws the currency row in its form’s language, name and value (sc-190508)', () => {
  act(() =>
    root.render(<OverviewPageScreen page="about" shown={pageShownOf(TOLD.planning, 'fr')} />),
  );

  expect(at('currency')?.textContent).toBe('Deviselivre sterling (GBP)');
});

describe('Event settings in four languages (COPY-12)', () => {
  const settings = (id: string) =>
    host.querySelector(`[data-testid="demo.overviewHome.settings.${id}"]`);
  const show = (language: Language) =>
    act(() =>
      root.render(
        <OverviewPageScreen
          page="settings"
          shown={pageShownOf(TOLD.planning)}
          language={language}
        />,
      ),
    );

  it.each([
    ['en', 'For all guests.', 'Only your notifications.', 'Off'],
    ['es', 'Para todos los invitados.', 'Solo sus notificaciones.', 'Desactivado'],
    ['fr', 'Pour tous les invités.', 'Vos notifications uniquement.', 'Désactivé'],
    ['pt', 'Para todos os convidados.', 'Só as suas notificações.', 'Desativado'],
  ] as const)('says each switch in short, with its state, in %s', (language, all, own, off) => {
    show(language);

    expect(host.textContent).toContain(all);
    expect(host.textContent).toContain(own);
    expect(host.textContent).toContain(off);
  });

  it('opens all that a switch does from the mark beside its short line', () => {
    const all = 'Se aplica a todos los invitados del evento. Los SMS y correos siguen llegando.';
    show('es');
    expect(host.textContent).not.toContain(all);
    act(() => (settings('guestsCanWrite.tip') as HTMLElement).click());

    expect(settings('guestsCanWrite.tip.words')?.textContent).toBe(all);
  });
});
