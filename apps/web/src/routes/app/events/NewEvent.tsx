import { ApiError, type Enquiry, type Membership } from '@soirely/api-client';
import {
  COVER_DESCRIPTION_MAXIMUM,
  COVER_MIDDLE,
  type CoverSize,
  coverOpensWhole,
  CURRENCY_CODES,
  EVENT_NAME_MAXIMUM,
  type EventDraft,
  type HostErrors,
  type DraftField,
  type DraftValues,
  type HostRow,
  type VenueDraft,
  arrivalNoteSent,
  arrivalNoteTooLong,
  coverTypeOf,
  enquiryEventRefusalOf,
  eventFormErrors,
  eventNameLength,
  eventNameOf,
  aboveCover,
  firstRefusedOf,
  hostErrorsOf,
  hostRefusalsOf,
  hostsSent,
  isEventType,
  localDateTime,
  newEventHosts,
  skippedLine,
  venueDraftOf,
  venueSent,
  visibleLength,
} from '@soirely/domain';
import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';

import { api } from '../../../api.ts';
import { type CoverSent, useCoverSending } from '../../../coverPick.ts';
import { useRecoveryFollowed } from '../../../components/recoveryFollowed.ts';
import { useReadOnlyRefusal } from '../../../components/useReadOnlyRefusal.tsx';
import {
  CoverPreview,
  CoverUpload,
  FormBlock,
  Select,
} from '../../../components/EventFormParts.tsx';
import { Broken, DateTime, EditText } from '../../../components/EventPageParts.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { ZoneField } from '../../../components/ZonePicker.tsx';
import { CoverPhotoFields } from '../../../components/CoverEdit.tsx';
import { Ask, RedAction, TitleRow } from '../../../components/SettingsParts.tsx';
import { currentLocale, dateLocale } from '../../../i18n/index.ts';
import { LayersContext, useDeskLayers } from '../../../layers.ts';
import { meshFor } from '../../../mesh.ts';
import { focusWhereSent, offField } from '../../../offField.ts';
import { can, useSession } from '../../../session.ts';
import { currencyChoices } from '../../../zoneAndCurrencyChoices.ts';
import { Forbidden } from '../Forbidden.tsx';
import { enquiryPath } from '../enquiries/enquiryWords.ts';
import { discardCoverUpload, refusalOf } from './coverPhoto.ts';
import { HostFields, VenueFields } from './EventFormFields.tsx';
import { FilledNotice, LeadBlock, filledFrom } from './FromEnquiry.tsx';
import { Proposable } from './Proposable.tsx';
import { useEnquiryDraft } from './useEnquiryDraft.tsx';
import { EventCrumb } from './EventOverview.tsx';
import { type Errors, FIELDS, type Field, hostInputId, inputFor } from './eventFieldOrder.ts';
import { typeChoices } from './eventTypes.ts';
import {
  type NewEventTyped,
  forgetNewEvent,
  keepNewEvent,
  newEventOf,
  readNewEvent,
} from './newEventKept.ts';
import { useLeaveGuard } from './useLeaveGuard.tsx';
import { useStartCarriesEnd } from './useStartCarriesEnd.ts';

export function NewEvent() {
  const session = useSession();
  const organisation = session.organisation;

  if (organisation == null) return null;
  if (!can(session, 'events.create')) return <Forbidden />;

  return <NewEventPage key={organisation.id} organisation={organisation} />;
}

function NewEventPage({ organisation }: { organisation: Membership }) {
  const { t } = useTranslation();
  const { layers, covered, setHost } = useDeskLayers();
  const enquiryId = useSearchParams()[0].get('enquiry');

  return (
    <LayersContext value={layers}>
      <div className="desk ev">
        <div className="event-form-page" inert={covered}>
          <EventCrumb name={null} />
          <TitleRow title={t('eventForm.title')} compact />
          {enquiryId == null ? (
            <EventForm organisation={organisation} from={null} />
          ) : (
            <FilledForm key={enquiryId} organisation={organisation} enquiryId={enquiryId} />
          )}
        </div>
        <div ref={setHost} className="desk-layers" />
      </div>
    </LayersContext>
  );
}

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; enquiry: Enquiry };

/** New event opened from an enquiry's Create event (sc-31232): filled from the enquiry once it has loaded. */
function FilledForm({ organisation, enquiryId }: { organisation: Membership; enquiryId: string }) {
  const { t } = useTranslation();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    api.enquiry(organisation.id, enquiryId).then(
      (enquiry) => current && setLoad({ kind: 'loaded', enquiry }),
      () => current && setLoad({ kind: 'failed' }),
    );

    return () => {
      current = false;
    };
  }, [organisation.id, enquiryId, attempt]);

  if (load.kind === 'loading') return null;
  if (load.kind === 'loaded') return <EventForm organisation={organisation} from={load.enquiry} />;

  return (
    <Broken
      action={
        <button
          type="button"
          className="button button-primary"
          onClick={() => {
            setLoad({ kind: 'loading' });
            setAttempt((n) => n + 1);
          }}
        >
          {t('enquiries.tryAgain')}
        </button>
      }
    >
      {t('enquiries.page.loadFailed')}
    </Broken>
  );
}

/** A photo chosen for the cover; one this browser cannot show is `sent` at once, so the server's copy stands in. */
type Chosen = { file: File; url: string; size: CoverSize; sent: string | null };

/** The server's viewable copy of a photo sent for one. */
type Copy = Chosen & { sent: string };

type Status = 'editing' | 'creating' | 'failed' | 'created';

/** How long "Created. Opening the event." is up at least before the event opens, as the web demo holds it (sc-60915). */
const OPENING_MS = 1600;

/** New event (sc-48607): the event's own parts in today's order, in headed blocks, and Create event's answer right above it. */
function EventForm({ organisation, from }: { organisation: Membership; from: Enquiry | null }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { userId } = useSession();
  const keptAs = newEventOf(userId, organisation.id, from?.id ?? null);
  const locale = currentLocale();
  const organisationCurrency = CURRENCY_CODES.includes(organisation.currency)
    ? organisation.currency
    : '';
  const [filled] = useState(() =>
    from == null ? null : filledFrom(from, organisationCurrency, t),
  );
  const [untouched] = useState<NewEventTyped>(() => ({
    draft: {
      name: filled?.name ?? '',
      type: filled?.type ?? '',
      startDate: filled?.date ?? '',
      startTime: '',
      endDate: filled?.date ?? '',
      endTime: '',
    },
    endChosen: false,
    venue: { ...venueDraftOf(null), name: filled?.venueName ?? '' },
    timeZone: organisation.timezone,
    currency: filled?.currency ?? organisationCurrency,
    hosts: [{ key: 0, name: filled?.host ?? '' }],
    lead: filled?.lead == null ? null : { person: filled.lead, chosen: true },
  }));
  const [kept] = useState(() => readNewEvent(keptAs));
  const first = kept?.typed ?? untouched;
  const [draft, setDraft] = useState<EventDraft>(first.draft);
  const [endChosen, setEndChosen] = useState(first.endChosen);
  const [venue, setVenue] = useState<VenueDraft>(first.venue);
  const [timeZone, setTimeZone] = useState(first.timeZone);
  const [currency, setCurrency] = useState(first.currency);
  const [hosts, setHosts] = useState<HostRow[]>(first.hosts);
  const [lead, setLead] = useState(first.lead);
  const [forbidden, setForbidden] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [hostErrors, setHostErrors] = useState<HostErrors>({});
  const [hostsChecked, setHostsChecked] = useState(false);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [guestsCanOpen, setGuestsCanOpen] = useState(kept?.photo?.guestsCanOpen ?? false);
  const [coverRefusal, setCoverRefusal] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [position, setPosition] = useState(kept?.photo?.position ?? COVER_MIDDLE);
  const [description, setDescription] = useState(kept?.photo?.description ?? '');
  const [tooLong, setTooLong] = useState(false);
  const [unsent, setUnsent] = useState(0);
  const [moved, setMoved] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>('editing');
  const readOnly = useReadOnlyRefusal('createEvent', () =>
    window.requestAnimationFrame(() => createButton.current?.focus()),
  );
  const focusNext = useRef<(() => void) | null>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadButton = useRef<HTMLButtonElement>(null);
  const describe = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLImageElement>(null);
  const taken = useRef<string | null>(null);
  const settled = useRef({ position: COVER_MIDDLE, description: '', guestsCanOpen: false });
  const onItsWay = useRef<File | null>(null);
  const createdAt = useRef(0);
  const copying = useCoverSending<Copy>();
  const currencies = useMemo(() => currencyChoices('', currency, locale, t), [currency, locale, t]);
  const types = useMemo(() => typeChoices(draft.type, t), [draft.type, t]);
  const busy = status === 'creating' || status === 'created';
  const typed = comparable({ draft, venue, timeZone, currency, hosts });
  const dirty = typed !== comparable(untouched) || chosen != null || sending;
  const leave = useLeaveGuard({ dirty, busy, body: t('eventForm.leaveBody') });
  const formRef = useRef<HTMLFormElement>(null);
  const confirmed = useRef(false);
  const draftValues: DraftValues = {
    name: draft.name,
    type: draft.type,
    host: hosts[0]?.name ?? '',
    start: { date: draft.startDate, time: draft.startTime },
    end: { date: draft.endDate, time: draft.endTime },
    venueName: venue.name,
    timeZone,
  };
  const assistant = useEnquiryDraft({
    organisationId: organisation.id,
    enquiryId: from?.id ?? null,
    client: from?.clientName ?? '',
    values: draftValues,
    before: {
      name: untouched.draft.name,
      type: untouched.draft.type,
      host: untouched.hosts[0]?.name ?? '',
      start: { date: untouched.draft.startDate, time: untouched.draft.startTime },
      end: { date: untouched.draft.endDate, time: untouched.draft.endTime },
      venueName: untouched.venue.name,
      timeZone: untouched.timeZone,
    },
    labels: {
      name: t('eventForm.name'),
      type: t('eventForm.type'),
      host: t('eventHosts.heading'),
      start: t('eventForm.starts'),
      end: t('eventForm.ends'),
      venueName: t('eventForm.venueName'),
      timeZone: t('eventForm.timeZone'),
    },
    put: (next) => {
      setDraft((previous) => ({
        ...previous,
        name: next.name,
        type: isEventType(next.type) ? next.type : '',
        startDate: next.start.date,
        startTime: next.start.time,
        endDate: next.end.date,
        endTime: next.end.time,
      }));
      setHosts((rows) =>
        rows.map((row, index) => (index === 0 ? { ...row, name: next.host } : row)),
      );
      setVenue((previous) => ({ ...previous, name: next.venueName }));
      setTimeZone(next.timeZone);
    },
    focusField: (field) => document.getElementById(proposedControl(field, hosts))?.focus(),
    proceed: () => {
      confirmed.current = true;
      formRef.current?.requestSubmit();
    },
    off: busy,
  });

  useEffect(() => {
    focusNext.current?.();
    focusNext.current = null;
  }, [errors, hostErrors]);

  useEffect(() => {
    if (preview.current != null) preview.current.style.objectPosition = `50% ${position}%`;
  }, [chosen, sending, position]);

  useEffect(() => {
    const was = chosen;

    return () => {
      if (was == null) return;
      if (was.sent == null) URL.revokeObjectURL(was.url);
      else if (taken.current !== was.sent) discardCoverUpload(organisation.id, was.sent);
    };
  }, [chosen, organisation.id]);

  useRecoveryFollowed(() => {
    if (busy) return;
    const file = sending ? onItsWay.current : chosen?.file;
    const now: NewEventTyped = { draft, endChosen, venue, timeZone, currency, hosts, lead };
    if (file == null && JSON.stringify(now) === JSON.stringify(untouched)) return;
    keepNewEvent(keptAs, {
      typed: now,
      photo:
        file == null
          ? null
          : {
              file,
              size: sending || chosen?.sent != null ? null : (chosen?.size ?? null),
              position,
              description,
              guestsCanOpen,
            },
    });
    leave.release();
  });

  const { moveStart, moveEnd } = useStartCarriesEnd({
    draft,
    endChosen,
    timeZone,
    edit,
    say: setMoved,
  });

  function edit(field: Field, changes: Partial<EventDraft>): void {
    setDraft((previous) => ({ ...previous, ...changes }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
    touched();
  }

  function touched(): void {
    setUnsent(0);
    setStatus((was) => (was === 'failed' ? 'editing' : was));
  }

  /** Focus goes to the first refused in the form's order: the name and type, then the hosts top to bottom, then the rest (sc-22143). */
  function refuse(
    found: Errors,
    focus = (id: string) => document.getElementById(id)?.focus(),
    hostFound: HostErrors = {},
  ): void {
    const first = firstRefusedOf(found, hostFound, hosts);
    const id =
      first == null
        ? null
        : 'field' in first
          ? inputFor(first.field, draft)
          : hostInputId({ key: first.host });

    focusNext.current = id == null ? null : () => focus(id);
    setErrors(found);
    setHostErrors(hostFound);
  }

  function editHosts(rows: HostRow[]): void {
    if (rows[0]?.name !== hosts[0]?.name) assistant?.touch('host');
    setHosts(rows);
    touched();
    if (hostsChecked) setHostErrors(hostErrorsOf(newEventHosts(rows), t));
  }

  function leaveHost(row: HostRow): void {
    if (!hostsChecked) return;

    setHostErrors((previous) => ({
      ...previous,
      [row.key]: hostErrorsOf(newEventHosts(hosts), t)[row.key],
    }));
  }

  /** A refused pick is not a pick, so a HEIC on its way keeps going; of those that go, only the last one picked may take the frame (sc-60915). */
  async function pick(file: File | undefined): Promise<void> {
    if (fileInput.current != null) fileInput.current.value = '';
    if (file == null) return;

    const checked = await copying.check(file);
    if (checked == null) return;

    if (checked.refusal != null) {
      setCoverRefusal(t(`eventCover.refused_${checked.refusal}`));
      return;
    }

    if (!sending) settled.current = { position, description, guestsCanOpen };
    setCoverRefusal(null);
    setPosition(COVER_MIDDLE);
    setDescription('');
    setGuestsCanOpen(false);
    setTooLong(false);
    touched();

    if (checked.size != null) {
      copying.stop();
      setSending(false);
      setChosen({ file, url: URL.createObjectURL(file), size: checked.size, sent: null });
      return;
    }

    await sendPicked(file);
  }

  async function sendPicked(file: File): Promise<void> {
    onItsWay.current = file;
    const copy = copying.send(
      sendForCopy(file).then((sent): Copy => ({ file, ...sent })),
      (stale) => discardCoverUpload(organisation.id, stale.sent),
    );
    setSending(true);

    const landed = await copy;
    if (landed == null) return;

    setSending(false);
    if ('refused' in landed) {
      setPosition(settled.current.position);
      setDescription(settled.current.description);
      setGuestsCanOpen(settled.current.guestsCanOpen);
      return setCoverRefusal(refusalOf(landed.refused, t));
    }
    setCoverRefusal(null);
    setChosen(landed.landed);
  }

  useEffect(() => {
    if (kept != null) forgetNewEvent();
    const photo = kept?.photo;
    if (photo == null) return;

    // After the mount has settled: StrictMode's second pass would revoke the photo, or drop the one on its way.
    const timer = window.setTimeout(() => {
      if (photo.size == null) void sendPicked(photo.file);
      else
        setChosen({
          file: photo.file,
          url: URL.createObjectURL(photo.file),
          size: photo.size,
          sent: null,
        });
    }, 0);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- given back once, as the form opens
  }, []);

  function stopSending(): void {
    copying.stop();
    setSending(false);
    setChosen(null);
    setCoverRefusal(null);
    touched();
    requestAnimationFrame(() => uploadButton.current?.focus());
  }

  /** The server reads every new photo whole, so a damaged one is refused before it is placed. */
  async function sendForCopy(file: File): Promise<Omit<Copy, 'file'>> {
    let key: string | null = null;

    try {
      const signed = await api.signEventCoverUpload(organisation.id, {
        contentType: coverTypeOf(file) ?? file.type,
        size: file.size,
        filename: file.name,
      });
      await api.uploadTo(signed, file);
      key = signed.key;
      const copy = await api.previewEventCoverUpload(organisation.id, signed.key);

      return {
        url: copy.url,
        size: { width: copy.width, height: copy.height },
        sent: signed.key,
      };
    } catch (error) {
      if (key != null) discardCoverUpload(organisation.id, key);
      throw error;
    }
  }

  /** The draft exists either way, so a refused photo is said on its page rather than here. */
  async function sendCover(eventId: string, photo: Chosen): Promise<string | null> {
    let key = photo.sent;
    taken.current = key;

    try {
      key ??= (await sendForCopy(photo.file)).sent;
    } catch (error) {
      return refusalOf(error, t);
    }

    try {
      await api.setEventCover(eventId, {
        uploadKey: key,
        position,
        description: description.trim() === '' ? null : description.trim(),
        guestsCanOpen: guestsCanOpen && coverOpensWhole(photo.size),
      });

      return null;
    } catch (error) {
      discardCoverUpload(organisation.id, key);

      return refusalOf(error, t);
    }
  }

  async function create(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    setMoved(null);

    const found: Errors = eventFormErrors({ draft, venue, timeZone, currency }, t);
    const sentHosts = newEventHosts(hosts);
    const hostFound = hostErrorsOf(sentHosts, t);
    const describeWrong = chosen != null && visibleLength(description) > COVER_DESCRIPTION_MAXIMUM;
    const unsentFields =
      Object.keys(found).length + Object.keys(hostFound).length + (describeWrong ? 1 : 0);
    const { type } = draft;

    setHostsChecked(true);
    setTooLong(describeWrong);

    if (unsentFields > 0 || type === '') {
      setUnsent(unsentFields);
      setStatus('editing');
      refuse(found, undefined, hostFound);
      if (describeWrong && !aboveCover(firstRefusedOf(found, hostFound, hosts)))
        focusNext.current = () => describe.current?.focus();
      return;
    }

    setUnsent(0);
    const sure = confirmed.current;
    confirmed.current = false;
    if (!sure && assistant?.holds() === true) return;
    setStatus('creating');
    const copy = copying.onItsWay();
    const land = focusWhereSent();
    const sentVenue = venueSent(venue);
    const sentNote = arrivalNoteSent(venue.note);

    try {
      const sent = {
        name: eventNameOf(draft.name),
        type,
        startsAt: localDateTime(draft.startDate, draft.startTime) ?? '',
        endsAt: localDateTime(draft.endDate, draft.endTime) ?? '',
        timeZone,
        currency,
        ...(sentVenue == null ? {} : { venue: sentVenue }),
        ...(sentNote == null ? {} : { arrivalNote: sentNote }),
        hosts: hostsSent(sentHosts.map((row) => row.name)),
      };
      const created =
        from == null
          ? await api.createEvent(organisation.id, sent)
          : (
              await api.createEventFromEnquiry(
                organisation.id,
                from.id,
                sent,
                lead?.chosen === true ? lead.person.membershipId : null,
                assistant?.callId() ?? null,
              )
            ).event;

      const coverRefused =
        copy == null ? await coverOf(created.id, chosen) : await waited(created.id, copy);

      await new Promise((done) =>
        window.setTimeout(done, createdAt.current + OPENING_MS - Date.now()),
      );
      leave.release();
      void navigate(
        `/app/events/${encodeURIComponent(created.id)}`,
        coverRefused == null ? undefined : { state: { coverRefused } },
      );
    } catch (error) {
      if (readOnly.refuse(error)) {
        setStatus('editing');
        return;
      }

      const enquiryRefused =
        from != null && error instanceof ApiError ? enquiryEventRefusalOf(error) : null;

      if (from != null && enquiryRefused === 'notOpen') {
        leave.release();
        void navigate(enquiryPath(from.id), { replace: true, state: { refused: 'notOpen' } });
        return;
      }

      setForbidden(enquiryRefused === 'forbidden');

      const refused = error instanceof ApiError && error.status === 422 ? error.fieldErrors() : {};
      const fromServer: Errors = {};
      for (const field of FIELDS) if (refused[field] != null) fromServer[field] = refused[field];

      const hostsFromServer = hostRefusalsOf(refused, sentHosts);

      if (Object.keys(fromServer).length + Object.keys(hostsFromServer).length > 0) {
        setStatus('editing');
        refuse(fromServer, land, hostsFromServer);
        return;
      }

      setStatus('failed');
    }
  }

  function sayCreated(): void {
    createdAt.current = Date.now();
    setStatus('created');
  }

  async function coverOf(eventId: string, photo: Chosen | null): Promise<string | null> {
    sayCreated();

    return photo == null ? null : sendCover(eventId, photo);
  }

  /** Created is said only once the copy on its way has landed and is the cover, or has been refused (sc-60915). */
  async function waited(eventId: string, copy: Promise<CoverSent<Copy>>): Promise<string | null> {
    const landed = await copy;
    const refused =
      landed == null
        ? null
        : 'refused' in landed
          ? refusalOf(landed.refused, t)
          : await sendCover(eventId, landed.landed);
    sayCreated();

    return refused;
  }

  const nameLength = eventNameLength(draft.name);
  const startSkipped = skippedLine(draft.startDate, draft.startTime, timeZone, dateLocale(), t);
  const endSkipped = skippedLine(draft.endDate, draft.endTime, timeZone, dateLocale(), t);
  const error = (id: string, words: string | undefined): ReactNode =>
    words != null && (
      <p id={id} className="desk-error">
        <Glyph name="alert" size={15} weight={2.2} />
        {words}
      </p>
    );

  return (
    <form
      ref={formRef}
      className="ev-new-form"
      noValidate
      aria-busy={busy}
      onSubmit={(submit) => void create(submit)}
    >
      {from != null && <FilledNotice client={from.clientName ?? ''} />}
      {assistant?.panel}
      <FormBlock title={t('eventForm.aboutHeading')}>
        <Proposable assistant={assistant} field="name">
          <EditText
            id="event-name"
            label={t('eventForm.name')}
            value={draft.name}
            error={errors.name ?? null}
            help={t('eventForm.nameCount', { count: nameLength, most: EVENT_NAME_MAXIMUM })}
            input={{ autoComplete: 'off', ...offField(busy) }}
            onChange={(name) => {
              assistant?.touch('name');
              edit('name', { name });
            }}
          />
        </Proposable>
        <Proposable assistant={assistant} field="type">
          <Select
            id="event-type"
            label={t('eventForm.type')}
            value={draft.type}
            choices={types.map((one) => [one.value, one.label] as const)}
            error={errors.type}
            off={busy}
            onChange={(value) => {
              assistant?.touch('type');
              edit('type', { type: isEventType(value) ? value : '' });
            }}
          />
        </Proposable>
      </FormBlock>

      <FormBlock title={t('eventHosts.heading')}>
        <Proposable
          assistant={assistant}
          field="host"
          controls={() => [document.getElementById(proposedControl('host', hosts))]}
        >
          <HostFields
            rows={hosts}
            errors={hostErrors}
            keep={false}
            off={busy}
            inputId={hostInputId}
            onRows={editHosts}
            onEdited={(key) => setHostErrors((previous) => ({ ...previous, [key]: undefined }))}
            onLeave={leaveHost}
          />
        </Proposable>
      </FormBlock>

      {first.lead != null && (
        <LeadBlock
          organisationId={organisation.id}
          start={first.lead}
          off={busy}
          onLead={setLead}
        />
      )}

      <FormBlock title={t('eventForm.coverHeading')}>
        <div className="ev-new-frame">
          <CoverPreview
            photo={chosen == null || sending ? null : <img ref={preview} src={chosen.url} alt="" />}
            mesh={meshFor(draft.type === '' ? 'new-event' : draft.type)}
            className="ev-new-cover"
          />
          {sending && (
            <p className="ev-cover-uploading" role="status">
              {t('eventCover.uploading')}
            </p>
          )}
        </div>
        <input
          ref={fileInput}
          id="cover-file"
          type="file"
          className="desk-unseen"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(change) => void pick(change.target.files?.[0])}
        />
        {sending ? (
          <>
            {coverRefusal != null && <Broken>{coverRefusal}</Broken>}
            <button
              type="button"
              className="desk-text"
              disabled={busy}
              onClick={() => fileInput.current?.click()}
            >
              {t('eventCover.change')}
            </button>
            {!busy && (
              <RedAction
                label={t('eventCover.remove')}
                line={t('eventCover.removeLine')}
                onClick={stopSending}
              />
            )}
          </>
        ) : chosen != null ? (
          <>
            {coverRefusal != null && <Broken>{coverRefusal}</Broken>}
            <CoverPhotoFields
              size={chosen.size}
              guestsCanOpen={guestsCanOpen}
              onGuestsCanOpen={(next) => {
                setGuestsCanOpen(next);
                touched();
              }}
              position={position}
              onPosition={(next) => {
                setPosition(next);
                touched();
              }}
              description={description}
              onDescription={(next) => {
                setDescription(next);
                setTooLong(false);
                touched();
              }}
              tooLong={tooLong}
              describeRef={describe}
              off={busy}
              onChange={() => fileInput.current?.click()}
              onRemove={() => {
                setChosen(null);
                setDescription('');
                setGuestsCanOpen(false);
                setTooLong(false);
                touched();
                setCoverRefusal(null);
                requestAnimationFrame(() => uploadButton.current?.focus());
              }}
            />
          </>
        ) : (
          <CoverUpload
            words={{
              line: t('eventCover.coverLine'),
              upload: t('eventCover.upload'),
              accepted: t('eventCover.accepted'),
            }}
            refusal={coverRefusal}
            off={busy}
            buttonRef={uploadButton}
            onUpload={() => fileInput.current?.click()}
          />
        )}
      </FormBlock>

      <FormBlock title={t('eventForm.whenHeading')}>
        <Proposable assistant={assistant} field="start">
          <div className="ev-new-when">
            <DateTime
              id="event-start"
              legend={t('eventForm.starts')}
              wall={{ date: draft.startDate, time: draft.startTime }}
              wrong={errors.startsAt != null}
              told={told(
                errors.startsAt == null ? null : 'event-start-error',
                startSkipped,
                'start',
              )}
              off={busy}
              onChange={(wall) => {
                setMoved(null);
                assistant?.touch('start');
                moveStart({ startDate: wall.date, startTime: wall.time });
              }}
            />
            {error('event-start-error', errors.startsAt)}
            <Gap id="event-start-gap" line={startSkipped} />
          </div>
        </Proposable>
        <Proposable assistant={assistant} field="end">
          <div className="ev-new-when">
            <DateTime
              id="event-end"
              legend={t('eventForm.ends')}
              wall={{ date: draft.endDate, time: draft.endTime }}
              wrong={errors.endsAt != null}
              told={told(
                errors.endsAt == null ? 'event-end-help' : 'event-end-error',
                endSkipped,
                'end',
              )}
              off={busy}
              onChange={(wall) => {
                setMoved(null);
                assistant?.touch('end');
                if (wall.date !== draft.endDate) setEndChosen(wall.date !== '');
                moveEnd({ endDate: wall.date, endTime: wall.time });
              }}
            />
            {errors.endsAt != null ? (
              error('event-end-error', errors.endsAt)
            ) : moved != null ? (
              <p id="event-end-help" className="ev-said" role="status">
                {moved}
              </p>
            ) : (
              <p id="event-end-help" className="desk-help">
                {t('eventForm.endsHint')}
              </p>
            )}
            <Gap id="event-end-gap" line={endSkipped} />
          </div>
        </Proposable>
      </FormBlock>

      <FormBlock title={t('eventForm.venueHeading')}>
        <Proposable
          assistant={assistant}
          field="venueName"
          controls={() => [document.getElementById('event-venue-name')]}
        >
          <VenueFields
            venue={venue}
            errors={errors}
            zone={timeZone}
            off={busy}
            ids={{
              name: 'event-venue-name',
              address: 'event-venue-address',
              note: 'event-arrival-note',
            }}
            onVenue={(change) => {
              if ('name' in change) assistant?.touch('venueName');
              setVenue((previous) => ({ ...previous, ...change }));
              setErrors((previous) => ({
                ...previous,
                ...('name' in change ? { venueName: undefined } : {}),
                ...('address' in change ? { venueAddress: undefined } : {}),
                ...(change.note != null && !arrivalNoteTooLong(change.note)
                  ? { arrivalNote: undefined }
                  : {}),
              }));
              setUnsent(0);
              setStatus((was) => (was === 'failed' ? 'editing' : was));
            }}
            onUseZone={(zone) => {
              assistant?.touch('timeZone');
              setTimeZone(zone);
              setErrors((previous) => ({ ...previous, timeZone: undefined }));
            }}
          />
        </Proposable>
      </FormBlock>

      <FormBlock title={t('eventForm.zoneHeading')}>
        <div className="ev-new-pair">
          <Proposable
            assistant={assistant}
            field="timeZone"
            controls={() => [document.getElementById('event-time-zone')]}
          >
            <ZoneField
              id="event-time-zone"
              label={t('eventForm.timeZone')}
              held={organisation.timezone}
              value={timeZone}
              error={errors.timeZone}
              help={t('eventPage.timesIn', { timeZone })}
              off={busy}
              onChange={(value) => {
                assistant?.touch('timeZone');
                setTimeZone(value);
                setErrors((previous) => ({ ...previous, timeZone: undefined }));
                touched();
              }}
            />
          </Proposable>
          <Select
            id="event-currency"
            label={t('eventForm.currency')}
            value={currency}
            choices={currencies.map((one) => [one.value, one.label] as const)}
            error={errors.currency}
            help={
              filled?.currencyFrom === 'budget'
                ? t('enquiryEvent.fromBudget')
                : t('eventForm.defaultsHint', { name: organisation.name })
            }
            off={busy}
            onChange={(value) => {
              setCurrency(value);
              setErrors((previous) => ({ ...previous, currency: undefined }));
              touched();
            }}
          />
        </div>
      </FormBlock>

      {assistant?.tail}

      <div className="ev-new-foot">
        {status === 'failed' && (
          <Broken>{forbidden ? t('enquiryEvent.forbidden') : t('eventForm.notCreated')}</Broken>
        )}
        {unsent > 0 && (
          <p className="desk-error" role="alert">
            <Glyph name="alert" size={15} weight={2.2} />
            {t('eventForm.problems', { count: unsent })}
          </p>
        )}
        {status === 'created' && (
          <div className="notice notice-done" role="status">
            <span className="mark mark-done" aria-hidden="true">
              ✓
            </span>
            <p>{t('eventForm.created')}</p>
          </div>
        )}
        <button
          ref={createButton}
          type="submit"
          className="button button-primary"
          aria-disabled={busy}
        >
          {status === 'creating' ? t('eventForm.creating') : t('eventForm.create')}
        </button>
      </div>

      {leave.asking != null && (
        <Ask
          title={t('eventEdit.leaveTitle')}
          line={t('eventForm.leaveBody')}
          keep={t('eventEdit.keepEditing')}
          go={t('eventEdit.leave')}
          onKeep={leave.asking.keep}
          onGo={leave.asking.go}
        />
      )}
      {assistant?.ask}
      {readOnly.dialog}
    </form>
  );
}

/** What counts as typed: a host row's key, where the end came from and the lead do not. */
function comparable({
  draft,
  venue,
  timeZone,
  currency,
  hosts,
}: Omit<NewEventTyped, 'endChosen' | 'lead'>): string {
  return JSON.stringify({
    draft,
    venue,
    timeZone,
    currency,
    hosts: hosts.map((row) => row.name),
  });
}

const PROPOSED_CONTROLS: Record<Exclude<DraftField, 'host'>, string> = {
  name: 'event-name',
  type: 'event-type',
  start: 'event-start-date',
  end: 'event-end-date',
  venueName: 'event-venue-name',
  timeZone: 'event-time-zone',
};

/** The control a proposed field's Accept, Dismiss and Check them put focus on. */
function proposedControl(field: DraftField, hosts: readonly HostRow[]): string {
  const first = hosts[0];

  return field === 'host' ? (first == null ? '' : hostInputId(first)) : PROPOSED_CONTROLS[field];
}

/** What a start or end in the clocks' gap is saved as, in a region that is there before the line is, so it is read out (sc-10638). */
function Gap({ id, line }: { id: string; line: string | null }) {
  return (
    <div id={id} className="ev-new-gap" aria-live="polite">
      {line != null && <p className="ev-said">{line}</p>}
    </div>
  );
}

function told(
  first: string | null,
  skipped: string | null,
  which: 'start' | 'end',
): string | undefined {
  const ids = [first, skipped == null ? null : `event-${which}-gap`].filter((one) => one != null);

  return ids.length === 0 ? undefined : ids.join(' ');
}
