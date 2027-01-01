import { ApiError } from '@soirely/api-client';
import {
  DRAFT_FIELDS,
  type DraftAllowance,
  type DraftField,
  type DraftSource,
  type DraftState,
  type DraftValues,
  draftAccepted,
  draftAllowedAgain,
  draftCallToName,
  draftCost,
  draftDelivered,
  draftDismissed,
  draftEdited,
  draftFailed,
  draftFor,
  draftProposalOf,
  draftSpent,
  draftStarted,
  draftStillProposed,
} from '@soirely/domain';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { Ask } from '../../../components/SettingsParts.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { changedWords } from '../enquiries/enquiryWords.ts';
import { OFF_CHECK_MS } from './assistantParts.ts';
import './enquiryDraft.css';

export const DRAFT_CONTEXT = 'enquiry_event';
export const DRAFT_TIMEOUT_MS = 30_000;

/** sc-31233: Draft with the assistant on New event from an enquiry. Each proposal sits under its field, still editable, until it is accepted, dismissed or changed. */
export function useEnquiryDraft({
  organisationId,
  enquiryId,
  client,
  values,
  before,
  labels,
  put,
  focusField,
  proceed,
  off,
}: {
  organisationId: string;
  /** Null on New event from Events, where nothing is drafted. */
  enquiryId: string | null;
  client: string;
  values: DraftValues;
  before: DraftValues;
  labels: Record<DraftField, string>;
  put: (next: DraftValues) => void;
  focusField: (field: DraftField) => void;
  proceed: () => void;
  off: boolean;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const id = useId();
  const [state, setState] = useState<DraftState>(() =>
    // A form given back after a recovery link holds the person's changes already, and a draft leaves those (sc-222725).
    DRAFT_FIELDS.filter(
      (field) => JSON.stringify(values[field]) !== JSON.stringify(before[field]),
    ).reduce(draftEdited, draftFor(before)),
  );
  const [allowance, setAllowance] = useState<DraftAllowance | null>(null);
  const [asking, setAsking] = useState(false);
  const running = useRef<AbortController | null>(null);
  const latest = useRef({ values, state });
  latest.current = { values, state };

  useEffect(() => {
    if (enquiryId == null) return undefined;
    let current = true;
    const check = () =>
      readAllowance().then(
        (read) => current && allow(read),
        () => undefined,
      );
    void check();
    const every = setInterval(() => void check(), OFF_CHECK_MS);

    return () => {
      current = false;
      clearInterval(every);
      running.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read when the form opens, then on the areas' beat
  }, [organisationId, enquiryId]);

  /** Rejects when the read fails, so a blip keeps the allowance last read. */
  async function readAllowance(): Promise<DraftAllowance | null> {
    const [assistant, tools] = await Promise.all([
      api.assistantSwitch(organisationId),
      api.assistantOrganisationTools(organisationId, DRAFT_CONTEXT),
    ]);

    return assistant.on && assistant.notOfferedIn == null ? tools.drafting : null;
  }

  function allow(read: DraftAllowance | null): void {
    setAllowance(read);
    if (read != null) setState((was) => draftAllowedAgain(was));
  }

  /** After the commit, so the field is there to take focus. */
  const focusSoon = (field: DraftField) => window.setTimeout(() => focusField(field), 0);

  async function draft(): Promise<void> {
    if (off || state.phase === 'drafting' || enquiryId == null) return;
    const controller = new AbortController();
    running.current = controller;
    const late = window.setTimeout(() => controller.abort(), DRAFT_TIMEOUT_MS);
    setState((was) => draftStarted(was));
    const sessionId = crypto.randomUUID();

    try {
      const call = await api.askAssistantForCall(
        organisationId,
        {
          context: DRAFT_CONTEXT,
          sessionId,
          resources: [`soirely://enquiries/${enquiryId}`],
          messages: [{ role: 'user', content: t('enquiryDraft.ask') }],
        },
        controller.signal,
      );
      if (call == null || call.name !== 'propose_event')
        throw new Error('The assistant asked for no draft.');
      const proposed = await api.proposeEvent(organisationId, sessionId, call, controller.signal);
      const done = draftDelivered(
        latest.current.state,
        latest.current.values,
        { ...proposed, callId: call.callId },
        Intl.supportedValuesOf('timeZone'),
      );
      setState(done.state);
      put(done.values);
      await readAllowance().then(allow, () => undefined);
    } catch (error) {
      if (controller.signal.aborted && running.current !== controller) return;
      const gone =
        error instanceof ApiError &&
        (error.is('assistant_off') ||
          error.is('assistant_not_offered') ||
          error.is('drafting_off'));
      setState((was) => draftFailed(was, gone));
      if (gone) setAllowance(null);
    } finally {
      window.clearTimeout(late);
      if (running.current === controller) running.current = null;
    }
  }

  /** Whatever the person changes stays theirs: a draft out now, or Draft again later, leaves it. */
  const touch = (field: DraftField) =>
    setState((was) => (was.marks[field] === 'edited' ? was : draftEdited(was, field)));

  const accept = (field: DraftField) => {
    setState((was) => draftAccepted(was, field));
    focusSoon(field);
  };

  const dismiss = (field: DraftField) => {
    const gone = draftDismissed(state, field);
    setState(gone.state);
    put({ ...values, [field]: gone.value });
    focusSoon(field);
  };

  const left = draftStillProposed(state);
  const shown = allowance != null && !draftSpent(allowance) && state.phase !== 'off';
  const cost = allowance == null ? null : draftCost(allowance);
  const stripId = (field: DraftField) => `${id}-${field}`;
  const said =
    state.phase === 'drafting'
      ? t('enquiryDraft.drafting', { client })
      : state.phase === 'drafted'
        ? state.proposedCount === 0
          ? t('enquiryDraft.nothing')
          : t('enquiryDraft.fieldsProposed', { count: state.proposedCount })
        : state.phase === 'failed' || state.phase === 'off'
          ? t('enquiryDraft.failed')
          : null;

  const sourceLine = (source: DraftSource): string => {
    if (source === 'enquiry') return t('enquiryDraft.fromEnquiry');
    const when = changedWords(source.writtenAt, new Date(), locale);

    return t('enquiryDraft.fromNote', {
      date: when.charAt(0).toLocaleLowerCase(locale) + when.slice(1),
      quote: source.quote,
    });
  };

  const strip = (field: DraftField): ReactNode => {
    const proposal = draftProposalOf(state, field);
    if (proposal == null) return null;

    return (
      <div className="ad-strip" data-field={field}>
        <p id={`${stripId(field)}-mark`} className="ad-mark">
          <span className="ad-ring" aria-hidden="true" />
          {t('enquiryDraft.proposed')}
        </p>
        <p id={`${stripId(field)}-from`} className="ad-from">
          {sourceLine(proposal.source)}
        </p>
        <div className="ad-actions">
          <button
            type="button"
            className="desk-text"
            aria-label={t('enquiryDraft.acceptField', { field: labels[field] })}
            disabled={off}
            onClick={() => accept(field)}
          >
            {t('enquiryDraft.accept')}
          </button>
          <button
            type="button"
            className="desk-text"
            aria-label={t('enquiryDraft.dismissField', { field: labels[field] })}
            disabled={off}
            onClick={() => dismiss(field)}
          >
            {t('enquiryDraft.dismiss')}
          </button>
        </div>
      </div>
    );
  };

  const costWords =
    cost == null
      ? null
      : cost.kind === 'included'
        ? t('enquiryDraft.includedLeft', { left: cost.left, count: cost.total })
        : t('enquiryDraft.costs', {
            credits: t('enquiryDraft.credits', { count: cost.credits }),
            remaining: t('enquiryDraft.creditsLeft', { count: cost.left }),
          });

  const panel = (
    <div className="ad-panel">
      {shown && (
        <button
          type="button"
          className="button ad-draft"
          aria-disabled={off || state.phase === 'drafting'}
          aria-describedby={costWords == null ? undefined : `${id}-cost`}
          onClick={() => void draft()}
        >
          {state.drafts > 0 ? t('enquiryDraft.again') : t('enquiryDraft.draft')}
        </button>
      )}
      {shown && costWords != null && (
        <p id={`${id}-cost`} className="ad-cost">
          {costWords}
        </p>
      )}
      <div className="ad-said" role="status">
        {said != null && (
          <p className="ad-line">
            {state.phase === 'drafting' ? (
              <span className="pending-spinner" aria-hidden="true" />
            ) : (
              <Glyph name={state.phase === 'drafted' ? 'info' : 'alert'} size={16} weight={2.2} />
            )}
            {said}
          </p>
        )}
      </div>
    </div>
  );

  const tail = state.phase === 'drafted' && (state.notesNotRead > 0 || state.settle.length > 0) && (
    <div className="ad-tail">
      {state.notesNotRead > 0 && (
        <p className="ad-read">
          {t('enquiryDraft.notesRead', { read: state.notesRead, count: state.notesNotRead })}
        </p>
      )}
      {state.settle.length > 0 && (
        <section className="ad-settle" aria-labelledby={`${id}-settle`}>
          <h3 id={`${id}-settle`}>{t('enquiryDraft.settle')}</h3>
          <ul>
            {state.settle.map((one) => (
              <li key={one}>{one}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );

  const ask = asking && (
    <Ask
      title={t('enquiryDraft.askTitle', { count: left.length })}
      line={t('enquiryDraft.askLine', { count: left.length })}
      keep={t('enquiryDraft.check', { count: left.length })}
      go={t('enquiryEvent.createEvent')}
      red={false}
      onKeep={() => {
        setAsking(false);
        const first = left[0];
        if (first != null) focusSoon(first);
      }}
      onGo={() => {
        setAsking(false);
        proceed();
      }}
    />
  );

  if (enquiryId == null) return null;

  return {
    panel,
    tail,
    ask,
    strip,
    touch,
    /** Create event with proposals left asks first; true while it asks. */
    holds: () => {
      if (left.length === 0) return false;
      setAsking(true);

      return true;
    },
    callId: () => draftCallToName(state),
    stripIds: (field: DraftField) => [`${stripId(field)}-mark`, `${stripId(field)}-from`],
    describedBy: (field: DraftField) =>
      draftProposalOf(state, field) == null
        ? null
        : `${stripId(field)}-mark ${stripId(field)}-from`,
  };
}

export type EnquiryDraft = NonNullable<ReturnType<typeof useEnquiryDraft>>;
