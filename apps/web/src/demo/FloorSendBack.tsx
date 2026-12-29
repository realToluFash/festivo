import { SENT_BACK_REASONS, type SentBackReason } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { useDialogKeys } from '../dialogFocus.ts';
import {
  type FloorSeat,
  type FloorState,
  type FloorTableRow,
  FW,
  OPEN_SEAT,
  OPEN_TABLE,
  floorStateOf,
  floorTables,
  markSentBack,
  servedAt,
} from './floorSendBack.ts';
import '../routes/public/floor.css';
import './floorSendBack.css';

interface Sent {
  table: string;
  seat: number;
  line: string;
}

/** Floor in a phone browser, held still while Send back is open (sc-216357). */
export function FloorSendBack() {
  const [params] = useSearchParams();
  const state = floorStateOf(params.get('state'));

  return <FloorAt key={state} state={state} />;
}

function FloorAt({ state }: { state: FloorState }) {
  const [tables, setTables] = useState(floorTables);
  const [open, setOpen] = useState<string | null>(state === 'list' ? null : OPEN_TABLE);
  const [sending, setSending] = useState<FloorSeat | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [said, setSaid] = useState('');
  const opener = useRef<HTMLButtonElement | null>(null);
  const first = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = tables.find((one) => one.id === open) ?? null;

  useEffect(() => {
    if (state !== 'sendBack') return;

    // Two frames on, the opened page has gone to its top and taken its focus.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        first.current?.scrollIntoView({ block: 'center' });
        first.current?.click();
      });
    });

    return () => cancelAnimationFrame(frame);
  }, [state]);

  function sendBack(reason: SentBackReason): void {
    if (shown == null || sending == null) return;
    const line = FW.sent(sending.name, sending.dish, FW.reason[reason]);

    setTables(markSentBack(tables, shown.id, sending.seat, reason));
    setSent({ table: shown.id, seat: sending.seat, line });
    setSaid(`${line}. ${FW.undoUntil}`);
    setSending(null);
    heading.current?.focus();
  }

  function undo(): void {
    if (sent == null) return;
    setTables(markSentBack(tables, sent.table, sent.seat, null));
    setSent(null);
    setSaid(FW.undone);
    heading.current?.focus();
  }

  const undoLine = (
    <div className={sent == null ? 'flr-undo' : 'flr-undo is-shown'}>
      {sent != null && (
        <>
          <div className="flr-undo-words">
            <p className="flr-strong">{sent.line}</p>
            <p>{FW.undoUntil}</p>
          </div>
          <button
            type="button"
            className="flr-undo-button"
            aria-label={FW.undoLine(sent.line)}
            onClick={undo}
          >
            <Glyph name="undo" size={16} />
            <span aria-hidden="true">{FW.undo}</span>
          </button>
        </>
      )}
    </div>
  );

  return (
    <main id="content" className="flr">
      <p className="visually-hidden" role="status">
        {said}
      </p>
      {shown == null ? (
        <List tables={tables} undoLine={undoLine} heading={heading} onOpen={setOpen} />
      ) : (
        <TableView
          key={shown.id}
          table={shown}
          undoLine={undoLine}
          heading={heading}
          first={first}
          onClose={() => setOpen(null)}
          onSendBack={(seat, button) => {
            opener.current = button;
            setSending(seat);
          }}
        />
      )}
      {shown != null && sending != null && (
        <SendBackSheet
          seat={sending}
          table={shown.name}
          onSend={sendBack}
          onCancel={() => {
            setSending(null);
            opener.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </main>
  );
}

function List({
  tables,
  undoLine,
  heading,
  onOpen,
}: {
  tables: readonly FloorTableRow[];
  undoLine: React.ReactNode;
  heading: React.RefObject<HTMLHeadingElement | null>;
  onOpen: (id: string) => void;
}) {
  return (
    <div className="flr-list">
      <div className="flr-head">
        <h1 ref={heading} tabIndex={-1}>
          {FW.floor}
        </h1>
        <p className="flr-quiet">{FW.line}</p>
      </div>
      {undoLine}
      {[true, false].map((yours) => (
        <section key={String(yours)} className="flr-part">
          <h2>{yours ? FW.yours : FW.other}</h2>
          <ul className="flr-rows">
            {tables
              .filter((one) => one.yours === yours)
              .map((one) => (
                <li key={one.id}>
                  <Row table={one} onPress={() => onOpen(one.id)} />
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Row({ table, onPress }: { table: FloorTableRow; onPress: () => void }) {
  return (
    <button type="button" className="flr-row" onClick={onPress}>
      <span className="flr-row-lines">
        <span className="flr-wrap">
          <span className="flr-name">{table.name}</span>
          {!table.yours && <span className="flr-quiet">{FW.otherSection}</span>}
        </span>
        <TableWord table={table} />
        <span className="flr-wrap flr-quiet">
          <span>{FW.count(servedAt(table), table.seats.length)}</span>
          <span>{FW.covers(table.seats.length)}</span>
        </span>
      </span>
      <Glyph name="chevron" size={20} />
    </button>
  );
}

function TableWord({ table }: { table: FloorTableRow }) {
  return <WordLine served={servedAt(table) === table.seats.length} />;
}

function WordLine({ served }: { served: boolean }) {
  return (
    <span className="flr-word">
      <span className={`flr-shape ${served ? 'is-filled' : 'is-ring'}`} aria-hidden="true" />
      <span>{served ? FW.served : FW.toServe}</span>
    </span>
  );
}

function TableView({
  table,
  undoLine,
  heading,
  first,
  onClose,
  onSendBack,
}: {
  table: FloorTableRow;
  undoLine: React.ReactNode;
  heading: React.RefObject<HTMLHeadingElement | null>;
  first: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onSendBack: (seat: FloorSeat, button: HTMLButtonElement) => void;
}) {
  const section = table.yours ? 'Section B' : FW.otherSection;

  useEffect(() => heading.current?.focus(), [heading]);

  return (
    <div className="flr-table">
      <div className="flr-head">
        <button type="button" className="flr-back" onClick={onClose}>
          <Glyph name="back" size={22} />
          <span>{FW.floor}</span>
        </button>
        <h1 ref={heading} className="flr-title" tabIndex={-1}>
          {table.name}
        </h1>
        <TableWord table={table} />
        <p className="flr-quiet">{`${FW.covers(table.seats.length)} · ${section}`}</p>
      </div>
      {undoLine}
      <section className="flr-part">
        <h3>{FW.seats}</h3>
        <ul className="flr-seats">
          {table.seats.map((seat) => (
            <li key={seat.seat}>
              <Seat
                seat={seat}
                mayWrite={table.yours}
                button={seat.seat === OPEN_SEAT ? first : undefined}
                onSendBack={(button) => onSendBack(seat, button)}
              />
            </li>
          ))}
        </ul>
      </section>
      <p className="flr-card flr-strong">
        {FW.onIt(section, table.yours ? 'Bisi Adeyemi' : 'Tomi Ade')}
      </p>
    </div>
  );
}

function Seat({
  seat,
  mayWrite,
  button,
  onSendBack,
}: {
  seat: FloorSeat;
  mayWrite: boolean;
  button: React.RefObject<HTMLButtonElement | null> | undefined;
  onSendBack: (button: HTMLButtonElement) => void;
}) {
  return (
    <div className="flr-seat">
      <span className="flr-badge" aria-hidden="true">
        {seat.seat}
      </span>
      <div className="flr-seat-lines">
        <div className="flr-wrap">
          <span className="flr-strong">{seat.name}</span>
          <span className="flr-quiet">{FW.seat(seat.seat)}</span>
        </div>
        <p>{seat.dish}</p>
        <WordLine served />
        {seat.sentBack != null && (
          <div className="flr-owed">
            <p>{FW.owed(FW.reason[seat.sentBack], seat.dish)}</p>
            <WordLine served={false} />
          </div>
        )}
        {mayWrite && seat.sentBack == null && (
          <button
            ref={button}
            type="button"
            className="flr-button"
            onClick={(event) => onSendBack(event.currentTarget)}
          >
            {FW.sendBack}
          </button>
        )}
      </div>
    </div>
  );
}

function SendBackSheet({
  seat,
  table,
  onCancel,
  onSend,
}: {
  seat: FloorSeat;
  table: string;
  onCancel: () => void;
  onSend: (reason: SentBackReason) => void;
}) {
  const [reason, setReason] = useState<SentBackReason | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  useDialogKeys(dialog, onCancel, false);
  useEffect(() => title.current?.focus(), []);

  return (
    <>
      <div className="flr-scrim" aria-hidden="true" onClick={onCancel} />
      <div
        ref={dialog}
        className="flr-sheet fsb-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fsb-title"
      >
        <h2 id="fsb-title" ref={title} tabIndex={-1}>
          {FW.title(seat.dish)}
        </h2>
        <p className="flr-quiet">{FW.who(seat.name, table)}</p>
        <div role="radiogroup" aria-labelledby="fsb-title" className="flr-reasons">
          {SENT_BACK_REASONS.map((one) => (
            <label key={one} className="flr-reason">
              <input
                type="radio"
                name="fsb-reason"
                checked={reason === one}
                onChange={() => setReason(one)}
              />
              <span>
                <span className="flr-strong">{FW.reason[one]}</span>
                {one === 'allergyConcern' && (
                  <span className="flr-quiet flr-reason-hint">{FW.alertsLead}</span>
                )}
              </span>
            </label>
          ))}
        </div>
        <div className="flr-sheet-actions">
          <button type="button" className="flr-button" onClick={onCancel}>
            {FW.cancel}
          </button>
          <button
            type="button"
            className="flr-button flr-primary"
            disabled={reason == null}
            onClick={() => reason != null && onSend(reason)}
          >
            {FW.sendBack}
          </button>
        </div>
      </div>
    </>
  );
}
