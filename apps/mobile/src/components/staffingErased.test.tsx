// @vitest-environment jsdom
import {
  ApiError,
  ERROR_TYPE_PREFIX,
  type Schedule,
  type ScheduleItem,
  asAgainstPlan,
  asEventBudget,
  asEventPayers,
  asEventQuotes,
} from '@soirely/api-client';
import { createInstance } from 'i18next';
import { type ReactNode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import en from '../i18n/locales/en.json';
import { EventBudget } from './budget/EventBudget.tsx';
import { RunView } from './RunView.tsx';
import { StaffHoursScreen } from './StaffHoursScreen.tsx';
import { StaffRosterList } from './staff/StaffRosterList.tsx';
import { WhosHereScreen } from './WhosHereScreen.tsx';

const state = vi.hoisted(() => ({
  width: 390,
  height: 844,
  push: vi.fn(),
  figures: null as unknown,
  api: {
    staffPlan: vi.fn(),
    staffHours: vi.fn(),
    correctStaffHours: vi.fn(),
    whosHere: vi.fn(),
    event: vi.fn(),
    schedule: vi.fn(),
    pressScheduleItem: vi.fn(),
  },
}));

vi.mock('react-native', async () => ({
  ...(await vi.importActual('react-native-web')),
  useWindowDimensions: () => ({ width: state.width, height: state.height, fontScale: 1, scale: 1 }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaFrame: () => ({ x: 0, y: 0, width: state.width, height: state.height }),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null, Path: () => null }));
vi.mock('expo-router', () => ({ router: { push: state.push }, useFocusEffect: vi.fn() }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'key' }));
vi.mock('expo-clipboard', () => ({}));
vi.mock('../config.ts', () => ({ config: {} }));
vi.mock('../steps/haptics.ts', () => ({}));
vi.mock('../api.ts', () => ({ api: state.api }));
vi.mock('../followTopic.ts', () => ({ followReadingAgain: () => () => undefined }));
vi.mock('../i18n/index.ts', () => ({ dateLocale: () => 'en-GB', currentLocale: () => 'en' }));
vi.mock('../signedIn.ts', () => ({
  useSignedIn: () => ({ organisation: null }),
  rereadOrganisations: vi.fn(),
}));
vi.mock('../reducedMotion.ts', () => ({ useReducedMotion: () => false }));
vi.mock('../theme/boldText.ts', () => ({ useBoldText: () => false }));
vi.mock('../openSheets.ts', () => ({ noteSheetSucceeded: vi.fn() }));
vi.mock('../kit/useBudget.ts', () => ({
  useBudget: () => ({
    seen: { kind: 'shown', figures: state.figures, live: true, getting: false },
    retry: vi.fn(),
  }),
}));
vi.mock('./AdultConfirm.tsx', () => ({ AdultGuidance: () => null }));
vi.mock('./CountryPicker.tsx', () => ({ CountryPicker: () => null }));
vi.mock('./TodayCover.tsx', () => ({ phoneTabBarClearance: () => 0 }));
vi.mock('./Summary.tsx', () => {
  const Says = ({ text }: { text: string }) => <p>{text}</p>;
  const Holds = ({ children, testID }: { children: ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  );

  return {
    CardSays: Says,
    OnCard: Says,
    Line: Says,
    GlassTag: ({ word, testID }: { word: string; testID?: string }) => (
      <span data-testid={testID}>{word}</span>
    ),
    SummaryCard: Holds,
    Section: Holds,
    RowList: ({ items }: { items: { key: string; row: ReactNode }[] }) =>
      items.map(({ key, row }) => <div key={key}>{row}</div>),
    FailedBlock: () => null,
    LoadingBlock: () => null,
    PageToast: () => null,
    ShapeMark: () => null,
    TextAction: () => null,
  };
});
vi.mock('./EventCard.tsx', () => ({ CardBackdrop: () => null }));
vi.mock('./EventMesh.tsx', () => ({ EventMesh: () => null }));
vi.mock('./EventCover.tsx', () => ({ EventCover: () => null }));
vi.mock('./Field.tsx', () => ({
  CONTROL_TEXT_SIZE: 17,
  Field: () => null,
  TextField: () => null,
  focusChecked: vi.fn(),
}));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./MessagesStop.tsx', () => ({
  useMessagesStop: () => null,
  useStopRefusal: () => ({ refusal: null }),
  StopRefusalLine: () => null,
  refusedByStop: () => false,
}));
vi.mock('./MomentPick.tsx', () => ({ MomentBox: () => null, PickerLayer: () => null }));
vi.mock('./Notice.tsx', () => ({ Notice: () => null }));
vi.mock('./PaneTitleRow.tsx', () => ({ PaneTitleRow: () => null }));
vi.mock('./PushedTop.tsx', () => ({
  PushedTitle: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./ReadOut.tsx', () => ({
  ReadOut: () => null,
  readOut: vi.fn(),
  useReadOut: vi.fn(),
  useSendingWords: () => async () => undefined,
}));
vi.mock('./Screen.tsx', async () => ({
  Screen: ({ children }: { children: ReactNode }) => children,
  ScreenScroll: (await import('react')).createContext(null),
  SETTLED_MS: 0,
}));
vi.mock('./FrameOverlay.tsx', () => ({ OverTabs: () => null }));
vi.mock('./Sheet.tsx', () => ({
  Sheet: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? children : null),
  SheetActions: ({ children }: { children: ReactNode }) => children,
  SheetScrollView: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./Skeleton.tsx', () => ({ Skeleton: () => null }));
vi.mock('./screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('./useShownTitle.ts', () => ({ useShownTitle: vi.fn() }));
vi.mock('./budget/DueNow.tsx', () => ({ DueNow: () => null }));
vi.mock('./budget/MarkPaid.tsx', () => ({ MarkPaid: () => null }));
vi.mock('./budget/PayerSend.tsx', () => ({
  SendBar: () => null,
  SendFoot: () => null,
  SendState: () => null,
  usePayerSends: () => ({ offer: () => 'none', sendingOf: () => null }),
}));
vi.mock('./staff/BriefingPanel.tsx', () => ({ BriefingPanel: () => null }));
vi.mock('./staff/StaffTextCheck.tsx', () => ({ StaffTextCheck: () => null }));
vi.mock('./staff/StaffNotices.tsx', () => ({
  useStaffReminder: () => ({ card: null, read: vi.fn() }),
  ReminderCard: () => 'reminder card',
  NoticeLines: () => null,
  UnreachableMark: () => null,
}));
vi.mock('./staff/copyLink.ts', () => ({ copyDelivered: vi.fn() }));

const TITLE = 'Staff details were erased';
const HIDDEN = 'The hours are not shown, because they could show who worked.';

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  Object.assign(state, { width: 390, height: 844 });
  state.api.event.mockResolvedValue({
    id: 'e1',
    name: 'Ada and Tunde',
    permissions: ['staff.read', 'run_of_show.manage'],
  });
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

async function show(screen: ReactNode): Promise<void> {
  const i18n = createInstance();
  await i18n.init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
  await act(async () => root.render(<I18nextProvider i18n={i18n}>{screen}</I18nextProvider>));
}

const at = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const press = async (id: string) => act(async () => at(id)!.click());

const refused = (code: string, over = {}) =>
  new ApiError({
    type: `${ERROR_TYPE_PREFIX}${code}`,
    title: 'From the API',
    status: 409,
    ...over,
  });

describe('Staff once an event’s staffing is erased (sc-206777)', () => {
  const roster = (
    <StaffRosterList
      eventId="e1"
      when={{ startsAt: '2025-06-01T18:00:00Z', endsAt: '2025-06-01T23:00:00Z', timeZone: 'UTC' }}
      manages
      eventFinished
      entries="hours and who’s here"
      tell={vi.fn()}
      reloadEvent={vi.fn()}
    />
  );

  it('shows only the erased card, which opens Hours worked', async () => {
    state.api.staffPlan.mockResolvedValue({ staff: [], shifts: [], rules: null, erased: true });
    await show(roster);

    expect(at('staff.staffingErased')?.textContent).toContain(TITLE);
    expect(at('staff.empty')).toBeNull();
    expect(host.textContent).not.toContain('reminder card');
    expect(host.textContent).not.toContain('hours and who’s here');
    await press('staff.staffingErased.hours');
    expect(state.push).toHaveBeenCalledWith({
      pathname: '/events/[id]/hours',
      params: { id: 'e1' },
    });
  });

  it('still says nobody is on the staff where nothing was erased', async () => {
    state.api.staffPlan.mockResolvedValue({ staff: [], shifts: [], rules: null, erased: false });
    await show(roster);

    expect(at('staff.empty')).not.toBeNull();
    expect(at('staff.staffingErased')).toBeNull();
    expect(host.textContent).toContain('hours and who’s here');
  });
});

describe('Hours worked once erased', () => {
  const erased = { live: false, canCorrect: true, rows: [], erased: true };

  it('keeps the total everyone worked', async () => {
    state.api.staffHours.mockResolvedValue({ ...erased, keptMinutes: 2490 });
    await show(<StaffHoursScreen eventId="e1" onBack={vi.fn()} />);

    expect(at('hours.total')?.textContent).toBe('Hours worked41 h 30 min worked in all');
    expect(at('hours.erased')?.textContent).toContain(TITLE);
    expect(host.textContent).not.toContain(HIDDEN);
    expect(at('hours.erased.hours')).toBeNull();
  });

  it('says why there is no total, and shows no number', async () => {
    state.api.staffHours.mockResolvedValue({ ...erased, keptMinutes: null });
    await show(<StaffHoursScreen eventId="e1" onBack={vi.fn()} />);

    expect(at('hours.total')).toBeNull();
    expect(at('hours.erased')?.textContent).toContain(HIDDEN);
    expect(at('hours.empty')).toBeNull();
  });
});

describe('a correction made as the staffing is erased', () => {
  it('closes the form on the erased card', async () => {
    const row = {
      staffId: 'ada',
      shiftId: 's1',
      name: 'Ada',
      startsAt: '2025-06-01T18:00:00+00:00',
      endsAt: '2025-06-01T23:00:00+00:00',
      clockedInAt: '2025-06-01T18:00:00+00:00',
      clockedOutAt: '2025-06-01T23:00:00+00:00',
      stillOn: false,
      workedMinutes: 300,
      corrections: [],
    };
    state.api.staffHours
      .mockResolvedValueOnce({
        live: false,
        canCorrect: true,
        rows: [row],
        summary: { total: 1, clockedIn: 0, workedMinutes: 300, notClockedOut: 0, didntClockIn: 0 },
      })
      .mockResolvedValue({
        live: false,
        canCorrect: true,
        rows: [],
        erased: true,
        keptMinutes: null,
      });
    state.api.correctStaffHours.mockRejectedValue(refused('staffing_erased'));
    await show(<StaffHoursScreen eventId="e1" onBack={vi.fn()} />);
    await act(async () => {
      host.querySelector<HTMLElement>('[data-testid^="hours.correct."]')!.click();
    });
    await press('hours.f.save');

    expect(at('hours.erased')?.textContent).toContain(HIDDEN);
    expect(at('hours.f.save')).toBeNull();
  });
});

describe('Who’s here once erased', () => {
  it('shows the card, with no door and no counts', async () => {
    state.api.whosHere.mockResolvedValue({
      now: '2026-12-22T18:00:00+00:00',
      ended: false,
      erased: true,
      rosterSize: 0,
      viewer: { station: null, canAddWalkOn: true, canCover: true },
      stations: [],
      notHere: [],
      didntClockIn: [],
      here: [],
      left: [],
    });
    await show(<WhosHereScreen eventId="e1" onBack={vi.fn()} />);

    expect(at('whosHere.erased')?.textContent).toContain(TITLE);
    expect(at('whosHere.erased.hours')).not.toBeNull();
    for (const id of ['door', 'empty', 'notHere', 'stations'])
      expect(at(`whosHere.${id}`), id).toBeNull();
    expect(host.textContent).not.toMatch(/\blive\b|updated/iu);
  });
});

const item = (over: Partial<ScheduleItem>): ScheduleItem => ({
  id: 'i',
  title: 'Item',
  startsAt: '2025-06-01T18:00:00+00:00',
  startedAt: null,
  endedAt: null,
  skipped: false,
  day: '2025-06-01',
  lengthMinutes: 30,
  place: null,
  ownerName: null,
  ownerRole: null,
  note: null,
  fixedTime: false,
  showToGuests: false,
  course: null,
  courseNotice: false,
  version: 1,
  ...over,
});

const schedule = (staffingErased: boolean): Schedule => ({
  timeZone: 'UTC',
  earliest: '2025-06-01T06:00:00+00:00',
  latest: '2025-06-02T02:00:00+00:00',
  itemsMaximum: 200,
  staffingErased,
  items: [
    item({
      id: 'welcome',
      title: 'Welcome',
      ownerRole: 'MC',
      startedAt: '2025-06-01T18:02:00+00:00',
      endedAt: '2025-06-01T18:20:00+00:00',
    }),
    item({
      id: 'speeches',
      title: 'Speeches',
      startsAt: '2025-06-01T19:00:00+00:00',
      startedAt: '2025-06-01T19:05:00+00:00',
    }),
    item({
      id: 'cake',
      title: 'Cake cutting',
      startsAt: '2025-06-01T20:00:00+00:00',
      skipped: true,
    }),
    item({
      id: 'fireworks',
      title: 'Fireworks',
      startsAt: '2025-06-01T21:00:00+00:00',
      fixedTime: true,
      ownerRole: 'Pyro crew',
    }),
  ],
});

describe('the run view once owner names are erased', () => {
  const run = (kind: 'phone' | 'tabletLandscape') => {
    if (kind === 'tabletLandscape') Object.assign(state, { width: 1194, height: 834 });

    return (
      <RunView
        eventId="e1"
        kind={kind}
        title="Run of show"
        titleRef={{ current: null }}
        onEvent={vi.fn()}
      />
    );
  };

  it('shows roles alone, each recorded mark, and nothing about how late it runs', async () => {
    state.api.schedule.mockResolvedValue(schedule(true));
    await show(run('tabletLandscape'));
    const words = host.textContent;

    for (const word of ['Role', 'MC', 'Pyro crew', 'Now', 'Done', 'Skipped', 'started 19:05'])
      expect(words).toContain(word);
    for (const word of [
      'Owner',
      'No owner',
      'about',
      'behind',
      'run into',
      'Next',
      'still to come',
    ])
      expect(words).not.toContain(word);
  });

  it('leaves the owner’s place blank on the phone where there was no role', async () => {
    state.api.schedule.mockResolvedValue(schedule(true));
    await show(run('phone'));

    expect(host.textContent).not.toContain('No owner');
    expect(host.textContent).toContain('30 min · Pyro crew');
  });

  it('reads Skipped, not Now, on an event whose names are kept', async () => {
    const kept = schedule(false);
    state.api.schedule.mockResolvedValue({ ...kept, items: [kept.items[2]!, kept.items[3]!] });
    await show(run('tabletLandscape'));

    expect(host.textContent).toContain('Skipped');
    expect(host.textContent).toContain('No owner yet');
    expect(host.textContent).toContain('Owner');
    expect(host.textContent).not.toMatch(/Cake cuttingNow/u);
  });

  it('refuses a Start already made and names nobody', async () => {
    state.api.schedule.mockResolvedValue(schedule(true));
    state.api.pressScheduleItem.mockRejectedValue(refused('item_started'));
    await show(run('tabletLandscape'));
    await press('run.start.fireworks');

    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      'This item has already started.',
    );
    expect(state.api.schedule).toHaveBeenCalledTimes(2);
  });

  it('keeps the API’s words where it says who started it', async () => {
    state.api.schedule.mockResolvedValue(schedule(false));
    state.api.pressScheduleItem.mockRejectedValue(
      refused('item_started', {
        superseded_by: { name: 'Ifeoma Nduka', at: '2025-06-01T21:01:00+00:00' },
      }),
    );
    await show(run('tabletLandscape'));
    await press('run.start.fireworks');

    expect(host.querySelector('[role="alert"]')?.textContent).toBe('From the API');
  });
});

describe('the Budget once staff pay is erased', () => {
  const staff = {
    id: 'staff',
    label: 'Staff',
    category: 'staffing',
    basis: 'per_staff_hour',
    currency: 'GBP',
    quantity: { count: 0, source: 'staff_hours', reason: null },
    erased: true,
    cost: null,
  };
  const venue = {
    id: 'venue',
    label: 'Venue',
    category: 'venue',
    basis: 'fixed',
    amount: '2000.00',
    currency: 'GBP',
    quantity: { count: 1, source: 'fixed', reason: null },
    cost: { confirmed: '2000.00', potential: '2000.00' },
  };
  const figures = (only: boolean) => ({
    at: '2026-12-22T18:00:00Z',
    budget: asEventBudget({
      currency: 'GBP',
      staffingErased: true,
      staffPayExcluded: true,
      confirmed: only ? null : '2000.00',
      potential: only ? null : '2000.00',
      perHead: {
        confirmed: { amount: only ? null : '20.00', heads: 100 },
        potential: { amount: only ? null : '20.00', heads: 100 },
      },
      ceiling: {
        whole: { amount: '9000.00', state: 'not_compared', confirmed: null, potential: null },
        categories: [
          {
            category: 'staffing',
            amount: '1000.00',
            state: 'not_compared',
            confirmed: null,
            potential: null,
          },
        ],
      },
      staff: null,
      lines: only ? [staff] : [venue, staff],
    }),
    plan: asAgainstPlan({
      entitled: true,
      currency: 'GBP',
      planned: only ? null : '2000.00',
      staffPayExcluded: true,
    }),
    quotes: asEventQuotes({ entitled: true, currency: 'GBP', timeZone: 'UTC' }),
    payers: asEventPayers({ currency: 'GBP' }),
  });
  const budget = (kind: 'phone' | 'tabletLandscape' = 'phone', opensPayers = false) => (
    <EventBudget
      event={
        {
          id: 'e1',
          name: 'Ada and Tunde',
          timeZone: 'UTC',
          permissions: ['budget.manage'],
        } as never
      }
      phase="finished"
      kind={kind}
      opensPayers={opensPayers}
      now={new Date('2026-12-22T18:00:00Z')}
      titleRef={{ current: null }}
      onEventStale={vi.fn()}
      onBack={vi.fn()}
    />
  );

  it('counts the rest, says what it excludes, and holds no ceiling against it', async () => {
    state.figures = figures(false);
    await show(budget());

    expect(at('budget.card')?.textContent).toContain('£2,000');
    expect(at('budget.card')?.textContent).toContain('Excludes staff pay.');
    expect(at('budget.card.ceiling')).toBeNull();
    for (const id of ['perHead.confirmed', 'perHead.potential', 'plan.planned'])
      expect(at(`budget.${id}`)?.textContent, id).toContain('Excludes staff pay.');
    expect(at('budget.cost.staff')?.getAttribute('aria-label')).toBe(
      'Staff: Not counted. Staff pay was erased',
    );
    expect(at('budget.ceiling')?.getAttribute('aria-label')).toBe(
      'Whole event · £9,000. Not compared with the costs, because staff pay was erased.',
    );
    expect(host.textContent).toContain('Ceiling £1,000 · not compared');
  });

  it('starts a ceiling under a heading it does not fit beside, with no row where there is none', async () => {
    state.figures = figures(false);
    await show(budget());
    const row = (heading: string) =>
      [...host.querySelectorAll<HTMLElement>('[role="heading"]')].find(
        (one) => one.textContent === heading,
      )!.parentElement!;

    document.body.append(host);
    expect(getComputedStyle(row('STAFFING')).flexWrap).toBe('wrap');
    for (const part of row('STAFFING').children) {
      expect(getComputedStyle(part).flexShrink).toBe('0');
      expect(getComputedStyle(part).maxWidth).toBe('100%');
    }
    expect([...row('STAFFING').children].map((part) => part.textContent)).toEqual([
      'STAFFING',
      'Ceiling £1,000 · not compared',
    ]);
    expect(row('VENUE').children).toHaveLength(1);
    host.remove();
  });

  it('reads Not counted, never £0, once erased staff pay is the only cost', async () => {
    state.figures = figures(true);
    await show(budget());

    for (const id of ['card', 'perHead.confirmed', 'perHead.potential', 'plan.planned'])
      expect(at(`budget.${id}`)?.textContent, id).toContain('Not counted');
    expect(at('budget.card')?.textContent).not.toContain('£');
    expect(at('budget.cost.staff')?.textContent).not.toContain('£');
  });

  it('names who was to pay the erased staff and counts nothing for it', async () => {
    const all = figures(false);
    const cover = { lineId: 'staff', label: 'Staff', erased: true, part: null, how: null };
    state.figures = {
      ...all,
      payers: asEventPayers({
        currency: 'GBP',
        paidShown: true,
        staffPayExcluded: true,
        total: { confirmed: '2000.00', potential: '2000.00' },
        hasPayer: { confirmed: '0', potential: '0' },
        noPayer: { confirmed: '2000.00', potential: '2000.00', costs: 1 },
        payers: [
          {
            id: 'mum',
            name: 'Mum',
            share: null,
            staffPayExcluded: true,
            paid: '0',
            stillToCome: null,
            covers: [cover],
          },
        ],
      }),
    };
    await show(budget('tabletLandscape', true));

    expect(at('budget.payers.has')?.textContent).toContain('Out of £2,000. Excludes staff pay.');
    for (const id of ['share', 'still']) {
      expect(at(`budget.payer.mum.${id}`)?.textContent, id).toContain('Not counted');
      expect(at(`budget.payer.mum.${id}`)?.textContent, id).toContain('Excludes staff pay.');
    }
    expect(at('budget.cover.staff')?.getAttribute('aria-label')).toBe(
      'Staff: Not counted. Staff pay was erased',
    );
  });
});
