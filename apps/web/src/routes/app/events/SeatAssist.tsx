import type { AssistantDrafting, SeatingPlan } from '@soirely/api-client';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { AssistantMark } from '../../../components/AssistantMark.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { currentLocale, dateLocale } from '../../../i18n/index.ts';
import { AskOwner } from './MessagesWaysPast.tsx';
import {
  type Chip,
  type NamedOut,
  type Offer,
  type SeatCard,
  type SeatRow,
  backOnWords,
  chipWords,
  isAssistants,
  namesAt,
  outNames,
  planLine,
  shownRows,
} from './seatAssist.ts';
import './seatAssist.css';

export interface SeatCardActs {
  onAccept: (tableIds: string[] | null) => void;
  onDiscard: (tableId: string | null) => void;
}

function ProposedMark() {
  const { t } = useTranslation();

  return (
    <span className="sa-proposed">
      <span className="sa-dash" aria-hidden="true" />
      {t('seatAssist.proposed')}
    </span>
  );
}

function Row({
  row,
  name,
  names,
  acts,
}: {
  row: SeatRow;
  name: string;
  names: string;
  acts: SeatCardActs;
}) {
  const { t } = useTranslation();

  if (row.at === 'discarded')
    return (
      <li className="sa-row is-gone" data-row={row.tableId} tabIndex={-1}>
        <p className="sa-said">
          <Glyph name="info" size={16} weight={2.2} />
          <span>{t('seatAssist.discardedRow', { table: name, count: row.people })}</span>
        </p>
      </li>
    );

  return (
    <li className={`sa-row is-${row.at}`} data-row={row.tableId} tabIndex={-1}>
      <div className="sa-row-head">
        <h4 className="sa-table">{name}</h4>
        {row.at === 'accepted' ? (
          <span className="sa-seated">
            <Glyph name="tick" size={15} weight={2.6} />
            {t('seatAssist.seatedRow', { count: row.people })}
          </span>
        ) : (
          <span className="sa-count">{t('seatAssist.people', { count: row.people })}</span>
        )}
      </div>
      {names !== '' && <p className="sa-names">{names}</p>}
      {row.at === 'pending' && <ProposedMark />}
      <p className="sa-why">
        <span className="sa-label">{t('seatAssist.why')}</span> {row.why}
      </p>
      {row.at === 'stale' && (
        <p className="sa-stale">
          <Glyph name="alert" size={16} weight={2.2} />
          <span>{t('seatAssist.changed', { table: name, count: 1 })}</span>
        </p>
      )}
      {(row.at === 'pending' || row.at === 'stale') && (
        <div className="sa-acts">
          {row.at === 'pending' && (
            <button
              type="button"
              className="desk-text"
              aria-label={t('seatAssist.acceptAt', { table: name })}
              onClick={() => acts.onAccept([row.tableId])}
            >
              {t('seatAssist.accept')}
            </button>
          )}
          <button
            type="button"
            className="desk-text"
            aria-label={t('seatAssist.discardAt', { table: name })}
            onClick={() => acts.onDiscard(row.tableId)}
          >
            {t('seatAssist.discard')}
          </button>
        </div>
      )}
    </li>
  );
}

function OutList({
  plan,
  outs,
  label,
  line,
  glyph,
  left = false,
}: {
  plan: SeatingPlan | null;
  outs: readonly NamedOut[];
  label: string;
  line: string;
  glyph: 'warn' | 'alert';
  left?: boolean;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();

  if (outs.length === 0) return null;
  return (
    <section className={left ? 'sa-out is-left' : 'sa-out'} aria-label={label}>
      <h4 className="sa-sub">{label}</h4>
      <ul>
        {outs.map((one, at) => (
          <li key={at}>
            <span className="sa-who">{outNames(t, locale, plan, one)}</span>
            <span className="sa-reason">
              <Glyph name={glyph} size={16} weight={2.2} />
              <span>
                <span className="sa-label">{line}</span> {one.reason}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** sc-3993's card: one row per table, then Not placed and Left out by name, then Accept all and Discard. */
export function SeatCardView({
  card,
  plan,
  acts,
}: {
  card: SeatCard;
  plan: SeatingPlan | null;
  acts: SeatCardActs;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const titleId = useId();
  const rows = shownRows(card, plan);
  const open = rows.filter((row) => row.at === 'pending' || row.at === 'stale');
  const guests = rows
    .filter((row) => row.at === 'pending')
    .reduce((sum, row) => sum + row.people, 0);
  const tableName = (row: SeatRow) =>
    plan?.tables.find((one) => one.id === row.tableId)?.name ?? row.name;

  if (card.ended)
    return (
      <section className="sa-card is-ended" aria-labelledby={titleId}>
        <h3 id={titleId} className="sa-line" tabIndex={-1}>
          <Glyph name="info" size={18} weight={2.2} />
          <span>{t('seatAssist.autoEnded')}</span>
        </h3>
      </section>
    );

  return (
    <section className="sa-card" aria-labelledby={titleId}>
      <div className="sa-top">
        <h3 id={titleId} className="sa-first" tabIndex={-1}>
          {planLine(t, card)}
        </h3>
        {card.over && <p className="sa-rest">{t('seatAssist.askRest')}</p>}
      </div>
      <ul className="sa-rows">
        {rows.map((row) => (
          <Row
            key={row.tableId}
            row={row}
            name={tableName(row)}
            names={namesAt(t, locale, plan, card, row)}
            acts={acts}
          />
        ))}
        {card.said != null && (
          <li className="sa-row is-gone" data-said="card" tabIndex={-1}>
            <p className="sa-said">
              <Glyph name="info" size={16} weight={2.2} />
              <span>{card.said}</span>
            </p>
          </li>
        )}
      </ul>
      <OutList
        plan={plan}
        outs={card.notPlaced}
        label={t('seatAssist.notPlaced')}
        line={t('seatAssist.notPlacedLine')}
        glyph="warn"
      />
      <OutList
        plan={plan}
        outs={card.leftOut}
        label={t('seatAssist.leftOut')}
        line={t('seatAssist.leftOutLine')}
        glyph="alert"
        left
      />
      {open.length > 0 && (
        <div className="sa-card-acts">
          {guests > 0 && (
            <button
              type="button"
              className="ap-pill is-primary"
              onClick={() => acts.onAccept(null)}
            >
              {t('seatAssist.acceptAll', { count: guests })}
            </button>
          )}
          <button
            type="button"
            className="ap-pill is-secondary"
            onClick={() => acts.onDiscard(null)}
          >
            {t('seatAssist.discard')}
          </button>
        </div>
      )}
    </section>
  );
}

/** The banner over the List while the asker's proposal has dashed seats on the plan. */
export function AssistBanner({ plan }: { plan: SeatingPlan }) {
  const { t } = useTranslation();

  if (!isAssistants(plan.proposal)) return null;
  return (
    <p className="sa-banner">
      <span className="sa-dash" aria-hidden="true" />
      <span>{t('seatAssist.banner')}</span>
    </p>
  );
}

export function SeatChips({
  chips,
  group,
  cost,
  onAsk,
}: {
  chips: readonly Chip[];
  group: string | null;
  cost: string | null;
  onAsk: (words: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="sa-chips">
      <div className="sa-chip-row">
        {chips.map((chip) => (
          <button
            key={chip}
            type="button"
            className="sa-chip"
            onClick={() => onAsk(chipWords(t, chip, group))}
          >
            <AssistantMark size={14} />
            {chipWords(t, chip, group)}
          </button>
        ))}
      </div>
      {cost != null && <p className="sa-cost">{cost}</p>}
    </div>
  );
}

export function SeatInstead({ offer }: { offer: Offer }) {
  const { t } = useTranslation();

  if (offer !== 'nobody' && offer !== 'autoHas') return null;
  return (
    <p className="sa-instead">
      <Glyph name="info" size={18} weight={2.2} />
      <span>{t(offer === 'nobody' ? 'seatAssist.nobody' : 'seatAssist.autoHas')}</span>
    </p>
  );
}

/** sc-3982's Questions only: drafting is off until the next period or credits, with Add credits to whoever can buy them. */
export function QuestionsOnly({
  drafting,
  event,
  canBuy,
}: {
  drafting: AssistantDrafting;
  event: { id: string; organisationId: string };
  canBuy: boolean;
}) {
  const { t } = useTranslation();

  return (
    <div className="ap-credits">
      {drafting.backOn != null && (
        <p>{t('assistant.draftingOff', { date: backOnWords(drafting.backOn, dateLocale()) })}</p>
      )}
      {canBuy ? (
        <Link className="ap-pill is-secondary" to="/app/settings/plan-and-billing">
          {t('assistant.addCredits')}
        </Link>
      ) : (
        <AskOwner event={event} assistant />
      )}
    </div>
  );
}
