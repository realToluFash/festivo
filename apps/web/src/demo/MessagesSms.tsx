import { useId, useRef, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { type Closed, shutsNote } from './cannotText.ts';
import { CTW } from './cannotTextWords.ts';
import { type Untellable, MW, filled } from './messages.ts';
import type { Hour } from './messagesSms.ts';
import { SW } from './messagesSmsWords.ts';
import { WhereGlyph } from './MessagesParts.tsx';
import './messagesSms.css';

/** SMS's reach line (sc-3946), whenever SMS is ticked, above WhatsApp's: its mark, then who it reaches and who it can't. */
export function SmsReach({ line }: { line: string | null }) {
  if (line == null) return null;

  return (
    <p className="mg-wa-reach">
      <WhereGlyph where="sms" size={15} />
      <span>{line}</span>
    </p>
  );
}

const NAMED = 2;

/** The reach line with the guests in countries Soirely cannot text named under it (sc-201616): one status, there before it has words, so SMS ticked or a guest added is read out. */
export function SmsReachNamed({
  line,
  names,
}: {
  line: string | null;
  names: readonly Untellable[];
}) {
  const [all, setAll] = useState(false);
  const status = useRef<HTMLDivElement>(null);
  const statusId = useId();
  const more = names.length > NAMED;
  const open = all && more;

  return (
    <div className={line == null ? 'mg-sms-named is-empty' : 'mg-sms-named'}>
      <div ref={status} id={statusId} role="status" tabIndex={-1}>
        <SmsReach line={line} />
        {line != null && names.length > 0 && (
          <div className="mg-cant">
            {(open ? names : names.slice(0, NAMED)).map((one) => (
              <p key={one.name}>{[one.name, ...one.why].join(' · ')}</p>
            ))}
          </div>
        )}
      </div>
      {line != null && more && !open && (
        <button
          type="button"
          className="desk-text"
          aria-controls={statusId}
          onClick={() => {
            setAll(true);
            status.current?.focus();
          }}
        >
          {filled(MW.seeAll, { count: names.length })}
        </button>
      )}
    </div>
  );
}

/** The one line saying how many wait for 09:00 their time, shown only when something waits. */
export function SmsWait({ line }: { line: string | null }) {
  if (line == null) return null;

  return (
    <p className="mg-sms-wait">
      <Glyph name="clock" size={15} weight={2.2} />
      {line}
    </p>
  );
}

export function SmsShuts({
  closed = [],
  closes,
}: {
  closed: Closed | undefined;
  closes: Closed | undefined;
}) {
  return closes == null ? null : <p className="mg-sms-clock">{shutsNote(closed, closes)}</p>;
}

/** The demo's clock for `checkNow`: the hour the sample is read at, which the product takes from the device. */
export function SmsClock({ hour }: { hour: Hour | undefined }) {
  if (hour == null || hour === 'quiet') return null;

  return <p className="mg-sms-clock">{hour === 'live' ? SW.liveAtNight : CTW.early}</p>;
}
