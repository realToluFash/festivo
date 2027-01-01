import { formatEventDate } from '@soirely/domain';
import { type ReactNode, type RefObject, useContext, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useParams } from 'react-router';

import { ActionPair } from '../components/ActionPair.tsx';
import '../components/PersonalisationParts.css';
import { AskAlert } from '../components/SettingsParts.tsx';
import { useTitleUnder } from '../deskNavForm.ts';
import { dateLocale } from '../i18n/index.ts';
import { LayersContext, useDeskDialog } from '../layers.ts';
import { offButton } from '../offButton.ts';
import { sampleEvent } from './events.ts';

/** Which event is about to change: a long name gives way on screen, the date never does, and both are read in full. */
function EventLine({ id }: { id: string }) {
  const event = sampleEvent(useParams().id);
  if (event == null) return null;

  return (
    <p id={id} className="qa-event">
      <span className="qa-event-name">{event.name}</span>
      <span className="qa-event-day">
        {` · ${formatEventDate(event.startsAt, event.timeZone, dateLocale(), false)}`}
      </span>
    </p>
  );
}

interface DialogProps {
  title: string;
  forEvent?: boolean;
  /** None for a list, where the verb is the one way out. */
  dismiss?: string;
  /** Null once nothing more can be saved: the way out is all that is left. */
  verb: string | null;
  /** The verb's words while it is out; the way out and Escape wait with it. */
  busy?: string | undefined;
  first?: RefObject<HTMLElement | null>;
  onDismiss: () => void;
  onConfirm: () => void;
  children: ReactNode;
}

export function AnswersDialog(props: DialogProps) {
  const { host } = useContext(LayersContext);

  return host == null ? null : createPortal(<DialogBox {...props} />, host);
}

function DialogBox({
  title,
  forEvent = false,
  dismiss,
  verb,
  busy,
  first,
  onDismiss,
  onConfirm,
  children,
}: DialogProps) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const none = useRef<HTMLElement>(null);
  const out = useRef<HTMLButtonElement>(null);
  const waits = busy != null;
  const covered = useDeskDialog(box, first ?? none, onDismiss, waits);
  const heading = useRef<HTMLHeadingElement>(null);
  const under = useTitleUnder(heading, title);

  // Save goes with the permission, and it held the focus.
  useEffect(() => {
    if (verb == null) out.current?.focus();
  }, [verb]);

  return (
    <>
      <div className="dialog-scrim" aria-hidden="true" />
      <div
        ref={box}
        className="desk-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={forEvent ? `${id}-event` : undefined}
        tabIndex={-1}
        inert={covered}
      >
        <div className={forEvent ? 'qa-head has-event' : 'qa-head'}>
          <ActionPair
            className={under ? 'desk-nav is-under' : 'desk-nav'}
            stacks={false}
            dismiss={
              dismiss == null ? (
                <span className="desk-nav-cancel is-none" aria-hidden="true">
                  {verb}
                </span>
              ) : (
                <button
                  ref={out}
                  type="button"
                  className={waits ? 'desk-nav-cancel pers-waits' : 'desk-nav-cancel'}
                  {...offButton(waits, { dim: false })}
                  onClick={onDismiss}
                >
                  {dismiss}
                </button>
              )
            }
            between={
              <h2 ref={heading} id={`${id}-title`} className="desk-nav-title">
                {title}
              </h2>
            }
            confirm={
              verb == null ? (
                <span className="desk-nav-cancel is-none" aria-hidden="true">
                  {dismiss}
                </span>
              ) : (
                <button
                  type="button"
                  className={waits ? 'desk-nav-verb pers-saving' : 'desk-nav-verb'}
                  aria-busy={waits || undefined}
                  {...offButton(waits, { dim: false })}
                  onClick={onConfirm}
                >
                  {waits && <span className="pers-spin" aria-hidden="true" />}
                  {busy ?? verb}
                </button>
              )
            }
          />
          {forEvent && <EventLine id={`${id}-event`} />}
        </div>
        <div className="desk-dialog-body">{children}</div>
      </div>
    </>
  );
}

interface AskProps {
  title: string;
  /** Whole, in every state: the pair's only identity here. */
  question: string;
  line: string;
  /** Takes the line's place, since the line would no longer be true. */
  failed: string | null;
  keep: string;
  go: string | null;
  busy: string | undefined;
  onKeep: () => void;
  onGo: () => void;
}

export function RemoveAsk(props: AskProps) {
  const { host } = useContext(LayersContext);

  return host == null ? null : createPortal(<AskBox {...props} />, host);
}

function AskBox({ title, question, line, failed, keep, go, busy, onKeep, onGo }: AskProps) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const way = useRef<HTMLButtonElement>(null);
  const waits = busy != null;
  useDeskDialog(box, way, onKeep, waits);

  useEffect(() => {
    if (go == null) way.current?.focus();
  }, [go]);

  return (
    <>
      <div className="dialog-scrim is-over" aria-hidden="true" />
      <div
        ref={box}
        className="desk-ask"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-question ${id}-line`}
      >
        <h2 id={`${id}-title`}>{title}</h2>
        <p id={`${id}-question`} className="qa-which">
          {question}
        </p>
        {failed == null ? (
          <p id={`${id}-line`}>{line}</p>
        ) : (
          <AskAlert id={`${id}-line`}>{failed}</AskAlert>
        )}
        <ActionPair
          className="desk-ask-pair qa-ask-pair"
          stacks={false}
          dismiss={
            <button
              ref={way}
              type="button"
              className={waits ? 'desk-text desk-ask-keep is-waits' : 'desk-text desk-ask-keep'}
              {...offButton(waits, { dim: false })}
              onClick={onKeep}
            >
              {keep}
            </button>
          }
          confirm={
            go != null && (
              <button
                type="button"
                className={waits ? 'button qa-remove is-busy' : 'button qa-remove'}
                aria-busy={waits || undefined}
                {...offButton(waits, { dim: false })}
                onClick={onGo}
              >
                {waits && <span className="pers-spin" aria-hidden="true" />}
                {busy ?? go}
              </button>
            )
          }
        />
      </div>
    </>
  );
}
