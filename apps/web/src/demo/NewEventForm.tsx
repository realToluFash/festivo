import {
  EVENT_NAME_MAXIMUM,
  EVENT_TYPES,
  type EventFormField,
  type EventType,
  endMovedLine,
  eventNameLength,
  skippedLine,
  startMoved,
} from '@soirely/domain';
import {
  type FormEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router';

import { Broken, DateTime, EditText as Text } from '../components/EventPageParts.tsx';
import { Glyph } from '../components/Glyph.tsx';
import { Ask, RedAction } from '../components/SettingsParts.tsx';
import {
  CoverPreview,
  CoverUpload,
  FormBlock as Block,
  Select,
} from '../components/EventFormParts.tsx';
import { CoverPhotoFields } from '../components/CoverEdit.tsx';
import { HostFields, VenueFields, ZoneSelect } from './EventEdits.tsx';
import { CURRENCY_CHOICES, EVENT_WORDS as W, TYPE_WORDS, type Wall } from './events.ts';
import { meshFor } from '../mesh.ts';
import {
  CHOSEN,
  FILLED,
  NEW_WORDS as N,
  NO_PHOTO,
  type NewEventState,
  type NewTyped,
  type Refusals,
  SENDING_STATES,
  checkOf,
  coverRefusalOf,
  draftOf,
  firstRefused,
  hostWords,
  refusalsOf,
  sentForCopy,
  typedFor,
  typedSomething,
} from './newEvent.ts';
import { useCoverPick } from './useCoverPick.tsx';
import { PictureShown, WholePictureFields } from './HostCard.tsx';
import { pictureOf } from './hostCard.ts';
import { type Filling, currencyHelp } from './enquiryToEvent.ts';
import { FilledNotice, LeadBlock } from './NewEventFromEnquiry.tsx';
import { useLeaveAsk } from './useLeaveAsk.ts';
import { Proposable } from './AssistantDraft.tsx';
import {
  type AssistField,
  type AssistState,
  movedFields,
  openedAt,
  valuesOf,
} from './assistantDraft.ts';
import { useAssistant } from './useAssistant.tsx';

const LOCALE = 'en-US';
const ORGANISATION = 'Ire Events';
/** The draft the demo opens once Create goes through; the product opens the event it just made. */
export const CREATED_ID = 'evt-draft-4';
const CREATING_MS = 1200;
const OPENING_MS = 1600;
/** How long a HEIC's copy takes on the demo's slow line (sc-60915). */
const SENDING_MS = 3000;

type Status = 'editing' | 'creating' | 'failed' | 'created';

function statusOf(state: NewEventState | null): Status {
  if (state === 'creating' || state === 'photoSendingCreating') return 'creating';
  if (state === 'notCreated' || state === 'offline') return 'failed';
  if (state === 'created') return 'created';
  return 'editing';
}

const WORDED = (key: string, values?: Record<string, string | number>): string => {
  if (values == null) return key;
  if (key === 'eventForm.endMoved')
    return W.endMoved(`${String(values.day)}, ${String(values.time)}`);
  if (key.startsWith('eventForm.clocksSkip'))
    return N.clocksSkip(
      String(values.time),
      String(values.day),
      String(values.zone),
      key === 'eventForm.clocksSkipNextDay'
        ? `${String(values.savedAs)} on ${String(values.savedDay)}`
        : String(values.savedAs),
    );
  return key;
};

/** sc-222725: New event while the organisation is read-only. The page holds the refusal and the links out of it. */
export interface FormGate {
  organisation: string;
  typed: NewTyped;
  refuses: boolean;
  onRefused: () => void;
  handle: RefObject<FormHandle | null>;
}

export interface FormHandle {
  /** What is typed, with the leave question set aside for the way out being taken. */
  leave: () => NewTyped;
  focusCreate: () => void;
}

/** New event's form at a desk (sc-48607): the event's own parts in today's order, in blocks, Create event at the foot. */
export function NewEventForm({
  state,
  from = null,
  assist = null,
  gate = null,
}: {
  state: NewEventState | null;
  from?: Filling | null;
  /** sc-31233's state of Draft with the assistant, from an enquiry only. */
  assist?: AssistState | null;
  gate?: FormGate | null;
}) {
  const navigate = useNavigate();
  const [opened] = useState(() =>
    assist == null || from == null ? null : openedAt(assist, from.typed, from.client),
  );
  const first = opened?.typed ?? from?.typed ?? gate?.typed ?? typedFor(state);
  const opens = from?.opens ?? `/demo/events/${CREATED_ID}`;
  const [typed, setTyped] = useState<NewTyped>(first);
  const [tried, setTried] = useState(state === 'refused');
  const [status, setStatus] = useState<Status>(() => statusOf(state));
  const whole = state === 'whole' || state === 'wholeSmall';
  const cover = useCoverPick(chosen, state === 'photoSendFailed' ? W.uploadFailed : null);
  const [sending, setSending] = useState(() => state != null && SENDING_STATES.includes(state));
  const [lost, setLost] = useState<string | null>(null);
  const sends = useRef(0);
  const copied = useRef(pictureOf(null, null));
  const timers = useRef<number[]>([]);
  const slowFirst = useRef(state === 'photoSending' || state === 'photoSendLost');
  const pressed = useRef(state === 'photoSendingCreating');
  const [server, setServer] = useState<Refusals>(
    state === 'server' ? { timeZone: N.zoneRefused } : {},
  );
  const [endChosen, setEndChosen] = useState(state === 'refused');
  const [moved, setMoved] = useState<string | null>(() =>
    state === 'moved'
      ? endMovedLine(draftOf(FILLED), draftOf(typedFor('moved')), LOCALE, WORDED)
      : null,
  );
  const [summary, setSummary] = useState<string | null>(() =>
    state === 'refused' ? N.problems(checkOf(first).count) : null,
  );
  const [leaving, setLeaving] = useState(state === 'leave');
  const [target, setTarget] = useState<Target | null>(() =>
    state === 'refused' ? targetOf(first, {}) : null,
  );
  const away = useLeaveAsk((typedSomething(typed) || sending) && status !== 'created');
  const id = useId();
  const noteId = `${id}-note`;
  const typeRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<HTMLFieldSetElement>(null);
  const endRef = useRef<HTMLFieldSetElement>(null);
  const zoneRef = useRef<HTMLDivElement>(null);
  const currencyRef = useRef<HTMLDivElement>(null);
  const hostFields = useRef<(HTMLInputElement | null)[]>([]);
  const nameRef = useRef<HTMLInputElement>(null);
  const venueNameRef = useRef<HTMLInputElement>(null);
  const addressRef = useRef<HTMLInputElement>(null);
  const describeRef = useRef<HTMLInputElement>(null);
  const createRef = useRef<HTMLButtonElement>(null);
  const busy = status === 'creating' || status === 'created';
  const shown: Refusals = { ...(tried ? refusalsOf(typed) : {}), ...server };
  const hostErrors = hostWords(typed.hosts, tried);
  const skipped = skippedLine(typed.start.date, typed.start.time, typed.timeZone, LOCALE, WORDED);
  const nameLength = eventNameLength(typed.name);
  const assistant = useAssistant({
    state: assist,
    client: from?.client ?? '',
    opened,
    typed,
    put: change,
    focusField: (field) => controlOf(field)?.focus(),
    proceed: go,
    off: busy,
  });

  useImperativeHandle(gate?.handle, () => ({
    leave: () => {
      away.release();

      return typed;
    },
    focusCreate: () => createRef.current?.focus(),
  }));

  const firstHostField = useCallback(() => [hostFields.current[0]], []);
  const venueNameField = useCallback(() => [venueNameRef.current], []);

  function controlOf(field: AssistField): HTMLElement | null | undefined {
    const control: Record<AssistField, () => HTMLElement | null | undefined> = {
      name: () => nameRef.current,
      type: () => typeRef.current?.querySelector('select'),
      host: () => hostFields.current[0],
      start: () => startRef.current?.querySelector('input'),
      end: () => endRef.current?.querySelector('input'),
      venueName: () => venueNameRef.current,
      timeZone: () => zoneRef.current?.querySelector('button'),
    };

    return control[field]();
  }

  useEffect(() => {
    if (target == null) return;
    if ('host' in target) {
      hostFields.current[target.host]?.focus();
      return;
    }
    if ('cover' in target) {
      describeRef.current?.focus();
      return;
    }
    const at: Record<EventFormField, RefObject<HTMLElement | null>> = {
      name: nameRef,
      type: typeRef,
      startsAt: startRef,
      endsAt: endRef,
      venueName: venueNameRef,
      venueAddress: addressRef,
      arrivalNote: { current: document.getElementById(noteId) },
      timeZone: zoneRef,
      currency: currencyRef,
    };
    const field = at[target.field].current;
    (field?.querySelector<HTMLElement>('input, select') ?? field)?.focus();
  }, [target, noteId]);

  useEffect(() => () => timers.current.forEach((one) => window.clearTimeout(one)), []);

  useEffect(() => {
    if (status === 'creating' && statusOf(state) !== 'creating' && !sending) {
      const later = setTimeout(() => setStatus('created'), CREATING_MS);

      return () => clearTimeout(later);
    }
    if (status !== 'created') return undefined;
    const later = setTimeout(
      () =>
        void navigate(
          opens,
          state === 'photoRefused'
            ? { state: { noPhoto: N.createdWithout(W.refusedType) } }
            : lost != null
              ? { state: { noPhoto: N.createdWithout(lost) } }
              : undefined,
        ),
      OPENING_MS,
    );

    return () => clearTimeout(later);
  }, [status, state, navigate, sending, lost, opens]);

  function change(next: Partial<NewTyped>): void {
    setTyped((was) => ({ ...was, ...next }));
    setSummary(null);
    if (status === 'failed') setStatus('editing');
  }

  /** A photo that shows goes in the frame at once; a HEIC waits for its copy, and only the last one picked may land. */
  function chosen(
    file: File,
    size: { width: number; height: number } | null,
    url: string | null,
  ): void {
    if (whole) return change({ ...CHOSEN, picture: pictureOf(url, size) });
    if (sentForCopy(file)) {
      copied.current = pictureOf(url, size);
      return send(state !== 'photoSendLost');
    }
    sends.current += 1;
    setSending(false);
    change(size == null ? CHOSEN : { ...CHOSEN, picture: pictureOf(url, size) });
  }

  function send(lands: boolean): void {
    const mine = ++sends.current;
    slowFirst.current = false;
    setSending(true);
    change(NO_PHOTO);
    timers.current.push(window.setTimeout(() => settle(mine, lands), SENDING_MS));
  }

  /** An earlier copy than the last one picked never takes the frame: the product discards it. */
  function settle(mine: number, lands: boolean): void {
    if (mine !== sends.current) return;
    setSending(false);
    if (lands) {
      cover.setRefusal(null);
      const landed = { ...CHOSEN, picture: copied.current };
      return pressed.current ? setTyped((was) => ({ ...was, ...landed })) : change(landed);
    }
    if (pressed.current) return setLost(W.uploadFailed);
    cover.setRefusal(W.uploadFailed);
  }

  function stopSending(): void {
    sends.current += 1;
    setSending(false);
    cover.setRefusal(null);
    change(NO_PHOTO);
  }

  function moveStart(next: Wall): void {
    const before = draftOf(typed);
    const after = startMoved(
      before,
      { startDate: next.date, startTime: next.time },
      endChosen,
      typed.timeZone,
    );

    const moving = { start: next, end: { date: after.endDate, time: after.endTime } };
    movedFields(valuesOf(typed), valuesOf({ ...typed, ...moving })).forEach((field) =>
      assistant?.touch(field),
    );
    change(moving);
    setMoved(endMovedLine(before, after, LOCALE, WORDED));
  }

  function create(submit: FormEvent): void {
    submit.preventDefault();
    if (busy) return;
    setTried(true);
    const check = checkOf(typed, server);
    if (check.count > 0) {
      setSummary(N.problems(check.count));
      setTarget(targetOf(typed, server));
      return;
    }
    setSummary(null);
    if (assistant?.holds() === true) return;
    go();
  }

  function go(): void {
    if (from?.leaves != null) {
      away.release();
      return void navigate(from.leaves, { replace: true });
    }
    if (from?.refusal != null) return setStatus('failed');
    if (gate?.refuses === true) return gate.onRefused();
    setStatus('creating');
    pressed.current = true;
    if (sending && slowFirst.current) {
      const mine = sends.current;
      slowFirst.current = false;
      timers.current.push(
        window.setTimeout(() => settle(mine, state !== 'photoSendLost'), SENDING_MS),
      );
    }
  }

  function leave(): void {
    setLeaving(false);
    away.release();
    if (away.blocked) away.go();
    else void navigate('/demo/events');
  }

  const told = (field: AssistField, own: string | undefined): string | undefined =>
    [own, assistant?.describedBy(field)].filter(Boolean).join(' ') || undefined;

  const error = (field: EventFormField, words: string | undefined): ReactNode =>
    words != null && (
      <p id={`${id}-${field}-error`} className="desk-error">
        <Glyph name="alert" size={15} weight={2.2} />
        {words}
      </p>
    );

  return (
    <form className="ev-new-form" noValidate aria-busy={busy} onSubmit={create}>
      {from != null && <FilledNotice client={from.client} />}
      {assistant?.panel}
      <Block title={N.aboutHeading}>
        <Proposable assistant={assistant} field="name">
          <Text
            label={W.eventName}
            value={typed.name}
            inputRef={nameRef}
            error={shown.name ?? null}
            help={W.nameCount(nameLength, EVENT_NAME_MAXIMUM)}
            input={{ readOnly: busy }}
            onChange={(name) => {
              assistant?.touch('name');
              change({ name });
            }}
          />
        </Proposable>
        <Proposable assistant={assistant} field="type">
          <Select
            refTo={typeRef}
            label={W.type}
            value={typed.type}
            placeholder={N.typePlaceholder}
            choices={EVENT_TYPES.map((one) => [one, TYPE_WORDS[one]])}
            error={shown.type}
            off={busy}
            onChange={(type) => {
              assistant?.touch('type');
              change({ type: type as EventType });
            }}
          />
        </Proposable>
      </Block>

      <Block title={W.hostedBy}>
        <Proposable assistant={assistant} field="host" controls={firstHostField}>
          <HostFields
            typed={typed.hosts}
            onTyped={(hosts) => {
              if (hosts[0] !== typed.hosts[0]) assistant?.touch('host');
              change({ hosts });
            }}
            errors={hostErrors}
            off={busy}
            fieldsRef={hostFields}
          />
        </Proposable>
      </Block>

      {from?.lead != null && <LeadBlock lead={from.lead} removed={from.leadRemoved} off={busy} />}

      <Block title={W.coverPhoto}>
        <div className="ev-new-frame">
          <CoverPreview
            photo={
              typed.picture != null ? (
                <PictureShown picture={typed.picture} position={typed.position} />
              ) : typed.photo ? (
                <Glyph name="photo" size={56} weight={1.6} />
              ) : null
            }
            mesh={meshFor(typed.type === '' ? 'new-event' : typed.type)}
            className="ev-new-cover ic-frame"
          />
          {sending && (
            <p className="ev-cover-uploading" role="status">
              {W.uploading}
            </p>
          )}
        </div>
        {cover.input}
        {sending ? (
          <>
            {cover.refusal != null && <Broken>{cover.refusal}</Broken>}
            <button type="button" className="desk-text" disabled={busy} onClick={cover.pick}>
              {W.changePhoto}
            </button>
            {!busy && (
              <RedAction label={W.removePhoto} line={W.removePhotoLine} onClick={stopSending} />
            )}
          </>
        ) : typed.picture != null ? (
          <>
            {cover.refusal != null && <Broken>{cover.refusal}</Broken>}
            <WholePictureFields
              picture={typed.picture}
              position={typed.position}
              onPosition={(position) => change({ position })}
              description={typed.described}
              onDescription={(described) => change({ described })}
              guests={typed.guests}
              onGuests={(guests) => change({ guests })}
              tooLong={tried && coverRefusalOf(typed) != null}
              describeRef={describeRef}
              onChange={cover.pick}
              onRemove={() => change(NO_PHOTO)}
              off={busy}
            />
          </>
        ) : typed.photo ? (
          <CoverPhotoFields
            position={typed.position}
            onPosition={(position) => change({ position })}
            description={typed.described}
            onDescription={(described) => change({ described })}
            tooLong={tried && coverRefusalOf(typed) != null}
            describeRef={describeRef}
            onChange={cover.pick}
            onRemove={() => change(NO_PHOTO)}
            off={busy}
          />
        ) : (
          <CoverUpload
            words={{
              line: W.coverLine,
              upload: W.upload,
              accepted: W.accepted,
            }}
            refusal={cover.refusal}
            off={busy}
            onUpload={cover.pick}
          />
        )}
      </Block>

      <Block title={N.whenHeading}>
        <Proposable assistant={assistant} field="start" told>
          <fieldset ref={startRef} className="ev-new-when" disabled={busy}>
            <DateTime
              legend={W.starts}
              wall={typed.start}
              wrong={shown.startsAt != null}
              told={told('start', shown.startsAt == null ? undefined : `${id}-startsAt-error`)}
              onChange={(next) => {
                assistant?.touch('start');
                moveStart(next);
              }}
            />
            {error('startsAt', shown.startsAt)}
            {skipped != null && (
              <p className="ev-said" role="status">
                {skipped}
              </p>
            )}
          </fieldset>
        </Proposable>
        <Proposable assistant={assistant} field="end" told>
          <fieldset ref={endRef} className="ev-new-when" disabled={busy}>
            <DateTime
              legend={W.ends}
              wall={typed.end}
              wrong={shown.endsAt != null}
              told={told('end', shown.endsAt == null ? `${id}-endsAt-help` : `${id}-endsAt-error`)}
              onChange={(end) => {
                assistant?.touch('end');
                change({ end });
                setEndChosen(true);
                setMoved(null);
              }}
            />
            {shown.endsAt != null ? (
              error('endsAt', shown.endsAt)
            ) : moved != null ? (
              <p id={`${id}-endsAt-help`} className="ev-said" role="status">
                {moved}
              </p>
            ) : (
              <p id={`${id}-endsAt-help`} className="desk-help">
                {W.endsHint}
              </p>
            )}
          </fieldset>
        </Proposable>
      </Block>

      <Block title={N.venueHeading}>
        <Proposable assistant={assistant} field="venueName" controls={venueNameField}>
          <VenueFields
            name={typed.venueName}
            onName={(venueName) => {
              assistant?.touch('venueName');
              change({ venueName });
            }}
            address={typed.venueAddress}
            onAddress={(venueAddress) => change({ venueAddress })}
            zone={typed.timeZone}
            onZone={(timeZone) => {
              assistant?.touch('timeZone');
              change({ timeZone });
              setServer({});
            }}
            down={false}
            nameError={shown.venueName ?? null}
            addressError={shown.venueAddress ?? null}
            nameRef={venueNameRef}
            addressRef={addressRef}
            note={typed.note}
            onNote={(note) => change({ note })}
            noteError={shown.arrivalNote ?? null}
            noteId={noteId}
            off={busy}
          />
        </Proposable>
      </Block>

      <Block title={N.zoneHeading}>
        <div className="ev-new-pair">
          <Proposable assistant={assistant} field="timeZone">
            <ZoneSelect
              refTo={zoneRef}
              value={typed.timeZone}
              error={shown.timeZone}
              off={busy}
              onChange={(timeZone) => {
                assistant?.touch('timeZone');
                change({ timeZone });
                setServer({});
              }}
            />
          </Proposable>
          <Select
            refTo={currencyRef}
            label={W.currency}
            value={typed.currency}
            placeholder={N.currencyBlank}
            choices={CURRENCY_CHOICES}
            error={shown.currency}
            help={currencyHelp(from, N.defaultsHint(gate?.organisation ?? ORGANISATION))}
            off={busy}
            onChange={(currency) => change({ currency })}
          />
        </div>
      </Block>

      {assistant?.tail}
      <div className="ev-new-foot">
        {status === 'failed' && <Broken>{from?.refusal ?? N.notCreated}</Broken>}
        {summary != null && (
          <p className="desk-error" role="alert">
            <Glyph name="alert" size={15} weight={2.2} />
            {summary}
          </p>
        )}
        {status === 'created' && (
          <div className="notice notice-done" role="status">
            <span className="mark mark-done" aria-hidden="true">
              ✓
            </span>
            <p>{N.created}</p>
          </div>
        )}
        <button
          ref={createRef}
          type="submit"
          className="button button-primary"
          aria-disabled={busy}
        >
          {status === 'creating' ? N.creating : N.create}
        </button>
      </div>
      {(leaving || away.blocked) && (
        <Ask
          title={N.leaveTitle}
          line={N.leaveBody}
          keep={W.keepEditing}
          go={N.leave}
          onKeep={() => {
            setLeaving(false);
            away.stay();
          }}
          onGo={leave}
        />
      )}
      {assistant?.ask}
    </form>
  );
}

type Target = { field: EventFormField } | { host: number } | { cover: true };

function targetOf(typed: NewTyped, server: Refusals): Target | null {
  const check = checkOf(typed, server);
  const first = firstRefused(check.refusals, check.hosts, check.cover);

  return first == null ? null : { ...first };
}
