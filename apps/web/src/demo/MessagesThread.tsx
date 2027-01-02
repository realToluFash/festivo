import {
  type FormEvent,
  Fragment,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { offButton } from '../offButton.ts';
import { Glyph } from '../components/Glyph.tsx';
import {
  type Audience,
  type Channel,
  type ConvoId,
  type Draft,
  type GuestId,
  type Inbox,
  type MessagesState,
  type Out,
  type Sched,
  ANSWERS,
  WROTE_AGAIN,
  HELD_TOO_LONG,
  MATCHES,
  MW,
  NOW,
  PARKING,
  followUpOf,
  READER,
  STOPPED_CAUGHT,
  UNKNOWN,
  CLOCK,
  ZONE_SHORT,
  checkOf,
  changeTitle,
  channelWord,
  chipWords,
  closedOf,
  countOf,
  dayWords,
  draftOf,
  filled,
  freshId,
  guestOf,
  isFixedThread,
  answeredOf,
  isGuest,
  replyAt,
  isSched,
  listed,
  many,
  noticeOf,
  noticePrice,
  outTitle,
  outsIn,
  routesAfter,
  rowOf,
  toLine,
  toldWords,
  wentOnOf,
  whoOf,
  FOLLOW_REFUSED_FOCUS,
} from './messages.ts';
import { Composer, ComposePane, ResendCard } from './MessagesCompose.tsx';
import { countKeyOf, useCounted } from './messagesCount.ts';
import { CountHeld, CountLost } from './MessagesCountHeld.tsx';
import { Preview } from './MessagesPreview.tsx';
import { PreviewBar } from './MessagesPreviewBar.tsx';
import { isEditCountState } from './messagesPreviewCount.ts';
import { useFooterWords } from './useFooterWords.ts';
import { NoManage, SentToHead, SentToThread } from './MessagesSentTo.tsx';
import { INVITE_WORLD } from './messagesInvite.ts';
import { InviteCompose } from './MessagesInvite.tsx';
import { type World, MESSAGES_WORLD, isSentTo } from './messagesTo.ts';
import { TW } from './messagesToWords.ts';
import { type Bit, useInbox, whereBits } from './messagesContext.ts';
import { answerBits, answerSaid } from './messagesAnswer.ts';
import { failLine, useFailOnce } from './messagesFailed.ts';
import { LaterDialog, MatchPicker } from './MessagesDialogs.tsx';
import { StoppedAbove, StoppedSlot } from './SendingStopped.tsx';
import { STOPPED_FOCUS, useSendingStopped } from './useSendingStopped.ts';
import {
  type NoticeCase,
  NW,
  CHECK_ANSWERS_MS,
  OTHERS_ANSWER_MS,
  SHARED_NUMBER,
  addressesHidden,
  languageOf,
  markOf,
  movedNumberOf,
  movesSenders,
  noticeCaseOf,
  notSentWhy,
  quietLine,
  readerOf,
  reasonOf,
  refusalOf as noticeRefusalOf,
} from './messagesNotice.ts';
import { NoticeExtras, RefusedNotice, WindowClosed } from './MessagesNotice.tsx';
import {
  DayRule,
  FollowLine,
  GuestBubble,
  HostBubble,
  LeadMark,
  SendPills,
  Stub,
  SystemLine,
  Words,
  WhyNot,
} from './MessagesParts.tsx';
import { ReachedView } from './MessagesReached.tsx';
import { AutomaticSent } from './AutomaticSent.tsx';
import { PausedLine, RefusedSave } from './MessagesScheduled.tsx';
import {
  SW,
  endBits,
  endLine,
  endWhy,
  endedOf,
  refusalOf,
  reloaded,
  statusWord,
  typedEdit,
} from './messagesScheduled.ts';
import { useStopWriting } from './MessagesStop.tsx';
import { Receipt, StreamItems } from './MessagesStream.tsx';
import { TapLines } from './MessagesTap.tsx';
import { BellRow, MessagesBell } from './MessagesBell.tsx';
import { ConversationHeader } from '../routes/app/events/ConversationHeader.tsx';
import { BubbleBones } from './MessagesBones.tsx';
import { AskOwner } from './MessagesWaits.tsx';
import { AnswerNote, UseAnswer } from './MessagesUseAnswer.tsx';
import { useAnswerPicker } from './useAnswerPicker.ts';
import { isUseAnswerState, draftOfUseAnswer } from './messagesUseAnswer.ts';
import { newestInView } from '../newestInView.ts';

const SHARERS = [
  { name: 'Kwame Mensah', line: SHARED_NUMBER },
  { name: 'Abena Mensah', line: SHARED_NUMBER },
] as const;

/** The open conversation's own check, so E fails where its Mark as done or Mark as waiting would. */
export type SortKey = (fails: ((id: ConvoId) => boolean) | null) => void;

export function ConversationPane({
  state,
  onDone,
  onSortKey,
}: {
  state: MessagesState | null;
  onDone: (id: ConvoId) => void;
  onSortKey: SortKey;
}) {
  const { inbox } = useInbox();
  const pane = inbox.pane;

  if (inbox.loading)
    return (
      <section className="mg-pane is-loading">
        <BellRow />
        <BubbleBones />
      </section>
    );

  return (
    <section className="mg-pane">
      {pane.kind === 'compose' && inbox.draft?.invite != null ? (
        <InviteCompose />
      ) : pane.kind === 'compose' ? (
        <ComposePane opening={state === 'to'} later={state === 'later'} />
      ) : pane.kind === 'reached' ? (
        <ReachedView key={pane.at ?? pane.thread} of={pane.of} thread={pane.thread} state={state} />
      ) : pane.kind === 'convo' ? (
        <Thread key={pane.id} id={pane.id} state={state} onDone={onDone} onSortKey={onSortKey} />
      ) : (
        <Idle />
      )}
    </section>
  );
}

function Idle() {
  const { inbox, whyOff } = useInbox();
  const pick = whyOff == null ? MW.pickOne : MW.pickOneClosed;

  return (
    <div className="mg-in is-idle">
      <BellRow>
        <h2 className="desk-unseen">{MW.newMessage}</h2>
      </BellRow>
      <p className="mg-idle-line">{inbox.present.length === 0 ? MW.noneLine : pick}</p>
      <MiniComposer to={{ kind: 'all' }} placeholder={MW.writeToGuests} thread={freshId(inbox)} />
    </div>
  );
}

/** The composer waiting at the foot: its To, and a field that opens the full composer on the first key. */
export function MiniComposer({
  to,
  placeholder,
  thread,
  world,
}: {
  to: Audience;
  placeholder: string;
  thread: ConvoId;
  world?: World;
}) {
  const { act, focus, inbox, whyOff: closed, to: event } = useInbox();
  const followUp = followUpOf(inbox, thread, event.book.groups);
  const { follows, followTo } = followUp;
  const nobody = follows === 0;
  const whyOff = closed ?? (nobody ? FOLLOW_GONE_ID : undefined);
  const kept = nobody && thread === 'parking' ? inbox.followRefused?.text : undefined;

  if (!event.manage) return <NoManage />;

  function open(text: string, toPick: boolean): void {
    act({
      kind: 'compose',
      draft: {
        ...draftOf(to, 'write', false, thread),
        ...routesAfter(outsIn(inbox, thread).at(-1)),
        body: text === '' ? [] : [{ kind: 'text', text }],
        seed: (inbox.draft?.seed ?? 0) + 1,
        openTo: toPick,
        ...followUp,
      },
    });
    if (!toPick) focus('body');
  }

  return (
    <div className="mg-mini">
      {kept != null && (
        <p
          className="desk-error mg-follow-refused"
          role="alert"
          tabIndex={-1}
          data-focus={FOLLOW_REFUSED_FOCUS}
        >
          <Glyph name="alert" size={15} weight={2.2} />
          {MW.noFollowUpRecipients}
        </p>
      )}
      {followTo != null && <LockedTo words={followTo} />}
      {follows == null && (
        <div className="mg-mini-to">
          <span>{MW.to}</span>
          <button
            type="button"
            className="mg-to-chip"
            aria-haspopup="dialog"
            aria-expanded="false"
            aria-describedby={whyOff}
            onClick={() => open('', true)}
            {...offButton(whyOff != null)}
          >
            {chipWords(to, event.book, world)}
            <Glyph name="chevdown" size={14} weight={2.6} />
          </button>
        </div>
      )}
      <div className="mg-mini-row">
        {kept == null ? (
          <input
            className="mg-mini-field"
            placeholder={placeholder}
            aria-label={placeholder}
            aria-describedby={whyOff}
            data-focus="follow"
            disabled={whyOff != null}
            value=""
            onChange={(event) => open(event.target.value, false)}
          />
        ) : (
          <textarea
            className="mg-mini-field is-kept"
            aria-label={placeholder}
            aria-describedby={whyOff}
            data-focus="follow"
            disabled
            readOnly
            value={kept}
          />
        )}
        <button
          type="button"
          className="mg-send is-off"
          aria-label={MW.send}
          aria-describedby={whyOff}
          {...offButton(true, { dim: false })}
        >
          <Glyph name="send" size={20} weight={2.4} />
        </button>
      </div>
      {nobody ? (
        <p className="mg-follow-line" id={FOLLOW_GONE_ID}>
          <Glyph name="group" size={15} weight={2.1} />
          {MW.noRecipientsLeft}
        </p>
      ) : (
        follows != null && <FollowLine count={follows} />
      )}
    </div>
  );
}

/** A sent change's follow-up: To once, beside its audience and count, which nothing here can change (pm on #198276). */
export function LockedTo({ words }: { words: string }) {
  return (
    <div className="mg-mini-to">
      <span>{MW.to}</span>
      <span className="mg-to-chip is-locked">{words}</span>
    </div>
  );
}

/** sc-178356: the line that says nobody is left, which the follow-up's field and Send read as their description. */
const FOLLOW_GONE_ID = 'mg-follow-gone';

export function Head({
  lead,
  title,
  line,
  action,
}: {
  lead: ReactNode;
  title: string;
  line: string;
  action?: ReactNode;
}) {
  return (
    <ConversationHeader lead={lead} title={title} line={line}>
      {action}
      <MessagesBell />
    </ConversationHeader>
  );
}

function Thread({
  id,
  state,
  onDone,
  onSortKey,
}: {
  id: ConvoId;
  state: MessagesState | null;
  onDone: (id: ConvoId) => void;
  onSortKey: SortKey;
}) {
  const { inbox } = useInbox();

  if (isGuest(id) || id === 'unknown')
    return <GuestThread id={id} state={state} onDone={onDone} onSortKey={onSortKey} />;
  if (isSentTo(id)) return <SentToThread id={id} />;
  if (id === 'auto')
    return (
      <AutomaticSent
        loading={state === 'automaticSentLoading'}
        both={inbox.autoBoth === true}
        whatsApp={inbox.autoWhatsApp === true}
        before={inbox.autoBefore}
        state={state}
      />
    );
  if (isSched(id) && outsIn(inbox, id).length === 0) {
    const sched = inbox.scheds.find((one) => one.id === id);

    if (sched != null) return <ScheduledThread sched={sched} state={state} />;
  }

  return <ManyThread id={id} state={state} onDone={onDone} />;
}

const ANSWER_BY = {
  email: MW.answerChannelEmail,
  sms: MW.answerChannelSms,
  whatsApp: MW.answerChannelWhatsApp,
} as const;

function GuestThread({
  id,
  state,
  onDone,
  onSortKey,
}: {
  id: GuestId | 'unknown';
  state: MessagesState | null;
  onDone: (id: ConvoId) => void;
  onSortKey: SortKey;
}) {
  const { inbox, act, keys, focus, say, to } = useInbox();
  const [picking, setPicking] = useState(state === 'matchPicker' && id === 'unknown');
  const done = inbox.done.includes(id);
  const match = id === 'unknown' ? MATCHES.find((one) => one.name === inbox.matched) : null;
  const guest = id === 'unknown' ? null : guestOf(inbox, id);
  const kase = inbox.notice?.id === id ? inbox.notice : null;
  const hidden = inbox.notice?.hidden === true;
  const unaddressed = addressesHidden(inbox.notice);
  const name = guest?.name ?? match?.name ?? (unaddressed ? NW.unknownSender : UNKNOWN.address);
  const reader = readerOf(state)?.name ?? READER;
  const answers = inbox.answers[id] ?? [];
  const answered = answeredOf(inbox, id);
  const againAfter = guest == null ? undefined : inbox.wroteAgain?.[id as GuestId];
  const again = guest == null ? undefined : WROTE_AGAIN[id as GuestId];
  const doneAt = inbox.doneAt[id];
  const toldBy = guest?.toldBy ?? 'email';
  const stop = useStopWriting(id, state);
  const moving = movesSenders(kase);
  const moved = movedNumberOf(kase);
  const doneFail = useFailOnce(state, 'done');
  const waitFail = useFailOnce(state, 'waiting');
  const pickFail = useFailOnce(state, match == null ? 'choose' : 'change');
  const sorted = doneFail.failed ?? waitFail.failed;
  const sortLine =
    sorted == null ? null : failLine(doneFail.failed == null ? 'waiting' : 'done', sorted);
  const markDone = () => {
    if (!doneFail.fails()) onDone(id);
  };
  useEffect(() => {
    onSortKey((one) => one === id && !answered && (done ? waitFail.fails() : doneFail.fails()));
    return () => {
      onSortKey(null);
    };
  });
  const french = kase?.frenchActions === true;
  const change = (
    <button type="button" className="desk-text" onClick={() => setPicking(true)}>
      {french ? NW.changeGuestFr : MW.changeGuest}
    </button>
  );
  const action =
    to.manage && id === 'unknown' && match != null ? (
      change
    ) : to.manage && moving && !done ? (
      <>
        {change}
        <button
          type="button"
          className="desk-text"
          aria-keyshortcuts={keys ? 'E' : undefined}
          onClick={markDone}
        >
          <Glyph name="tick" size={17} weight={2.3} />
          {french ? NW.markAsDoneFr : MW.markAsDone}
        </button>
      </>
    ) : !to.manage || answered ? null : done ? (
      <button
        type="button"
        className="desk-text"
        aria-keyshortcuts={keys ? 'E' : undefined}
        onClick={() => {
          if (waitFail.fails()) return;
          act({ kind: 'waiting', id });
          focus('heading');
        }}
      >
        {MW.markAsWaiting}
      </button>
    ) : (
      <button
        type="button"
        className="desk-text"
        aria-keyshortcuts={keys ? 'E' : undefined}
        onClick={markDone}
      >
        <Glyph name="tick" size={17} weight={2.3} />
        {MW.markAsDone}
      </button>
    );

  return (
    <div className="mg-in">
      <Head
        lead={
          <LeadMark
            lead={
              guest != null || match != null
                ? {
                    kind: 'guest',
                    initials: guest?.initials ?? match?.initials ?? '',
                    unread: true,
                  }
                : { kind: 'unknown' }
            }
            size={44}
          />
        }
        title={name}
        line={
          guest == null
            ? match == null
              ? `${MW.email} · ${MW.notMatched}`
              : `${unaddressed ? MW.email : UNKNOWN.address} · ${MW.matchedByHand}`
            : (kase?.senders?.length ?? 0) > 1
              ? filled(NW.sendersToMove, { count: kase?.senders?.length ?? 0 })
              : kase?.shared?.number != null
                ? filled(NW.sharedBy, { number: kase.shared.number, count: kase.shared.count })
                : unaddressed
                  ? ''
                  : guest.contact
        }
        action={
          <>
            {action}
            {stop.more}
          </>
        }
      />
      {sortLine != null && (
        <p className="desk-error mg-sort-failed" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {sortLine}
        </p>
      )}
      {stop.inset}
      <ol className="mg-stream" role="log" aria-live="off" ref={newestInView} aria-label={name}>
        {id === 'ines' && (
          <>
            <DayRule>Oct 12</DayRule>
            <Stub
              title={MW.invitation}
              glyph="mail"
              bits={[
                { words: `${MW.email} · ${MW.delivered}`, mark: 'delivered' },
                { words: filled(MW.seen, { time: 'Oct 13' }) },
              ]}
            />
          </>
        )}
        {guest != null && kase?.askedFirst === true && (
          <>
            <DayRule>{guest.day}</DayRule>
            <GuestBubble text={guest.asked} bits={whereBits(guest.where, guest.at)} />
          </>
        )}
        {(id === 'ines' || id === 'kwame') && (
          <>
            <DayRule>{PARKING.day}</DayRule>
            <Stub
              title={PARKING.subject}
              glyph="group"
              bits={[{ words: MW.onTheirPage }, ...parkingBits(id, kase)]}
            />
          </>
        )}
        {guest == null ? (
          <>
            <DayRule>{UNKNOWN.day}</DayRule>
            <GuestBubble text={UNKNOWN.text} bits={whereBits('email', UNKNOWN.at)} />
            {match == null ? (
              <li className="mg-match">
                <p>
                  {unaddressed
                    ? NW.couldNotMatch
                    : filled(to.manage ? MW.couldntMatch : TW.notMatchedYet, {
                        address: UNKNOWN.address,
                      })}
                </p>
                {to.manage && (
                  <button
                    type="button"
                    className="button button-primary mg-choose"
                    data-focus="choose"
                    onClick={() => setPicking(true)}
                  >
                    {MW.chooseGuest}
                  </button>
                )}
              </li>
            ) : (
              <SystemLine glyph="tick">
                {unaddressed
                  ? filled(NW.matchedLineNoAddress, { name: match.name, by: reader })
                  : filled(MW.matchedLine, {
                      name: match.name,
                      by: READER,
                      address: UNKNOWN.address,
                    })}
              </SystemLine>
            )}
          </>
        ) : (
          <>
            {id === 'lucia' && inbox.heldTooLong === true && (
              <>
                <DayRule>{HELD_TOO_LONG.day}</DayRule>
                <GuestBubble
                  text={HELD_TOO_LONG.asked}
                  bits={whereBits('page', HELD_TOO_LONG.askedAt)}
                />
                <HostBubble
                  body={HELD_TOO_LONG.answer}
                  bits={answerBits(
                    {
                      text: HELD_TOO_LONG.answer,
                      at: HELD_TOO_LONG.answeredAt,
                      stage: 'told',
                      notice: 'tooLate',
                    },
                    toldBy,
                  )}
                  look="sent"
                />
              </>
            )}
            {kase?.askedFirst !== true && inbox.tap?.first !== true && (
              <>
                {(id !== 'kwame' || guest.day !== PARKING.day) && <DayRule>{guest.day}</DayRule>}
                <GuestBubble
                  text={guest.asked}
                  bits={whereBits(
                    guest.where,
                    inbox.fresh === id ? MW.now : inbox.arrived === id ? NOW : guest.at,
                  )}
                />
              </>
            )}
            {id === 'kwame' && kase == null && closedOf(state) == null && (
              <SystemLine glyph="sms">{MW.cameBySms}</SystemLine>
            )}
          </>
        )}
        {kase?.extras != null && <NoticeExtras extras={kase.extras} name={name} />}
        {answers.map((answer, index) => (
          <Fragment key={index}>
            {index === againAfter && again != null && guest != null && (
              <GuestBubble text={again} bits={whereBits(guest.where, NOW)} />
            )}
            <HostBubble
              body={answer.text}
              bits={answerBits(answer, toldBy, reader)}
              look={answer.stage === 'sending' ? 'arriving' : 'sent'}
            />
          </Fragment>
        ))}
        {againAfter != null && againAfter >= answers.length && again != null && guest != null && (
          <GuestBubble
            text={again}
            bits={whereBits(guest.where, inbox.fresh === id ? MW.now : NOW)}
          />
        )}
        {done && doneAt != null && (
          <SystemLine glyph="tick">{filled(MW.doneBy, { name: reader, time: doneAt })}</SystemLine>
        )}
        {inbox.tap?.id === id && (
          <TapLines kase={inbox.tap} name={name} ruled={guest?.day !== 'Today'} />
        )}
      </ol>
      {(guest != null || match != null) && (
        <AnswerBox
          key={`${id}${match?.name ?? ''}`}
          id={id}
          name={name}
          toldBy={toldBy}
          canAlso={guest?.canAlso ?? []}
          typed={typedOf(state, id)}
          kase={kase}
          state={state}
        />
      )}
      {guest == null && match == null && hidden && <NoManage />}
      {stop.ask}
      {picking && (
        <MatchPicker
          {...(!moving
            ? unaddressed
              ? { picks: MATCHES.map(({ name }) => ({ name, line: '' })), addressed: false }
              : {}
            : {
                picks: unaddressed ? SHARERS.map(({ name }) => ({ name, line: '' })) : SHARERS,
                first: { query: 'Mensah', picked: name },
                hinted: false,
                senders: kase?.senders ?? [],
                ...(moved == null ? {} : { number: moved }),
              })}
          failed={
            pickFail.failed == null
              ? null
              : failLine(match == null ? 'choose' : 'change', pickFail.failed, {
                  name,
                  address: name,
                })
          }
          onCancel={() => {
            pickFail.clear();
            setPicking(false);
            focus(match == null ? 'choose' : 'heading');
          }}
          onMatch={(picked) => {
            if (pickFail.fails()) return;
            setPicking(false);
            if (!moving) act({ kind: 'match', name: picked });
            say(filled(MW.matchedSaid, { name: picked }));
            focus('heading');
          }}
        />
      )}
    </div>
  );
}

function parkingBits(id: 'ines' | 'kwame', kase: NoticeCase | null): Bit[] {
  const seen = { words: filled(MW.seen, { time: '19:02' }) };

  if (id === 'kwame') return [{ words: MW.toldBySms, mark: 'delivered' }, { words: MW.notSeenYet }];
  if (kase?.parking === 'bounced')
    return [{ words: `${MW.email} · ${MW.bounced}`, mark: 'bounced' }, seen];
  if (kase?.parking === 'spam')
    return [{ words: `${MW.email} · ${NW.reportedAsSpam}`, mark: 'delivered' }, seen];

  return [{ words: MW.toldByEmail, mark: 'delivered' }, seen];
}

function typedOf(state: MessagesState | null, id: GuestId | 'unknown'): string {
  const kase = noticeCaseOf(state);

  if (kase?.id === id && kase.typed === true && id !== 'unknown') return ANSWERS[id] ?? '';
  if (state === 'channelReply' && id === 'kwame') return ANSWERS.kwame ?? '';
  if ((state === 'noticeCost' || state === 'noticeWaits') && id === 'lucia')
    return ANSWERS.lucia ?? '';

  if (isUseAnswerState(state) && id === 'lucia') return draftOfUseAnswer(state);

  return '';
}

function answerLineOf(name: string, channel: string, refused = false): string {
  const unnamed = name === NW.unnamedGuest;

  if (refused) return filled(unnamed ? NW.cannotTellNoName : NW.cannotTell, { name, channel });

  return filled(unnamed ? NW.answerLineNoName : MW.answerLine, { name, channel });
}

function AnswerBox({
  id,
  name,
  toldBy,
  canAlso,
  typed,
  kase,
  state,
}: {
  id: GuestId | 'unknown';
  name: string;
  toldBy: Channel;
  canAlso: readonly Channel[];
  typed: string;
  kase: NoticeCase | null;
  state: MessagesState | null;
}) {
  const { inbox, act, going, sendAnswer, keys, tell, say, focus, to } = useInbox();
  const onItsWay = going[id];
  const reasonId = useId();
  const reason = closedOf(state);
  const whyOff = reason == null ? undefined : reasonId;
  const text = onItsWay?.text ?? inbox.replies?.[replyAt(inbox, id)] ?? typed;
  const setText = (next: string) => act({ kind: 'reply', id, text: next });
  const [by, setBy] = useState<Channel>(onItsWay?.by ?? toldBy);
  const [closed, setClosed] = useState(kase?.windowClosed === true);
  const stop = useSendingStopped('composer', `answer:${id}`);
  const fail = useFailOnce(state, 'answer');
  const field = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const sent = inbox.answers[id] ?? [];
  const lastSent = `${sent.length} ${sent.at(-1)?.stage}`;
  const [landing, setLanding] = useState<{ toEnd: boolean } | null>(null);
  const use = useAnswerPicker({
    state,
    starts: id === 'lucia',
    text,
    onText: setText,
    onBox: (toEnd) => setLanding({ toEnd }),
    say,
  });
  const sending = onItsWay != null || (state === 'useAnswerSending' && id === 'lucia');
  const [wasGoing, setWasGoing] = useState(onItsWay != null);

  if (wasGoing !== (onItsWay != null)) {
    setWasGoing(onItsWay != null);
    if (onItsWay == null) emptied();
  }

  useLayoutEffect(() => {
    const box = field.current;

    if (landing == null || box == null) return;
    box.focus();
    box.closest('.mg-answer-row')?.scrollIntoView?.({ block: 'nearest' });
    if (!landing.toEnd) return;
    box.setSelectionRange(box.value.length, box.value.length);
    box.scrollTop = box.scrollHeight;
  }, [landing]);

  useEffect(() => {
    if (form.current?.contains(document.activeElement) !== true) return;
    form.current.scrollIntoView?.({ block: 'nearest' });
  }, [lastSent, use.note]);

  useLayoutEffect(() => {
    const box = field.current;

    if (box == null || !isUseAnswerState(state)) return;
    box.setSelectionRange(box.value.length, box.value.length);
    box.scrollTop = box.scrollHeight;
  }, [state]);

  const [checking, setChecking] = useState<'all' | 'others' | null>(
    kase?.checking === true ? 'all' : null,
  );
  const checked = useEffectEvent(() => {
    setChecking('others');
    const held = kase?.blocks?.[by];

    say(
      held == null
        ? answerLineOf(name, ANSWER_BY[by])
        : `${answerLineOf(name, ANSWER_BY[by], true)} ${reasonOf(held, languageOf(id))}`,
    );
  });

  useEffect(() => {
    if (kase?.checking !== true) return;
    const first = window.setTimeout(checked, CHECK_ANSWERS_MS);
    const rest = window.setTimeout(() => setChecking(null), OTHERS_ANSWER_MS);

    return () => {
      window.clearTimeout(first);
      window.clearTimeout(rest);
    };
  }, [kase?.checking]);

  if (!to.manage) return <NoManage />;

  const blank = text.trim() === '';
  const notice = noticeOf(id, by, inbox.balance, canAlso);
  const language = languageOf(id);
  const block = kase?.blocks?.[by];
  const refusal =
    kase?.blocks == null
      ? null
      : noticeRefusalOf(
          by,
          kase.blocks,
          canAlso,
          language,
          (one) => noticePrice(id, one) <= inbox.balance,
        );
  const quiet =
    kase?.quiet == null || refusal != null || checking === 'all' ? null : quietLine(by, kase.quiet);
  const told = refusal == null && kase?.noChannel !== true && whyOff == null && checking !== 'all';

  function send(event?: FormEvent): void {
    event?.preventDefault();
    if (blank || sending || use.stopsSend()) return;
    if (stop.confirm()) {
      focus(STOPPED_FOCUS);
      return;
    }
    if (fail.fails()) return;
    const outcome = {
      ...(kase?.noChannel === true ? { untold: true } : {}),
      ...(block == null
        ? {}
        : { refused: { reason: notSentWhy(block, language), mark: markOf(block) } }),
      ...(quiet == null || kase?.quiet == null
        ? {}
        : { waits: filled(NW.waitingUntil, { time: kase.quiet }) }),
    };
    const settled = outcome.refused != null || outcome.waits != null || outcome.untold === true;

    const answer = {
      kind: 'answer' as const,
      id,
      text: text.trim(),
      ...(by === toldBy ? {} : { by }),
      ...outcome,
    };
    const said = answerSaid(
      { text: text.trim(), at: NOW, stage: settled ? 'told' : 'sending', by, ...outcome },
      name,
      toldBy,
    );

    if (isUseAnswerState(state)) {
      sendAnswer(answer, said);
      return;
    }
    act(answer);
    say(said);
    emptied();
  }

  function emptied(): void {
    use.typed();
    setClosed(false);
  }

  function tellBy(channel: Channel): void {
    setBy(channel);
    say(answerLineOf(name, ANSWER_BY[channel]));
    focus('answer');
  }

  return (
    <form ref={form} className="mg-answer" onSubmit={send}>
      <StoppedAbove stop={stop} />
      {closed && reason == null && <WindowClosed again={refusal == null} />}
      {reason != null ? (
        <WhyNot id={reasonId} words={reason} testId="messages-answer-closed" />
      ) : kase?.noChannel === true ? (
        <>
          <p className="mg-answer-line">
            <Glyph name="page" size={15} />
            {name === NW.unnamedGuest ? NW.answerOnPageNoName : filled(NW.answerOnPage, { name })}
          </p>
          <p className="mg-refused-none">{NW.noChannel}</p>
        </>
      ) : checking === 'all' ? (
        <p className="mg-answer-line">
          <Glyph name="page" size={15} />
          {name === NW.unnamedGuest ? NW.answerOnPageNoName : filled(NW.answerOnPage, { name })}
        </p>
      ) : refusal != null ? (
        <RefusedNotice
          refusal={refusal}
          name={name}
          by={ANSWER_BY[by]}
          onTell={tellBy}
          label={(channel) => filled(MW.tellNowAs, { channel: ANSWER_BY[channel] })}
          othersChecking={checking === 'others'}
        />
      ) : (
        <p className="mg-answer-line">
          <Glyph name="page" size={15} />
          {answerLineOf(name, ANSWER_BY[by])}
        </p>
      )}
      {told && notice.cost != null && <p className="mg-answer-cost">{notice.cost}</p>}
      {quiet != null && whyOff == null && (
        <p className="mg-answer-quiet">
          <Glyph name="clock" size={15} weight={2.2} />
          {quiet}
        </p>
      )}
      {told && notice.waits != null && (
        <div className="mg-answer-wait">
          <p className="mg-answer-waits">
            <Glyph name="clock" size={15} weight={2.2} />
            {notice.waits}
          </p>
          {kase?.ask == null ? (
            <button
              type="button"
              className="desk-text"
              onClick={() => tell(`${MW.addCredits} has its own design.`)}
            >
              {MW.addCredits}
            </button>
          ) : (
            <AskOwner start={kase.ask} owners={2} />
          )}
          {notice.others.length > 0 && (
            <div className="mg-answer-others">
              <p>{MW.tellNowBy}</p>
              {notice.others.map((channel) => (
                <button
                  key={channel}
                  type="button"
                  className="button mg-answer-other"
                  aria-label={filled(MW.tellNowAs, { channel: ANSWER_BY[channel] })}
                  onClick={() => tellBy(channel)}
                >
                  {channelWord(channel)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <StoppedSlot stop={stop} />
      {fail.failed != null && (
        <p className="desk-error mg-answer-failed" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {failLine('answer', fail.failed)}
        </p>
      )}
      <AnswerNote picker={use} />
      {use.offered && whyOff == null && !sending && <UseAnswer picker={use} name={name} />}
      <div className="mg-answer-row">
        <textarea
          ref={field}
          className="mg-answer-field"
          rows={1}
          aria-label={MW.yourAnswer}
          placeholder={MW.writeAnswer}
          aria-keyshortcuts={keys && whyOff == null ? 'R' : undefined}
          aria-describedby={whyOff}
          data-focus="answer"
          disabled={whyOff != null}
          readOnly={sending}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            use.typed();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) send();
          }}
        />
        <button
          type="submit"
          className={blank || sending ? 'mg-send is-off' : 'mg-send'}
          aria-label={MW.send}
          aria-keyshortcuts={whyOff == null ? 'Meta+Enter Control+Enter' : undefined}
          aria-describedby={whyOff}
          {...offButton(blank || sending, { dim: false })}
        >
          <Glyph name="send" size={20} weight={2.4} />
        </button>
      </div>
    </form>
  );
}

function manyTitle(id: ConvoId, first: Out | undefined, fixed: boolean): string {
  if (fixed) return id === 'invite' ? MW.invitation : PARKING.subject;
  if (first == null) return MW.newMessage;

  return first.change == null ? outTitle(first) : changeTitle(first.change);
}

/** What a conversation with many guests is, read once for its head and its thread. */
function manyOf(inbox: Inbox, id: ConvoId) {
  const first = outsIn(inbox, id)[0];
  const fixed = isFixedThread(id);
  const to: Audience = fixed ? { kind: 'all' } : (first?.to ?? { kind: 'all' });
  const world = first?.invite == null ? MESSAGES_WORLD : INVITE_WORLD;

  return { first, to, world, title: manyTitle(id, first, fixed) };
}

/** The head a follow-up is written under: its conversation's, as when the conversation is open (sc-131925). */
export function FollowHead({ id }: { id: ConvoId }) {
  return isSentTo(id) ? <SentToHead id={id} /> : <ManyHead id={id} />;
}

/** A message to many's Mark as done while Not reached keeps it in Needs you, and Mark as waiting once marked done (AC 23); it stays in Done when a bounce comes later. */
function ManyMark({ id, onDone }: { id: ConvoId; onDone: (id: ConvoId) => void }) {
  const { inbox, act, keys, focus, to: event } = useInbox();

  if (!event.manage) return null;
  if (inbox.done.includes(id))
    return (
      <button
        type="button"
        className="desk-text"
        aria-keyshortcuts={keys ? 'E' : undefined}
        onClick={() => {
          act({ kind: 'waiting', id });
          focus('heading');
        }}
      >
        {MW.markAsWaiting}
      </button>
    );
  if (rowOf(inbox, id, event.book.groups).tag?.kind !== 'waiting') return null;

  return (
    <button
      type="button"
      className="desk-text"
      aria-keyshortcuts={keys ? 'E' : undefined}
      onClick={() => onDone(id)}
    >
      <Glyph name="tick" size={17} weight={2.3} />
      {MW.markAsDone}
    </button>
  );
}

/** A conversation with many guests: its mark, its title and who it went to. */
function ManyHead({ id, action }: { id: ConvoId; action?: ReactNode }) {
  const { inbox, to: event } = useInbox();
  const { first, to, world, title } = manyOf(inbox, id);
  const parts =
    first?.change == null
      ? [
          toLine(to, event.book.groups),
          countOf(to, event.book.groups, world),
          id === 'invite' ? listed([MW.email, MW.sms]) : toldWords(wentOnOf(inbox, id)),
        ]
      : [
          first.change.to,
          first.change.gone === true ? null : first.change.count,
          toldWords(wentOnOf(inbox, id)),
        ];
  const line = parts.filter((part) => part != null && part !== '').join(' · ');

  return (
    <Head
      lead={<LeadMark lead={{ kind: 'many' }} size={44} />}
      title={title}
      line={line}
      action={action}
    />
  );
}

function ManyThread({
  id,
  state,
  onDone,
}: {
  id: ConvoId;
  state: MessagesState | null;
  onDone: (id: ConvoId) => void;
}) {
  const { inbox, to: event } = useInbox();
  const doneAt = inbox.done.includes(id) ? inbox.doneAt[id] : undefined;
  const reader = event.manage ? (readerOf(state)?.name ?? READER) : READER;
  const { first, to, world, title } = manyOf(inbox, id);
  const resending = inbox.resend?.thread === id;
  const toThem = id === 'invite' || first?.invite != null;

  return (
    <div className="mg-in">
      <ManyHead id={id} action={<ManyMark id={id} onDone={onDone} />} />
      <ol className="mg-stream" role="log" aria-live="off" ref={newestInView} aria-label={title}>
        <StreamItems thread={id} />
        {doneAt != null && (
          <SystemLine glyph="tick">
            {filled(MW.doneByMany, { name: reader, time: doneAt })}
          </SystemLine>
        )}
        {resending && (
          <li className="mg-said is-host">
            <ResendCard />
          </li>
        )}
      </ol>
      {!resending && (
        <MiniComposer
          to={to}
          placeholder={toThem ? MW.writeToThem : MW.writeFollowUp}
          thread={id}
          world={world}
        />
      )}
    </div>
  );
}

type SchedMode = 'waiting' | 'edit' | 'sendNow' | 'cancelAsk';

function modeOf(state: MessagesState | null): SchedMode {
  switch (state) {
    case 'scheduledEdit':
    case 'scheduledPausedEdit':
      return 'edit';
    case 'sendNow':
      return 'sendNow';
    case 'cancelAsk':
      return 'cancelAsk';
    default:
      return 'waiting';
  }
}

/** A message scheduled for later (sc-3963): dashed until it goes, edited in the box, sent now through the check, or cancelled after asking. */
function ScheduledThread({ sched, state }: { sched: Sched; state: MessagesState | null }) {
  const { inbox, act, focus, say, to: event } = useInbox();
  const [refused, setRefused] = useState(endedOf(sched) ? null : refusalOf(state));
  const [mode, setMode] = useState<SchedMode>(refused == null ? modeOf(state) : 'edit');
  const [words, setWords] = useState<Pick<Draft, 'subject' | 'body' | 'seed'>>({
    subject: sched.subject,
    body: refused == null ? sched.body : typedEdit(sched.body),
    seed: 0,
  });
  const [later, setLater] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const counted = useCounted(mode === 'edit' ? sched.to : undefined, event);
  const footer = useFooterWords();
  const stop = useSendingStopped('composer', `sched:${sched.id}`);
  const ended = endedOf(sched);
  const ending = endLine(sched);
  const why = endWhy(sched);
  const paused = sched.paused === true && !ended;
  const title = outTitle(sched);
  const when = { date: dayWords(sched.day), time: sched.time };
  const count = countOf(sched.to, event.book.groups) ?? 0;
  const check = checkOf(sched.to, sched.ticks, event.book.groups);
  const went =
    sched.outcome === 'sent' ? whoOf(inbox, 'sched', sched.id, event.book.groups).reach : null;

  function to(next: SchedMode, key: string): void {
    setPreviewing(false);
    setMode(next);
    focus(key);
  }

  function preview(on: boolean): void {
    setPreviewing(on);
    focus(on ? 'preview-edit' : 'preview');
  }

  function save(): void {
    setPreviewing(false);
    if (refused != null) return focus('refused-save');
    act({
      kind: 'resched',
      id: sched.id,
      sched: { subject: words.subject, body: words.body },
    });
    say(MW.savedSaid);
    to('waiting', 'edit');
  }

  return (
    <div className="mg-in">
      <Head
        lead={<LeadMark lead={{ kind: 'many' }} size={44} />}
        title={title}
        line={[
          toLine(sched.to, event.book.groups),
          ...(isEditCountState(state) ? [] : [count]),
          statusWord(sched),
        ].join(' · ')}
      />
      <ol className="mg-stream" role="log" aria-live="off" ref={newestInView} aria-label={title}>
        <DayRule>{sched.day === CLOCK.slice(0, 10) ? NW.today : when.date}</DayRule>
        <HostBubble
          subject={sched.subject}
          body={<Words body={sched.body} />}
          bits={mode === 'edit' && !paused ? [] : endBits(sched)}
          look={
            sched.outcome === 'sent'
              ? 'sent'
              : ended
                ? 'greyed'
                : mode === 'edit'
                  ? 'dashedFaded'
                  : 'dashed'
          }
        >
          {paused && (mode === 'edit' || mode === 'waiting') && <PausedLine />}
          {ended ? null : mode === 'edit' ? (
            refused == null && (
              <p className="mg-goes">{paused ? SW.editingPaused : filled(MW.editing, when)}</p>
            )
          ) : mode === 'waiting' ? (
            <>
              {!paused && (
                <p className="mg-goes">
                  {filled(MW.goesAt, { when: `${when.date}, ${when.time} ${ZONE_SHORT}` })}
                </p>
              )}
              {event.manage && (
                <div className="mg-acts is-end">
                  <button
                    type="button"
                    className="desk-text"
                    data-focus="edit"
                    onClick={() => to('edit', 'body')}
                  >
                    {MW.edit}
                  </button>
                  <button
                    type="button"
                    className="desk-text"
                    data-focus="send-now"
                    onClick={() => to('sendNow', 'check')}
                  >
                    {MW.sendNow}
                  </button>
                  <button
                    type="button"
                    className="desk-text is-red"
                    data-focus="cancel-ask"
                    onClick={() => to('cancelAsk', 'keep')}
                  >
                    {MW.cancelEllipsis}
                  </button>
                </div>
              )}
            </>
          ) : null}
          {went != null && (
            <Receipt
              reach={{
                ...went,
                parts: [
                  { kind: 'reached', count: went.reached },
                  { kind: 'none', count: went.of - went.reached },
                ],
              }}
              onWho={() => {
                act({ kind: 'reached', of: 'sched', thread: sched.id });
                focus('heading');
              }}
            />
          )}
        </HostBubble>
        {inbox.resend?.thread === sched.id && (
          <li className="mg-said is-host">
            <ResendCard />
          </li>
        )}
        {ending != null && (
          <SystemLine glyph={sched.cancelledAt != null ? 'clear' : 'clock'}>
            {ending}
            {why != null && <span className="mg-system-why">{why}</span>}
          </SystemLine>
        )}
        {mode === 'sendNow' && !ended && (
          <li className="mg-said is-host">
            <div className="mg-check" role="alertdialog" aria-label={MW.checkName}>
              <p className="mg-check-sentence" tabIndex={-1} data-focus="check">
                {many('cannotUndo', count)}
              </p>
              <p className="mg-check-line">{filled(MW.goesNowInstead, when)}</p>
              <SendPills pills={check.pills} />
              <p className="mg-cant-head">{filled(MW.cantBeTold, { count: check.cantTell })}</p>
              {check.credits != null && <p className="mg-credits">{check.credits}</p>}
              <div className="mg-check-acts">
                <button
                  type="button"
                  className="button button-primary mg-go"
                  onClick={() => {
                    if (stop.confirm()) {
                      act({ kind: 'resched', id: sched.id, sched: STOPPED_CAUGHT });
                      to('waiting', STOPPED_FOCUS);
                      return;
                    }
                    act({ kind: 'sendNow', id: sched.id });
                    focus('cancel');
                  }}
                >
                  {many('sendTo', count)}
                </button>
                <button
                  type="button"
                  className="desk-text"
                  onClick={() => to('waiting', 'send-now')}
                >
                  {MW.keepScheduled}
                </button>
              </div>
            </div>
          </li>
        )}
        {stop.refusals > 0 && (
          <li className="mg-said is-host">
            <StoppedSlot stop={stop} />
          </li>
        )}
        {mode === 'cancelAsk' && !ended && (
          <li className="mg-said is-host">
            <CancelAsk
              subject={title}
              onKeep={() => to('waiting', 'cancel-ask')}
              onCancel={() => {
                act({ kind: 'resched', id: sched.id, sched: { cancelledAt: '09:46' } });
                say(MW.cancelledSaid);
                to('waiting', 'heading');
              }}
            />
          </li>
        )}
        {refused != null && (
          <RefusedSave
            refusal={refused}
            onReload={() => {
              const now = reloaded(refused, sched);

              act({ kind: 'resched', id: sched.id, sched: now });
              setRefused(null);
              setWords({
                subject: sched.subject,
                body: now.body ?? sched.body,
                seed: words.seed + 1,
              });
              to('waiting', 'heading');
            }}
          />
        )}
      </ol>
      <StoppedAbove stop={stop} />
      {mode === 'edit' && !ended && !previewing && (
        <CountHeld plan={event.plan} hold={counted} asking={countKeyOf(sched.to)} />
      )}
      {mode === 'edit' && !ended && previewing && (
        <div className="mg-in is-compose">
          <h2 className="desk-unseen">{MW.preview}</h2>
          <div className="mg-compose-body is-top">
            <Preview draft={{ ...draftOf(sched.to), ...words, ticks: sched.ticks }} />
          </div>
          <PreviewBar saves onEdit={() => preview(false)} onSend={save} />
        </div>
      )}
      {mode === 'edit' && !ended && !previewing && (
        <Composer
          draft={words}
          tools
          refused={null}
          onDraft={(next) => setWords((now) => ({ ...now, ...next }))}
          onPreview={() => preview(true)}
          onSend={save}
          previewWaits={counted.unknown}
          previewOff={
            !counted.unknown && counted.count === 0 ? (
              <span lang={footer.lang}>{footer.nobodyToPreview}</span>
            ) : null
          }
          listFailed={
            counted.failed ? (
              <CountLost
                onRetry={() => {
                  counted.again();
                  focus('preview');
                }}
              />
            ) : null
          }
          editing={{ onChangeWhen: () => setLater(true) }}
        />
      )}
      {later && (
        <LaterDialog
          day={sched.day}
          time={sched.time}
          onCancel={() => setLater(false)}
          onNow={() => {
            setLater(false);
            to('sendNow', 'check');
          }}
          onSchedule={(day, time) => {
            setLater(false);
            act({ kind: 'resched', id: sched.id, sched: { day, time } });
            say(filled(MW.scheduledSaid, { date: dayWords(day), time }));
          }}
        />
      )}
    </div>
  );
}

function CancelAsk({
  subject,
  onKeep,
  onCancel,
}: {
  subject: string;
  onKeep: () => void;
  onCancel: () => void;
}) {
  const questionId = useId();
  const lineId = useId();

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onKeep();
    };

    document.addEventListener('keydown', keys);

    return () => document.removeEventListener('keydown', keys);
  }, [onKeep]);

  return (
    <div
      className="mg-ask"
      role="alertdialog"
      aria-labelledby={questionId}
      aria-describedby={lineId}
    >
      <p id={questionId} className="mg-ask-question">
        {filled(MW.cancelSubject, { subject })}
      </p>
      <p id={lineId} className="mg-check-line">
        {MW.cancelLine}
      </p>
      <div className="mg-acts is-end">
        <button type="button" className="desk-text" data-focus="keep" onClick={onKeep}>
          {MW.keepIt}
        </button>
        <button type="button" className="mg-danger" onClick={onCancel}>
          {MW.cancelMessage}
        </button>
      </div>
    </div>
  );
}
