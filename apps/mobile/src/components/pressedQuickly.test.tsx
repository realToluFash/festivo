// @vitest-environment jsdom
import {
  ApiError,
  ApiUnreachableError,
  type Membership,
  type OrganisationEvent,
  type Problem,
} from '@soirely/api-client';
import { act, type ReactElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { typedOf } from '../kit/eventForm.ts';
import { AddScreen } from './AccountAdd.tsx';
import { useDeleteEvent } from './DeleteEvent.tsx';
import { DuplicateEvent } from './DuplicateEvent.tsx';
import { EnquiryFormScreen } from './EnquiryFormScreen.tsx';
import { useMakeLive } from './MakeLive.tsx';
import { NewEventScreen } from './NewEvent.tsx';

type Press = () => void;

const { api, buttons, fields, none, said, Kids, Typed } = vi.hoisted(() => {
  const fields = new Map<
    string,
    { onChangeText?: (text: string) => void; onSubmitEditing?: () => void }
  >();

  return {
    api: {
      eventDeletion: vi.fn(),
      deleteEvent: vi.fn(),
      guests: vi.fn(),
      duplicateEvent: vi.fn(),
      createEnquiry: vi.fn(),
      enquiryAssignees: vi.fn(),
      createEvent: vi.fn(),
      createEventFromEnquiry: vi.fn(),
      makeLive: vi.fn(),
      taggedEvent: vi.fn(),
    },
    buttons: new Map<string, () => void>(),
    fields,
    none: (...names: string[]) => Object.fromEntries(names.map((name) => [name, () => null])),
    said: () => Promise.resolve(),
    Kids: ({ children }: { children?: ReactNode }) => <>{children}</>,
    Typed: ({
      testID,
      ...props
    }: {
      testID: string;
      onChangeText?: (text: string) => void;
      onSubmitEditing?: () => void;
    }) => {
      fields.set(testID, props);

      return null;
    },
  };
});

vi.mock('react-native', () => ({
  Platform: { OS: 'android', select: (one: { android?: unknown }) => one.android },
  Pressable: Kids,
  ScrollView: Kids,
  StyleSheet: { create: (sheet: unknown) => sheet },
  View: Kids,
  useWindowDimensions: () => ({ width: 400, height: 800, fontScale: 1 }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('react-i18next', () => {
  const words = { t: (key: string) => key };

  return { useTranslation: () => words };
});
vi.mock('expo-router', () => ({ router: { push: () => {} } }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'key' }));
vi.mock('expo-image-picker', () => none('launchImageLibraryAsync'));
vi.mock('../api.ts', () => ({ api }));
vi.mock('../signedIn.ts', () => {
  const signedIn = { account: null, organisation: null };

  return { useSignedIn: () => signedIn };
});
vi.mock('../i18n/index.ts', () => ({ currentLocale: () => 'en', dateLocale: () => 'en-GB' }));
vi.mock('../layout/useLayout.ts', () => ({ useAccessibilitySizes: () => false }));
vi.mock('../zoneCities.ts', () => ({
  useDateTitle: () => (title: string) => ({ title }),
  useZoneTitle: () => () => '',
}));
vi.mock('../kit/pickedBytes.ts', () => none('pickedBytes'));
vi.mock('./settingsShell.ts', () => ({ useShellLayout: () => 'phone' }));
vi.mock('./Summary.tsx', () => ({
  ...none('SectionHead', 'TextAction'),
  ASK_WIDTH: 340,
  Ask: ({
    open,
    confirm,
    onConfirm,
  }: {
    open: boolean;
    confirm: { testID: string } | null;
    onConfirm: (sendingSaid: () => Promise<void>) => void;
  }) => {
    if (open && confirm != null) buttons.set(confirm.testID, () => onConfirm(said));

    return null;
  },
  FocusedBodyScroll: Kids,
  FocusedScreen: ({
    open,
    verb,
    children,
  }: {
    open: boolean;
    verb: { testID: string; onPress: (sendingSaid: () => Promise<void>) => void } | null;
    children: ReactNode;
  }) => {
    if (verb != null)
      buttons.set(open ? verb.testID : `${verb.testID}.closing`, () => verb.onPress(said));

    return <>{children}</>;
  },
}));
vi.mock('./MakeLiveAlert.tsx', () => ({
  MakeLiveAlert: ({
    alert,
    onConfirm,
    testID,
  }: {
    alert: { failed?: string | null } | null;
    onConfirm: Press;
    testID: string;
  }) => {
    if (alert == null) buttons.delete(testID);
    else buttons.set(testID, onConfirm);

    return null;
  },
}));
vi.mock('./SettingsParts.tsx', () => ({
  Pill: ({ onPress, testID }: { onPress: Press; testID: string }) => {
    buttons.set(testID, onPress);

    return null;
  },
}));
vi.mock('./Notice.tsx', () => ({
  Notice: ({ action }: { action?: { testID: string; onPress: Press } }) => {
    if (action != null) buttons.set(action.testID, action.onPress);

    return null;
  },
}));
vi.mock('./Field.tsx', () => ({
  ...none('focusChecked', 'focusRefused', 'keysStayDown'),
  Field: Kids,
  TextField: Typed,
}));
vi.mock('./MomentPick.tsx', () => ({
  ...none('MomentBox', 'PickerLayer', 'pick'),
  BoxField: Typed,
}));
vi.mock('./ReadOut.tsx', () => ({
  ReadOut: Kids,
  readOut: () => () => {},
  onceSendingSaid: () => Promise.resolve(),
  useReadOut: () => {},
  useSendingWords: () => () => Promise.resolve(),
}));
vi.mock('./MessagesStop.tsx', () => ({
  ...none('MessagesStopNotice', 'StopRefusalLine', 'refusedByStop', 'useMessagesStop'),
  useStopRefusal: () => null,
}));
vi.mock('./useLeaveAsk.ts', () => ({
  useLeaveAsk: () => ({ leave: () => {}, keep: () => {}, discard: () => {}, release: () => {} }),
}));
vi.mock('./usePickerBack.ts', () => ({
  usePickerBack: () => ({ picker: null, show: () => {}, keysBack: () => undefined }),
}));
vi.mock('./pickerFocusBack.ts', () => ({
  usePickerFocusBack: () => ({ closing: () => {}, opening: () => {} }),
}));
vi.mock('./screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: () => {},
  useScreenReaderOn: () => false,
}));
vi.mock('./Screen.tsx', async () => ({
  SETTLED_MS: 0,
  ScreenScroll: (await import('react')).createContext(null),
}));
vi.mock('./EventEdits.tsx', () => ({
  ...none('ArrivalNoteField', 'Choices', 'CoverPhotoFields', 'CoverPreview', 'CoverUpload'),
  ...none('CurrencyView', 'DatePair', 'Hint', 'HostRows', 'NoteBox', 'SelectBox', 'TypeChoices'),
  ...none('VenueFieldsView', 'pickerOver'),
  EventField: Kids,
  POSITION_AT: {},
  useEditGap: () => 0,
}));
vi.mock('./FormLayers.tsx', () => none('DoneLine', 'Legend', 'SheetBody', 'SheetLayer'));
vi.mock('./EnquiryDraft.tsx', () => ({
  useEnquiryDraft: ({ proceed }: { proceed: Press }) => {
    buttons.set('enquiryDraft.proceed', proceed);

    return null;
  },
}));
vi.mock('./FromEnquiryParts.tsx', () => ({ useFromEnquiry: () => ({ leadShown: null }) }));
vi.mock('./LimitRefusal.tsx', () => none('LimitRefusalSheet', 'useLimitRefusalOver'));
vi.mock('./ReadOnlyRefusal.tsx', () => none('ReadOnlyRefusalLayer', 'ReadOnlyRefusalSheet'));
vi.mock('./CountryPicker.tsx', () => none('CountryPicker', 'focusPicker'));
vi.mock('./PhoneCountryRow.tsx', () => none('PhoneCountryRow'));
vi.mock('./PhoneEntry.tsx', () => ({
  PhoneEntry: ({ testID, onNumber }: { testID: string; onNumber: (typed: string) => void }) => {
    fields.set(testID, { onChangeText: onNumber });

    return null;
  },
}));
vi.mock('./AccountName.tsx', () => none('discardAsk'));
vi.mock('./enquiryLeaveAsk.ts', () => none('enquiryLeaveAsk'));
vi.mock('./EnquiryParts.tsx', () => none('Chips'));
vi.mock('./AlertLine.tsx', () => none('AlertLine'));
vi.mock('./EventNotice.tsx', () => none('EventNotice'));
vi.mock('./EventCover.tsx', () => none('EventCover'));
vi.mock('./CoverField.tsx', () => none('discardCoverUpload'));
vi.mock('./ZoneLists.tsx', () => none('ZoneChoices'));
vi.mock('./SecurityTwoFactor.tsx', () => none('CheckMark'));
vi.mock('./Buttons.tsx', () => none('PrimaryButton'));
vi.mock('./RemindersTick.tsx', () => none('RemindersTick'));
vi.mock('./messages/LetThemKnowBy.tsx', () => none('ReachLine'));
vi.mock('./Glyph.tsx', () => none('Glyph'));
vi.mock('./MessageMarks.tsx', () => none('DeliveryMark'));
vi.mock('./StatusMark.tsx', () => none('GlyphMark'));
vi.mock('./Text.tsx', () => none('Text'));
vi.mock('./focusedFieldInSight.ts', () => none('useFocusedFieldInSight'));
vi.mock('./intoView.ts', () => none('checkedIntoView'));

const event = {
  id: 'e1',
  name: 'Owambe',
  status: 'draft',
  startsAt: '2027-11-14T15:00:00+00:00',
  endsAt: '2027-11-14T23:30:00+00:00',
  timeZone: 'Europe/London',
  type: 'wedding',
  currency: 'GBP',
  venue: null,
  arrivalNote: null,
  hosts: ['Ada'],
  permissions: [],
} as unknown as OrganisationEvent;
const organisation = {
  id: 'o1',
  name: 'Lumen',
  country: 'GB',
  currency: 'GBP',
  timezone: 'Europe/London',
  permissions: [],
} as unknown as Membership;
const opener = { current: null };
const refusal = (type = 'about:blank', status = 500) =>
  new ApiError({ type, title: 'No', status } as Problem);

let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.resetAllMocks();
  buttons.clear();
  fields.clear();
  api.guests.mockResolvedValue({ counts: { guests: 0 } });
  api.enquiryAssignees.mockResolvedValue([]);
  root = createRoot(document.createElement('div'));
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

const draw = (screen: ReactElement) => act(async () => root.render(screen));
const type = (testID: string, text: string) =>
  act(async () => fields.get(testID)?.onChangeText?.(text));

/** Three presses before React draws again, which is when the state still reads as it did for the first. */
const burst = (...testIDs: string[]) =>
  act(async () => {
    const presses = testIDs.map((testID) => buttons.get(testID) ?? expect.fail(`no ${testID}`));
    for (const press of presses) press();
  });

/** A burst sends once and fails, and the next burst sends once more. */
async function sendsOncePerBurst(
  request: ReturnType<typeof vi.fn>,
  testID: string,
  again = testID,
) {
  request.mockRejectedValueOnce(refusal()).mockReturnValueOnce(new Promise(() => {}));

  await burst(testID, testID, testID);
  expect(request).toHaveBeenCalledTimes(1);

  await burst(again, again, again);
  expect(request).toHaveBeenCalledTimes(2);
}

function Deletes() {
  const deletion = useDeleteEvent({
    event,
    phase: 'draft' as never,
    now: new Date('2027-01-01T00:00:00Z'),
    manages: true,
    onDeleted: () => {},
    onVerb: () => {},
    opener,
  });
  buttons.set('open', deletion.open);

  return deletion.sheet;
}

function Lives() {
  const live = useMakeLive({ event, onChange: () => {}, opener });
  buttons.set('open', live.start);

  return live.sheet;
}

describe('a button pressed quickly sends one request (sc-215981)', () => {
  it('Delete event, a draft with nobody on its list', async () => {
    api.eventDeletion.mockResolvedValue({ needsName: false, people: 0 });
    await draw(<Deletes />);
    await burst('open');

    await sendsOncePerBurst(api.deleteEvent, 'events.deleteGo');
  });

  it('Delete event, with the name typed, from Delete or the keys’ Done', async () => {
    api.eventDeletion.mockResolvedValue({ needsName: true, people: 2 });
    await draw(<Deletes />);
    await burst('open');
    await type('events.deleteName', 'Owam');
    await burst('events.deleteGo');
    expect(api.deleteEvent).not.toHaveBeenCalled();

    await type('events.deleteName', event.name);
    buttons.set('done', fields.get('events.deleteName')?.onSubmitEditing ?? expect.fail());
    api.deleteEvent.mockRejectedValueOnce(refusal());
    await burst('done', 'events.deleteGo');
    expect(api.deleteEvent).toHaveBeenCalledTimes(1);

    api.deleteEvent.mockClear();
    await sendsOncePerBurst(api.deleteEvent, 'events.deleteGo');
  });

  it('Delete event, not again as its screen closes on “call off first”', async () => {
    api.eventDeletion.mockResolvedValue({ needsName: true, people: 2 });
    await draw(<Deletes />);
    await burst('open');
    await type('events.deleteName', event.name);
    api.deleteEvent.mockRejectedValueOnce(
      refusal('https://soirely.com/errors/event_call_off_first', 409),
    );
    await burst('events.deleteGo');
    expect(api.deleteEvent).toHaveBeenCalledTimes(1);

    await burst('events.deleteGo.closing');
    expect(api.deleteEvent).toHaveBeenCalledTimes(1);
  });

  it('Duplicate', async () => {
    await draw(<DuplicateEvent open event={event} opener={opener} onClose={() => {}} />);

    await sendsOncePerBurst(api.duplicateEvent, 'eventDuplicate.create');
  });

  it('Make live', async () => {
    await draw(<Lives />);
    await burst('open');

    await sendsOncePerBurst(api.makeLive, 'events.makeLive');
  });

  it.each([
    ['email', 'account.email.add.field', 'ada@example.com'],
    ['phone', 'account.phone.add', '07700900123'],
  ] as const)('Add, for the %s', async (kind, field, typed) => {
    const onAdd = vi.fn().mockResolvedValueOnce({ words: 'No', closed: false });
    const screen = (open: boolean) => (
      <AddScreen
        kind={kind}
        open={open}
        startCountry="GB"
        opener={opener}
        onClose={() => {}}
        onAdd={onAdd}
      />
    );
    const submit = `account.${kind}.add.submit`;
    await draw(screen(true));
    await burst(submit);
    expect(onAdd).not.toHaveBeenCalled();

    await type(field, typed);
    await burst(submit, submit, submit);
    expect(onAdd).toHaveBeenCalledTimes(1);

    onAdd.mockResolvedValueOnce(null);
    await burst(submit, submit, submit);
    expect(onAdd).toHaveBeenCalledTimes(2);

    await draw(screen(false));
    await burst(`${submit}.closing`);
    expect(onAdd).toHaveBeenCalledTimes(2);
  });

  it('Save enquiry, and Try again after no connection', async () => {
    await draw(
      <EnquiryFormScreen
        open
        organisation={organisation}
        assigns={false}
        editing={null}
        opener={opener}
        onClose={() => {}}
        onSaved={() => {}}
        onOpenSame={() => {}}
      />,
    );
    await burst('enquiry.form.save');
    expect(api.createEnquiry).not.toHaveBeenCalled();

    await type('enquiry.form.name', 'Ada');
    await type('enquiry.form.email', 'ada@example.com');
    api.createEnquiry.mockRejectedValueOnce(new ApiUnreachableError(new TypeError('offline')));
    await burst('enquiry.form.save', 'enquiry.form.save', 'enquiry.form.save');
    expect(api.createEnquiry).toHaveBeenCalledTimes(1);

    api.createEnquiry.mockClear();
    await sendsOncePerBurst(api.createEnquiry, 'enquiry.form.tryAgain', 'enquiry.form.save');
  });

  it('Create event, with nothing filled in', async () => {
    await draw(
      <NewEventScreen
        open
        organisation={organisation}
        opener={opener}
        onClose={() => {}}
        onCreated={() => {}}
      />,
    );
    await burst('eventForm.send');
    expect(api.createEvent).not.toHaveBeenCalled();
  });

  it.each([
    ['the form', 'eventForm.send'],
    ['the question about proposals still left', 'enquiryDraft.proceed'],
  ])('Create event, from %s', async (_, testID) => {
    await draw(
      <NewEventScreen
        open
        organisation={organisation}
        opener={opener}
        onClose={() => {}}
        onCreated={() => {}}
        filled={{
          enquiryId: 'q1',
          client: 'Ada',
          typed: typedOf(event),
          currencyFrom: null as never,
          lead: null,
        }}
      />,
    );

    await sendsOncePerBurst(api.createEventFromEnquiry, testID);
  });
});
