import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { Glyph } from '../components/Glyph.tsx';
import type { Tell } from '../components/SettingsParts.tsx';
import { Sparkle, useAssistantShared } from './AssistantPanel.tsx';
import { DemoOnly } from './SingleSignOnParts.tsx';
import { costLine } from './assistantDraft.ts';
import { AW, DRAFTS_BACK, SAMPLE_TODAY, untilWords, workingLine } from './assistantPanel.ts';
import { AUTO_WORDS, PROPOSED_AT, proposedParties, withoutProposal } from './autoSeat.ts';
import { type Party, PRIYA, partyTitle } from './seating.ts';
import {
  type Chip,
  type SeatAssist,
  type SeatRow,
  LEFT_OUT,
  LEFT_OUT_FR,
  SA,
  acceptSeats,
  assistPending,
  chipWords,
  chipsOf,
  comingWithout,
  discardSeats,
  endedByAuto,
  groupChip,
  lookedAtSeats,
  namesOf,
  offerOf,
  planLine,
  proposedOn,
  seatMany,
  seatSay,
} from './seatAssist.ts';
import { type SeatStart, changedEight } from './seatAssistSeed.ts';
import { useSeating } from './seatingContext.ts';
import { type Ui, proposedUi } from './seatingSeed.ts';
import './assistantPanel.css';
import './seatAssist.css';

const LOCALE = 'en-GB';
const ANSWER_AFTER_S = 4;
const SEAT_ASK = /\b(seat|seats|table|tables|place)\b/iu;

function partyOf(ui: Ui, id: string): Party | undefined {
  return ui.tray.find((party) => party.id === id);
}

/** A pending row as the plan has it now: a guest seated by hand or no longer coming has left it (AC, A guest who leaves the proposal). */
function liveRow(ui: Ui, row: SeatRow): SeatRow {
  if (row.at !== 'pending' && row.at !== 'stale') return row;
  const item = ui.plan.items.find((one) => one.id === row.table);
  const parties = item == null ? [] : proposedParties(item);

  return {
    ...row,
    parties,
    people: item == null ? 0 : item.chairs.filter((chair) => chair.proposed != null).length,
  };
}

function ProposedMark() {
  return (
    <span className="sa-proposed">
      <span className="sa-dash" aria-hidden="true" />
      {AUTO_WORDS.proposed}
    </span>
  );
}

function Row({
  row,
  ui,
  onAccept,
  onDiscard,
}: {
  row: SeatRow;
  ui: Ui;
  onAccept: () => void;
  onDiscard: () => void;
}) {
  const names = namesOf(
    row.parties
      .map((id) => partyOf(ui, id) ?? ui.undo?.tray.find((party) => party.id === id))
      .filter((party): party is Party => party != null),
  );

  if (row.at === 'discarded')
    return (
      <li className="sa-row is-gone">
        <p className="sa-said">
          <Glyph name="info" size={16} weight={2.2} />
          <span>{seatSay(SA.discardedRow, { table: row.name, n: row.people })}</span>
        </p>
      </li>
    );

  return (
    <li className={`sa-row is-${row.at}`}>
      <div className="sa-row-head">
        <h4 className="sa-table">{row.name}</h4>
        {row.at === 'accepted' ? (
          <span className="sa-seated">
            <Glyph name="tick" size={15} weight={2.6} />
            {seatMany('seatedRow', row.people)}
          </span>
        ) : (
          <span className="sa-count">{seatMany('people', row.people)}</span>
        )}
      </div>
      {names !== '' && <p className="sa-names">{names}</p>}
      {row.at === 'pending' && <ProposedMark />}
      <p className="sa-why">
        <span className="sa-label">{SA.why}</span> {row.why}
      </p>
      {row.at === 'stale' && (
        <p className="sa-stale">
          <Glyph name="alert" size={16} weight={2.2} />
          <span>{seatSay(SA.changed, { table: row.name })}</span>
        </p>
      )}
      {(row.at === 'pending' || row.at === 'stale') && (
        <div className="sa-acts">
          {row.at === 'pending' && (
            <button
              type="button"
              className="desk-text"
              aria-label={seatSay(SA.acceptAt, { table: row.name })}
              onClick={onAccept}
            >
              {SA.accept}
            </button>
          )}
          <button
            type="button"
            className="desk-text"
            aria-label={seatSay(SA.discardAt, { table: row.name })}
            onClick={onDiscard}
          >
            {SA.discard}
          </button>
        </div>
      )}
    </li>
  );
}

/** sc-3993's card: one row per table, then Not placed and Left out by name, then Accept all and Discard. */
function SeatCard({ assist, fr }: { assist: SeatAssist; fr: boolean }) {
  const { ui, set } = useSeating();
  const titleId = useId();
  const rows = assist.rows
    .map((row) => liveRow(ui, row))
    .filter((row) => !((row.at === 'pending' || row.at === 'stale') && row.people === 0));
  const pending = rows.filter((row) => row.at === 'pending');
  const open = rows.filter((row) => row.at === 'pending' || row.at === 'stale');
  const guests = pending.reduce((sum, row) => sum + row.people, 0);
  const title = (id: string) => {
    const party = partyOf(ui, id);

    return party == null ? id : partyTitle(party);
  };

  if (assist.phase === 'ended')
    return (
      <section className="sa-card is-ended" aria-labelledby={titleId}>
        <h3 id={titleId} className="sa-line">
          <Glyph name="info" size={18} weight={2.2} />
          <span>{SA.autoEnded}</span>
        </h3>
      </section>
    );

  return (
    <section className="sa-card" aria-labelledby={titleId}>
      <div className="sa-top">
        <h3 id={titleId} className="sa-first">
          {planLine(assist)}
        </h3>
        {assist.over != null && <p className="sa-rest">{SA.askRest}</p>}
      </div>
      <ul className="sa-rows">
        {rows.map((row) => (
          <Row
            key={row.table}
            row={row}
            ui={ui}
            onAccept={() => set((now) => acceptSeats(now, [row.table]))}
            onDiscard={() => set((now) => discardSeats(now, row.table))}
          />
        ))}
      </ul>
      {assist.notPlaced.length > 0 && (
        <section className="sa-out" aria-label={SA.notPlaced}>
          <h4 className="sa-sub">{SA.notPlaced}</h4>
          <ul>
            {assist.notPlaced.map((one) => (
              <li key={one.party}>
                <span className="sa-who">{title(one.party)}</span>
                <span className="sa-reason">
                  <Glyph name="warn" size={16} weight={2.2} />
                  <span>
                    <span className="sa-label">{SA.notPlacedLine}</span> {one.why}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {assist.leftOut.length > 0 && (
        <section className="sa-out is-left" aria-label={SA.leftOut} lang={fr ? 'fr' : undefined}>
          {!fr && <h4 className="sa-sub">{SA.leftOut}</h4>}
          <ul>
            {assist.leftOut.map((one) => (
              <li key={one.party}>
                <span className="sa-who">{title(one.party)}</span>
                <span className="sa-reason">
                  <Glyph name="alert" size={16} weight={2.2} />
                  <span>
                    <span className="sa-label">{fr ? LEFT_OUT_FR.label : SA.leftOutLine}</span>{' '}
                    {fr && one.reason === 'outOfReach'
                      ? LEFT_OUT_FR.outOfReach
                      : LEFT_OUT[one.reason]}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {assist.said != null && (
        <p className="sa-said">
          <Glyph name="info" size={16} weight={2.2} />
          <span>{assist.said}</span>
        </p>
      )}
      {open.length > 0 && (
        <div className="sa-card-acts">
          {guests > 0 && (
            <button
              type="button"
              className="ap-pill is-primary"
              onClick={() => set((now) => acceptSeats(now, null))}
            >
              {seatMany('acceptAll', guests)}
            </button>
          )}
          <button
            type="button"
            className="ap-pill is-secondary"
            onClick={() => set((now) => discardSeats(now, null))}
          >
            {SA.discard}
          </button>
        </div>
      )}
    </section>
  );
}

/** The banner over the List while the asker's proposal is pending (AC, The proposal). */
export function ProposedBanner() {
  const { ui } = useSeating();

  if (!assistPending(ui)) return null;
  return (
    <p className="sa-banner">
      <span className="sa-dash" aria-hidden="true" />
      <span>{SA.banner}</span>
    </p>
  );
}

/** sc-3993: sc-3982's panel beside Seating, its chips in an empty conversation and the seating proposal as one card. */
export function SeatAside({
  start,
  eventName,
  tell,
  inert = false,
}: {
  start: SeatStart;
  eventName: string;
  tell: Tell;
  inert?: boolean;
}) {
  const shared = useAssistantShared();
  const { ui, set } = useSeating();
  const [question, setQuestion] = useState<string | null>(
    start.asked == null ? null : chipWords(start.asked, groupChip(ui.tray, LOCALE)),
  );
  const [answering, setAnswering] = useState<Chip | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [typed, setTyped] = useState(start.typed);
  const [asked, setAsked] = useState(false);
  const titleId = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const open = shared?.open ?? false;
  const autoBy = ui.auto.by;

  const deliver = useEffectEvent((chip: Chip) => {
    setAnswering(null);
    setElapsed(0);
    set((now) => {
      const next = proposedOn({ ...now, bar: null, undo: null }, chip);

      return next.assist == null ? next : { ...next, spoken: planLine(next.assist) };
    });
  });

  useEffect(() => {
    if (answering == null) return;
    const tick = setInterval(() => setElapsed((now) => now + 1), 1000);
    const done = setTimeout(() => deliver(answering), ANSWER_AFTER_S * 1000);

    return () => {
      clearInterval(tick);
      clearTimeout(done);
    };
  }, [answering]);

  const end = useEffectEvent(() => set((now) => endedByAuto(now)));

  useEffect(() => {
    if (autoBy != null) end();
  }, [autoBy]);

  if (shared == null || !open) return null;

  const without = comingWithout(ui.tray);
  const offer = offerOf({
    manage: start.manage,
    draftingOn: start.draftingOn,
    without,
    autoProposal: ui.auto.by != null,
  });
  const group = groupChip(ui.tray, LOCALE);
  const chips = offer === 'chips' ? chipsOf(ui.tray, LOCALE) : [];
  const assist = ui.assist ?? null;
  const conversation = question != null;
  const chipsShown = !conversation && chips.length > 0;
  const cost = chipsShown ? costLine(start.allowance, LOCALE) : null;
  const working = answering == null ? null : workingLine(elapsed, LOCALE);

  const close = () => {
    flushSync(() => shared.setOpen(false));
    shared.returnTo?.focus();
  };

  const ask = (chip: Chip, words: string) => {
    setQuestion(words);
    setAnswering(chip);
    setElapsed(0);
    set((now) => ({ ...now, spoken: '' }));
  };

  const send = () => {
    const words = typed.trim();
    if (words === '' || answering != null) return;
    setTyped('');
    if (offer === 'chips' && !conversation && SEAT_ASK.test(words)) return ask('typed', words);
    tell('A question answers as in sc-3982’s panel; only an ask to seat people gets this card.');
  };

  const restart = () => {
    setQuestion(null);
    setAnswering(null);
    set((now) =>
      now.assist == null
        ? now
        : {
            ...now,
            plan: assistPending(now) ? withoutProposal(now.plan) : now.plan,
            auto: assistPending(now) ? { ...now.auto, stamps: {} } : now.auto,
            assist: null,
          },
    );
    requestAnimationFrame(() => input.current?.focus());
  };

  return (
    <aside className="ap sa is-docked" aria-labelledby={titleId} inert={inert}>
      <header className="ap-head">
        <span className="ap-mark" aria-hidden="true">
          <Sparkle size={20} />
        </span>
        <div className="ap-titles">
          <h2 id={titleId} className="ap-title">
            {AW.assistant}
          </h2>
          <p className="ap-knows">{AW.knows(eventName, 'Seating')}</p>
        </div>
        {conversation && (
          <button type="button" className="ap-text" onClick={restart}>
            {AW.startAgain}
          </button>
        )}
        <button type="button" className="ap-close" aria-label={AW.close} onClick={close}>
          <Glyph name="clear" size={20} weight={2.2} />
        </button>
      </header>
      <div className="ap-body">
        <p className="ap-ai">
          <Glyph name="info" size={18} weight={2.2} />
          <span>{AW.aiLine}</span>
        </p>
        {offer === 'explainsOnly' && <p className="ap-explains">{AW.explainsOnly}</p>}
        {offer === 'questionsOnly' && (
          <div className="ap-credits">
            <p>{AW.draftingOff(untilWords(DRAFTS_BACK, SAMPLE_TODAY, LOCALE))}</p>
            {start.canBuy ? (
              <button
                type="button"
                className="ap-pill is-secondary"
                onClick={() => tell('Plan and billing has its own design.')}
              >
                {AW.addCredits}
              </button>
            ) : asked ? (
              <p className="ap-sent" role="status">
                <Glyph name="tick" size={18} weight={2.4} />
                <span>{AW.ownerSent(1)}</span>
              </p>
            ) : (
              <button type="button" className="ap-pill is-secondary" onClick={() => setAsked(true)}>
                {AW.askOwner}
              </button>
            )}
          </div>
        )}
        {!conversation && (offer === 'nobody' || offer === 'autoHas') && (
          <p className="sa-instead">
            <Glyph name="info" size={18} weight={2.2} />
            <span>{offer === 'nobody' ? SA.nobody : SA.autoHas}</span>
          </p>
        )}
        {conversation && (
          <ol className="ap-talk" aria-label={AW.assistant}>
            <li className="ap-turn">
              <p className="ap-question">
                <span className="visually-hidden">{AW.you}: </span>
                {question}
              </p>
              {working != null && (
                <p className="ap-working">
                  <span className="ap-dots" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                  {working}
                </p>
              )}
              {answering == null && assist != null && (
                <div className="ap-answer">
                  <span className="visually-hidden">{AW.answer}: </span>
                  <SeatCard assist={assist} fr={start.fr} />
                  <p className="ap-looked">
                    <span className="ap-looked-label">{AW.lookedAt}</span>{' '}
                    {lookedAtSeats(ui.plan, ui.tray, assist.over).map((label, at) => (
                      <span key={label}>
                        {at > 0 && <span aria-hidden="true">{' · '}</span>}
                        {at > 0 && <span className="visually-hidden">, </span>}
                        {label}
                      </span>
                    ))}
                  </p>
                </div>
              )}
            </li>
          </ol>
        )}
      </div>
      <footer className="ap-foot">
        {chipsShown && (
          <div className="sa-chips">
            <div className="sa-chip-row">
              {chips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className="sa-chip"
                  onClick={() => ask(chip, chipWords(chip, group))}
                >
                  <Sparkle size={14} />
                  {chipWords(chip, group)}
                </button>
              ))}
            </div>
            {cost != null && <p className="sa-cost">{cost}</p>}
          </div>
        )}
        <form
          className="ap-form"
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <textarea
            ref={input}
            className="ap-input"
            aria-label={AW.input}
            placeholder={AW.input}
            rows={2}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                send();
              }
            }}
          />
          <button type="submit" className="ap-pill is-primary" disabled={typed.trim() === ''}>
            {AW.ask}
          </button>
        </form>
        {assistPending(ui) && (
          <DemoOnly>
            <p>What a colleague does meanwhile</p>
            <div className="sa-demo">
              <button
                type="button"
                className="desk-text"
                onClick={() => set((now) => ({ ...changedEight(now), spoken: '' }))}
              >
                Priya takes Table 8’s last chair
              </button>
              <button
                type="button"
                className="desk-text"
                onClick={() => set((now) => proposedUi(now, PRIYA, PROPOSED_AT))}
              >
                Priya runs Auto-seat by group
              </button>
            </div>
          </DemoOnly>
        )}
      </footer>
    </aside>
  );
}
