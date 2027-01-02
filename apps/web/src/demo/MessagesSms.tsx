import { Glyph } from '../components/Glyph.tsx';
import { SmsReachDetails } from '../routes/app/events/MessagesChannels.tsx';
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

export function SmsReachNamed({
  line,
  names,
}: {
  line: string | null;
  names: readonly Untellable[];
}) {
  return (
    <SmsReachDetails
      line={line == null ? null : <SmsReach line={line} />}
      guests={names.map((one) => ({ id: one.name, words: [one.name, ...one.why].join(' · ') }))}
      seeAll={(count) => filled(MW.seeAll, { count })}
    />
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
