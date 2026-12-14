import { Fragment } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import {
  type ConvoId,
  type NotSentOut,
  type Out,
  type Reach,
  EVENT_NAME,
  RECEIPTS_REACH,
  HOSTS,
  INVITE,
  INVITE_REACH,
  MW,
  PARKING,
  PARKING_OF,
  PARKING_SEEN,
  READER,
  dayWords,
  earlierReachLine,
  filled,
  many,
  outReach,
  outsIn,
  reachFrom,
  parkingOf,
  reachedOfThread,
  whoOf,
} from './messages.ts';
import { type Bit, useInbox } from './messagesContext.ts';
import { IW, REPLY_BY } from './messagesInvite.ts';
import { heldSentLines } from './messagesHeld.ts';
import { NCW, type NotCancelled } from './messagesNotCancelled.ts';
import type { Group } from './messagesTo.ts';
import { demoWords } from './demoWords.ts';
import { useFooterWords } from './useFooterWords.ts';
import { DayRule, HostBubble, ReachBar, SoirelyCard, SystemLine, Words } from './MessagesParts.tsx';

const RING = 2 * Math.PI * 12.5;
const iw = demoWords(IW);

/** Ten seconds on the message (sc-3963): said at 10, 5 and 0 only, by the page's status line. */
export function Countdown({ left, onCancel }: { left: number; onCancel: () => void }) {
  return (
    <div className="mg-countdown" data-newest-end>
      <span className="mg-clock" aria-hidden="true">
        <svg viewBox="0 0 28 28" width={28} height={28}>
          <circle className="mg-clock-track" cx={14} cy={14} r={12.5} />
          <circle
            className="mg-clock-sweep"
            cx={14}
            cy={14}
            r={12.5}
            strokeDasharray={RING}
            strokeDashoffset={RING * (1 - left / 10)}
            transform="rotate(-90 14 14)"
          />
        </svg>
        <span className="mg-clock-n">{left}</span>
      </span>
      <span className="mg-countdown-words" aria-hidden="true">
        {filled(MW.sendingIn, { count: left })}
      </span>
      <button
        type="button"
        className="desk-text"
        data-focus="cancel"
        aria-keyshortcuts="Meta+Z Control+Z"
        onClick={onCancel}
      >
        <Glyph name="undo" size={17} weight={2.3} />
        {MW.cancel}
      </button>
    </div>
  );
}

/** sc-134174: a Cancel that did not stop it, under the bubble where the countdown is, said once without moving focus. */
export function NotCancelledLine({ line }: { line: NotCancelled }) {
  return (
    <p className="mg-not-cancelled" role="status">
      <Glyph name="alert" size={15} weight={2.2} />
      <span>{NCW[line]}</span>
    </p>
  );
}

export function Receipt({
  reach,
  line = filled(MW.seenBy, { count: reach.seen }),
  onWho,
}: {
  reach: Reach;
  line?: string;
  onWho: () => void;
}) {
  return (
    <div className="mg-receipt">
      <ReachBar reach={reach} />
      <p className="mg-receipt-words">
        {filled(MW.reached, { count: reach.reached, total: reach.of })} · {line}
      </p>
      <button type="button" className="desk-text mg-who" onClick={onWho}>
        {MW.whoItReached}
        <Glyph name="chevron" size={15} weight={2.4} />
      </button>
    </div>
  );
}

function stageBits(out: Out, compact: boolean, groups: readonly Group[]): Bit[] {
  switch (out.stage) {
    case 'sending':
      return [{ words: MW.onTheirPage }, { words: `${READER} · ${out.at}` }];
    case 'sent':
      return [
        { words: MW.onTheirPage },
        { words: `${READER} · ${out.at}` },
        ...(compact ? [{ words: earlierReachLine(out, groups) }] : []),
      ];
    default:
      return [{ words: out.at }];
  }
}

/** The line under Soirely's card: the product's words when `?locale=` names a language, wrapping between words where the thread is narrow (sc-171684). */
function useOwnWords(): Bit {
  const words = useFooterWords();

  return { words: words.soirelysOwn, lang: words.lang, prose: true };
}

/** sc-134137: a Send or Schedule that failed after a Cancel closed its check, said with the check's own words; a Schedule names its time. */
function notSentWords(notSent: NotSentOut): string {
  const offline = notSent.why === 'offline';

  if (notSent.at == null) return offline ? MW.failOffline : MW.failRefused;

  return filled(offline ? MW.notScheduledOffline : MW.notScheduledRefused, {
    date: dayWords(notSent.at.day),
    time: notSent.at.time,
  });
}

/** A message to many as it goes: ten seconds, Sending…, who it reached, or why nothing went; an earlier one keeps its reach in its line. */
function OutItem({ out, compact }: { out: Out; compact: boolean }) {
  const { inbox, act, focus, to } = useInbox();
  const ownWords = useOwnWords();
  const reach = outReach(out, to.book.groups);
  const of = reachedOfThread(out.thread, inbox);
  const pageOnly =
    of === 'pageOnly' && outsIn(inbox, out.thread).at(-1) === out
      ? whoOf(inbox, of, out.thread, to.book.groups)
      : null;
  const note = out.invite?.note.trim() ?? '';
  const bare = (out.invite != null && note === '') || (out.change != null && out.body.length === 0);

  return (
    <>
      {out.invite != null && (
        <SoirelyCard
          title={filled(MW.inviteSubject, { event: EVENT_NAME, hosts: HOSTS })}
          lines={[
            filled(MW.dear, { greeting: out.invite.greeting }),
            filled(MW.invitedOn, { event: EVENT_NAME, date: INVITE.date }),
            filled(MW.willYou, { replyBy: REPLY_BY }),
            [MW.replyYes, MW.replyNo, MW.replyNotSure].join(' · '),
          ]}
          bits={[ownWords]}
        />
      )}
      {out.change != null && (
        <SoirelyCard
          title={filled(MW.changedEvent, { event: EVENT_NAME })}
          lines={[...out.change.lines, MW.openYourPage]}
          bits={[ownWords]}
        />
      )}
      <HostBubble
        subject={out.invite == null ? out.subject : filled(IW.noteFrom, { hosts: HOSTS })}
        body={out.invite == null ? <Words body={out.body} /> : note}
        bits={bare ? [] : stageBits(out, compact, to.book.groups)}
        look={out.stage === 'failed' ? 'faded' : out.stage === 'countdown' ? 'arriving' : 'sent'}
        bare={bare}
      >
        {out.stage === 'countdown' && (
          <Countdown
            left={out.left}
            onCancel={() => act({ kind: 'hold', at: inbox.outs.indexOf(out) })}
          />
        )}
        {out.stage === 'sending' && (
          <p className="mg-sending">
            <span className="mg-spin" aria-hidden="true" />
            {MW.sending} · {filled(MW.reachedSoFar, { count: reach.soFar, total: reach.count })}
          </p>
        )}
        {out.notCancelled != null && <NotCancelledLine line={out.notCancelled} />}
        {out.stage === 'sent' && !compact && (
          <Receipt
            reach={
              pageOnly?.reach ?? {
                reached: reach.reached,
                of: reach.count,
                seen: reach.seen,
                parts: [
                  { kind: 'reached', count: reach.reached },
                  { kind: 'none', count: reach.count - reach.reached },
                ],
              }
            }
            {...(pageOnly == null ? {} : { line: pageOnly.line })}
            onWho={() => {
              act({ kind: 'reached', of: pageOnly == null ? 'new' : of, thread: out.thread });
              focus('heading');
            }}
          />
        )}
        {out.stage === 'failed' && (
          <div className="mg-failed" role="alert">
            {out.notSent?.waiting !== true && (
              <p>
                <Glyph name="alert" size={15} weight={2.2} />
                {out.notSent == null ? MW.failed : notSentWords(out.notSent)}
              </p>
            )}
            <button
              type="button"
              className="desk-text"
              data-focus="try"
              aria-disabled={out.notSent?.waiting === true ? true : undefined}
              data-off={out.notSent?.waiting === true ? true : undefined}
              onClick={() => {
                if (out.notSent == null) {
                  act({ kind: 'stage', from: 'failed', to: 'sending' });
                  return;
                }
                if (out.notSent.waiting !== true) act({ kind: 'tryAgain' });
              }}
            >
              <Glyph name="refresh" size={17} weight={2.2} />
              {MW.tryAgain}
            </button>
          </div>
        )}
      </HostBubble>
      {out.stage === 'sending' && !compact && (
        <li className="mg-status">
          <Glyph name="info" size={15} weight={2.2} />
          <p>{out.invite == null ? many('queued', reach.count) : iw.many('queued', reach.count)}</p>
        </li>
      )}
      {out.invite != null && out.stage === 'sent' && (
        <SystemLine glyph="tick">{many('nowInvited', out.invite.reached)}</SystemLine>
      )}
      {out.stage === 'sent' &&
        out.heldAfterSend != null &&
        heldSentLines(out.heldAfterSend).map((line) => (
          <SystemLine key={line} glyph="clock">
            {line}
          </SystemLine>
        ))}
    </>
  );
}

/** What was sent from here in a thread: a follow-up says it goes to the same guests, under the first message on their page (pm, 7 Nov). */
function Outs({ thread, follows }: { thread: ConvoId; follows: boolean }) {
  const { inbox, to } = useInbox();
  const outs = outsIn(inbox, thread);

  return outs.map((out, index) => {
    const following = follows || index > 0;
    const compact = index < outs.length - 1 && out.stage === 'sent';

    return (
      <Fragment key={index}>
        {following && (
          <SystemLine glyph="group">
            {many('followLine', outReach(out, to.book.groups).count)}
          </SystemLine>
        )}
        <OutItem out={out} compact={compact} />
      </Fragment>
    );
  });
}

export function StreamItems({ thread }: { thread: ConvoId }) {
  const { inbox, act, focus } = useInbox();
  const ownWords = useOwnWords();

  if (thread === 'receipts')
    return (
      <>
        <DayRule>{PARKING.day}</DayRule>
        <HostBubble
          subject={PARKING.subject}
          body={<Words body={PARKING.body} />}
          bits={[{ words: MW.onTheirPage }, { words: `${READER} · ${PARKING.at}` }]}
        >
          <Receipt
            reach={RECEIPTS_REACH}
            onWho={() => {
              act({ kind: 'reached', of: 'receipts', thread });
              focus('heading');
            }}
          />
        </HostBubble>
      </>
    );

  if (thread === 'parking')
    return (
      <>
        <DayRule>{PARKING.day}</DayRule>
        <HostBubble
          subject={PARKING.subject}
          body={<Words body={PARKING.body} />}
          bits={[{ words: MW.onTheirPage }, { words: `${READER} · ${PARKING.at}` }]}
        >
          {inbox.resend?.thread !== 'parking' && (
            <Receipt
              reach={reachFrom(PARKING_OF, PARKING_SEEN, inbox.unreached)}
              onWho={() => {
                act({ kind: 'reached', of: parkingOf(inbox), thread: 'parking' });
                focus('heading');
              }}
            />
          )}
        </HostBubble>
        {outsIn(inbox, thread).length > 0 && <DayRule>Today</DayRule>}
        <Outs thread={thread} follows />
      </>
    );

  if (thread === 'invite') {
    const reach: Reach = {
      ...INVITE_REACH,
      parts: [
        { kind: 'reached', count: INVITE_REACH.reached },
        { kind: 'none', count: INVITE_REACH.of - INVITE_REACH.reached },
      ],
    };

    return (
      <>
        <DayRule>{INVITE.day}</DayRule>
        <SystemLine glyph="events">{filled(MW.sentWhenLive, { name: READER })}</SystemLine>
        <SoirelyCard
          title={filled(MW.inviteSubject, { event: EVENT_NAME, hosts: HOSTS })}
          lines={[
            filled(MW.dear, { greeting: 'Kwame Mensah' }),
            filled(MW.invitedOn, { event: EVENT_NAME, date: INVITE.date }),
            filled(MW.willYou, { replyBy: INVITE.by }),
            [MW.replyYes, MW.replyNo, MW.replyNotSure].join(' · '),
          ]}
          bits={[ownWords]}
        />
        <li className="mg-said is-host">
          <Receipt
            reach={reach}
            onWho={() => {
              act({ kind: 'reached', of: 'invite', thread: 'invite' });
              focus('heading');
            }}
          />
        </li>
        <SystemLine glyph="tick">{many('nowInvited', INVITE_REACH.reached)}</SystemLine>
        {outsIn(inbox, thread).length > 0 && <DayRule>Today</DayRule>}
        <Outs thread={thread} follows />
      </>
    );
  }

  return (
    <>
      <DayRule>Today</DayRule>
      <Outs thread={thread} follows={false} />
    </>
  );
}
