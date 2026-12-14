import { type ReactNode, useEffect, useRef, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { offButton } from '../offButton.ts';
import { MW } from './messages.ts';
import { useInbox } from './messagesContext.ts';
import { SAMPLE_RETRY_AFTER, askLiftsAt, stillLimited } from './askLimited.ts';
import {
  type Billing,
  type Waits,
  WW,
  askNotSentWords,
  askedWords,
  billingOf,
  ownersOf,
} from './messagesWaits.ts';
import './messagesWaits.css';

const ASKING_MS = 600;

/** The check's too-few-credits part (sc-3963): what goes either way, what waits, and the ways past. */
export function WaitBlock({
  waits,
  off = false,
  onGo,
}: {
  waits: Waits;
  off?: boolean;
  /** The check's own Send, so a way past is refused wherever the check's Send is (sc-156159). */
  onGo?: (() => void) | undefined;
}) {
  const { act } = useInbox();
  const way = waits.way;

  return (
    <div className="mg-waits">
      {waits.either && (
        <p className="mg-waits-either">
          <Glyph name="mail" size={15} weight={2} />
          {WW.eitherWay}
        </p>
      )}
      {waits.lines.map((line) => (
        <p key={line} className="mg-waits-line">
          <Glyph name="clock" size={15} weight={2.2} />
          {line}
        </p>
      ))}
      <WaysPast>
        {way != null && (
          <button
            type="button"
            className="button mg-waits-without"
            {...offButton(off)}
            onClick={() => {
              act({ kind: 'draft', draft: { ticks: way.ticks } });
              if (onGo == null) act({ kind: 'press' });
              else onGo();
            }}
          >
            {way.word}
          </button>
        )}
      </WaysPast>
    </div>
  );
}

/** sc-114844's ways past for the reader's role, after any Send without: Add credits with billing.manage, Ask an owner without it. */
export function WaysPast({
  children = null,
  asked = false,
  onAsked,
}: {
  children?: ReactNode;
  /** The owners were already asked from this card, so the way past opens on the sent line. */
  asked?: boolean;
  onAsked?: () => void;
}) {
  const { tell, to } = useInbox();
  const billing = billingOf(to.state);

  return (
    <div className="mg-waits-past">
      {children}
      {billing === 'add' ? (
        <button
          type="button"
          className="desk-text"
          onClick={() => tell(`${MW.addCredits} has its own design.`)}
        >
          {MW.addCredits}
        </button>
      ) : (
        <AskOwner start={asked ? 'sent' : billing} owners={ownersOf(to.state)} onSent={onAsked} />
      )}
    </div>
  );
}

/** Ask an owner, for a member without billing.manage (sc-3963): the owners sent the link, or Not sent and try again; past the hourly limit, the minute it can go again (sc-171229). */
export function AskOwner({
  start,
  owners,
  onSent,
}: {
  start: Exclude<Billing, 'add'>;
  owners: number;
  onSent?: (() => void) | undefined;
}) {
  const { focus } = useInbox();
  const [opened] = useState(Date.now);
  const limit = start === 'limited' ? opened + Number(SAMPLE_RETRY_AFTER) * 1000 : null;
  const [billing, setBilling] = useState<Billing>(start === 'limited' ? 'failed' : start);
  const [liftsAt, setLiftsAt] = useState(() =>
    start === 'limited' ? askLiftsAt(SAMPLE_RETRY_AFTER, opened) : null,
  );
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function ask(): void {
    if (billing === 'asking') return;
    setBilling('asking');
    setLiftsAt(null);
    timer.current = window.setTimeout(() => {
      const now = Date.now();
      const retryAfter = limit == null ? null : stillLimited(limit, now);
      if (retryAfter != null) {
        setLiftsAt(askLiftsAt(retryAfter, now));
        setBilling('failed');
        return;
      }
      setBilling('sent');
      onSent?.();
      focus('asked');
    }, ASKING_MS);
  }

  if (billing === 'sent')
    return (
      <p className="mg-waits-asked" role="status" tabIndex={-1} data-focus="asked">
        <Glyph name="tick" size={15} weight={2.8} />
        {askedWords(owners)}
      </p>
    );

  return (
    <div className="mg-waits-ask">
      <button
        type="button"
        className={billing === 'asking' ? 'desk-text is-busy' : 'desk-text'}
        aria-busy={billing === 'asking'}
        {...offButton(billing === 'asking', { dim: false })}
        onClick={ask}
      >
        {WW.askOwner}
      </button>
      {billing === 'failed' && (
        <p className="desk-error" role="alert">
          <Glyph name="alert" size={15} weight={2.3} />
          {askNotSentWords(liftsAt)}
        </p>
      )}
    </div>
  );
}
