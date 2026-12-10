import {
  ApiError,
  CONSULTATION_HOWS,
  CONSULTATION_LENGTHS,
  type Consultation,
  type ConsultationHow,
  type ConsultationTold,
  type Enquiry,
  type EnquiryPerson,
} from '@soirely/api-client';
import { readerZoneOf } from '@soirely/domain';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { ActionPair } from '../../../components/ActionPair.tsx';
import { Broken } from '../../../components/EventPageParts.tsx';
import { Glyph, type GlyphName } from '../../../components/Glyph.tsx';
import { Ask, Head } from '../../../components/SettingsParts.tsx';
import { ZoneField } from '../../../components/ZonePicker.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { useServerNow } from '../../../serverNow.ts';
import { useSession } from '../../../session.ts';
import {
  CONSULTATION_FIELDS,
  CONSULTATION_WHERE_MOST,
  type ConsultationDraft,
  type ConsultationField,
  dayWords,
  draftOf,
  inputOf,
  problemsOf,
  skipLine,
  timesWords,
} from './consultationWords.ts';
import './consultations.css';

const HOW_GLYPH: Record<ConsultationHow, GlyphName> = {
  in_person: 'pin',
  video_call: 'device',
  phone_call: 'phone',
};

export type ConsultationPanel =
  | { kind: 'book'; change: Consultation | null }
  | { kind: 'cancel'; consultation: Consultation }
  | { kind: 'tell'; id: string }
  | { kind: 'offer'; id: string; saved: ConsultationTold };

function useReaderZone(): string {
  return readerZoneOf(useSession().timezone);
}

function deviceZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** The card on an enquiry's page, after Assigned to (sc-31228). */
export function ConsultationsCard({
  enquiry,
  arrived,
  onOpen,
}: {
  enquiry: Enquiry;
  /** The consultation a move or cancel notification opened the page at (sc-37133), and that navigation's key. */
  arrived: { id: string; key: string } | null;
  onOpen: (panel: ConsultationPanel) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const list = enquiry.consultations;

  return (
    <section className="desk-block enq-card con-card" aria-labelledby={id}>
      <Head
        title={
          <span id={id} className="con-card-title">
            {t('enquiries.consultations.title')}
            {list.length > 0 && <span className="con-count">{list.length}</span>}
          </span>
        }
      />
      {list.length === 0 ? (
        <div className="con-none">
          <p className="con-none-title">{t('enquiries.consultations.none')}</p>
          {enquiry.status === 'open' && (
            <p className="desk-line">{t('enquiries.consultations.noneLine')}</p>
          )}
        </div>
      ) : (
        <ul className="con-rows">
          {list.map((one) => (
            <ConsultationRow
              key={one.id}
              consultation={one}
              manages={enquiry.may.chooseLeader}
              client={enquiry.clientName ?? ''}
              lit={arrived?.id === one.id ? arrived.key : null}
              onChange={() => onOpen({ kind: 'book', change: one })}
              onCancel={() => onOpen({ kind: 'cancel', consultation: one })}
              onTell={() => onOpen({ kind: 'tell', id: one.id })}
            />
          ))}
        </ul>
      )}
      {enquiry.may.book && (
        <div className="con-card-foot">
          <button
            type="button"
            className="button con-secondary"
            onClick={() => onOpen({ kind: 'book', change: null })}
          >
            <Glyph name="plus" size={17} weight={2.4} />
            {t('enquiries.consultations.book')}
          </button>
        </div>
      )}
    </section>
  );
}

function ConsultationRow({
  consultation,
  manages,
  client,
  lit,
  onChange,
  onCancel,
  onTell,
}: {
  consultation: Consultation;
  manages: boolean;
  client: string;
  lit: string | null;
  onChange: () => void;
  onCancel: () => void;
  onTell: () => void;
}) {
  const { t } = useTranslation();
  const zone = useReaderZone();
  const locale = dateLocale();
  const tell = useRef<HTMLButtonElement>(null);
  const { status, ledBy } = consultation;

  useEffect(() => {
    if (lit == null) return;
    tell.current?.scrollIntoView?.({ block: 'center' });
    tell.current?.focus();
  }, [lit]);

  return (
    <li className={lit != null ? `con-row is-${status} is-lit` : `con-row is-${status}`}>
      <div className="con-row-top">
        <p className="con-when">
          <span className="con-day">{dayWords(consultation, locale)}</span>
          <span className="con-times">{timesWords(consultation, zone, locale)}</span>
        </p>
        {status !== 'booked' && <StatusTag status={status} />}
      </div>
      <p className="con-how">
        <Glyph name={HOW_GLYPH[consultation.how]} size={17} weight={2.2} />
        <span>{t(`enquiries.consultations.how.${consultation.how}`)}</span>
      </p>
      {consultation.where != null && <p className="con-where">{consultation.where}</p>}
      {consultation.link != null && (
        <a className="con-link" href={consultation.link} target="_blank" rel="noreferrer">
          {consultation.link.replace(/^https:\/\//, '')}
        </a>
      )}
      {ledBy != null ? (
        <p className="con-led">
          {t('enquiries.consultations.ledBy', {
            name: ledBy.you
              ? t('enquiries.consultations.ledByYou', { name: ledBy.name })
              : ledBy.name,
          })}
        </p>
      ) : (
        manages && (
          <p className="con-nobody">
            <Glyph name="warn" size={16} weight={2.4} />
            <span>
              <strong>{t('enquiries.consultations.nobodyLeading')}</strong> ·{' '}
              {t('enquiries.consultations.nobodyLine')}
            </span>
          </p>
        )
      )}
      {consultation.may.change && (
        <div className="con-row-acts">
          <button type="button" className="link-button con-change" onClick={onChange}>
            <Glyph name="pen" size={16} weight={2.2} />
            {t('enquiries.consultations.change')}
          </button>
          <button type="button" className="button con-outlined" onClick={onCancel}>
            {t('enquiries.consultations.cancelConsultation')}
          </button>
        </div>
      )}
      {consultation.told != null && (
        <div className="con-row-acts">
          <button ref={tell} type="button" className="button con-outlined" onClick={onTell}>
            {t('enquiries.tell.tell', { client })}
          </button>
        </div>
      )}
    </li>
  );
}

function StatusTag({ status }: { status: 'next' | 'held' | 'cancelled' }) {
  const { t } = useTranslation();

  return (
    <span className={`con-tag is-${status}`}>
      {status === 'next' ? (
        <span className="con-next-dot" aria-hidden="true" />
      ) : status === 'held' ? (
        <Glyph name="tick" size={13} weight={3} />
      ) : (
        <span className="con-cancel-mark" aria-hidden="true" />
      )}
      {t(`enquiries.consultations.${status}`)}
    </span>
  );
}

/** A Member who only leads a consultation reads the page, and is told why. */
export function LeaderReadsNotice({ enquiry }: { enquiry: Enquiry }) {
  const { t } = useTranslation();

  return (
    <p className="con-read-only" role="note">
      <Glyph name="eye" size={17} weight={2.2} />
      <span>
        {enquiry.assignedTo == null
          ? t('enquiries.consultations.readOnlyNobody')
          : t('enquiries.consultations.readOnly', { assignee: enquiry.assignedTo.name })}
      </span>
    </p>
  );
}

type Problems = Partial<Record<ConsultationField, string>>;

function violationsOf(error: unknown): Problems | null {
  if (!(error instanceof ApiError) || error.status !== 422) return null;
  const found: Problems = {};

  for (const one of error.problem.violations ?? []) {
    const field = CONSULTATION_FIELDS.find((name) => name === one.propertyPath);
    if (field != null) found[field] ??= one.message;
  }

  return found;
}

/** Book a consultation and Change: docked at the desk, a sheet when narrow, as Close as lost is. */
export function BookConsultation({
  organisationId,
  enquiry,
  change,
  docked,
  onClose,
  onDone,
  onNotOpen,
}: {
  organisationId: string;
  enquiry: Enquiry;
  change: Consultation | null;
  docked: boolean;
  onClose: () => void;
  onDone: (next: Enquiry) => void;
  onNotOpen: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const now = useServerNow();
  const locale = dateLocale();
  const chooses = enquiry.may.chooseLeader;
  const viewerName = useSession().name;
  const [draft, setDraft] = useState<ConsultationDraft>(() =>
    draftOf(change, enquiry, deviceZone()),
  );
  const [touched, setTouched] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [refused, setRefused] = useState<Problems>({});
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [people, setPeople] = useState<EnquiryPerson[] | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const local = pressed ? problemsOf(draft, touched, now, chooses, t) : {};
  const problems: Problems = { ...refused, ...local };
  const skip = skipLine(draft, locale, t);

  useEffect(() => {
    if (docked) heading.current?.focus();
  }, [docked]);

  useEffect(() => {
    if (!chooses) return undefined;
    let current = true;
    api.enquiryAssignees(organisationId).then(
      (found) => current && setPeople(found),
      () => current && setPeople([]),
    );

    return () => {
      current = false;
    };
  }, [chooses, organisationId]);

  function set(patch: Partial<ConsultationDraft>, start = false): void {
    setDraft((was) => ({ ...was, ...patch }));
    setRefused((was) => {
      const kept = { ...was };
      for (const key of Object.keys(patch)) delete kept[key as ConsultationField];
      if (start) delete kept.time;

      return kept;
    });
    if (start) setTouched(true);
  }

  function focusFirst(found: Problems): boolean {
    const first = CONSULTATION_FIELDS.find((field) => found[field] != null);
    if (first == null) return false;
    document.getElementById(`${id}-${first}`)?.focus();

    return true;
  }

  function press(): void {
    if (saving) return;
    setPressed(true);
    setFailed(false);
    if (focusFirst(problemsOf(draft, touched, now, chooses, t))) return;
    setSaving(true);
    const input = inputOf(draft, chooses);
    const send =
      change == null
        ? api.bookConsultation(organisationId, enquiry.id, input)
        : api.changeConsultation(organisationId, enquiry.id, change.id, input);
    send.then(
      (next) => {
        setSaving(false);
        onDone(next);
      },
      (error: unknown) => {
        setSaving(false);
        if (change == null && error instanceof ApiError && error.status === 409) {
          onNotOpen();
          return;
        }
        const found = violationsOf(error);
        if (found == null) {
          setFailed(true);
          return;
        }
        setRefused(found);
        window.setTimeout(() => focusFirst(found));
      },
    );
  }

  const fieldError = (field: ConsultationField) =>
    problems[field] == null ? null : (
      <p id={`${id}-${field}-error`} className="desk-error">
        <Glyph name="alert" size={15} weight={2.2} />
        {problems[field]}
      </p>
    );
  const told = (field: ConsultationField) =>
    problems[field] == null
      ? {}
      : { 'aria-invalid': true as const, 'aria-describedby': `${id}-${field}-error` };
  const box = (field: ConsultationField) =>
    problems[field] == null ? 'desk-box' : 'desk-box is-wrong';
  const leader = change?.ledBy ?? null;

  const fields = (
    <div className="con-panel-body">
      {failed && (
        <Broken
          action={
            <button type="button" className="button button-primary" onClick={press}>
              {t('enquiries.consultations.tryAgain')}
            </button>
          }
        >
          {change == null
            ? t('enquiries.consultations.notBooked')
            : t('enquiries.consultations.notSaved')}
        </Broken>
      )}
      <div className="con-pair">
        <div className="desk-field">
          <label htmlFor={`${id}-date`} className="desk-label">
            {t('enquiries.consultations.date')}
          </label>
          <div className={box('date')}>
            <input
              id={`${id}-date`}
              type="date"
              value={draft.date}
              {...told('date')}
              onChange={(event) => set({ date: event.target.value }, true)}
            />
          </div>
          {fieldError('date')}
        </div>
        <div className="desk-field">
          <label htmlFor={`${id}-time`} className="desk-label">
            {t('enquiries.consultations.startTime')}
          </label>
          <div className={box('time')}>
            <input
              id={`${id}-time`}
              type="time"
              value={draft.time}
              {...told('time')}
              onChange={(event) => set({ time: event.target.value }, true)}
            />
          </div>
          {fieldError('time')}
        </div>
      </div>
      {skip != null && problems.time == null && (
        <p className="con-skip" role="status">
          <Glyph name="info" size={17} weight={2.2} />
          <span>{skip}</span>
        </p>
      )}
      <div className="con-pair">
        <div className="desk-field">
          <label htmlFor={`${id}-length`} className="desk-label">
            {t('enquiries.consultations.length')}
          </label>
          <div className="desk-box ev-select">
            <select
              id={`${id}-length`}
              value={draft.minutes}
              onChange={(event) => set({ minutes: Number(event.target.value) })}
            >
              {CONSULTATION_LENGTHS.map((one) => (
                <option key={one} value={one}>
                  {t(`enquiries.consultations.lengths.${one}`)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <ZoneField
          id={`${id}-zone`}
          label={t('enquiries.consultations.timeZone')}
          held={draft.timeZone}
          value={draft.timeZone}
          onChange={(timeZone) => set({ timeZone }, true)}
        />
      </div>
      <fieldset className="con-how-pick">
        <legend className="desk-label">{t('enquiries.consultations.howLabel')}</legend>
        <div className="con-how-choices">
          {CONSULTATION_HOWS.map((how) => (
            <label
              key={how}
              className={draft.how === how ? 'con-how-choice is-on' : 'con-how-choice'}
            >
              <input
                type="radio"
                name={`${id}-how`}
                value={how}
                checked={draft.how === how}
                onChange={() => set({ how })}
              />
              <Glyph name={HOW_GLYPH[how]} size={17} weight={2.2} />
              {t(`enquiries.consultations.how.${how}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {draft.how === 'in_person' && (
        <div className="desk-field">
          <div className="con-field-heading">
            <label htmlFor={`${id}-where`} className="desk-label">
              {t('enquiries.consultations.where')}
            </label>
            <span className="con-optional">{t('enquiries.consultations.optional')}</span>
          </div>
          <p id={`${id}-where-help`} className="desk-help">
            {t('enquiries.consultations.whereHint')}
          </p>
          <div className={box('where')}>
            <textarea
              id={`${id}-where`}
              rows={2}
              value={draft.where}
              {...told('where')}
              onChange={(event) => set({ where: event.target.value })}
            />
          </div>
          <p
            className={
              [...draft.where].length > CONSULTATION_WHERE_MOST ? 'desk-help is-over' : 'desk-help'
            }
          >
            {t('enquiries.consultations.count', {
              typed: [...draft.where].length,
              most: CONSULTATION_WHERE_MOST,
            })}
          </p>
          {fieldError('where')}
        </div>
      )}
      {draft.how === 'video_call' && (
        <div className="desk-field">
          <div className="con-field-heading">
            <label htmlFor={`${id}-link`} className="desk-label">
              {t('enquiries.consultations.link')}
            </label>
            <span className="con-optional">{t('enquiries.consultations.optional')}</span>
          </div>
          <p className="desk-help">{t('enquiries.consultations.linkHint')}</p>
          <div className={box('link')}>
            <input
              id={`${id}-link`}
              type="url"
              inputMode="url"
              placeholder={t('enquiries.consultations.linkPlaceholder')}
              value={draft.link}
              {...told('link')}
              onChange={(event) => set({ link: event.target.value })}
            />
          </div>
          {fieldError('link')}
        </div>
      )}
      {draft.how === 'phone_call' && (
        <p className="desk-line con-phone">{t('enquiries.consultations.phoneNothing')}</p>
      )}
      {chooses ? (
        <div className="desk-field">
          <label htmlFor={`${id}-ledBy`} className="desk-label">
            {t('enquiries.consultations.ledByLabel')}
          </label>
          <div className={box('ledBy')}>
            <select
              id={`${id}-ledBy`}
              value={draft.ledBy ?? ''}
              className={draft.ledBy == null ? 'is-empty' : undefined}
              aria-disabled={people == null || undefined}
              {...told('ledBy')}
              onChange={(event) =>
                set({ ledBy: event.target.value === '' ? null : event.target.value })
              }
            >
              <option value="" disabled>
                {t('enquiries.consultations.chooseLeader')}
              </option>
              {leaderChoices(people, leader, enquiry.assignedTo).map((one) => (
                <option key={one.membershipId} value={one.membershipId}>
                  {one.you ? t('enquiries.consultations.ledByYou', { name: one.name }) : one.name}
                </option>
              ))}
            </select>
          </div>
          {fieldError('ledBy')}
        </div>
      ) : (
        <div className="desk-field">
          <p className="desk-label">{t('enquiries.consultations.ledByLabel')}</p>
          <p className="con-fixed">
            {change == null
              ? t('enquiries.consultations.ledByYou', { name: viewerName })
              : leader == null
                ? t('enquiries.consultations.nobodyLeading')
                : leader.you
                  ? t('enquiries.consultations.ledByYou', { name: leader.name })
                  : leader.name}
          </p>
          <p className="desk-help">
            {change == null
              ? t('enquiries.consultations.ledByMemberLine')
              : t('enquiries.consultations.ledByKeptLine')}
          </p>
        </div>
      )}
    </div>
  );
  const title =
    change == null
      ? t('enquiries.consultations.bookTitle')
      : t('enquiries.consultations.changeTitle');
  const go = saving
    ? change == null
      ? t('enquiries.consultations.booking')
      : t('enquiries.consultations.saving')
    : change == null
      ? t('enquiries.consultations.bookIt')
      : t('enquiries.consultations.saveChanges');

  if (!docked)
    return (
      <Ask
        title={title}
        keep={t('enquiries.consultations.cancel')}
        go={go}
        red={false}
        onKeep={onClose}
        onGo={press}
      >
        {fields}
      </Ask>
    );

  return (
    <aside className="con-panel" aria-labelledby={`${id}-title`}>
      <div className="con-panel-top">
        <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>
          {title}
        </h2>
        <button
          type="button"
          className="con-close"
          aria-label={t('enquiries.consultations.close')}
          onClick={onClose}
        >
          <Glyph name="clear" size={18} weight={2.4} />
        </button>
      </div>
      <p className="con-panel-for">
        {enquiry.clientName}
        {enquiry.eventType != null && ` · ${t(`eventTypes.${enquiry.eventType}`)}`}
      </p>
      {fields}
      <div className="con-panel-foot">
        <ActionPair
          dismiss={
            <button type="button" className="link-button" onClick={onClose}>
              {t('enquiries.consultations.cancel')}
            </button>
          }
          confirm={
            <button
              type="button"
              className="button button-primary"
              aria-busy={saving}
              onClick={press}
            >
              {go}
            </button>
          }
        />
      </div>
    </aside>
  );
}

/** The assignee first when there is one, and the leader kept even when no longer listed. */
function leaderChoices(
  people: readonly EnquiryPerson[] | null,
  leader: EnquiryPerson | null,
  assignee: EnquiryPerson | null,
): EnquiryPerson[] {
  const listed = [...(people ?? [])];
  for (const held of [leader, assignee]) {
    if (held != null && !listed.some((one) => one.membershipId === held.membershipId))
      listed.unshift(held);
  }
  if (assignee == null) return listed;

  return [
    ...listed.filter((one) => one.membershipId === assignee.membershipId),
    ...listed.filter((one) => one.membershipId !== assignee.membershipId),
  ];
}

/** Cancel consultation's confirmation; it stays on the enquiry, marked Cancelled. */
export function CancelConsultation({
  organisationId,
  enquiry,
  consultation,
  onKeep,
  onDone,
}: {
  organisationId: string;
  enquiry: Enquiry;
  consultation: Consultation;
  onKeep: () => void;
  onDone: (next: Enquiry) => void;
}) {
  const { t } = useTranslation();
  const zone = useReaderZone();
  const locale = dateLocale();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  function go(): void {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    api.cancelConsultation(organisationId, enquiry.id, consultation.id).then(
      (next) => {
        setBusy(false);
        onDone(next);
      },
      () => {
        setBusy(false);
        setFailed(true);
      },
    );
  }

  return (
    <Ask
      title={t('enquiries.consultations.cancelTitle')}
      line={t('enquiries.consultations.cancelLine', {
        day: dayWords(consultation, locale),
        time: timesWords(consultation, zone, locale),
      })}
      keep={t('enquiries.consultations.keepIt')}
      go={t('enquiries.consultations.cancelIt')}
      busy={busy ? t('enquiries.consultations.saving') : undefined}
      failed={failed ? t('enquiries.consultations.notCancelled') : undefined}
      onKeep={onKeep}
      onGo={go}
    />
  );
}

export function CloseLostCancels({ count }: { count: number }): ReactNode {
  const { t } = useTranslation();

  return (
    count > 0 && (
      <p className="con-lost-count">
        <span className="con-cancel-mark" aria-hidden="true" />
        {t('enquiries.consultations.closeLostCancels', { count })}
      </p>
    )
  );
}
