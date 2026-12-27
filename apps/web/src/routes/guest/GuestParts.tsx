import type { GuestAnswer } from '@soirely/api-client';
import { type ReactNode, useId } from 'react';

import { Glyph } from '../../components/Glyph.tsx';
import { dateLocale } from '../../i18n/index.ts';
import { offButton } from '../../offButton.ts';

export function TextAction({
  children,
  off = false,
  busy = false,
  ink = false,
  icon,
  focus,
  describedBy,
  onClick,
}: {
  children: ReactNode;
  off?: boolean;
  busy?: boolean;
  ink?: boolean;
  icon?: ReactNode;
  focus?: string;
  describedBy?: string;
  onClick?: () => void;
}) {
  return (
    <button
      className={`gp-text${ink ? ' is-ink' : ''}${off ? ' is-off' : ''}`}
      type="button"
      data-focus={focus}
      aria-describedby={describedBy}
      aria-busy={busy || undefined}
      {...offButton(off || busy, { dim: false })}
      onClick={onClick}
    >
      {busy ? <span className="gp-spinner is-small" aria-hidden="true" /> : icon}
      <span>{children}</span>
    </button>
  );
}

export function Filled({
  children,
  busy,
  focus,
  wraps = false,
  onClick,
}: {
  children: ReactNode;
  busy: boolean;
  focus?: string;
  /** A label that may run to two lines or more, never cut (sc-3969's Stop emails). */
  wraps?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className={wraps ? 'gp-filled is-wraps' : 'gp-filled'}
      type="button"
      data-focus={focus}
      aria-busy={busy}
      {...offButton(busy, { dim: false })}
      onClick={onClick}
    >
      {busy && <span className="gp-spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function Notice({
  kind,
  alert = kind === 'broken',
  action,
  className,
  children,
}: {
  kind: 'broken' | 'attention';
  alert?: boolean;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`gp-notice is-${kind}${className == null ? '' : ` ${className}`}`}
      role={alert ? 'alert' : 'status'}
    >
      <span className="gp-notice-mark" aria-hidden="true">
        {kind === 'broken' && <Glyph name="clear" size={14} weight={3} />}
      </span>
      {action == null ? (
        <p>{children}</p>
      ) : (
        <div className="gp-unsaved-words">
          <p>{children}</p>
          {action}
        </div>
      )}
    </div>
  );
}

export function readerZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

export function format(at: string, timeZone: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(dateLocale(), { timeZone, ...options }).format(new Date(at));
}

/** A calendar day the event set, such as Reply by, written for the reader's locale with no zone to move it. */
export function wallDayOf(day: string): string {
  return dayOf(`${day}T12:00:00Z`, 'UTC');
}

/** The day an answer was given, in the event's zone, written for the reader's locale. */
export function dayOf(at: string, timeZone: string): string {
  return format(at, timeZone, { weekday: 'long', month: 'long', day: 'numeric' });
}

/** sc-3950: the optional box on Check and send, unticked by default; Send my answer never checks it, and a press while sending keeps it as it was. */
export function WhatsAppBox({
  label,
  hint,
  ticked,
  busy,
  onTick,
}: {
  label: string;
  hint: string;
  ticked: boolean;
  busy: boolean;
  onTick: () => void;
}) {
  const id = useId();

  return (
    <label className="gp-wa">
      <span className="gp-wa-box">
        <input
          type="checkbox"
          className="gp-wa-input"
          checked={ticked}
          data-focus="whatsApp"
          aria-labelledby={`${id}-label`}
          aria-describedby={`${id}-hint`}
          aria-disabled={busy || undefined}
          onChange={onTick}
        />
        {ticked && <Glyph name="tick" size={16} weight={3} className="gp-wa-tick" />}
      </span>
      <span className="gp-wa-words">
        <span id={`${id}-label`} className="gp-wa-label">
          {label}
        </span>
        <span id={`${id}-hint`} className="gp-wa-hint">
          {hint}
        </span>
      </span>
    </label>
  );
}

const KEBAB = { coming: 'coming', notComing: 'not-coming', maybe: 'not-sure' } as const;

/** The answer's mark (replyStates): a tick on a disc, a bar on a grey disc, a question in a ring; beside its words, so hidden. */
export function Mark({
  answer,
  size = 28,
  cover = false,
}: {
  answer: GuestAnswer;
  size?: 20 | 28;
  cover?: boolean;
}) {
  return (
    <span
      className={`gp-mark is-${KEBAB[answer]} is-${size}${cover ? ' on-cover' : ''}`}
      aria-hidden="true"
    >
      {answer === 'coming' && <Glyph name="tick" size={Math.round(size * 0.6)} weight={3} />}
      {answer === 'notComing' && <span className="gp-bar" />}
      {answer === 'maybe' && '?'}
    </span>
  );
}

export function Pencil() {
  return (
    <svg
      className="gp-line"
      width={15}
      height={15}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      strokeWidth={2.2}
    >
      <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" />
    </svg>
  );
}
