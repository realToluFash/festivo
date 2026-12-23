import { FailedMessageLine } from '../routes/app/events/FailedMessageLine.tsx';
import { Fragment } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import {
  type ChangeOut,
  type ConvoId,
  type Out,
  type Reach,
  EVENT_NAME,
  RECEIPTS_REACH,
  HOSTS,
  INVITE,
  INVITE_REACH,
  MW,
  PARKING,
  parkingLeft,
  parkingReach,
  READER,
  notSentWords,
  earlierReachLine,
  filled,
  many,
  outReach,
  outsIn,
  parkingOf,
  reachedOfThread,
  whoOf,
  withMarks,
} from './messages.ts';
import { type Bit, useInbox } from './messagesContext.ts';
import { IW, REPLY_BY } from './messagesInvite.ts';
import { cancelKey, saidKey } from './messagesFocus.ts';
import { heldSentLines } from './messagesHeld.ts';
import { guestsAffected } from './messagesTell.ts';
import { NCW, type NotCancelled } from './messagesNotCancelled.ts';
import { type Language, UNCONFIRMED_WORDS } from './messagesUnconfirmed.ts';
import type { Group } from './messagesTo.ts';
import { demoWords } from './demoWords.ts';
import { useFooterWords } from './useFooterWords.ts';
import { DayRule, HostBubble, ReachBar, SoirelyCard, SystemLine, Words } from './MessagesParts.tsx';

const RING = 2 * Math.PI * 12.5;
const iw = demoWords(IW);

/** Ten seconds on the message (sc-3963): said at 10, 5 and 0 only, by the page's status line. */
export function Countdown({
  left,
  cancels,
  onCancel,
}: {
  left: number;
  /** Which message this Cancel is for, as several can count at once (sc-203924). */
  cancels: string;
  onCancel: () => void;
}) {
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
        data-cancels={cancels}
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

/** Said by the page's status line: a live region here would say it again each time the conversation is reopened (sc-203924). */
function UnconfirmedLine({ language }: { language: Language }) {
  return (
    <p className="mg-not-cancelled is-unconfirmed" lang={language}>
      <Glyph name="clock" size={15} weight={2.2} />
      <span>{UNCONFIRMED_WORDS[language]}</span>
    </p>
  );
}

export function Receipt({
  reach,
  line = filled(MW.seenBy, { count: reach.seen }),
  onWho,
  gone = false,
}: {
  reach: Reach;
  /** null for a change's notice: nothing counts who saw it on their page (sc-4330, #178523). */
  line?: string | null;
  onWho: () => void;
  /** sc-174692: everyone it went to has since been removed or erased; one line in place of the count and the bar. */
  gone?: boolean;
}) {
  return (
    <div className="mg-receipt">
      {!gone && <ReachBar reach={reach} />}
      <p className="mg-receipt-words">
        {gone
          ? MW.noRecipientsLeft
          : [filled(MW.reached, { count: reach.reached, total: reach.of }), line]
              .filter((part) => part != null)
              .join(' · ')}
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

/** A change for different guests lists each change with its own count at Send (sc-183315). */
function ChangeCard({ change, bits }: { change: ChangeOut; bits: readonly Bit[] }) {
  const { audiences } = change;

  return audiences == null ? (
    <SoirelyCard title={change.subject} lines={[...change.lines, MW.openYourPage]} bits={bits} />
  ) : (
    <SoirelyCard
      title={change.subject}
      items={change.lines.map((line, at) => ({
        line,
        audience: guestsAffected(audiences[at] ?? null),
      }))}
      lines={[MW.openYourPage]}
      bits={bits}
    />
  );
}

/** A message to many as it goes: ten seconds, Sending…, who it reached, or why nothing went; an earlier one keeps its reach in its line. */
function OutItem({ out, compact }: { out: Out; compact: boolean }) {
  const { inbox, act, focus, to } = useInbox();
  const ownWords = useOwnWords();
  const reach = outReach(withMarks(inbox, out, to.book.groups), to.book.groups);
  const of = reachedOfThread(out.thread, inbox);
  const whole =
    (of === 'pageOnly' || of === 'cannotText') && outsIn(inbox, out.thread).at(-1) === out
      ? whoOf(inbox, of, out.thread, to.book.groups)
      : null;
  const note = out.invite?.note.trim() ?? '';
  const bare = (out.invite != null && note === '') || (out.change != null && out.body.length === 0);
  const openWho = () => {
    act({ kind: 'reached', of: whole == null ? 'new' : of, thread: out.thread });
    focus('heading');
  };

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
      {out.change != null && <ChangeCard change={out.change} bits={[ownWords]} />}
      <HostBubble
        subject={out.invite == null ? out.subject : filled(IW.noteFrom, { hosts: HOSTS })}
        body={out.invite == null ? <Words body={out.body} /> : note}
        bits={bare ? [] : stageBits(out, compact, to.book.groups)}
        look={out.stage === 'failed' ? 'faded' : out.stage === 'countdown' ? 'arriving' : 'sent'}
        bare={bare}
        focusKey={saidKey(inbox.outs.indexOf(out))}
      >
        {out.stage === 'countdown' && (
          <Countdown
            left={out.left}
            cancels={cancelKey(inbox.outs.indexOf(out))}
            onCancel={() => act({ kind: 'hold', at: inbox.outs.indexOf(out) })}
          />
        )}
        {out.stage === 'sending' && (
          <div className="mg-receipt">
            <p className="mg-sending">
              <span className="mg-spin" aria-hidden="true" />
              {MW.sending} · {filled(MW.reachedSoFar, { count: reach.soFar, total: reach.count })}
            </p>
            <button type="button" className="desk-text mg-who" onClick={openWho}>
              {MW.whoItReached}
              <Glyph name="chevron" size={15} weight={2.4} />
            </button>
          </div>
        )}
        {out.stage === 'unconfirmed' && (
          <UnconfirmedLine language={out.settles?.language ?? 'en'} />
        )}
        {out.notCancelled != null && <NotCancelledLine line={out.notCancelled} />}
        {out.stage === 'sent' && !compact && (
          <Receipt
            reach={
              whole?.reach ?? {
                reached: reach.reached,
                of: reach.count,
                seen: reach.seen,
                parts: [
                  { kind: 'reached', count: reach.reached },
                  { kind: 'none', count: reach.count - reach.reached },
                ],
              }
            }
            gone={out.change?.gone === true}
            {...(whole != null ? { line: whole.line } : out.change != null ? { line: null } : {})}
            onWho={openWho}
          />
        )}
        {out.stage === 'failed' && (
          <FailedMessageLine
            text={out.notSent == null ? MW.failed : notSentWords(out.notSent)}
            label={MW.tryAgain}
            waiting={out.notSent?.waiting === true}
            onRetry={() => {
              if (out.notSent == null) act({ kind: 'stage', from: 'failed', to: 'sending' });
              else act({ kind: 'tryAgain' });
            }}
          />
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
              reach={parkingReach(inbox, inbox.unreached)}
              gone={parkingLeft(inbox) === 0}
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
          title={
            inbox.inviteGone === true
              ? MW.invitation
              : filled(MW.inviteSubject, { event: EVENT_NAME, hosts: HOSTS })
          }
          lines={
            inbox.inviteGone === true
              ? []
              : [
                  filled(MW.dear, { greeting: 'Kwame Mensah' }),
                  filled(MW.invitedOn, { event: EVENT_NAME, date: INVITE.date }),
                  filled(MW.willYou, { replyBy: INVITE.by }),
                  [MW.replyYes, MW.replyNo, MW.replyNotSure].join(' · '),
                ]
          }
          bits={[ownWords]}
        />
        <li className="mg-said is-host">
          <Receipt
            reach={reach}
            gone={inbox.inviteGone === true}
            onWho={() => {
              act({ kind: 'reached', of: 'invite', thread: 'invite' });
              focus('heading');
            }}
          />
        </li>
        {inbox.inviteGone !== true && (
          <SystemLine glyph="tick">{many('nowInvited', INVITE_REACH.reached)}</SystemLine>
        )}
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
