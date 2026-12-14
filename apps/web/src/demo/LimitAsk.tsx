import { useEffect, useRef, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { offButton } from '../offButton.ts';
import { stillLimited } from './askLimited.ts';
import { type Ask, LW, type Owners, answerOf, mayAsk, notSentLine } from './limitReached.ts';
import './limitReached.css';

const SENDING_MS = 900;

/** Ask an owner in its four states. Both regions are in the page before they fill, so the change is announced. `limitUntil` is the server stand-in's end of the hour, while past the limit (sc-171229). */
export function AskOwner({
  start,
  offline,
  owners,
  limitUntil = null,
  onSent,
}: {
  start: Ask;
  offline: boolean;
  owners: Owners;
  limitUntil?: number | null;
  onSent?: () => void;
}) {
  const [ask, setAsk] = useState<Ask>(start);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function press(): void {
    if (!mayAsk(ask)) return;
    setAsk({ now: 'sending' });
    timer.current = window.setTimeout(() => {
      const now = Date.now();
      const answer = answerOf(
        offline,
        owners,
        limitUntil == null ? null : stillLimited(limitUntil, now),
        now,
      );
      setAsk(answer);
      if (answer.now === 'sent') onSent?.();
    }, SENDING_MS);
  }

  const sending = ask.now === 'sending';
  const notSent = notSentLine(ask);

  return (
    <div className="lr-ask">
      {ask.now !== 'sent' && (
        <button
          type="button"
          className={sending ? 'button is-busy' : 'button'}
          aria-busy={sending}
          {...offButton(sending, { dim: false })}
          onClick={press}
        >
          <span className="button-label">{LW.askOwner}</span>
        </button>
      )}
      <div role="status" aria-live="polite" className="lr-said">
        {ask.now === 'sent' && (
          <p className="lr-sent">
            <Glyph name="tick" size={16} weight={2.8} />
            {LW.sent[ask.owners]}
          </p>
        )}
      </div>
      <div role="alert" className="lr-said">
        {notSent != null && (
          <p className="desk-error">
            <Glyph name="clear" size={15} weight={2.6} />
            {notSent}
          </p>
        )}
      </div>
    </div>
  );
}

/** The server's two answers Ask an owner cannot reach by itself, switched in the demo only. */
export function AskSwitches({
  offline,
  owners,
  limited = false,
  onOffline,
  onOwners,
  onLimited,
}: {
  offline: boolean;
  owners: Owners;
  limited?: boolean;
  onOffline: (offline: boolean) => void;
  onOwners: (owners: Owners) => void;
  onLimited?: (limited: boolean) => void;
}) {
  return (
    <div className="lr-demo-only">
      <p>Stand-in for the server, in the demo only.</p>
      <label className="lr-switch">
        <input
          type="checkbox"
          checked={offline}
          onChange={(event) => onOffline(event.target.checked)}
        />
        Offline: the next press is not sent
      </label>
      <label className="lr-switch">
        <input
          type="checkbox"
          checked={owners === 'one'}
          onChange={(event) => onOwners(event.target.checked ? 'one' : 'several')}
        />
        The organisation has one owner
      </label>
      {onLimited != null && (
        <label className="lr-switch">
          <input
            type="checkbox"
            checked={limited}
            onChange={(event) => onLimited(event.target.checked)}
          />
          Past the hourly limit: refused with Retry-After 1140 s
        </label>
      )}
    </div>
  );
}
