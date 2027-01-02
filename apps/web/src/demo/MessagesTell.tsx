import { type RefObject, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../components/Glyph.tsx';
import { ChangeMessagePanel, ChangeSheetItem } from '../routes/app/events/ChangeNoticeItems.tsx';
import { type Told, MW, changeId, many } from './messages.ts';
import { useInbox } from './messagesContext.ts';
import { StoppedAbove, StoppedSlot } from './SendingStopped.tsx';
import { STOPPED_FOCUS, useSendingStopped } from './useSendingStopped.ts';

import {
  type Figures,
  type Flow,
  FIGURES_MS,
  READY,
  byName,
  changeFor,
  creditsWords,
  figuresArrive,
  guestsAffected,
  heldWords,
  lineWords,
  longerWords,
  pressSend,
  quietWords,
  sentWords,
  sheetOf,
  titleOf,
} from './messagesTell.ts';
import { SendPills } from './MessagesParts.tsx';
import { Dialog } from '../components/SettingsParts.tsx';
import type { Tell } from '../components/SettingsParts.tsx';

const TELL_AT = 'tell';

export interface Sent {
  allTold: boolean;
  note: string;
  figures: Figures;
}

/** Tell guests (sc-4330): Soirely's prepared line goes by every channel; the hosts' note goes on their page only. */
export function TellDialog({
  event,
  tell,
  changes,
  figures = null,
  flow: flowFirst = READY,
  note: noteFirst = '',
  onNotNow,
  onSent,
  before = null,
}: {
  /** The event's name, in view while the sheet scrolls: two events can share their dates (sc-219127). */
  event: string;
  tell: Tell;
  changes: readonly Told[];
  figures?: Figures | null;
  flow?: Flow;
  note?: string;
  onNotNow: () => void;
  onSent: (sent: Sent) => void;
  /** A change the save made beside the guests' message (sc-3780: Reply by moved with the start). */
  before?: string | null;
}) {
  const { t } = useTranslation();
  const noteId = useId();
  const hintId = useId();
  const peopleId = useId();
  const [note, setNote] = useState(noteFirst);
  const [flow, setFlow] = useState(flowFirst);
  const [seeing, setSeeing] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const stop = useSendingStopped('composer', TELL_AT);
  const send = useMemo<RefObject<HTMLElement | null>>(
    () => ({
      get current() {
        return (
          body.current?.closest('.desk-dialog')?.querySelector<HTMLElement>('.desk-nav-verb') ??
          null
        );
      },
    }),
    [],
  );
  const sheet = sheetOf(changes, figures);
  const shown = flow.figures === 'shown';
  const of = sheet.figures;
  const after = of.balance - of.credits;
  const waits = quietWords(of);
  const held = heldWords(of, t);
  const longer = longerWords(of);

  const clearRefusal = useRef(stop.clear);

  useEffect(() => {
    clearRefusal.current = stop.clear;
  });
  useEffect(() => () => clearRefusal.current(), []);

  useEffect(() => {
    if (stop.refusals === 0) return;
    body.current?.querySelector<HTMLElement>(`[data-focus="${STOPPED_FOCUS}"]`)?.focus();
  }, [stop.refusals]);

  useEffect(() => {
    if (flow.figures !== 'loading') return;

    const timer = window.setTimeout(() => setFlow(figuresArrive), FIGURES_MS);

    return () => window.clearTimeout(timer);
  }, [flow.figures]);

  return (
    <Dialog
      title={shown ? titleOf(sheet.figures) : MW.tellGuests}
      verb={MW.send}
      dismiss={MW.notNow}
      {...(flowFirst === READY ? {} : { first: send })}
      onDismiss={onNotNow}
      onConfirm={() => {
        if (stop.confirm()) return;
        const pressed = pressSend(flow);

        setFlow(pressed.flow);
        if (pressed.result === 'none') return;
        tell(pressed.result === 'allTold' ? MW.allTold : sentWords(sheet.figures));
        onSent({ allTold: pressed.result === 'allTold', note, figures: sheet.figures });
      }}
    >
      <div ref={body} className="mg-tell">
        <p className="mg-tell-event">{event}</p>
        <StoppedAbove stop={stop} />
        <StoppedSlot stop={stop} />
        {sheet.who != null && <p className="mg-tell-who">{sheet.who}</p>}
        <div className="mg-tell-figures" aria-busy={!shown}>
          <p className="mg-tell-label">{MW.sentBy}</p>
          {shown ? (
            <SendPills pills={of.pills} />
          ) : (
            <span className="mg-tell-shapes">
              <span className="skeleton-bar mg-tell-shape" />
              <span className="skeleton-bar mg-tell-shape" />
              <span className="skeleton-bar mg-tell-shape" />
            </span>
          )}
        </div>
        {!shown ? (
          <span className="skeleton-bar mg-tell-shape is-line" aria-hidden="true" />
        ) : (
          of.unreachable.length > 0 && (
            <div>
              <p className="mg-info">
                <Glyph name="info" size={15} weight={2.1} />
                {many('cannotBeReached', of.unreachable.length)}
              </p>
              <button
                type="button"
                className="desk-text"
                aria-expanded={seeing}
                aria-controls={peopleId}
                onClick={() => setSeeing((now) => !now)}
              >
                {MW.seeWho}
              </button>
              <ul id={peopleId} className="mg-tell-people" hidden={!seeing}>
                {byName(of.unreachable).map((person) => (
                  <li key={person.name}>
                    <span className="mg-tell-name">{person.name}</span>
                    <span className="mg-tell-hint">{person.why.join(' · ')}</span>
                  </li>
                ))}
              </ul>
            </div>
          )
        )}
        {before != null && <p className="mg-tell-who">{before}</p>}
        <div className="mg-tell-part">
          <p className="mg-tell-label">{MW.message}</p>
          {sheet.parts == null ? (
            <ChangeMessagePanel lines={sheet.lines} />
          ) : (
            sheet.parts.map((part) => (
              <ChangeSheetItem
                key={part.heading}
                heading={part.heading}
                audience={guestsAffected(part.guests)}
              >
                <ChangeMessagePanel lines={part.lines} />
              </ChangeSheetItem>
            ))
          )}
          {sheet.hints.map((hint) => (
            <p key={hint} className="mg-tell-hint">
              {hint}
            </p>
          ))}
        </div>
        <div className="mg-tell-part">
          <label htmlFor={noteId} className="mg-tell-label">
            {MW.noteForGuests}
            <span className="mg-optional">{MW.optional}</span>
          </label>
          <textarea
            id={noteId}
            className="mg-tell-note"
            rows={1}
            value={note}
            aria-describedby={hintId}
            onChange={(event) => setNote(event.target.value)}
          />
          <p id={hintId} className="mg-tell-hint">
            {MW.noteHint}
          </p>
        </div>
        <div className="mg-tell-cost" aria-busy={!shown}>
          {!shown ? (
            <span className="skeleton-bar mg-tell-shape is-line" />
          ) : (
            of.credits > 0 && (
              <p className="mg-tell-credits">
                {creditsWords(of)}
                {longer != null && (
                  <>
                    <br />
                    {longer}
                  </>
                )}
                {held == null && (
                  <>
                    <br />
                    {many('balanceAfter', after)}
                  </>
                )}
              </p>
            )
          )}
          {shown && held != null && (
            <p className="mg-tell-wait is-held">
              <Glyph name="clock" size={15} weight={2.2} />
              {held}
            </p>
          )}
          {shown && waits != null && (
            <p className="mg-tell-wait">
              <Glyph name="clock" size={15} weight={2.2} />
              {waits}
            </p>
          )}
          {flow.line === 'early' && (
            <p key={flow.presses} className="mg-tell-hint" role="status">
              {lineWords(flow.line)}
            </p>
          )}
          {flow.line != null && flow.line !== 'early' && (
            <p key={flow.presses} className="mg-tell-hint is-wrong" role="alert">
              <Glyph name="alert" size={15} weight={2.2} />
              {lineWords(flow.line)}
            </p>
          )}
        </div>
      </div>
    </Dialog>
  );
}

/** Guests have not been told yet: on the event's Overview under the cover, and at the head of Messages' list. */
export function UntoldCard({
  items,
  onTell,
  onDismiss,
}: {
  items: readonly Told[];
  onTell: () => void;
  onDismiss: () => void;
}) {
  const titleId = useId();

  return (
    <section className="mg-untold" aria-labelledby={titleId}>
      <h2 id={titleId} className="mg-untold-title">
        <Glyph name="alert" size={16} weight={2.2} />
        {MW.notTold}
      </h2>
      <ul className="mg-untold-list">
        {items.map((change) => (
          <li key={change.item}>{change.item}</li>
        ))}
      </ul>
      <div className="mg-acts">
        <button type="button" className="desk-text" onClick={onTell}>
          {MW.tellThem}
        </button>
        <button type="button" className="desk-text is-quiet" onClick={onDismiss}>
          {MW.dismiss}
        </button>
      </div>
    </section>
  );
}

export function UntoldBanner() {
  const { act, eventName, focus, tell, inbox } = useInbox();
  const [telling, setTelling] = useState(false);

  return (
    <>
      <UntoldCard
        items={inbox.untold}
        onTell={() => setTelling(true)}
        onDismiss={() => {
          act({ kind: 'untold', untold: [] });
          tell(MW.dismissed);
          focus('title');
        }}
      />
      {telling && (
        <TellDialog
          event={eventName}
          tell={tell}
          changes={inbox.untold}
          onNotNow={() => setTelling(false)}
          onSent={(sent) => {
            setTelling(false);
            act({
              kind: 'tellSent',
              untold: [],
              out: sent.allTold
                ? null
                : changeFor(inbox.untold, sent.figures, sent.note, changeId(inbox)),
            });
            focus('title');
          }}
        />
      )}
    </>
  );
}
