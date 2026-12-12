import { type FocusEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';

import { Ask, RowWords } from '../components/SettingsParts.tsx';
import type { Guest } from './guests.ts';
import { MarkLead } from './GuestsParts.tsx';
import { RMW, type Removing, UNDO_SECONDS, nextCount } from './guestRemove.ts';
import { goesWith } from './guestRemoveRows.ts';
import './guestRemove.css';

/** sc-3774: "Remove {full name}?" naming what goes with them; Keep on the list first. A refusal takes the question's place with its one way back. */
export function RemoveAsk({
  guest,
  removing,
  onKeep,
  onRemove,
  onBack,
}: {
  guest: Guest;
  removing: Removing;
  onKeep: () => void;
  onRemove: () => void;
  onBack: () => void;
}) {
  const id = useId();

  if (removing.refused != null)
    return (
      <Ask
        title={RMW.title(guest.name)}
        line={
          removing.refused === 'arrived'
            ? RMW.justArrived(guest.name)
            : removing.refused === 'companionArrived'
              ? RMW.companionJustArrived(guest.name)
              : RMW.alreadyRemoved(guest.name)
        }
        keep={removing.refused === 'gone' ? RMW.backToGuests : RMW.backToDetails}
        onKeep={onBack}
      >
        <span className="gr-ask" hidden />
      </Ask>
    );

  return (
    <Ask
      title={RMW.title(guest.name)}
      line={RMW.goes}
      keep={RMW.keep}
      go={RMW.go}
      red={false}
      describedBy={`${id}-goes ${id}-sent`}
      onKeep={onKeep}
      onGo={onRemove}
    >
      <ul id={`${id}-goes`} className="desk-rows gs-rows gr-goes gr-ask">
        {goesWith(guest).map((row) => (
          <li key={row.key} className="desk-row">
            <MarkLead reply={row.reply} />
            <RowWords title={row.title} lines={row.lines} />
          </li>
        ))}
      </ul>
      <p id={`${id}-sent`}>{RMW.nothingSent}</p>
    </Ask>
  );
}

/** The house bottom message: what was done, with Undo. The 10 seconds count only while focus and the pointer are both off it, and start again from 10 when they leave. */
export function UndoMessage({
  children,
  focusOnMount = false,
  onUndo,
  onGone,
}: {
  children: ReactNode;
  focusOnMount?: boolean;
  onUndo: () => void;
  onGone: () => void;
}) {
  const [left, setLeft] = useState(UNDO_SECONDS);
  const focused = useRef(false);
  const pointed = useRef(false);
  const gone = useRef(onGone);
  const undo = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    gone.current = onGone;
  }, [onGone]);

  useEffect(() => {
    if (focusOnMount) undo.current?.focus();
    const timer = window.setInterval(
      () => setLeft((was) => nextCount(was, focused.current || pointed.current)),
      1000,
    );

    return () => window.clearInterval(timer);
  }, [focusOnMount]);

  useEffect(() => {
    if (left === 0) gone.current();
  }, [left]);

  function blurred(event: FocusEvent<HTMLDivElement>): void {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    focused.current = false;
  }

  return (
    <div
      className="toast gr-undo"
      role="status"
      onPointerEnter={() => {
        pointed.current = true;
      }}
      onPointerLeave={() => {
        pointed.current = false;
      }}
      onFocus={() => {
        focused.current = true;
      }}
      onBlur={blurred}
    >
      <p className="toast-words">
        {children}
        <span className="visually-hidden"> {RMW.undoOpen}</span>
      </p>
      <span className="gr-count" aria-hidden="true">
        {RMW.secondsLeft(left)}
      </span>
      <button ref={undo} type="button" className="toast-undo" data-focus="undo" onClick={onUndo}>
        {RMW.undo}
      </button>
    </div>
  );
}
