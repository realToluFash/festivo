// @vitest-environment jsdom
import type { StaffEntry } from '@soirely/api-client';
import { createInstance } from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { StaffRosterList } from './StaffRosterList.tsx';

const state = vi.hoisted(() => ({ width: 390, height: 844, locale: 'en', staffPlan: vi.fn() }));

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
vi.mock('../../i18n/index.ts', () => ({ dateLocale: () => state.locale }));
vi.mock('../../signedIn.ts', () => ({ useSignedIn: () => ({ organisation: null }) }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => false }));
vi.mock('../../theme/boldText.ts', () => ({ useBoldText: () => false }));
vi.mock('../Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../CalendarControls.tsx', () => ({ Spinner: () => null }));
vi.mock('../Field.tsx', () => ({ Field: () => null, TextField: () => null }));
vi.mock('../MessagesStop.tsx', () => ({
  MessagesStopNotice: () => null,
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
vi.mock('./StaffNotices.tsx', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./StaffNotices.tsx')>()),
  useStaffReminder: () => ({ card: null }),
  ReminderCard: () => null,
}));
vi.mock('./copyLink.ts', () => ({ copyDelivered: vi.fn() }));

const changed: StaffEntry = {
  id: 'sade',
  fullName: 'Sade Okafor',
  mobile: '+2348031110009',
  email: null,
  job: null,
  station: null,
  stations: [],
  stationRemoved: null,
  leads: false,
  floorLead: false,
  shifts: [
    {
      id: 'shift',
      startsAt: '2026-12-22T18:00:00+01:00',
      endsAt: '2026-12-22T23:00:00+01:00',
      cantMakeIt: false,
    },
  ],
  link: 'sent',
  linkAt: null,
  linkBy: null,
  linkVia: null,
  linkText: null,
  linkTextNotDeliveredAt: null,
  linkTextNotDeliveredReason: null,
  textsStopped: false,
  briefing: 'changed',
  briefingCopy: null,
  contactsErased: false,
  notice: null,
  inApp: false,
  noticeReach: 'text',
};

const history = { by: 'Amara Nwosu', at: '2026-12-21T19:12:00+01:00' };
const waiting: StaffEntry['notice'] = {
  state: 'waiting',
  goesAt: '2026-12-21T19:55:00+01:00',
  changes: [
    {
      kind: 'start_time',
      start: '2026-12-22T18:00:00+01:00',
      oldStart: '2026-12-22T17:00:00+01:00',
      end: null,
      oldEnd: null,
      new: null,
      old: null,
      count: 0,
      on: '2026-12-22T18:00:00+01:00',
      dated: false,
    },
  ],
};
const rows: StaffEntry[] = [
  { ...changed, id: 'scheduled', notice: waiting, briefingCopy: { ...history, marked: true } },
  {
    ...changed,
    id: 'failed',
    notice: { state: 'failed', reason: 'no_credits', code: null },
    briefingCopy: { ...history, marked: false },
  },
  {
    ...changed,
    id: 'ended',
    notice: { state: 'told', at: history.at, channel: 'text', ending: 'ended' },
    briefingCopy: { ...history, marked: true },
  },
  { ...changed, id: 'without-trail', notice: waiting },
];
const catalogues = { en, es, fr, pt };
const layouts = [
  { layout: 'phone', width: 390, height: 844 },
  { layout: 'tablet', width: 820, height: 1180 },
];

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

it.each(
  Object.entries(catalogues).flatMap(([locale, translation]) =>
    layouts.map((layout) => ({ ...layout, locale, translation })),
  ),
)(
  'reads the notice and briefing history together on $layout in $locale',
  async ({ layout, width, height, locale, translation }) => {
    state.width = width;
    state.height = height;
    state.locale = locale;
    state.staffPlan.mockResolvedValue({ staff: rows, shifts: [], rules: null });
    const i18n = createInstance();
    await i18n.init({ lng: locale, resources: { [locale]: { translation } } });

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
            manages
            eventFinished={false}
            entries={null}
            tell={vi.fn()}
            reloadEvent={vi.fn()}
          />
        </I18nextProvider>,
      );
    });

    const t = i18n.getFixedT(locale);
    const link = t('staffLink.sent');
    const briefing = t('briefing.changed');
    const statuses =
      layout === 'phone'
        ? t('staffRoster.rowBriefingStatuses', { link, briefing })
        : `${link}. ${briefing}`;
    const scheduled = t('notices.sameMessage');
    const failed = t('notices.failed', { reason: t('notices.reason.no_credits') });
    const ended = t('notices.ended');
    const values = { name: history.by, time: '19:12' };
    const marked = t('staffLink.trailSent', values);
    const copied = t('staffLink.trailCopied', values);
    const row = (id: string) =>
      host.querySelector(`[role="button"][data-testid="staff.row.${id}"]`);

    for (const [id, ending] of [
      ['scheduled', `${scheduled} ${marked}`],
      ['failed', `${failed} ${copied}`],
      ['ended', `${ended}. ${marked}`],
      ['without-trail', scheduled],
    ] as const) {
      const label = row(id)?.getAttribute('aria-label');
      expect(label, id).toContain(statuses);
      expect(label?.slice(-ending.length), id).toBe(ending);
    }
    expect(row('scheduled')?.textContent).toContain(`${scheduled}${marked}`);
    expect(row('failed')?.textContent).toContain(`${failed}${copied}`);
    for (const action of ['again', 'copy']) {
      const button = row('scheduled')?.parentElement?.querySelector(
        `[role="button"][data-testid="staff.briefing.scheduled.${action}"]`,
      );
      expect(button).not.toBeNull();
      expect(button?.getAttribute('tabindex')).toBe('0');
      expect(row('scheduled')?.contains(button ?? null)).toBe(false);
    }
  },
);
