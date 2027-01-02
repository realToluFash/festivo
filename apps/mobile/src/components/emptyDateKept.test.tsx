// @vitest-environment jsdom
import type { Membership, OrganisationEvent } from '@soirely/api-client';
import { type EventsFilters, NO_EVENTS_FILTERS } from '@soirely/domain';
import { type ReactElement, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PEOPLE } from '../demo/enquiries/EnquiriesModel.ts';
import { EnquiryForm } from '../demo/enquiries/EnquiryForm.tsx';
import { TODAY as DEMO_TODAY } from '../demo/enquiries/EnquiryFormModel.ts';
import { EditScreen } from '../demo/events/EventEdits.tsx';
import { EVENTS } from '../demo/events/EventsSample.ts';
import { NewEventScreen as DemoNewEvent } from '../demo/events/NewEvent.tsx';
import type { FilledFromEnquiry } from '../kit/enquiryEvent.ts';
import { blankEvent } from '../kit/eventForm.ts';
import { EnquiryFormScreen } from './EnquiryFormScreen.tsx';
import { EventEditScreen } from './EventPartEdits.tsx';
import { EventsFilterMenu } from './EventsSearch.tsx';
import { NewEventScreen } from './NewEvent.tsx';

const drawn = vi.hoisted(() => () => import('../demo/addingGuests/drawnForTests.tsx'));
const phone = vi.hoisted(() => ({
  opensOn: '',
  tapDay: (_day: Date) => {},
  focus: [] as (HTMLElement | null)[],
}));

vi.mock('react-native', async () => {
  const { REACT_NATIVE } = await drawn();

  return { ...REACT_NATIVE, StyleSheet: { ...REACT_NATIVE.StyleSheet, flatten: () => ({}) } };
});
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('react-native-svg', () => ({
  default: () => null,
  Circle: () => null,
  Path: () => null,
  SvgXml: () => null,
}));
vi.mock('@react-native-community/datetimepicker', () => ({
  default: ({
    value,
    onChange,
  }: {
    value: Date;
    onChange: (event: unknown, picked: Date) => void;
  }) => {
    phone.opensOn = value.toISOString().slice(0, 10);
    phone.tapDay = (day) => onChange({}, day);

    return null;
  },
  DateTimePickerAndroid: {},
}));
vi.mock('../../modules/day-choice/index.ts', () => ({ DayChoiceView: null }));
vi.mock('react-i18next', async (original) => {
  const words = { t: (key: string) => key };

  return { ...(await original<object>()), useTranslation: () => words };
});
vi.mock('expo-router', () => ({ router: {} }));
vi.mock('expo', () => ({ requireNativeView: () => null, requireOptionalNativeModule: () => null }));
vi.mock('expo-device', () => ({}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'key' }));
vi.mock('expo-image-picker', () => ({}));
vi.mock('../api.ts', () => ({
  api: {
    enquiryAssignees: () => Promise.resolve([]),
    headcount: () => new Promise(() => {}),
    taggedEvent: () => new Promise(() => {}),
  },
}));
vi.mock('../signedIn.ts', () => ({ useSignedIn: () => ({ account: null, organisation: null }) }));
vi.mock('../i18n/index.ts', () => ({ currentLocale: () => 'en', dateLocale: () => 'en-GB' }));
vi.mock('../kit/serverNow.ts', () => ({ useServerNow: () => new Date() }));
vi.mock('./CountryPicker.tsx', () => ({ CountryPicker: () => null }));
vi.mock('./Field.tsx', async () => ({
  ...(await drawn()).FIELD,
  Field: (await drawn()).REACT_NATIVE.View,
  fieldStyles: {},
  focusEdge: () => ({}),
  useDrawnSize: () => ({ scale: 1 }),
}));
vi.mock('./SettingsParts.tsx', () => ({ Pill: () => null }));
vi.mock('./Text.tsx', async () => ({
  Text: (await drawn()).REACT_NATIVE.View,
  TitleCap: (await import('react')).createContext(null),
}));
vi.mock('./Title.tsx', () => ({
  CappedWholeWords: () => null,
  MeasuredWords: () => null,
  MenuWords: () => null,
  WholeWords: () => null,
}));
vi.mock('./pickerFocusBack.ts', () => ({ usePickerFocusBack: () => ({}) }));
vi.mock('./useLeaveAsk.ts', () => ({ useLeaveAsk: () => ({}) }));
vi.mock('./usePickerBack.ts', () => ({
  usePickerBack: () => ({ picker: null, keysBack: () => undefined }),
}));
vi.mock('../kit/pickedBytes.ts', () => ({}));
vi.mock('./CoverField.tsx', () => ({}));
vi.mock('./EnquiryDraft.tsx', () => ({ useEnquiryDraft: () => null }));
vi.mock('./EnquiryParts.tsx', () => ({ Chips: () => null }));
vi.mock('./EventCover.tsx', () => ({ EventCover: () => null }));
vi.mock('./FromEnquiryParts.tsx', () => ({ useFromEnquiry: () => ({ leadShown: null }) }));
vi.mock('../demo/enquiries/FromEnquiryParts.tsx', () => ({ useFromEnquiry: () => ({}) }));
vi.mock('../demo/enquiries/AssistantDraft.tsx', () => ({ useAssistant: () => null }));
vi.mock('../demo/coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../demo/overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('./datePicker/CalendarScroll.tsx', () => ({
  Covers: () => null,
  Edges: () => null,
  useScrolled: () => ({ moveTo: () => undefined }),
}));
vi.mock('../demo/datePicker/useNoSwipeBack.ts', () => ({ useNoSwipeBack: () => undefined }));
vi.mock('./OfflineScrollHold.tsx', () => ({}));
vi.mock('./EventMesh.tsx', () => ({ EventMesh: () => null }));
vi.mock('./focusedFieldInSight.ts', () => ({ useFocusedFieldInSight: () => undefined }));
vi.mock('./keyboardWatch.ts', () => ({}));
vi.mock('../zoneCities.ts', () => ({
  useDateTitle: () => (title: string) => ({ title }),
  useZoneTitle: () => () => '',
}));
vi.mock('./PhoneCountryRow.tsx', () => ({ PhoneCountryRow: () => null }));
vi.mock('./ReadOnlyRefusal.tsx', () => ({ ReadOnlyRefusalLayer: () => null }));
vi.mock('../motion.ts', () => ({}));
vi.mock('./screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: (view: HTMLElement | null) => phone.focus.push(view),
  useScreenReaderOn: () => false,
}));
vi.mock('./settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('./Summary.tsx', () => {
  const Screen = ({
    children,
    over,
    verb,
  }: {
    children: ReactNode;
    over?: { layer: ReactNode } | null;
    verb?: { on: boolean } | null;
  }) => (
    <>
      <div data-testid="save" data-on={verb?.on} />
      {children}
      {over?.layer}
    </>
  );

  return {
    ASK_WIDTH: 340,
    FocusedScreen: Screen,
    FocusedBodyScroll: Screen,
    AnchoredMenu: ({ children, over }: { children: ReactNode; over: ReactNode }) => (
      <>
        {children}
        {over}
      </>
    ),
    TextAction: () => null,
    useAnchorFollowsTurn: () => undefined,
  };
});

const TODAY = '2026-10-24';
const PICKED = '2026-10-30';
const organisation = {
  id: 'o1',
  name: 'Lumen',
  country: 'GB',
  currency: 'GBP',
  timezone: 'Europe/London',
  permissions: [],
} as unknown as Membership;
const event = {
  id: 'e1',
  name: 'Owambe',
  status: 'draft',
  startsAt: '2026-11-14T15:00:00+00:00',
  endsAt: '2026-11-14T23:30:00+00:00',
  timeZone: 'Europe/London',
  type: 'wedding',
  currency: 'GBP',
  venue: null,
  arrivalNote: null,
  hosts: ['Ada'],
  permissions: [],
} as unknown as OrganisationEvent;
const nothing = () => {};
const common = { open: true, opener: { current: null }, onClose: nothing, onSaved: nothing };
const fresh = { ...common, organisation, onCreated: nothing };
const demo = { ...common, locale: 'en-GB', start: null };

const BLANK = blankEvent(organisation);
const ONLY_STARTS: FilledFromEnquiry = {
  enquiryId: 'q1',
  client: 'Ada',
  typed: { ...BLANK, draft: { ...BLANK.draft, startDate: '2026-11-14', startTime: '18:00' } },
  currencyFrom: 'organisation',
  lead: null,
};

const FORMS: [string, string, string, () => ReactElement][] = [
  [
    'Reply by',
    'event.edit.replyBy.date',
    TODAY,
    () => <EventEditScreen {...common} part="replyBy" event={event} onLatest={nothing} />,
  ],
  [
    'the enquiry form',
    'enquiry.form.date',
    TODAY,
    () => (
      <EnquiryFormScreen
        {...common}
        organisation={organisation}
        assigns={false}
        editing={null}
        onOpenSame={nothing}
      />
    ),
  ],
  ['New event’s Starts', 'eventForm.startDate', TODAY, () => <NewEventScreen {...fresh} />],
  [
    'New event’s Ends',
    'eventForm.endDate',
    '2026-11-14',
    () => <NewEventScreen {...fresh} filled={ONLY_STARTS} />,
  ],
  [
    'the demo’s Reply by',
    'event.edit.replyBy.date',
    TODAY,
    () => <EditScreen {...demo} part="replyBy" event={EVENTS[0]!} />,
  ],
  [
    'the demo’s enquiry form',
    'enquiry.form.date',
    DEMO_TODAY,
    () => <EnquiryForm {...demo} viewer={PEOPLE.kemi} editing={null} onOpenSame={nothing} />,
  ],
  ['the demo’s Starts', 'events.new.startDate', '2027-03-13', () => <DemoNewEvent {...demo} />],
  ['the demo’s Ends', 'events.new.endDate', '2027-03-13', () => <DemoNewEvent {...demo} />],
];

let host: HTMLElement;
let root: Root;

const draw = (screen: ReactElement) => act(async () => root.render(screen));
const at = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const open = (id: string) => act(() => at(id)?.click());
const expectFocusOn = (id: string) => {
  expect(phone.focus).toHaveLength(1);
  expect(at(id)).not.toBeNull();
  expect(phone.focus[0]).toBe(at(id));
};
const dismiss = () => {
  act(() => host.querySelector<HTMLElement>('[data-modal="true"] > [aria-label]')?.click());
  act(() => vi.advanceTimersByTime(1000));
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers({ now: new Date(`${TODAY}T10:00:00Z`) });
  phone.focus = [];
  phone.opensOn = '';
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('an empty date whose calendar is closed (sc-221458)', () => {
  it.each(FORMS)('stays empty with no day chosen: %s', async (_form, id, opensOn, screen) => {
    await draw(screen());
    const empty = at(id)?.ariaLabel;
    const save = at('save')?.dataset.on;
    open(id);
    expect(phone.opensOn).toBe(opensOn);
    dismiss();

    expect(host.querySelector('[data-modal]')).toBeNull();
    expect([at(id)?.ariaLabel, at('save')?.dataset.on]).toEqual([empty, save]);
    expectFocusOn(id);
  });

  it.each(FORMS)('takes a chosen day: %s', async (_form, id, _opensOn, screen) => {
    await draw(screen());
    const empty = at(id)?.ariaLabel;
    open(id);
    act(() => phone.tapDay(new Date(`${PICKED}T12:00:00Z`)));
    dismiss();

    expect(at(id)?.ariaLabel).not.toBe(empty);
    expectFocusOn(id);
  });

  it('stays out of the events filter', async () => {
    const onFilters = vi.fn();
    const filters: EventsFilters = {
      ...NO_EVENTS_FILTERS,
      when: { kind: 'between', from: '', to: '' },
    };
    await draw(
      <EventsFilterMenu
        at={null}
        onAt={nothing}
        opener={{ current: null }}
        filters={filters}
        onFilters={onFilters}
        hosts={[]}
        calendar={{ today: TODAY, firstDay: 1, locale: 'en-GB' }}
      />,
    );
    open('events.filter.when');
    open('events.filter.from');
    expect(phone.opensOn).toBe(TODAY);
    dismiss();

    expect(onFilters).not.toHaveBeenCalled();
    expectFocusOn('events.filter.from');
  });
});
