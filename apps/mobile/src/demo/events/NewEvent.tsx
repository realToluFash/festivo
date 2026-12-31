import {
  COVER_DESCRIPTION_MAXIMUM,
  type EventFormField,
  endMovedLine,
  eventNameLength,
  skippedLine,
  startMoved,
  visibleLength,
} from '@soirely/domain';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Keyboard,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ArrivalNoteField, CoverPhotoFields } from '../../components/EventEdits.tsx';
import { EventNotice } from '../../components/EventNotice.tsx';
import { focusChecked, focusRefused } from '../../components/Field.tsx';
import { fieldChecked } from '../../components/focusedField.ts';
import { DoneLine, Legend, SheetBody, SheetLayer } from '../../components/FormLayers.tsx';
import { BoxField } from '../../components/MomentPick.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { Pill } from '../../components/SettingsParts.tsx';
import { type AskProps, FocusedBodyScroll, FocusedScreen } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  ASK_WIDTH,
  AlertLine,
  CoverPreview,
  CoverUpload,
  CurrencySearch,
  DatePair,
  EventField,
  type Host,
  HostRows,
  SelectBox,
  TypeChoices,
  VenueFields,
  useEditGap,
} from './EventEdits.tsx';
import { WholeCoverPreview } from './HostCardEdit.tsx';
import { ORGANISATION, TYPE_WORDS, ZONES, currencyRows } from './EventsSample.ts';
import { currencyShown, zoneCityOf } from './readableLabels.ts';
import { dateTitle } from '../datePicker/dateTitle.ts';
import { type Picking, PickerLayer, pick, rememberOpener } from '../datePicker/MomentPick.tsx';
import { ZoneChoices } from '../zoneRow/ZoneLists.tsx';
import { heldZoneName, ZONE_LISTS } from '../zoneRow/zoneRows.ts';
import { zonesAtStart } from './startOffsets.ts';
import { W, say, t } from './EventsWords.ts';
import {
  FILLED,
  type NewState,
  type NewTyped,
  type Refusals,
  checkOf,
  draftOf,
  firstRefused,
  typedFor,
  typedSomething,
} from './NewEventModel.ts';
import { hostErrorWords } from './hostErrors.ts';
import { openEvent } from './openEvent.ts';
import type { FromEnquiry } from '../enquiries/EnquiryToEventModel.ts';
import { useFromEnquiry } from '../enquiries/FromEnquiryParts.tsx';
import { useAssistant } from '../enquiries/AssistantDraft.tsx';
import {
  type AssistField,
  type AssistState,
  movedFields,
  openedAt,
  valuesOf,
} from '../enquiries/AssistantDraftModel.ts';

type Opener = RefObject<ScreenReaderTarget | null>;
type Status = 'editing' | 'creating' | 'failed' | 'created';
type ListOpen = 'type' | 'zone' | 'currency';

/** The draft the demo opens once Create goes through; the product opens the event it just made. */
export const CREATED_ID = 'evt-draft-4';
const CREATING_MS = 1200;
const OPENING_MS = 1600;

function statusOf(state: NewState | null): Status {
  if (state === 'newCreating') return 'creating';
  if (state === 'newNotCreated' || state === 'newOffline') return 'failed';
  if (state === 'newCreated') return 'created';
  return 'editing';
}

/** New event (sc-48607): the event's own part edits on one screen in today's order, Create event pinned under them. */
export function NewEventScreen({
  open,
  start,
  locale,
  opener,
  onClose,
  from,
  assist = null,
  onNotOpen,
}: {
  open: boolean;
  start: NewState | null;
  locale: string;
  opener: Opener;
  onClose: () => void;
  from?: FromEnquiry | undefined;
  /** sc-31233's state of Draft with the assistant, from an enquiry only. */
  assist?: AssistState | null;
  onNotOpen?: (() => void) | undefined;
}) {
  const { t: translate } = useTranslation();
  const insets = useSafeAreaInsets();
  const gap = useEditGap();
  const [drafted] = useState(() =>
    assist == null || from == null ? null : openedAt(assist, from.typed, from.client),
  );
  const [opened] = useState<NewTyped>(() => drafted?.typed ?? from?.typed ?? typedFor(start));
  const [typed, setTyped] = useState<NewTyped>(opened);
  const [tried, setTried] = useState(start === 'newRefused');
  const [status, setStatus] = useState<Status>(() => statusOf(start));
  const [server, setServer] = useState<Refusals>(
    start === 'newServer' ? { timeZone: W.zoneRefused } : {},
  );
  const [endChosen, setEndChosen] = useState(start === 'newRefused');
  const [moved, setMoved] = useState<string | null>(() =>
    start === 'newMoved'
      ? endMovedLine(draftOf(FILLED), draftOf(typedFor('newMoved')), locale, t)
      : null,
  );
  const [picking, setPicking] = useState<Picking | null>(null);
  const [list, setList] = useState<ListOpen | null>(
    start === 'newZone' ||
      start === 'newZoneVenue' ||
      start === 'newLagosZone' ||
      start === 'newNewYorkZone' ||
      start === 'newNoStartZone'
      ? 'zone'
      : start === 'newLagosCurrency'
        ? 'currency'
        : null,
  );
  const [leaving, setLeaving] = useState(start === 'newLeave');
  const [said, setSaid] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(() =>
    start === 'newRefused' ? checkOf(opened).summary : null,
  );
  const [target, setTarget] = useState<Target | null>(() =>
    start === 'newRefused' ? targetOf(opened, {}) : null,
  );
  const nameRef = useRef<TextInputInstance>(null);
  const venueNameRef = useRef<TextInputInstance>(null);
  const addressRef = useRef<TextInputInstance>(null);
  const noteRef = useRef<TextInputInstance>(null);
  const describeRef = useRef<TextInputInstance>(null);
  const typeRef = useRef<ViewInstance>(null);
  const startRef = useRef<ViewInstance>(null);
  const endRef = useRef<ViewInstance>(null);
  const zoneRef = useRef<ViewInstance>(null);
  const currencyRef = useRef<ViewInstance>(null);
  const hostRefs = useRef(new Map<number, TextInputInstance>());
  const scrollRef = useRef<ScrollViewInstance>(null);
  const busy = status === 'creating' || status === 'created';
  const check = checkOf(typed);
  const shown: Refusals = { ...(tried ? check.refusals : {}), ...server };
  const hostErrors = tried ? check.hosts : hostErrorWords(names(typed.hosts), false);
  const skipped = skippedLine(typed.start.date, typed.start.time, typed.timeZone, locale, t);
  const enquiry = useFromEnquiry(from, {
    busy,
    currency: typed.currency,
    scroll: scrollRef,
  });

  useReadOut(said);

  const readLater = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(readLater.current), []);
  const bringProposed = (view: ViewInstance | null, input: TextInputInstance | null = null) => {
    if (view == null) return;
    clearTimeout(readLater.current);
    if (input != null && Keyboard.isVisible()) return focusRefused({ current: input });
    if (Platform.OS === 'android')
      return fieldChecked(true, view, () => moveScreenReaderFocus(view));
    fieldChecked(true, view);
    readLater.current = setTimeout(() => moveScreenReaderFocus(view), SETTLED_MS);
  };
  const bringTyped = (input: TextInputInstance | null | undefined) =>
    bringProposed(input ?? null, input ?? null);
  const focusField = (field: AssistField) => {
    if (field === 'name') return bringTyped(nameRef.current);
    if (field === 'venueName') return bringTyped(venueNameRef.current);
    if (field === 'host') {
      const first = typed.hosts[0];
      return bringTyped(first == null ? null : hostRefs.current.get(first.key));
    }
    const picker = { type: typeRef, start: startRef, end: endRef, timeZone: zoneRef }[field];
    bringProposed(picker.current);
  };
  const assistant = useAssistant({
    state: assist,
    client: from?.client ?? '',
    opened: drafted,
    typed,
    locale,
    put: (next) => change(next),
    focusField,
    proceed: () => {
      setSummary(null);
      setStatus('creating');
    },
    off: busy,
  });

  const change = (next: Partial<NewTyped>) => {
    setTyped((was) => ({ ...was, ...next }));
    setSummary(null);
    if (status === 'failed') setStatus('editing');
  };

  useEffect(() => {
    if (target == null) return;
    if ('host' in target) {
      const input = hostRefs.current.get(target.host);
      if (input != null) focusChecked({ current: input });
      return;
    }
    if ('cover' in target) {
      focusChecked(describeRef);
      return;
    }
    const typedIn: Partial<Record<EventFormField, RefObject<TextInputInstance | null>>> = {
      name: nameRef,
      venueName: venueNameRef,
      venueAddress: addressRef,
      arrivalNote: noteRef,
    };
    const picker: Partial<Record<EventFormField, RefObject<ViewInstance | null>>> = {
      type: typeRef,
      startsAt: startRef,
      endsAt: endRef,
      timeZone: zoneRef,
      currency: currencyRef,
    };
    const input = typedIn[target.field];
    if (input != null) focusChecked(input);
    else moveScreenReaderFocus(picker[target.field]?.current ?? null);
  }, [target]);

  useEffect(() => {
    if (status === 'creating' && start !== 'newCreating') {
      const later = setTimeout(() => {
        if (enquiry.leaves) {
          onClose();
          onNotOpen?.();
        } else setStatus(enquiry.refuses ? 'failed' : 'created');
      }, CREATING_MS);

      return () => clearTimeout(later);
    }
    if (status === 'created') {
      const later = setTimeout(() => {
        onClose();
        openEvent(
          CREATED_ID,
          enquiry.opens ?? (start === 'newPhotoRefused' ? { state: 'createdNoPhoto' } : undefined),
        );
      }, OPENING_MS);

      return () => clearTimeout(later);
    }
    return undefined;
  }, [status, start, onClose, onNotOpen, enquiry.refuses, enquiry.leaves, enquiry.opens]);

  const create = () => {
    if (busy) return;
    setTried(true);
    const now = checkOf(typed);
    const count = now.count + Object.keys(server).filter((key) => !(key in now.refusals)).length;
    if (count > 0) {
      setSummary(say.problems(count));
      setTarget(targetOf(typed, server));
      return;
    }
    if (assistant?.holds() === true) return;
    setSummary(null);
    setStatus('creating');
  };

  const city = zoneCityOf(typed.timeZone);
  const titleOver = (mode: 'date' | 'time', none: string) => {
    if (mode === 'date') return dateTitle(translate, { city, zone: typed.timeZone, locale, none });

    return city == null ? none : say.timesIn(city);
  };
  const pickStart = (mode: 'date' | 'time') => {
    if (mode === 'date') rememberOpener(startRef);
    pick(
      {
        title: titleOver(mode, W.starts),
        mode,
        field: typed.start,
        opensOn: { date: '2027-03-13', time: '18:00' },
        take: (next) => {
          const before = draftOf(typed);
          const after = startMoved(
            before,
            { startDate: next.date, startTime: next.time },
            endChosen,
            typed.timeZone,
          );
          const moving = { start: next, end: { date: after.endDate, time: after.endTime } };
          assistant?.touch('start');
          movedFields(valuesOf(typed), valuesOf({ ...typed, ...moving })).forEach((field) =>
            assistant?.touch(field),
          );
          change(moving);
          setMoved(endMovedLine(before, after, locale, t));
        },
      },
      setPicking,
    );
  };
  const pickEnd = (mode: 'date' | 'time') => {
    if (mode === 'date') rememberOpener(endRef);
    pick(
      {
        title: titleOver(mode, W.ends),
        mode,
        field: typed.end,
        opensOn: typed.start.date === '' ? { date: '2027-03-13', time: '23:00' } : typed.start,
        take: (next) => {
          assistant?.touch('end');
          change({ end: next });
          setEndChosen(true);
          setMoved(null);
        },
      },
      setPicking,
    );
  };
  const pickedFirst = useRef(false);
  useEffect(() => {
    if (start !== 'newAden' || pickedFirst.current) return;
    pickedFirst.current = true;
    pickStart('time');
  });

  const cancel = () => {
    if (busy) return;
    if (typedSomething(typed)) setLeaving(true);
    else onClose();
  };
  const leave: AskProps | null = leaving
    ? {
        title: W.leaveTitle,
        line: W.leaveBody,
        keep: { label: W.keepEditing, testID: 'events.new.leave.keep' },
        confirm: { label: W.leave, testID: 'events.new.leave.go', removes: true },
        onKeep: () => setLeaving(false),
        onConfirm: () => {
          setLeaving(false);
          onClose();
        },
        width: ASK_WIDTH,
      }
    : null;

  const closeList = () => setList(null);
  const over =
    picking != null
      ? {
          layer: <PickerLayer picking={picking} locale={locale} onClose={() => setPicking(null)} />,
          onClose: () => setPicking(null),
        }
      : list != null
        ? {
            layer: (
              <SheetLayer onClose={closeList} label={W.cancel}>
                <SheetBody
                  title={list === 'type' ? W.type : list === 'zone' ? W.timeZone : W.currency}
                  close={W.cancel}
                  onClose={closeList}
                >
                  {list === 'type' ? (
                    <TypeChoices
                      type={typed.type === '' ? null : typed.type}
                      onPick={(type) => {
                        assistant?.touch('type');
                        change({ type });
                        closeList();
                      }}
                      testID="events.new.type"
                    />
                  ) : list === 'zone' ? (
                    <ZoneChoices
                      zones={ZONES}
                      value={typed.timeZone}
                      list={zonesAtStart(ZONE_LISTS.en, typed.start)}
                      onPick={(timeZone) => {
                        assistant?.touch('timeZone');
                        change({ timeZone });
                        setServer({});
                        closeList();
                      }}
                      testID="events.new.zone"
                    />
                  ) : (
                    <CurrencySearch
                      code={typed.currency}
                      rows={currencyRows('')}
                      onPick={(currency) => {
                        change({ currency });
                        closeList();
                      }}
                      testID="events.new.currency"
                    />
                  )}
                </SheetBody>
              </SheetLayer>
            ),
            onClose: closeList,
          }
        : (assistant?.over ?? enquiry.over);

  return (
    <FocusedScreen
      gap={gap}
      open={open}
      title={W.newEvent}
      verb={null}
      onCancel={cancel}
      cancelTestID="events.new.cancel"
      opener={opener}
      ask={leave ?? assistant?.ask ?? null}
      over={over}
      fills
      testID="events.new"
    >
      <BodyScroll scrollRef={from?.leadInView === true ? scrollRef : null}>
        {enquiry.notice}
        {assistant?.panel}
        <Part head={W.aboutHeading}>
          <EventField
            label={W.eventName}
            error={shown.name ?? null}
            help={say.nameCount(eventNameLength(typed.name))}
          >
            <BoxField
              ref={nameRef}
              value={typed.name}
              wrong={shown.name != null}
              editable={!busy}
              onChangeText={(name) => {
                assistant?.touch('name');
                change({ name });
              }}
              autoCorrect={false}
              accessibilityLabel={W.eventName}
              testID="events.new.name"
            />
          </EventField>
          {assistant?.strip('name')}
          <EventField label={W.type} error={shown.type ?? null}>
            <SelectBox
              ref={typeRef}
              label={W.type}
              value={typed.type === '' ? null : TYPE_WORDS[typed.type]}
              placeholder={W.typePlaceholder}
              wrong={shown.type != null}
              onPress={() => !busy && setList('type')}
              testID="events.new.type"
            />
          </EventField>
          {assistant?.strip('type')}
        </Part>

        <Part head={W.hostedBy}>
          <HostRows
            hosts={typed.hosts}
            onHosts={(hosts: Host[]) => {
              if (hosts[0]?.name !== typed.hosts[0]?.name) assistant?.touch('host');
              change({ hosts });
            }}
            errors={hostErrors}
            refs={hostRefs}
            off={busy}
            onSaid={setSaid}
            afterFirstName={assistant?.strip('host')}
            testID="events.new.hosts"
          />
        </Part>
        {enquiry.lead}

        <Part head={W.coverPhoto}>
          <CoverPart
            typed={typed}
            off={busy}
            error={tried ? check.cover : null}
            describeRef={describeRef}
            onCover={(cover) => change(cover)}
          />
        </Part>

        <Part head={W.whenHeading}>
          <DatePair
            label={W.starts}
            at={typed.start}
            locale={locale}
            wrong={shown.startsAt != null}
            firstRef={startRef}
            onPick={(mode) => !busy && pickStart(mode)}
            testID="events.new.start"
            proposal={assistant?.strip('start')}
          >
            {shown.startsAt != null && <AlertLine text={shown.startsAt} />}
            {skipped != null && (
              <Text size={13.5} weight="semibold" style={styles.hint}>
                {skipped}
              </Text>
            )}
          </DatePair>
          <DatePair
            label={W.ends}
            at={typed.end}
            locale={locale}
            wrong={shown.endsAt != null}
            firstRef={endRef}
            onPick={(mode) => !busy && pickEnd(mode)}
            testID="events.new.end"
            proposal={assistant?.strip('end')}
          >
            {shown.endsAt != null ? (
              <AlertLine text={shown.endsAt} />
            ) : moved != null ? (
              <Text size={13.5} weight="semibold" style={styles.hint}>
                {moved}
              </Text>
            ) : (
              <Text size={13.5} weight="medium" style={[styles.secondary, styles.hint]}>
                {W.endsHint}
              </Text>
            )}
          </DatePair>
        </Part>

        <Part head={W.venue}>
          <VenueFields
            name={typed.venueName}
            address={typed.venueAddress}
            onName={(venueName) => {
              assistant?.touch('venueName');
              change({ venueName });
            }}
            onAddress={(venueAddress) => change({ venueAddress })}
            zone={typed.timeZone}
            onZone={(timeZone) => {
              assistant?.touch('timeZone');
              change({ timeZone });
              setServer({});
              setSaid(say.zoneSet(zoneCityOf(timeZone) ?? timeZone));
            }}
            down={false}
            nameError={shown.venueName ?? null}
            addressError={shown.venueAddress ?? null}
            nameRef={venueNameRef}
            addressRef={addressRef}
            off={busy}
            listInSight
            afterName={assistant?.strip('venueName')}
            testID="events.new.venue"
          />
          <ArrivalNoteField
            note={typed.note}
            onNote={(note) => !busy && change({ note })}
            error={shown.arrivalNote ?? null}
            noteRef={noteRef}
            off={busy}
            testID="events.new.venue.note"
          />
        </Part>

        <Part head={W.zoneHeading}>
          <EventField
            label={W.timeZone}
            error={shown.timeZone ?? null}
            help={city == null ? undefined : say.timesIn(city)}
          >
            <SelectBox
              ref={zoneRef}
              label={W.timeZone}
              value={
                city == null
                  ? null
                  : heldZoneName(typed.timeZone, zonesAtStart(ZONE_LISTS.en, typed.start))
              }
              wrong={shown.timeZone != null}
              onPress={() => !busy && setList('zone')}
              testID="events.new.zone"
            />
          </EventField>
          {assistant?.strip('timeZone')}
          <EventField
            label={W.currency}
            error={shown.currency ?? null}
            help={enquiry.currencyHelp ?? say.defaultsHint(ORGANISATION)}
          >
            <SelectBox
              ref={currencyRef}
              label={W.currency}
              value={currencyShown(typed.currency)}
              placeholder={W.currencyBlank}
              wrong={shown.currency != null}
              onPress={() => !busy && setList('currency')}
              testID="events.new.currency"
            />
          </EventField>
        </Part>
        {assistant?.tail}
      </BodyScroll>
      <View style={[styles.foot, { paddingBottom: Math.max(12, insets.bottom > 0 ? 12 : 34) }]}>
        {status === 'failed' && (
          <EventNotice tone="broken" words={enquiry.notCreated ?? W.notCreated} interrupts />
        )}
        {summary != null && <AlertLine text={summary} />}
        {status === 'created' && <DoneLine text={W.newCreated} size={14.5} />}
        <Pill
          label={status === 'creating' ? W.creatingNow : W.create}
          busy={busy}
          onPress={create}
          testID="events.new.create"
        />
      </View>
    </FocusedScreen>
  );
}

type Target = { field: EventFormField } | { host: number } | { cover: true };

/** The first refusal in the form's order, a host by its row's key; a new object each time, so each press of Create moves focus. */
function targetOf(typed: NewTyped, server: Refusals): Target | null {
  const now = checkOf(typed);
  const first = firstRefused({ ...now.refusals, ...server }, now.hosts, now.cover);
  if (first == null) return null;
  if (!('host' in first)) return { ...first };
  const row = typed.hosts[first.host];

  return row == null ? null : { host: row.key };
}

function names(hosts: readonly Host[]): string[] {
  return hosts.map((host) => host.name);
}

/** The product's scroller, which brings Address's suggestions into view above the keys (sc-123666). FocusedBodyScroll takes no ref, so a form opened on its enquiry lead keeps a plain one to scroll to it. */
function BodyScroll({
  scrollRef,
  children,
}: {
  scrollRef: RefObject<ScrollViewInstance | null> | null;
  children: ReactNode;
}) {
  const props = {
    style: styles.fill,
    contentContainerStyle: styles.body,
    keyboardShouldPersistTaps: 'handled',
    showsVerticalScrollIndicator: false,
  } as const;

  return scrollRef == null ? (
    <FocusedBodyScroll {...props}>{children}</FocusedBodyScroll>
  ) : (
    <ScrollView ref={scrollRef} {...props}>
      {children}
    </ScrollView>
  );
}

function Part({ head, children }: { head: string; children: ReactNode }) {
  return (
    <View style={styles.part}>
      <Legend text={head} />
      {children}
    </View>
  );
}

const NO_PHOTO = { photo: false, position: 'middle', described: '', guests: false } as const;
const CHOSEN = { photo: true, position: 'middle', described: '', guests: false } as const;

type Cover = Pick<NewTyped, 'photo' | 'position' | 'described' | 'guests'>;

/** Cover: Soirely's cover in the type's colours until a photo is chosen, then the cover edit's own Position and Description; all of it goes up once the draft exists. */
function CoverPart({
  typed,
  off,
  error,
  describeRef,
  onCover,
}: {
  typed: NewTyped;
  off: boolean;
  error: string | null;
  describeRef: RefObject<TextInputInstance | null>;
  onCover: (cover: Partial<Cover>) => void;
}) {
  const whole = typed.whole === true;

  return (
    <>
      {whole && typed.photo ? (
        <WholeCoverPreview
          card={{ whole, earlier: false }}
          position={typed.position}
          meshKey="new-event"
          id="new-event-cover"
        />
      ) : (
        <CoverPreview
          photo={typed.photo}
          meshKey={typed.type === '' ? 'new-event' : typed.type}
          id="new-event-cover"
        />
      )}
      {typed.photo ? (
        <CoverPhotoFields
          position={typed.position}
          onPosition={(position) => onCover({ position })}
          described={typed.described}
          onDescribed={(described) => !off && onCover({ described })}
          count={visibleLength(typed.described)}
          most={COVER_DESCRIPTION_MAXIMUM}
          describeError={error}
          describeRef={describeRef}
          whole={whole}
          guestsCanOpen={typed.guests === true}
          onGuestsCanOpen={(guests) => onCover({ guests })}
          onChange={() => onCover(CHOSEN)}
          onRemove={() => onCover(NO_PHOTO)}
          off={off}
        />
      ) : (
        <CoverUpload
          off={off}
          kind="secondary"
          onUpload={() => onCover(CHOSEN)}
          testID="events.new.cover.upload"
        />
      )}
    </>
  );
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
  foot: {
    gap: 8,
    paddingTop: 12,
    paddingHorizontal: tokens.spaceXxl,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  secondary: { color: tokens.colorInkSecondary },
  hint: { lineHeight: 13.5 * 1.4 },
  lines: { lineHeight: 15 * 1.45 },
});
