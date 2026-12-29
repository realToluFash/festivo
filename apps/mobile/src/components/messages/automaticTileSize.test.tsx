// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { AutomaticTile } from './AutomaticCard.tsx';
import { HeldPage } from './HeldPage.tsx';

type Child = { children?: ReactNode };

vi.mock('react-native', () => ({
  PixelRatio: { getFontScale: () => 1 },
  Pressable: ({ children }: Child) => <button>{children}</button>,
  StyleSheet: { create: (sheet: unknown) => sheet },
  View: ({ children }: Child) => <div>{children}</div>,
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../api.ts', () => ({ api: {} }));
vi.mock('../../i18n/index.ts', () => ({ dateLocale: () => 'en' }));
vi.mock('../Buttons.tsx', () => ({ DestructiveButton: () => null, QuietButton: () => null }));
vi.mock('../EventThumb.tsx', () => ({
  EventThumb: ({ side }: { side: number }) => <i data-cover={side} />,
}));
vi.mock('../Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../MessageMarks.tsx', () => ({
  MessageGlyph: ({ size }: { size: number }) => <i data-clock={size} />,
}));
vi.mock('../OnOffSwitch.tsx', () => ({ OnOffSwitch: () => null }));
vi.mock('../ReadOut.tsx', () => ({ readOut: () => {} }));
vi.mock('../Screen.tsx', () => ({ SETTLED_MS: 0 }));
vi.mock('../screenReaderFocus.ts', () => ({ moveScreenReaderFocus: () => {} }));
vi.mock('../SettingsParts.tsx', () => ({ Avatar: () => null }));
vi.mock('../Sheet.tsx', () => ({ Sheet: () => null }));
vi.mock('../SummaryRows.tsx', () => ({ TextAction: () => null }));
vi.mock('../Text.tsx', () => ({ Text: ({ children }: Child) => <span>{children}</span> }));
vi.mock('../Title.tsx', () => ({ MeasuredWords: () => null }));
vi.mock('./Composer.tsx', () => ({ RefusedLine: () => null }));
vi.mock('./CreditsBanners.tsx', () => ({ CreditsRowMark: () => null, sendsOn: () => '' }));
vi.mock('./WaysPast.tsx', () => ({ AskOwner: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const host = document.createElement('div');
let root: ReturnType<typeof createRoot>;

const sizes = async (drawn: ReactNode) => {
  await act(async () => root.render(drawn));
  const [cover] = host.querySelectorAll('[data-cover]');
  const [clock] = host.querySelectorAll('[data-clock]');

  return [cover?.getAttribute('data-cover'), clock?.getAttribute('data-clock')];
};

beforeEach(() => {
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
});

it.each([true, false])(
  'draws the clock tile at 44 beside the Waiting for credits title, pushed or in the pane (pushed: %s)',
  async (pushed) => {
    const page = (
      <HeldPage
        event={{ id: 'event', organisationId: 'org' }}
        held={[]}
        billing
        pushed={pushed}
        headRef={{ current: null }}
        titleOf={() => ''}
      />
    );

    expect(await sizes(page)).toEqual(['44', '22']);
  },
);

it('draws it at 40 in a list row', async () => {
  expect(await sizes(<AutomaticTile eventId="event" />)).toEqual(['40', '20']);
});

it('draws it at 44 beside an opened automatic message, and at 40 in all three list rows', () => {
  const page = readFileSync(join(import.meta.dirname, 'EventMessages.tsx'), 'utf8');

  expect(page).toMatch(
    /style=\{styles\.sentHead\}>\s*<AutomaticTile eventId=\{event\.id\} side=\{44\} \/>/u,
  );
  expect(page.match(/lead=\{<AutomaticTile eventId=\{event\.id\} \/>\}/gu)).toHaveLength(3);
});
