// @vitest-environment jsdom
import type { StaffEntry } from '@soirely/api-client';
import { createInstance } from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import en from '../../i18n/locales/en.json';
import { StaffRosterList } from './StaffRosterList.tsx';

const state = vi.hoisted(() => ({ width: 390, height: 844, staffPlan: vi.fn() }));

vi.mock('react-native', async () => ({
  ...(await vi.importActual('react-native-web')),
  useWindowDimensions: () => ({ width: state.width, height: state.height, fontScale: 1, scale: 1 }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaFrame: () => ({ x: 0, y: 0, width: state.width, height: state.height }),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null, Path: () => null }));
vi.mock('expo-router', () => ({ useFocusEffect: vi.fn() }));
vi.mock('../../api.ts', () => ({ api: { staffPlan: state.staffPlan } }));
vi.mock('../../followTopic.ts', () => ({ followReadingAgain: vi.fn() }));
vi.mock('../../i18n/index.ts', () => ({ dateLocale: () => 'en-GB' }));
vi.mock('../../signedIn.ts', () => ({ useSignedIn: () => ({ organisation: null }) }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => false }));
vi.mock('../../theme/boldText.ts', () => ({ useBoldText: () => false }));
vi.mock('../Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../CalendarControls.tsx', () => ({ Spinner: () => null }));
vi.mock('../Field.tsx', () => ({ Field: () => null, TextField: () => null }));
vi.mock('../MessagesStop.tsx', () => ({
  useMessagesStop: () => null,
  useStopRefusal: () => ({ refusal: null }),
}));
vi.mock('../Notice.tsx', () => ({ Notice: () => null }));
vi.mock('../ReadOut.tsx', () => ({ ReadOut: () => null, readOut: vi.fn() }));
vi.mock('../Sheet.tsx', () => ({ Sheet: () => null }));
vi.mock('../Skeleton.tsx', () => ({ Skeleton: () => null }));
vi.mock('../screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('./BriefingPanel.tsx', () => ({ BriefingPanel: () => null }));
vi.mock('./StaffTextCheck.tsx', () => ({ StaffTextCheck: () => null }));
vi.mock('./StaffNotices.tsx', () => ({
  useStaffReminder: () => ({ card: null }),
  ReminderCard: () => null,
  NoticeLines: () => null,
}));
vi.mock('./copyLink.ts', () => ({ copyDelivered: vi.fn() }));

const changed: StaffEntry = {
  id: 'sade',
  fullName: 'Sade Okafor',
  mobile: null,
  email: null,
  job: null,
  station: null,
  stations: [],
  stationRemoved: null,
  leads: false,
  floorLead: false,
  shifts: [],
  link: 'sent',
  linkAt: null,
  linkBy: null,
  linkVia: null,
  linkText: null,
  linkTextNotDeliveredAt: null,
  linkTextNotDeliveredReason: null,
  textsStopped: false,
  briefing: 'changed',
  briefingCopy: { marked: true, by: 'Amara Nwosu', at: '2026-12-21T19:12:00+01:00' },
  contactsErased: false,
  notice: null,
  inApp: false,
  noticeReach: 'none',
};

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it.each([
  ['phone', 390, 844],
  ['tablet', 820, 1180],
] as const)(
  'includes the changed briefing copy history in the %s roster button',
  async (_, width, height) => {
    state.width = width;
    state.height = height;
    state.staffPlan.mockResolvedValue({ staff: [changed], shifts: [], rules: null });
    const i18n = createInstance();
    await i18n.init({ lng: 'en', resources: { en: { translation: en } } });

    await act(async () => {
      root.render(
        <I18nextProvider i18n={i18n}>
          <StaffRosterList
            eventId="event"
            when={{
              startsAt: '2026-12-22T18:00:00+01:00',
              endsAt: '2026-12-22T23:00:00+01:00',
              timeZone: 'Africa/Lagos',
            }}
            manages={false}
            eventFinished={false}
            entries={null}
            tell={vi.fn()}
            reloadEvent={vi.fn()}
          />
        </I18nextProvider>,
      );
    });

    const row = host.querySelector('[role="button"][data-testid="staff.row.sade"]');
    const trail = 'Marked as sent by Amara Nwosu · 19:12';
    expect(row?.getAttribute('aria-label')).toContain(trail);
    expect(row?.textContent).toContain(trail);
  },
);
