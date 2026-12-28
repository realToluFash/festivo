import type { SeatingPlan } from '@soirely/api-client';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Glyph } from '../../../components/Glyph.tsx';
import { Ask, TextAction } from '../../../components/SettingsParts.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { offButton } from '../../../offButton.ts';
import {
  byLine,
  changedWords,
  leftOverParties,
  partiesAt,
  proposalOf,
  proposedGuests,
  reasonWords,
  replacesLine,
  TRAY_SAID,
} from './autoSeat.ts';
import { groupOf, initialsOf, peopleIn, seatingName, unseatedComing } from './seatingGuests.ts';
import './autoSeat.css';

export interface AutoSeatActs {
  onPropose: () => void;
  onAccept: (tableIds: string[] | null) => void;
  onDiscard: (tableIds: string[] | null) => void;
}

/** Auto-seat by group at the top of the Seat tab (sc-4019): never there without seating.manage. */
export function AutoSeatBlock({
  plan,
  acts,
  children,
}: {
  plan: SeatingPlan;
  acts: AutoSeatActs;
  /** Another way to seat many at once, under this one's button. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const [asking, setAsking] = useState(false);
  const proposal = proposalOf(plan);
  const n = unseatedComing(plan.guests).length;
  const guests = proposal == null ? 0 : proposedGuests(proposal);

  return (
    <section className="st-block st-auto" aria-labelledby="st-auto-h">
      <h2 id="st-auto-h" className="st-auto-h">
        {t('autoSeat.title')}
      </h2>
      <button
        type="button"
        className="button st-auto-go"
        {...offButton(n === 0)}
        aria-describedby={n === 0 ? TRAY_SAID : undefined}
        onClick={() => setAsking(true)}
      >
        {t('autoSeat.title')}
      </button>
      {children}
      {proposal != null && (
        <>
          <p className="st-auto-by">
            <span className="st-auto-dash" aria-hidden="true" />
            {byLine(t, proposal, locale)}
          </p>
          <div className="st-auto-acts">
            {guests > 0 && (
              <button
                type="button"
                className="button button-primary"
                onClick={() => acts.onAccept(null)}
              >
                {t('autoSeat.acceptAll', { count: guests })}
              </button>
            )}
            <TextAction label={t('autoSeat.discardAll')} onClick={() => acts.onDiscard(null)} />
          </div>
        </>
      )}
      {asking && (
        <Ask
          title={t('autoSeat.title')}
          line={t('autoSeat.askLine', { count: n })}
          keep={t('autoSeat.cancel')}
          go={t('autoSeat.propose')}
          red={false}
          onKeep={() => setAsking(false)}
          onGo={() => {
            setAsking(false);
            acts.onPropose();
          }}
        >
          <p>{t('autoSeat.askFirst')}</p>
          {proposal != null && (
            <p className="st-auto-replaces">{replacesLine(t, proposal, locale)}</p>
          )}
        </Ask>
      )}
    </section>
  );
}

/** Without a seat keeps proposed guests in its count until accepted: Proposed · {n} by table, then Left over · {n} with each reason. The tray's search and group chips narrow both lists. */
export function ProposalTray({
  plan,
  matching,
  acts,
  picked,
  onPick,
}: {
  plan: SeatingPlan;
  matching: ReadonlySet<string>;
  acts: AutoSeatActs;
  picked: string | null;
  onPick: (id: string | null) => void;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const proposal = proposalOf(plan);
  const all = leftOverParties(plan);

  if (proposal == null) return null;
  const tables = proposal.tables.flatMap((one) => {
    const table = plan.tables.find((each) => each.id === one.tableId);
    const parties = partiesAt(plan, one.tableId).filter((party) => matching.has(party.lead.id));

    return table == null || parties.length === 0 ? [] : [{ ...one, table, parties }];
  });
  const leftN = all.reduce((sum, one) => sum + peopleIn(one.party), 0);
  const left = all.filter((one) => matching.has(one.party.lead.id));

  if (tables.length === 0 && left.length === 0) return null;
  const partyLine = (lead: string, companions: number) =>
    companions > 0 ? t('seating.partyTitle', { name: lead, count: companions }) : lead;

  return (
    <div className="st-auto-tray">
      {tables.length > 0 && (
        <section aria-labelledby="st-auto-proposed">
          <h3 id="st-auto-proposed" className="st-auto-sub">
            {t('autoSeat.proposedCount', { n: proposedGuests(proposal) })}
          </h3>
          <ul className="st-auto-tables">
            {tables.map(({ table, changed, seats, parties }) => (
              <li key={table.id} className={changed ? 'st-auto-table is-changed' : 'st-auto-table'}>
                <div className="st-auto-table-head">
                  <span className="st-row-name">{table.name}</span>
                  <span className="st-row-line">
                    {t('autoSeat.guests', { count: seats.length })}
                  </span>
                </div>
                <ul className="st-rows is-dense">
                  {parties.map((party) => (
                    <li key={party.lead.id} className="st-party-line">
                      <button
                        type="button"
                        className={picked === party.lead.id ? 'st-party is-on' : 'st-party'}
                        aria-pressed={picked === party.lead.id}
                        onClick={() => onPick(picked === party.lead.id ? null : party.lead.id)}
                      >
                        <span className="st-avatar is-proposed" aria-hidden="true">
                          {initialsOf(seatingName(t, party.lead))}
                        </span>
                        <span className="st-row-words">
                          <span className="st-row-name">
                            {partyLine(seatingName(t, party.lead), party.companions.length)}
                          </span>
                          <span className="st-row-line">
                            {t('autoSeat.proposed')} · {groupOf(party) ?? t('seating.noGroup')}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {changed ? (
                  <>
                    <p className="st-auto-changed">
                      <Glyph name="warn" size={15} weight={2.2} />
                      <span>{changedWords(t, [table.name], locale)}</span>
                    </p>
                    <div className="st-auto-acts">
                      <TextAction label={t('autoSeat.runAgain')} onClick={acts.onPropose} />
                      <TextAction
                        label={t('autoSeat.discard')}
                        onClick={() => acts.onDiscard([table.id])}
                      />
                    </div>
                  </>
                ) : (
                  <div className="st-auto-acts">
                    <button
                      type="button"
                      className="desk-text"
                      aria-label={t('autoSeat.acceptAt', { table: table.name })}
                      onClick={() => acts.onAccept([table.id])}
                    >
                      {t('autoSeat.accept')}
                    </button>
                    <button
                      type="button"
                      className="desk-text"
                      aria-label={t('autoSeat.discardAt', { table: table.name })}
                      onClick={() => acts.onDiscard([table.id])}
                    >
                      {t('autoSeat.discard')}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {left.length > 0 && (
        <section aria-labelledby="st-auto-left">
          <h3 id="st-auto-left" className="st-auto-sub">
            {t('autoSeat.leftOver', { n: leftN })}
          </h3>
          <ul className="st-rows">
            {left.map(({ party, reason }) => (
              <li key={party.lead.id} className="st-party-line">
                <button
                  type="button"
                  className={
                    picked === party.lead.id ? 'st-party is-left is-on' : 'st-party is-left'
                  }
                  aria-pressed={picked === party.lead.id}
                  onClick={() => onPick(picked === party.lead.id ? null : party.lead.id)}
                >
                  <Glyph name="warn" size={15} weight={2.2} />
                  <span className="st-row-words">
                    <span className="st-row-name">
                      {partyLine(seatingName(t, party.lead), party.companions.length)}
                    </span>
                    <span className="st-row-line is-amber">
                      {t('autoSeat.notPlaced')} {reasonWords(t, reason, party)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
