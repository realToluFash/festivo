// @vitest-environment jsdom
import type { HowServiceWentRead } from '@soirely/domain';
import { createInstance } from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import en from '../i18n/locales/en.json';
import { HowServiceWentScreen } from './HowServiceWentScreen.tsx';

const state = vi.hoisted(() => ({
  width: 390,
  height: 844,
  api: { event: vi.fn(), howServiceWent: vi.fn() },
}));

vi.mock('react-native', async () => ({
  ...(await vi.importActual('react-native-web')),
  useWindowDimensions: () => ({ width: state.width, height: state.height, fontScale: 1, scale: 1 }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaFrame: () => ({ x: 0, y: 0, width: state.width, height: state.height }),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('../api.ts', () => ({ api: state.api }));
vi.mock('../i18n/index.ts', () => ({ dateLocale: () => 'en-GB' }));
vi.mock('../signedIn.ts', () => ({ rereadOrganisations: vi.fn() }));
vi.mock('../theme/boldText.ts', () => ({ useBoldText: () => false }));
vi.mock('./Buttons.tsx', () => ({ PrimaryButton: () => null }));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./ReadOut.tsx', () => ({ useReadOut: vi.fn() }));
vi.mock('./useShownTitle.ts', () => ({ useShownTitle: vi.fn() }));

const READ: HowServiceWentRead = {
  startedAt: '2026-11-28T19:32:00+01:00',
  endedAt: '2026-11-28T22:05:00+01:00',
  staffErased: false,
  guestsErased: false,
  firstDay: '2026-11-28',
  courses: [],
  sentBack: [],
  kitchen: [],
  ranOut: [],
  flags: [],
  sections: [],
  requests: [],
  declined: [],
};

const STAFF_GONE = 'Staff names were permanently erased.';

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  state.api.event.mockResolvedValue({
    id: 'e1',
    name: 'Ada and Tunde',
    startsAt: '2026-11-28T17:00:00+01:00',
    timeZone: 'Africa/Lagos',
  });
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

async function flagsOf(read: HowServiceWentRead): Promise<string | null | undefined> {
  state.api.howServiceWent.mockResolvedValue(read);
  const i18n = createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  await act(async () => {
    root.render(
      <I18nextProvider i18n={i18n}>
        <HowServiceWentScreen eventId="e1" onBack={vi.fn()} />
      </I18nextProvider>,
    );
  });

  return host.querySelector('[data-testid="went.flags"]')?.textContent;
}

describe.each([
  ['phone', 390, 844],
  ['tablet upright', 834, 1194],
  ['tablet on its side', 1194, 834],
])('Flagged guests with no rows on a %s (sc-210687)', (_, width, height) => {
  beforeEach(() => {
    Object.assign(state, { width, height });
  });

  it.each([false, true])(
    'says guest details were erased, with no note, staff names erased too: %s',
    async (staffErased) => {
      expect(await flagsOf({ ...READ, staffErased, guestsErased: true })).toBe(
        'Flagged guestsGuest details were erased.',
      );
      expect(host.textContent.includes(STAFF_GONE)).toBe(staffErased);
    },
  );

  it('keeps the ordinary line and its note while guest details are intact', async () => {
    expect(await flagsOf(READ)).toBe(
      'Flagged guestsNo flagged guest was due an order.Counts only. A diet rules nothing out.',
    );
  });
});
