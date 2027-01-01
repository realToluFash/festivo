import { ApiError, type EventCover as Cover, type Membership } from '@soirely/api-client';
import {
  COVER_DESCRIPTION_MAXIMUM,
  EVENT_NAME_MAXIMUM,
  NOTHING_SEEN,
  type DraftField,
  type DraftValues,
  type EventFormField,
  type HostErrors,
  type HostRow,
  type ReadOnlyRefusal,
  type VenueDraft,
  addressLookup,
  type CoverSize,
  coverOpensWhole,
  coverTypeOf,
  currencyChoices,
  endMovedLine,
  enquiryEventRefusalOf,
  eventFormErrors,
  eventNameLength,
  aboveCover,
  firstRefusedOf,
  hostErrorsOf,
  isEventType,
  newEventHosts,
  readOnlyRefusalOf,
  roleHolds,
  skippedLine,
  startMoved,
  visibleLength,
} from '@soirely/domain';
import { launchImageLibraryAsync } from 'expo-image-picker';
import {
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Platform,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import { currentLocale, dateLocale } from '../i18n/index.ts';
import { useFieldRefusal } from '../kit/fieldRefusal.ts';
import { coverRefusalOf, coverSizeOf, pickedFile, pickedRefusal } from '../kit/coverUpload.ts';
import {
  type EventErrors,
  type EventTyped,
  type StagedCover,
  blankEvent,
  coverAfterCreate,
  isDirty,
  newEventOf,
  sendOutcome,
} from '../kit/eventForm.ts';
import { markCoverRefused } from '../kit/eventSaved.ts';
import { type FilledFromEnquiry, createFrom } from '../kit/enquiryEvent.ts';
import { pickedBytes } from '../kit/pickedBytes.ts';
import { untilAnswered } from '../kit/untilAnswered.ts';
import { tokens } from '../theme/tokens.ts';
import { ReadOnlyRefusalLayer } from './ReadOnlyRefusal.tsx';
import { AlertLine } from './AlertLine.tsx';
import { focusPicker } from './CountryPicker.tsx';
import { discardCoverUpload } from './CoverField.tsx';
import { useLeaveAsk } from './useLeaveAsk.ts';
import { usePickerBack } from './usePickerBack.ts';
import { useDateTitle, useZoneTitle } from '../zoneCities.ts';
import { ZoneChoices } from './ZoneLists.tsx';
import { EventCover } from './EventCover.tsx';
import {
  ArrivalNoteField,
  CoverPhotoFields,
  CoverPreview,
  CoverUpload,
  CurrencyView,
  DatePair,
  EventField,
  Hint,
  HostRows,
  POSITION_AT,
  type Position,
  type Suggested,
  SelectBox,
  TypeChoices,
  VenueFieldsView,
  pickerOver,
  useEditGap,
} from './EventEdits.tsx';
import { useEnquiryDraft } from './EnquiryDraft.tsx';
import { EventNotice } from './EventNotice.tsx';
import { focusChecked, focusRefused } from './Field.tsx';
import { useFromEnquiry } from './FromEnquiryParts.tsx';
import { DoneLine, Legend, SheetBody, SheetLayer } from './FormLayers.tsx';
import { BoxField, type Picking, pick } from './MomentPick.tsx';
import { ReadOut, useReadOut, useSendingWords } from './ReadOut.tsx';
import { ScreenScroll } from './Screen.tsx';
import { checkedIntoView } from './intoView.ts';
import { endLandingSoon, landingAfter } from './landing.ts';
import { type FormSection, keysGoDownFor, sectionQuiet, typedIn } from './refusedField.ts';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
  useScreenReaderOn,
} from './screenReaderFocus.ts';
import { usePickerFocusBack } from './pickerFocusBack.ts';
import { Pill } from './SettingsParts.tsx';
import { ASK_WIDTH, type AskProps, FocusedBodyScroll, FocusedScreen } from './Summary.tsx';

type DraftFocus = { target: ScreenReaderTarget; focus: () => void };

type Status = 'editing' | 'sending' | 'failed' | 'created';

/** How long "Created. Opening the event." is up before the event opens, as the app demo holds it (sc-48607). */
const OPENING_MS = 1600;
type ListOpen = 'type' | 'zone' | 'currency';

type Photo =
  | { kind: 'none' }
  | {
      kind: 'chosen';
      uri: string;
      width: number;
      size: CoverSize | null;
      upload: Promise<StagedCover>;
    };

interface FocusOn {
  field: EventFormField;
  saidFirst?: string | undefined;
}

/** New event (sc-48607): the event's own part edits on one screen in today's order, Create event pinned under them. */
export function NewEventScreen({
  open,
  organisation,
  opener,
  onClose,
  onCreated,
  filled = null,
  onNotOpen,
}: {
  open: boolean;
  organisation: Membership;
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
  onCreated: (eventId: string) => void;
  /** Opened by an enquiry's Create event, filled from it (sc-31232). */
  filled?: FilledFromEnquiry | null;
  /** The enquiry was closed meanwhile and nothing was created. */
  onNotOpen?: () => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const gap = useEditGap();
  const locale = currentLocale();
  const wallLocale = dateLocale();
  const [from] = useState<EventTyped>(() => filled?.typed ?? blankEvent(organisation));
  const [readOnly, setReadOnly] = useState<ReadOnlyRefusal | null>(null);
  const [typed, setTyped] = useState(from);
  const [endChosen, setEndChosen] = useState(false);
  const [moved, setMoved] = useState<string | null>(null);
  const [, reportRefusal, errorAttempt] = useFieldRefusal<void>(undefined);
  const [errors, setErrors] = useState<EventErrors>({});
  const [hostErrors, setHostErrors] = useState<HostErrors>({});
  const [hostsChecked, setHostsChecked] = useState(false);
  const [unsent, setUnsent] = useState<{ count: number; keysGoDown: boolean } | null>(null);
  const [status, setStatus] = useState<Status>('editing');
  const [sendOnce] = useState(untilAnswered);
  const [failedKey, setFailedKey] = useState('eventForm.notCreated');
  const [opening, setOpening] = useState<string | null>(null);
  const [picking, setPicking] = useState<Picking | null>(null);
  const { picker: list, show: setList, keysBack } = usePickerBack<ListOpen>(null);
  const [leaving, setLeaving] = useState(false);
  const listFocusBack = usePickerFocusBack(list == null, true);
  const closeList = () => {
    listFocusBack.closing();
    setList(null);
  };
  const landing = useLanding(list);
  const openList = (which: ListOpen, opener: RefObject<ViewInstance | null>) => {
    listFocusBack.opening(opener);
    setList(which);
  };
  const [said, setSaid] = useState<string | null>(null);
  const [photo, setPhoto] = useState<Photo>({ kind: 'none' });
  const [coverRefused, setCoverRefused] = useState<string | null>(null);
  const [position, setPosition] = useState<Position>('middle');
  const [described, setDescribed] = useState('');
  const [guestsCanOpen, setGuestsCanOpen] = useState(false);
  const [describeError, setDescribeError] = useState<string | null>(null);
  const whole = photo.kind === 'chosen' && photo.size != null && coverOpensWhole(photo.size);
  const [focusDescribe, setFocusDescribe] = useState(0);
  const [seen, setSeen] = useState(NOTHING_SEEN);
  const [focusOn, setFocusOn] = useState<FocusOn | null>(null);
  const [quietOn, setQuietOn] = useState<FocusOn | null>(null);
  const [focusHost, setFocusHost] = useState<{ key: number } | null>(null);
  const readerOn = useScreenReaderOn();
  const staged = useRef<string | null>(null);
  const uploading = useRef(false);
  const latest = useRef({ photo, position, described, guestsCanOpen });
  const settled = useRef({ photo, position, described, guestsCanOpen });
  useEffect(() => {
    latest.current = { photo, position, described, guestsCanOpen };
  });
  const attempt = useRef(0);
  const nameInput = useRef<TextInputInstance>(null);
  const venueNameInput = useRef<TextInputInstance>(null);
  const venueAddressInput = useRef<TextInputInstance>(null);
  const noteInput = useRef<TextInputInstance>(null);
  const describeInput = useRef<TextInputInstance>(null);
  const hostInputs = useRef(new Map<number, TextInputInstance>());
  const [draftFocus, setDraftFocus] = useState<DraftFocus | null>(null);
  const pickers = {
    type: useRef<ViewInstance>(null),
    startsAt: useRef<ViewInstance>(null),
    endsAt: useRef<ViewInstance>(null),
    timeZone: useRef<ViewInstance>(null),
    currency: useRef<ViewInstance>(null),
  };
  const fields = {
    type: useRef<ViewInstance>(null),
    startsAt: useRef<ViewInstance>(null),
    endsAt: useRef<ViewInstance>(null),
    timeZone: useRef<ViewInstance>(null),
    currency: useRef<ViewInstance>(null),
  };
  const busy = status === 'sending' || status === 'created';
  const opens = useRef(onCreated);

  useEffect(() => {
    opens.current = onCreated;
  }, [onCreated]);

  useEffect(() => {
    if (opening == null) return undefined;
    const id = setTimeout(() => opens.current(opening), OPENING_MS);

    return () => clearTimeout(id);
  }, [opening]);
  const { draft, venue, timeZone, currency, hosts } = typed;
  const zoneTitle = useZoneTitle(timeZone);
  const overDate = useDateTitle(timeZone);
  const enquiry = useFromEnquiry(filled, { busy, currency, organisationId: organisation.id });
  const quietAfter = quietOn?.field ?? null;
  const dirty = isDirty(typed, from) || photo.kind !== 'none';
  const leaves = useLeaveAsk(dirty && status !== 'created', () => setLeaving(true), onClose);
  const draftValues: DraftValues = {
    name: draft.name,
    type: draft.type,
    host: hosts[0]?.name ?? '',
    start: { date: draft.startDate, time: draft.startTime },
    end: { date: draft.endDate, time: draft.endTime },
    venueName: venue.name,
    timeZone,
  };
  const [opened] = useState(draftValues);
  const assistant = useEnquiryDraft({
    organisationId: organisation.id,
    enquiryId: filled?.enquiryId ?? null,
    client: filled?.client ?? '',
    values: draftValues,
    before: opened,
    labels: {
      name: t('eventForm.name'),
      type: t('eventForm.type'),
      host: t('eventHosts.heading'),
      start: t('eventForm.starts'),
      end: t('eventForm.ends'),
      venueName: t('eventForm.venueName'),
      timeZone: t('eventForm.timeZone'),
    },
    put: (next) =>
      setTyped((was) => ({
        ...was,
        draft: {
          ...was.draft,
          name: next.name,
          type: isEventType(next.type) ? next.type : '',
          startDate: next.start.date,
          startTime: next.start.time,
          endDate: next.end.date,
          endTime: next.end.time,
        },
        hosts: was.hosts.map((row, index) => (index === 0 ? { ...row, name: next.host } : row)),
        venue: { ...was.venue, name: next.venueName },
        timeZone: next.timeZone,
      })),
    focusField: (field) => focusDrafted(field),
    proceed: () => void sendOnce(() => send(true)),
    off: busy,
  });

  const [lookup] = useState(() =>
    addressLookup({
      suggest: (query) => api.addressSuggestions(query),
      resolve: (id) => api.address(id),
      onVenue: (change) => changeVenue(change),
      onSeen: setSeen,
    }),
  );

  useReadOut(said);
  useReadOut(moved);
  const sendingSaid = useSendingWords(status === 'sending' ? t('eventForm.creating') : undefined);

  useEffect(() => () => lookup.stop(), [lookup]);

  useEffect(
    () => () => {
      attempt.current += 1;
      if (staged.current != null) discardCoverUpload(organisation.id, staged.current);
    },
    [organisation.id],
  );

  useEffect(() => {
    if (focusDescribe > 0) focusChecked(describeInput);
  }, [focusDescribe]);

  useEffect(() => {
    if (focusHost == null) return;
    const input = hostInputs.current.get(focusHost.key);
    if (input != null) focusChecked({ current: input });
  }, [focusHost]);

  useEffect(() => {
    if (focusOn == null) return;
    const field = focusOn.field;

    if (typedIn(field)) {
      const typedIns: Record<string, RefObject<TextInputInstance | null>> = {
        name: nameInput,
        venueName: venueNameInput,
        venueAddress: venueAddressInput,
        arrivalNote: noteInput,
      };
      const input = typedIns[field];
      if (input != null) focusChecked(input);
      return;
    }
    if (!(field in pickers)) return;
    const key = field as keyof typeof pickers;

    return focusPicker(pickers[key], fields[key], focusOn.saidFirst, () =>
      setQuietOn((now) => (now === focusOn ? null : now)),
    );
    // The refs are stable; only a new refusal moves focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusOn]);

  const currencies = useMemo(
    () => currencyChoices('', locale, (code) => t('orgGeneral.currencyRetired', { code })),
    [locale, t],
  );

  function edited(): void {
    setStatus((was) => (was === 'failed' ? 'editing' : was));
  }

  function change(field: EventFormField, next: Partial<EventTyped>): void {
    setTyped((was) => ({ ...was, ...next }));
    setErrors((was) => cleared(was, field));
    edited();
  }

  function changeVenue(next: Partial<VenueDraft>): void {
    setTyped((was) => ({ ...was, venue: { ...was.venue, ...next } }));
    if ('name' in next) setErrors((was) => cleared(was, 'venueName'));
    if ('address' in next) setErrors((was) => cleared(was, 'venueAddress'));
    if ('note' in next) setErrors((was) => cleared(was, 'arrivalNote'));
    edited();
  }

  function editHosts(rows: HostRow[]): void {
    setTyped((was) => ({ ...was, hosts: rows }));
    setHostErrors(hostsChecked ? hostErrorsOf(newEventHosts(rows), t) : {});
    edited();
  }

  /** Returns whether the keys go down for the field it focuses: only a field not typed in puts them down. */
  function refuse(
    found: EventErrors,
    hostFound: HostErrors = {},
    saidFirst?: string,
    describeWrong = false,
  ): boolean {
    setErrors(found);
    reportRefusal();
    setHostErrors(hostFound);
    const first = firstRefusedOf(found, hostFound, hosts);
    if (describeWrong && !aboveCover(first)) {
      setFocusOn(null);
      setQuietOn(null);
      setFocusHost(null);
      setFocusDescribe((was) => was + 1);
      return false;
    }
    const onField = first != null && 'field' in first ? first.field : null;
    const quiet = Platform.OS === 'android' && saidFirst != null && keysGoDownFor(onField);
    const on = onField != null ? { field: onField, saidFirst } : null;
    setFocusOn(on);
    setQuietOn(quiet ? on : null);
    setFocusHost(first != null && 'host' in first ? { key: first.host } : null);

    return keysGoDownFor(onField);
  }

  async function choosePhoto(): Promise<void> {
    const picked = await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    const chosen = picked.canceled ? null : picked.assets[0];
    if (chosen == null) return;

    const refusal = pickedRefusal(chosen);
    if (refusal != null) {
      setCoverRefused(t(`eventCover.refused_${refusal}`));
      return;
    }

    const mine = ++attempt.current;
    // Read after the picker: an upload can fail while it is open, and a failed pick gives back what it replaced.
    if (!uploading.current) settled.current = latest.current;
    uploading.current = true;
    setPosition('middle');
    setDescribed('');
    setGuestsCanOpen(false);
    setDescribeError(null);
    const file = pickedFile(chosen);
    const upload = (async (): Promise<StagedCover> => {
      try {
        const signed = await api.signEventCoverUpload(organisation.id, {
          contentType: coverTypeOf(file) ?? file.type,
          size: file.size,
          filename: file.name,
        });
        await api.uploadTo(signed, await pickedBytes(chosen.uri));
        if (mine !== attempt.current) {
          discardCoverUpload(organisation.id, signed.key);
          return null;
        }
        uploading.current = false;
        if (staged.current != null) discardCoverUpload(organisation.id, staged.current);
        staged.current = signed.key;

        return { key: signed.key };
      } catch (error) {
        const refused = coverRefusalOf(error, t);
        if (mine === attempt.current) {
          uploading.current = false;
          setPhoto(settled.current.photo);
          setPosition(settled.current.position);
          setDescribed(settled.current.described);
          setGuestsCanOpen(settled.current.guestsCanOpen);
          setCoverRefused(refused);
        }
        return { refused };
      }
    })();

    setCoverRefused(null);
    setPhoto({
      kind: 'chosen',
      uri: chosen.uri,
      width: chosen.width,
      size: coverSizeOf(chosen),
      upload,
    });
  }

  function removePhoto(): void {
    attempt.current += 1;
    uploading.current = false;
    if (staged.current != null) discardCoverUpload(organisation.id, staged.current);
    staged.current = null;
    setPhoto({ kind: 'none' });
    setCoverRefused(null);
    setDescribed('');
    setGuestsCanOpen(false);
    setDescribeError(null);
  }

  function focusDrafted(field: DraftField): void {
    const firstHost = hosts[0];
    const textFields = {
      name: nameInput,
      venueName: venueNameInput,
      host: { current: firstHost == null ? null : (hostInputs.current.get(firstHost.key) ?? null) },
    };
    if (field === 'name' || field === 'venueName' || field === 'host') {
      const input = textFields[field];
      if (input.current != null) {
        setDraftFocus({ target: input.current, focus: () => focusRefused(input) });
      }
      return;
    }
    const picker = {
      type: pickers.type,
      start: pickers.startsAt,
      end: pickers.endsAt,
      timeZone: pickers.timeZone,
    }[field];
    if (picker.current != null) {
      setDraftFocus({ target: picker.current, focus: () => moveScreenReaderFocus(picker.current) });
    }
  }

  /** `confirmed` once the person has chosen Create event over proposals still left (sc-31233). */
  async function send(confirmed = false): Promise<void> {
    if (busy) return;

    const found = eventFormErrors(typed, t);
    const hostFound = hostErrorsOf(newEventHosts(hosts), t);
    const describeWrong =
      photo.kind === 'chosen' && visibleLength(described) > COVER_DESCRIPTION_MAXIMUM;
    const count =
      Object.keys(found).length + Object.keys(hostFound).length + (describeWrong ? 1 : 0);

    setHostsChecked(true);

    if (count > 0) {
      setStatus('editing');
      const summary = t('eventForm.problems', { count });
      setDescribeError(
        describeWrong ? t('eventCover.describeTooLong', { most: COVER_DESCRIPTION_MAXIMUM }) : null,
      );
      const keysGoDown = refuse(
        found,
        hostFound,
        Platform.OS !== 'android' || readerOn ? summary : undefined,
        describeWrong,
      );
      setUnsent({ count, keysGoDown });
      return;
    }

    setUnsent(null);
    if (!confirmed && assistant?.holds() === true) return;

    const body = newEventOf(typed);
    if (body == null) return;

    setStatus('sending');

    try {
      const created = await createFrom(
        api,
        organisation.id,
        body,
        filled == null
          ? null
          : {
              enquiryId: filled.enquiryId,
              lead: enquiry.leadShown,
              callId: assistant?.callId() ?? null,
            },
      );
      const upload = photo.kind === 'chosen' ? await photo.upload : null;
      staged.current = null;

      await coverAfterCreate(
        upload,
        (uploadKey) =>
          api.setEventCover(created.id, {
            uploadKey,
            position: POSITION_AT[position],
            description: described.trim() === '' ? null : described.trim(),
            guestsCanOpen: guestsCanOpen && whole,
          }),
        (words) => markCoverRefused(created.id, words),
        (error) => coverRefusalOf(error, t),
      );

      // The created line's time on screen starts once "Creating…" is said.
      await sendingSaid();
      setStatus('created');
      setOpening(created.id);
    } catch (error) {
      const refused = readOnlyRefusalOf(error, 'createEvent', t, organisation.name);

      if (refused != null) {
        setStatus('editing');
        setReadOnly(refused);
        return;
      }

      const enquiryRefused =
        filled != null && error instanceof ApiError ? enquiryEventRefusalOf(error) : null;

      if (enquiryRefused === 'notOpen') {
        await sendingSaid();
        setStatus('editing');
        onNotOpen?.();
        return;
      }

      const outcome = sendOutcome(error, t, newEventHosts(hosts));

      if (outcome.kind === 'refused') {
        setStatus('editing');
        refuse(outcome.errors, outcome.hosts);
        return;
      }

      setFailedKey(
        enquiryRefused === 'forbidden' ? 'enquiries.event.forbidden' : 'eventForm.notCreated',
      );
      setStatus('failed');
    }
  }

  const titleOver = (mode: 'date' | 'time', none: string) =>
    mode === 'date' ? overDate(none) : { title: t('eventForm.timesIn', { zone: timeZone }) };
  const pickStart = (mode: 'date' | 'time') =>
    pick(
      {
        ...titleOver(mode, t('eventForm.starts')),
        mode,
        field: { date: draft.startDate, time: draft.startTime },
        take: (next) => {
          const after = startMoved(
            draft,
            { startDate: next.date, startTime: next.time },
            endChosen,
            timeZone,
          );
          assistant?.touch('start');
          if (after.endDate !== draft.endDate || after.endTime !== draft.endTime)
            assistant?.touch('end');
          change('startsAt', { draft: after });
          setMoved(endMovedLine(draft, after, wallLocale, t));
        },
      },
      setPicking,
    );
  const pickEnd = (mode: 'date' | 'time') =>
    pick(
      {
        ...titleOver(mode, t('eventForm.ends')),
        mode,
        field: { date: draft.endDate, time: draft.endTime },
        opensOn: { date: draft.startDate, time: draft.startTime },
        take: (next) => {
          assistant?.touch('end');
          change('endsAt', { draft: { ...draft, endDate: next.date, endTime: next.time } });
          setEndChosen(true);
          setMoved(null);
        },
      },
      setPicking,
    );

  function cancel(): void {
    if (busy) return;
    leaves.leave();
  }

  const leave: AskProps | null = leaving
    ? {
        title: t('eventEdit.leaveTitle'),
        line: t('eventForm.leaveBody'),
        keep: { label: t('eventEdit.keepEditing'), testID: 'eventForm.leave.keep' },
        confirm: { label: t('eventEdit.leave'), testID: 'eventForm.leave.go', removes: true },
        onKeep: () => {
          setLeaving(false);
          leaves.keep();
        },
        onConfirm: () => {
          setLeaving(false);
          leaves.discard();
        },
        width: ASK_WIDTH,
      }
    : null;

  const listed: { title: string; body: ReactNode } | null =
    list === 'type'
      ? {
          title: t('eventForm.type'),
          body: (
            <TypeChoices
              closesPicker
              type={draft.type === '' ? null : draft.type}
              onPick={(type) => {
                assistant?.touch('type');
                change('type', { draft: { ...draft, type: isEventType(type) ? type : '' } });
                closeList();
              }}
              testID="eventForm.type"
            />
          ),
        }
      : list === 'zone'
        ? {
            title: t('eventForm.timeZone'),
            body: (
              <ZoneChoices
                closesPicker
                held={from.timeZone}
                value={timeZone}
                onPick={(zone) => {
                  assistant?.touch('timeZone');
                  change('timeZone', { timeZone: zone });
                  closeList();
                }}
                testID="eventForm.timeZone"
              />
            ),
          }
        : list === 'currency'
          ? {
              title: t('eventForm.currency'),
              body: (
                <CurrencyView
                  closesPicker
                  code={currency}
                  choices={currencies}
                  refused={false}
                  onPick={(code) => {
                    change('currency', { currency: code });
                    closeList();
                  }}
                />
              ),
            }
          : null;
  const over =
    assistant?.over ??
    enquiry.over ??
    (readOnly == null
      ? null
      : {
          layer: (
            <ReadOnlyRefusalLayer
              refusal={readOnly}
              billing={roleHolds(organisation, 'billing.manage')}
              onBack={() => setReadOnly(null)}
              testID="eventForm.readOnly"
            />
          ),
          onClose: () => setReadOnly(null),
        }) ??
    pickerOver(picking, wallLocale, () => setPicking(null)) ??
    (listed == null
      ? null
      : {
          layer: (
            <SheetLayer onClose={closeList} label={t('eventEdit.cancel')}>
              <SheetBody
                title={listed.title}
                close={t('eventEdit.cancel')}
                onClose={closeList}
                closeTestID="eventForm.list.close"
              >
                {listed.body}
              </SheetBody>
            </SheetLayer>
          ),
          onClose: closeList,
        });

  const suggestions = useMemo<Suggested[]>(
    () =>
      seen.suggestions.map((one) => ({
        key: one.id,
        title: one.text,
        line: one.secondaryText ?? undefined,
      })),
    [seen.suggestions],
  );
  const offer =
    seen.offered != null && seen.offered.zone !== timeZone
      ? {
          zone: seen.offered.zone,
          keep: timeZone,
          onUse: () => {
            const chosen = seen.offered?.zone;
            if (chosen != null) {
              assistant?.touch('timeZone');
              change('timeZone', { timeZone: chosen });
              setSaid(t('eventForm.venueZoneSet', { zone: chosen }));
            }
            lookup.answered();
          },
          onKeep: () => lookup.answered(),
        }
      : null;

  const skipped = skippedLine(draft.startDate, draft.startTime, timeZone, wallLocale, t);
  const problems = unsent == null ? null : t('eventForm.problems', { count: unsent.count });
  const failed = t(failedKey);
  const shownCover: Cover | null =
    photo.kind === 'chosen'
      ? {
          sizes: [{ width: photo.width, url: photo.uri }],
          position: POSITION_AT[position],
          description: null,
        }
      : null;
  const hostLines = hosts.map((row) => hostErrors[row.key] ?? null);
  const quiet = (section: FormSection) => sectionQuiet(quietAfter, section);

  return (
    <FocusedScreen
      gap={gap}
      open={open}
      title={t('eventForm.title')}
      verb={null}
      waits={status === 'sending'}
      onCancel={cancel}
      keysBack={keysBack(cancel)}
      cancelTestID="eventForm.cancel"
      opener={opener}
      ask={leave ?? assistant?.ask ?? null}
      over={over}
      quiet={landing != null}
      fills
      testID="eventForm"
    >
      <FocusedBodyScroll
        style={styles.fill}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <DraftFieldFocus request={draftFocus} />
        {enquiry.notice}
        {assistant?.panel}
        <Part
          head={t('eventForm.aboutHeading')}
          quiet={landing != null && landing !== 'type'}
          legendQuiet={landing === 'type'}
        >
          <View
            style={styles.part}
            importantForAccessibility={landing === 'type' ? 'no-hide-descendants' : 'auto'}
          >
            <EventField
              label={t('eventForm.name')}
              afterField={assistant?.strip('name')}
              error={errors.name ?? null}
              errorAttempt={errorAttempt}
              help={t('eventForm.nameCount', {
                count: eventNameLength(draft.name),
                most: EVENT_NAME_MAXIMUM,
              })}
            >
              <BoxField
                ref={nameInput}
                value={draft.name}
                wrong={errors.name != null}
                editable={!busy}
                onChangeText={(name) => {
                  assistant?.touch('name');
                  change('name', { draft: { ...draft, name } });
                }}
                autoCorrect={false}
                accessibilityLabel={t('eventForm.name')}
                testID="eventForm.name"
              />
            </EventField>
          </View>
          <View ref={fields.type} style={styles.part}>
            <EventField
              label={t('eventForm.type')}
              afterField={assistant?.strip('type')}
              error={errors.type ?? null}
              errorAttempt={errorAttempt}
              linesQuiet={quietAfter === 'type'}
              held={landing === 'type'}
            >
              <SelectBox
                key={listFocusBack.openerKey}
                ref={pickers.type}
                label={t('eventForm.type')}
                value={draft.type === '' ? null : t(`eventTypes.${draft.type}`)}
                placeholder={t('eventForm.typePlaceholder')}
                wrong={errors.type != null}
                onPress={() => !busy && openList('type', pickers.type)}
                testID="eventForm.type"
              />
            </EventField>
          </View>
        </Part>

        <Part head={t('eventHosts.heading')} quiet={quiet('hosts') || landing != null}>
          <HostRows
            hosts={hosts}
            onHosts={(rows) => {
              if (rows[0]?.name !== hosts[0]?.name) assistant?.touch('host');
              editHosts(rows);
            }}
            errors={hostLines}
            focusAt={focusHost?.key ?? null}
            refs={hostInputs}
            off={busy}
            onSaid={setSaid}
            afterFirstName={assistant?.strip('host')}
            testID="eventForm.hosts"
          />
        </Part>
        {enquiry.lead}

        <Part head={t('eventForm.coverHeading')} quiet={quiet('cover') || landing != null}>
          <CoverPreview
            photo={
              shownCover == null ? null : (
                <EventCover cover={shownCover} type={draft.type || 'other'} fill radius={0} />
              )
            }
            meshKey={draft.type === '' ? 'new-event' : draft.type}
          />
          {photo.kind === 'chosen' ? (
            <>
              {coverRefused != null && (
                <EventNotice tone="broken" words={coverRefused} interrupts />
              )}
              <CoverPhotoFields
                position={position}
                onPosition={setPosition}
                described={described}
                onDescribed={(next) => {
                  setDescribed(next);
                  if (visibleLength(next) <= COVER_DESCRIPTION_MAXIMUM) setDescribeError(null);
                  edited();
                }}
                count={visibleLength(described)}
                most={COVER_DESCRIPTION_MAXIMUM}
                describeError={describeError}
                describeRef={describeInput}
                whole={whole}
                guestsCanOpen={guestsCanOpen}
                onGuestsCanOpen={(on) => {
                  setGuestsCanOpen(on);
                  edited();
                }}
                onChange={() => void choosePhoto()}
                onRemove={removePhoto}
                off={busy}
              />
            </>
          ) : (
            <CoverUpload
              refused={coverRefused}
              off={busy}
              kind="secondary"
              onUpload={() => void choosePhoto()}
              testID="eventForm.cover.upload"
            />
          )}
        </Part>

        <Part head={t('eventForm.whenHeading')} quiet={quiet('startsAt') || landing != null}>
          <View ref={fields.startsAt}>
            <DatePair
              label={t('eventForm.starts')}
              at={{ date: draft.startDate, time: draft.startTime }}
              locale={wallLocale}
              wrong={errors.startsAt != null}
              line={errors.startsAt ?? null}
              firstRef={pickers.startsAt}
              onPick={(mode) => !busy && pickStart(mode)}
              testID="eventForm.start"
              proposal={assistant?.strip('start')}
              linesQuiet={quietAfter === 'startsAt'}
            >
              {(errors.startsAt != null || skipped != null) && (
                <Lines quiet={quietAfter === 'startsAt'}>
                  {errors.startsAt != null && <AlertLine text={errors.startsAt} />}
                  {skipped != null && <Hint words={skipped} said />}
                </Lines>
              )}
            </DatePair>
          </View>
          <View ref={fields.endsAt} style={styles.part}>
            <DatePair
              label={t('eventForm.ends')}
              at={{ date: draft.endDate, time: draft.endTime }}
              locale={wallLocale}
              wrong={errors.endsAt != null}
              line={errors.endsAt ?? null}
              firstRef={pickers.endsAt}
              onPick={(mode) => !busy && pickEnd(mode)}
              testID="eventForm.end"
              proposal={assistant?.strip('end')}
              linesQuiet={quiet('endsAt') || quietAfter === 'endsAt'}
            >
              <Lines quiet={quiet('endsAt') || quietAfter === 'endsAt'}>
                {errors.endsAt != null ? (
                  <AlertLine text={errors.endsAt} />
                ) : moved != null ? (
                  <Hint words={moved} said />
                ) : (
                  <Hint words={t('eventForm.endsHint')} />
                )}
              </Lines>
            </DatePair>
          </View>
        </Part>

        <Part head={t('eventForm.venueHeading')} quiet={quiet('venueName') || landing != null}>
          <VenueFieldsView
            errorAttempt={errorAttempt}
            name={venue.name}
            address={venue.address}
            onName={(name) => {
              assistant?.touch('venueName');
              changeVenue({ name });
            }}
            onAddress={(address) => {
              lookup.type(address);
              setErrors((was) => cleared(was, 'venueAddress'));
            }}
            suggestions={suggestions}
            onSuggestion={(key) => {
              const chosen = seen.suggestions.find((one) => one.id === key);
              if (chosen != null) void lookup.pick(chosen, timeZone);
            }}
            down={seen.down}
            offer={offer}
            nameError={errors.venueName ?? null}
            addressError={errors.venueAddress ?? null}
            nameRef={venueNameInput}
            addressRef={venueAddressInput}
            off={busy}
            afterName={assistant?.strip('venueName')}
            listInSight
            testID="eventForm.venue"
          />
          <ArrivalNoteField
            note={venue.note}
            onNote={(note) => changeVenue({ note })}
            error={errors.arrivalNote ?? null}
            noteRef={noteInput}
            off={busy}
            testID="eventForm.arrivalNote"
          />
        </Part>

        <Part
          head={t('eventForm.zoneHeading')}
          quiet={quiet('timeZone') || landing === 'type'}
          legendQuiet={landing === 'zone' || landing === 'currency'}
        >
          <View
            ref={fields.timeZone}
            style={styles.part}
            importantForAccessibility={landing === 'currency' ? 'no-hide-descendants' : 'auto'}
          >
            <EventField
              label={t('eventForm.timeZone')}
              afterField={assistant?.strip('timeZone')}
              error={errors.timeZone ?? null}
              errorAttempt={errorAttempt}
              linesQuiet={quietAfter === 'timeZone'}
              held={landing === 'zone'}
              help={t('eventForm.timesIn', { zone: timeZone })}
            >
              <SelectBox
                key={listFocusBack.openerKey}
                ref={pickers.timeZone}
                label={t('eventForm.timeZone')}
                value={zoneTitle}
                wrong={errors.timeZone != null}
                onPress={() => !busy && openList('zone', pickers.timeZone)}
                testID="eventForm.timeZone"
              />
            </EventField>
          </View>
          <View
            ref={fields.currency}
            importantForAccessibility={
              quiet('currency') || landing === 'zone' ? 'no-hide-descendants' : 'auto'
            }
          >
            <EventField
              label={t('eventForm.currency')}
              error={errors.currency ?? null}
              errorAttempt={errorAttempt}
              linesQuiet={quietAfter === 'currency'}
              held={landing === 'currency'}
              help={
                enquiry.currencyHelp ?? t('eventForm.defaultsHint', { name: organisation.name })
              }
            >
              <SelectBox
                key={listFocusBack.openerKey}
                ref={pickers.currency}
                label={t('eventForm.currency')}
                value={currencyWords(currencies, currency)}
                placeholder={t('orgGeneral.currencyPlaceholder')}
                wrong={errors.currency != null}
                onPress={() => !busy && openList('currency', pickers.currency)}
                testID="eventForm.currency"
              />
            </EventField>
          </View>
        </Part>
        {assistant?.tail}
      </FocusedBodyScroll>
      <View style={[styles.foot, { paddingBottom: insets.bottom > 0 ? 12 : 34 }]}>
        {status === 'failed' && <EventNotice tone="broken" words={failed} interrupts />}
        {problems != null && (
          <ReadOut words={problems} answer={unsent} afterKeysDown={unsent?.keysGoDown}>
            <AlertLine text={problems} />
          </ReadOut>
        )}
        {status === 'created' && <DoneLine text={t('eventForm.created')} size={14.5} />}
        <Pill
          label={t('eventForm.create')}
          busyLabel={status === 'sending' ? t('eventForm.creating') : undefined}
          busy={busy}
          onPress={() => void sendOnce(() => send())}
          testID="eventForm.send"
        />
      </View>
    </FocusedScreen>
  );
}

/** The picker a list has just closed on, for the moment TalkBack takes to reach it: everything else in the form is out of reach, so its first stop cannot be Cancel, About the event or Event name (sc-104673). */
function useLanding(list: ListOpen | null): ListOpen | null {
  const [was, setWas] = useState(list);
  const [landing, setLanding] = useState<ListOpen | null>(null);
  if (was !== list) {
    setWas(list);
    setLanding(landingAfter(landing, list, was, Platform.OS === 'android'));
  }
  useEffect(
    () => (landing == null ? undefined : endLandingSoon(() => setLanding(null))),
    [landing],
  );

  return landing;
}

function DraftFieldFocus({ request }: { request: DraftFocus | null }) {
  const scroll = useContext(ScreenScroll);
  useEffect(() => {
    if (request == null || scroll == null) return;
    return checkedIntoView(scroll, request.target, request.focus, Platform.OS === 'android');
  }, [request, scroll]);

  return null;
}

function Part({
  head,
  quiet = false,
  legendQuiet = false,
  children,
}: {
  head: string;
  /** Out of TalkBack's reach while the picker a list closed on is the only thing it may reach (sc-104673). */
  legendQuiet?: boolean;
  /** Under TalkBack, a section after the refused picker is out of its reach while focus moves there (sc-43907). */
  quiet?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={styles.part} importantForAccessibility={quiet ? 'no-hide-descendants' : 'auto'}>
      <View importantForAccessibility={legendQuiet ? 'no-hide-descendants' : 'auto'}>
        <Legend text={head} />
      </View>
      {children}
    </View>
  );
}

function Lines({ quiet, children }: { quiet: boolean; children: ReactNode }) {
  return (
    <View style={styles.lines} importantForAccessibility={quiet ? 'no-hide-descendants' : 'auto'}>
      {children}
    </View>
  );
}

function cleared(was: EventErrors, field: EventFormField): EventErrors {
  return Object.fromEntries(Object.entries(was).filter(([key]) => key !== field));
}

function currencyWords(
  choices: readonly { code: string; name: string }[],
  code: string,
): string | null {
  if (code === '') return null;
  const named = choices.find((one) => one.code === code);

  return named == null ? code : `${code} · ${named.name}`;
}

const styles = StyleSheet.create({
  fill: { flexGrow: 1, flexShrink: 1 },
  body: {
    gap: tokens.space3xl,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.space5xl,
  },
  part: { gap: tokens.spaceLg },
  lines: { gap: tokens.spaceXs },
  foot: {
    gap: 8,
    paddingTop: 12,
    paddingHorizontal: tokens.spaceXxl,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
});
