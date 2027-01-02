import { type ReactNode, type Ref, type RefObject, useEffect, useEffectEvent, useRef } from 'react';
import { StyleSheet, type TextInputInstance, View, type ViewInstance } from 'react-native';

import { ReadOutAlertLine } from '../../components/AlertLine.tsx';
import { readOut } from '../../components/ReadOut.tsx';
import { focusChecked } from '../../components/Field.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Avatar } from '../../components/SettingsParts.tsx';
import { TextAction } from '../../components/Summary.tsx';
import { BigButton } from '../../components/messages/BigButton.tsx';
import { UnsureStatus, useBesideSaid } from './UnsureStatus.tsx';
import { CancelAsk, CheckCard, ResendCheck } from './CheckCard.tsx';
import { sendWithout } from './CheckWaits.ts';
import {
  AnswerBox,
  AnswerLines,
  type AnswerLinesProps,
  MiniComposer,
  NewComposer,
  PreviewBar,
  SendButton,
  ToHead,
} from './Composers.tsx';
import { HeldSentLine } from './HeldPage.tsx';
import {
  HELD_QUEUE_WORDS,
  type HeldReport,
  heldStepsOf,
  shortcutShown,
  stillHeldOf,
  toldByOf,
} from './HeldSent.ts';
import { GroupTile } from './MessagesList.tsx';
import {
  type Action,
  type Draft,
  type Messages,
  type NotSent,
  type Open,
  type OwnOf,
  type ReachedOf,
  ANSWER_SECONDS,
  answeredOf,
  heldAtCheck,
  sendWaits,
  bubbleHeld,
  channelsWords,
  checkLine,
  checkOf,
  composerFollowOf,
  dayWords,
  rowDay,
  draftTitle,
  messageName,
  noticeCostOf,
  noticeCreditsOf,
  linesUnder,
  resultOf,
  sendingReach,
  spokenAt,
  tellNowBy,
  tellingBy,
  draftChip,
  followChip,
  followChipLeft,
  followsUp,
  matchedNobody,
  earlierOf,
  isOwn,
  reachedOf,
  writing,
} from './MessagesModel.ts';
import {
  type ResendTicks,
  allFollowChip,
  followCountOf,
  inviteCardOf,
  inviteReceiptOf,
  isPageOnly,
  parkingLeftOf,
  parkingListedOf,
  reachViewOf,
  resendOf,
  resendTicksOf,
} from './Reach.ts';
import { parkingReachOf, parkingWentOn } from './ReasonsSample.ts';
import {
  GUESTS,
  type GuestKey,
  INVITATION,
  INVITATION_NOTE,
  type ManyKey,
  PARKING,
  PARKING_BODY,
  READER,
  SCHEDULE_AT,
  DAYS,
  PARKING_TIME,
  TO_FIGURES,
  HOSTS,
  HELD_TOO_LONG,
  RECEIPTS,
  NOW,
  TELL,
  OTHER_CHANNELS,
  ORG,
  WROTE_AGAIN,
} from './MessagesSample.ts';
import { changeCardOf, changeFollowOf, changeLineOf, changeTitle, sentLines } from './TellKinds.ts';
import { CHANNEL_IN_LINE, CHANNEL_WORD, type ChannelKey, STOP, W, say } from './MessagesWords.ts';
import { Preview } from './Preview.tsx';
import type { KeptAsk } from './KeptAsk.ts';
import { UNCONFIRMED_WORDS, unconfirmedShown } from './Unconfirmed.ts';
import { previewOf, previewOffOf } from './PreviewModel.ts';
import { RefusedSave } from './RefusedSave.tsx';
import { STW, caughtWholeLines, refusalOf } from './SoirelyStop.ts';
import { StopNotice, StopRefusalLine } from './SoirelyStopParts.tsx';
import { SW, pausedWaits, sayNobody, scheduledEnd } from './ScheduledSave.ts';
import { cannotTextNote } from './CannotText.ts';
import { CTW } from './CannotTextWords.ts';
import { clockNote } from './Sms.ts';
import { SMSW } from './SmsWords.ts';
import { type Stopping, headOf, stoppedLine } from './StopWriting.ts';
import {
  NoManageCard,
  NoticeAsk,
  RefusedLines,
  WindowClosed,
  noticeExtras,
} from './NoticeParts.tsx';
import {
  type NoticeCase,
  caseFor,
  guestOf,
  headLineOf,
  languageOf,
  movesSenders,
  nameOf,
  noticeLineOf,
  quietLine,
  addressesHidden,
  readsOnly,
  refusalOf as noticeRefusal,
} from './NoticeStates.ts';
import { NW, sayNotice } from './NoticeWords.ts';
import { tapParts } from './TapParts.tsx';
import { tapFor, tapItemsOf } from './TapStates.ts';
import { RefusedLine } from '../../components/messages/Composer.tsx';
import { MoreActions, StoppedInset } from '../../components/messages/StopWritingParts.tsx';
import { UnconfirmedCancelLine } from '../../components/messages/UnconfirmedCancelLine.tsx';
import { Held } from './HoldTop.tsx';
import {
  type Bit,
  CountdownLine,
  DayRule,
  FailedLine,
  GuestBubble,
  HostBubble,
  NotCancelledLine,
  NotSentBeside,
  PausedLine,
  Receipt,
  SendingLine,
  SoirelyCard,
  StatusLine,
  Stub,
  SystemLine,
} from './Stream.tsx';
import { autoSentParts } from './AutomaticSent.tsx';
import { answerBits, noticeBit } from './AnswerBits.ts';

/** What a conversation needs from the screen around it: the model, the refs that take focus, and the overlays it opens. */
export interface Talk {
  m: Messages;
  /** Why this event can't send (sc-3942's 409), read out on every way to send. */
  closed: string | null;
  dispatch: (action: Action) => void;
  wide: boolean;
  columns: boolean;
  refFor: (key: string) => (node: ViewInstance | null) => void;
  headRef: RefObject<TextHandle | null>;
  checkRef: RefObject<TextHandle | null>;
  subjectRef: RefObject<TextInputInstance | null>;
  bodyRef: RefObject<TextInputInstance | null>;
  answerRef: RefObject<TextInputInstance | null>;
  /** Each guest's Ask an owner, so a press, a sent line or a limit survives the answer's lines moving with the keys (sc-190829). */
  ownerAsks: RefObject<Map<GuestKey, KeptAsk>>;
  typed: string;
  onTyped: (text: string) => void;
  onAnswer: (key: GuestKey) => void;
  onDone: (key: GuestKey) => void;
  onManyDone: (key: ManyKey) => void;
  onTo: () => void;
  onInsert: () => void;
  onCaret: (at: number) => void;
  onWho: () => void;
  onWhoSent: (of: OwnOf) => void;
  locale: string;
  onWhoInvited: () => void;
  onFollowUp: (base: ManyKey | null) => void;
  onRetry: () => void;
  onConfirm: () => void;
  onCancelCountdown: () => void;
  onChangeIt: () => void;
  onSend: () => void;
  onResent: (count: number, ticks: ResendTicks) => void;
  onMatch: () => void;
  onChannel: (key: ChannelKey) => void;
  onLater: () => void;
  onSaveScheduled: () => void;
  onCancelScheduled: () => void;
  ownDesign: (what: string) => void;
  stop: Stopping;
  moreRef: Ref<ViewInstance>;
  insetRef: Ref<TextHandle>;
  onActions: () => void;
  onLetAgain: (key: GuestKey) => void;
  /** sc-203693: Waiting for credits, from the sent message that holds some of it. */
  onHeldQueue: () => void;
}

export interface Parts {
  title: string;
  titleLines?: number;
  line?: string | undefined;
  right?: ReactNode;
  /** On a phone, right sits under the head line and the name keeps the bar, as PersonConversation's does (sc-3978). */
  rightBelow?: boolean;
  lead?: ReactNode;
  head?: ReactNode;
  /** A follow-up's head, To alone, stays under the bar with the keys up, as the product's does (sc-188197). */
  headPinned?: boolean | undefined;
  /** The composer's Send, for a phone on its side with the keys up to stand beside it (sc-199878). */
  send?: ReactNode;
  /** The foot is Write a follow-up, closed: on a phone on its side it scrolls with the page (sc-199878, qa3 #201152). */
  mini?: boolean | undefined;
  under?: ReactNode;
  stream: ReactNode;
  align: 'end' | 'start';
  bare?: boolean | undefined;
  foot?: ReactNode;
  /** The answer's lines, which end the stream instead of the foot on a phone with the keys up (sc-190829). */
  footLines?: ReactNode;
  /** A WhatsApp tap ends the transcript, so the one scroll opens at the reply, as the product's does (sc-46343). */
  openAtReply?: boolean;
}

const SAMPLE_CHANNELS: readonly ChannelKey[] = ['email', 'sms'];
const HELD_CHANNELS: readonly ChannelKey[] = ['email', 'wa'];

function many(locale: string, channels = SAMPLE_CHANNELS): string {
  return channels.length === 0 ? say.onPage : say.onPageTold(channelsWords(channels, locale));
}

function toldBy(channels: Record<ChannelKey, boolean>, locale: string): string {
  return channelsWords(
    (['email', 'sms', 'wa'] as const).filter((key) => channels[key]),
    locale,
  );
}

const ALL = TO_FIGURES.all.count;

function told(channel: keyof typeof CHANNEL_IN_LINE): string {
  return say.toldBy(CHANNEL_IN_LINE[channel]);
}

/** A sender Soirely could not match (sc-3976): their message and Choose the guest, then once matched the answer box. */
function unknownParts(talk: Talk): Parts {
  const { m } = talk;
  const guest = GUESTS.unknown;
  const matched = m.matched;
  const answer = m.answers.unknown;
  const kase = caseFor(m, 'unknown');
  const hidden = addressesHidden(m);
  const reader = m.reader ?? READER;
  const doneOrWaiting = m.done.includes('unknown') ? (
    <TextAction
      label={W.markAsWaiting}
      onPress={() => talk.dispatch({ type: 'markWaiting', key: 'unknown' })}
      testID="messages.waiting"
    />
  ) : (
    <TextAction
      label={W.markAsDone}
      glyph="tick"
      onPress={() => talk.onDone('unknown')}
      testID="messages.done"
    />
  );

  return {
    title: matched ?? (hidden ? NW.unknownSender : guest.name),
    line:
      matched == null
        ? say.where(CHANNEL_WORD.email, W.notMatched)
        : say.where(hidden ? CHANNEL_WORD.email : guest.head, W.matchedByHand),
    right:
      headOf(talk.stop, 'unknown') === 'none' ? undefined : matched == null ? (
        doneOrWaiting
      ) : (
        <View style={styles.rights}>
          <TextAction label={W.changeGuest} onPress={talk.onMatch} testID="messages.changeGuest" />
          {doneOrWaiting}
        </View>
      ),
    rightBelow: true,
    lead: <Avatar initials={matched == null ? '?' : initialsOf(matched)} side={44} tone={0} />,
    stream: (
      <>
        <DayRule text={dayWords(DAYS.parking, talk.locale)} />
        <GuestBubble text={guest.asked.text} where="email" when={guest.asked.time} />
        {matched == null ? (
          <View style={styles.unmatched}>
            <Text size={14.5} weight="medium" style={styles.unmatchedLine}>
              {hidden ? NW.couldNotMatch : say.couldntMatch(guest.head)}
            </Text>
            {talk.stop.manage && (
              <BigButton
                label={W.chooseGuest}
                onPress={talk.onMatch}
                testID="messages.chooseGuest"
              />
            )}
          </View>
        ) : (
          <SystemLine
            text={
              hidden
                ? sayNotice.matchedLineNoAddress(matched, reader)
                : say.matchedLine(matched, READER, guest.head)
            }
            glyph="tick"
          />
        )}
        {matched != null && kase?.extras != null && noticeExtras(kase.extras, matched)}
        {answer != null && (
          <HostBubble
            text={answer.text}
            settles={answer.seen == null}
            bits={[
              { word: W.onGuestPage, where: 'page' },
              { word: say.byAt(reader, answer.time) },
              { word: told('email'), mark: 'delivered' },
              { word: W.notSeenYet },
            ]}
          />
        )}
      </>
    ),
    align: 'end',
    footLines:
      talk.stop.manage && matched != null && talk.closed == null ? (
        <AnswerLines name={matched} channel="email" />
      ) : undefined,
    foot: !talk.stop.manage ? (
      <NoManageCard />
    ) : matched == null ? undefined : (
      <AnswerBox
        name={matched}
        channel="email"
        value={talk.typed}
        reason={talk.closed}
        fieldRef={talk.answerRef}
        onChange={talk.onTyped}
        onSend={() => talk.onAnswer('unknown')}
      />
    ),
  };
}

function initialsOf(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0] ?? '')
    .join('')
    .slice(0, 2);
}

function guestParts(talk: Talk, key: GuestKey): Parts {
  const { m } = talk;
  if (key === 'unknown') return unknownParts(talk);
  const guest = guestOf(m, key);
  const name = nameOf(guest);
  const kase = caseFor(m, key);
  const untold = kase?.noChannel === true;
  const reader = m.reader ?? READER;
  const answer = m.answers[key];
  const answered = answeredOf(m, key);
  const before = m.wroteAgain?.[key];
  const again = WROTE_AGAIN[key];
  const done = m.done.includes(key) || key === 'marta';
  const headLine = headLineOf(m, key, talk.locale);
  const at = m.doneAt[key];
  const history: ReactNode[] = [];
  const asked = (
    <GuestBubble
      key="asked"
      text={guest.asked.text}
      where={guest.asked.where}
      when={guest.asked.time || rowDay(guest.asked.day, '', talk.locale)}
    />
  );

  if (kase?.askedFirst === true)
    history.push(<DayRule key="d0" text={dayWords(guest.asked.day, talk.locale)} />, asked);

  if (key === 'ines')
    history.push(
      <DayRule key="d1" text={dayWords(DAYS.invite, talk.locale)} />,
      <Stub
        key="inv"
        title={W.invitation}
        mark="mail"
        bits={[
          { word: say.where(CHANNEL_WORD.email, W.delivered), mark: 'delivered' },
          { word: say.seenAt(rowDay(DAYS.inviteSeen, '', talk.locale)) },
        ]}
      />,
      <DayRule key="d2" text={dayWords(DAYS.parking, talk.locale)} />,
      <Stub
        key="park"
        title={PARKING}
        mark="group"
        bits={[{ word: W.onTheirPage }, parkingBit(kase), { word: say.seenAt('19:02') }]}
      />,
      <DayRule key="d3" text={W.today} />,
    );
  if (key === 'kwame') {
    if (talk.wide || kase?.askedFirst === true)
      history.push(<DayRule key="d1" text={dayWords(DAYS.parking, talk.locale)} />);
    history.push(
      <Stub
        key="park"
        title={PARKING}
        mark="group"
        bits={[
          { word: W.onTheirPage },
          { word: told('sms'), mark: 'delivered' },
          { word: W.notSeenYet },
        ]}
      />,
    );
  }
  if (key === 'lucia' && m.heldTooLong)
    history.push(
      <DayRule key="d0" text={dayWords(HELD_TOO_LONG.day, talk.locale)} />,
      <GuestBubble
        key="ask0"
        text={HELD_TOO_LONG.asked}
        where="page"
        when={HELD_TOO_LONG.askedAt}
      />,
      <HostBubble
        key="ans0"
        text={HELD_TOO_LONG.answer}
        settles={false}
        bits={[
          { word: W.onGuestPage, where: 'page' },
          { word: say.byAt(READER, HELD_TOO_LONG.answeredAt) },
          noticeBit({ by: 'wa', notice: 'tooLate' }),
          { word: W.notSeenYet },
        ]}
      />,
    );
  const tap = tapFor(m, key);

  if (tap?.first === true)
    history.push(
      <DayRule key="d1" text={dayWords(DAYS.invite, talk.locale)} />,
      <Stub
        key="inv"
        title={W.invitation}
        mark="wa"
        bits={[{ word: say.where(CHANNEL_WORD.wa, W.read), mark: 'delivered' }]}
      />,
    );
  else if (key === 'lucia' || key === 'valentina')
    history.push(
      <DayRule
        key="d1"
        text={guest.asked.day === DAYS.today ? W.today : dayWords(guest.asked.day, talk.locale)}
      />,
    );
  if (key === 'marta') history.push(<DayRule key="d1" text={dayWords(DAYS.marta, talk.locale)} />);

  const doneLine = m.done.includes(key) && at != null;
  const taps = tap == null ? null : tapParts(tapItemsOf(tap));
  const stream = (
    <>
      {history}
      {kase?.askedFirst !== true && tap?.first !== true && asked}
      {key === 'kwame' && kase == null && talk.closed == null && (
        <SystemLine text={W.cameBySms} mark="sms" />
      )}
      {kase?.extras != null && noticeExtras(kase.extras, name)}
      {!doneLine && taps}
      {before != null && (
        <HostBubble text={before.text} settles={false} bits={answerBits(before, reader)} />
      )}
      {before != null && again != null && (
        <GuestBubble text={again} where={guest.asked.where} when={NOW} />
      )}
      {answer != null && (
        <HostBubble
          text={answer.text}
          settles={answer.seen == null}
          bits={answerBits(answer, reader)}
        />
      )}
      {doneLine && at != null && <SystemLine text={say.doneBy(reader, at)} glyph="tick" />}
      {doneLine && taps}
      {stopRefusal(m, key)}
    </>
  );
  const doneOrWaiting = answered ? null : done ? (
    <TextAction
      label={W.markAsWaiting}
      onPress={() => talk.dispatch({ type: 'markWaiting', key })}
      testID="messages.waiting"
    />
  ) : (
    <TextAction
      label={W.markAsDone}
      glyph="tick"
      onPress={() => talk.onDone(key)}
      testID="messages.done"
    />
  );
  const { stop } = talk;
  const stopped = stop.stopped[key];
  const head = headOf(stop, key);
  const change = movesSenders(kase) && (
    <TextAction label={W.changeGuest} onPress={talk.onMatch} testID="messages.changeGuest" />
  );
  const lines: AnswerLinesProps = {
    name,
    channel: tellingBy(m, key),
    cost: untold ? null : noticeCostOf(m, key),
    others: untold ? [] : tellNowBy(m, key),
    onTellBy: (channel) => talk.dispatch({ type: 'tellBy', key, channel }),
    notice: kase == null ? {} : noticeOf(talk, key, kase),
  };
  const right =
    head === 'none' ? undefined : head === 'doneAndMore' ? (
      <View style={styles.withMore}>
        {change}
        {doneOrWaiting}
        <MoreActions
          open={stop.menu}
          onPress={talk.onActions}
          buttonRef={talk.moreRef}
          label={STOP.moreActions}
        />
      </View>
    ) : (
      doneOrWaiting
    );

  return {
    title: name,
    line: headLine === '' ? undefined : headLine,
    right,
    rightBelow: headLine !== '' || change !== false || doneOrWaiting != null,
    lead: (
      <Avatar
        initials={guest.initials}
        side={44}
        tone={0}
        glyph={guest.initials === '' ? 'person' : undefined}
      />
    ),
    under:
      stopped == null ? undefined : (
        <StoppedInset
          words={STOP}
          line={stoppedLine(stopped, talk.locale)}
          manage={stop.manage}
          saving={stop.saving === 'letAgain'}
          failed={stop.failed === 'letAgain'}
          lineRef={talk.insetRef}
          onLetAgain={() => talk.onLetAgain(key)}
        />
      ),
    stream,
    align: 'end',
    openAtReply: taps != null && (doneLine || (before == null && answer == null)),
    footLines: stop.manage && talk.closed == null ? <AnswerLines {...lines} /> : undefined,
    foot: !stop.manage ? (
      <NoManageCard />
    ) : (
      stopFoot(
        m,
        <AnswerBox
          {...lines}
          value={talk.typed}
          reason={talk.closed}
          fieldRef={talk.answerRef}
          autoFocus={(key === 'kwame' || kase != null) && talk.typed !== ''}
          onChange={talk.onTyped}
          onSend={() => talk.onAnswer(key)}
        />,
      )
    ),
  };
}

function ToRefusedAtSend({ draft }: { draft: Draft }) {
  if (draft.toRefused?.at !== 'send') return null;

  return (
    <View style={styles.aboveBox}>
      <ReadOutAlertLine text={draft.toRefused.words} testID="messages.sendRefused" />
    </View>
  );
}

/** The refusal stays where Send was pressed, under the message it kept. */
function stopRefusal(m: Messages, where: GuestKey | 'composer') {
  if (m.stopRefusedIn !== where) return null;

  return (
    <StopRefusalLine
      refusal={refusalOf('composer')}
      press={m.soirelyStop?.refused ?? 0}
      end
      testID="messages.soirelyStop.refused"
    />
  );
}

function stopFoot(m: Messages, box: ReactNode) {
  if (m.soirelyStop?.seen !== true) return box;

  return (
    <View style={styles.stopFoot}>
      <StopNotice stop={m.soirelyStop} testID="messages.soirelyStop.notice" />
      {box}
    </View>
  );
}

function parkingBit(kase: NoticeCase | null): Bit {
  if (kase?.parking === 'bounced')
    return { word: say.where(CHANNEL_WORD.email, W.bounced), mark: 'bounced' };
  if (kase?.parking === 'spam')
    return { word: say.where(CHANNEL_WORD.email, NW.reportedAsSpam), mark: 'delivered' };

  return { word: told('email'), mark: 'delivered' };
}

/** sc-3976's lines in the answer box: the 24 hours closed, the refusal, the quiet-hours wait, Ask an owner. */
function noticeOf(talk: Talk, key: GuestKey, kase: NoticeCase) {
  const { m } = talk;
  const by = tellingBy(m, key);
  const refusal =
    kase.blocks == null
      ? null
      : noticeRefusal(
          by,
          kase.blocks,
          othersOf(key, kase),
          languageOf(key, talk.locale),
          (one) => noticeCreditsOf(key, one) <= m.balance,
        );

  return {
    closed: kase.windowClosed === true ? <WindowClosed again={refusal == null} /> : undefined,
    refused:
      refusal == null ? undefined : (
        <RefusedLines
          refusal={refusal}
          name={nameOf(guestOf(m, key))}
          channel={by}
          onTellBy={(channel) => talk.dispatch({ type: 'tellBy', key, channel })}
        />
      ),
    quiet: refusal == null && kase.quiet != null ? quietLine(by, kase.quiet) : null,
    ask:
      kase.ask == null ? undefined : (
        <NoticeAsk
          start={kase.ask}
          keeper={{
            was: talk.ownerAsks.current.get(key),
            keep: (ask) => talk.ownerAsks.current.set(key, ask),
          }}
        />
      ),
    ...lineOf(noticeLineOf(nameOf(guestOf(m, key)), kase, CHANNEL_IN_LINE[by])),
  };
}

function lineOf(line: string | undefined): { line?: string } {
  return line == null ? {} : { line };
}

function othersOf(key: GuestKey, kase: NoticeCase): readonly ChannelKey[] {
  return kase.others ?? OTHER_CHANNELS[key] ?? [];
}

/** The resend's check, in the conversation of the message whose Who it reached asked for it. */
export function Resend({ talk, of }: { talk: Talk; of: ReachedOf }) {
  return (
    <ResendCheck
      opensWith={resendTicksOf(talk.m, of)}
      checkOf={(ticks) => resendOf(talk.m, of, ticks)}
      balance={talk.m.balance}
      waits={talk.m.waits}
      headRef={talk.checkRef}
      onGo={talk.onResent}
      onChange={() => talk.dispatch({ type: 'resending', open: false })}
      onSeeAll={(still) => talk.ownDesign(say.seeAll(still))}
      onBack={() => {
        talk.dispatch({ type: 'resending', open: false });
        talk.dispatch({ type: 'open', open: { kind: 'reached', of } });
      }}
    />
  );
}

/** The check for one of the hosts' own messages, always at the end of the conversation. */
function ownResend(talk: Talk): ReactNode {
  const of = reachedOf(talk.m);

  return talk.m.resending && isOwn(of) ? <Resend talk={talk} of={of} /> : null;
}

function notSentWords(notSent: NotSent, locale: string): string {
  const offline = notSent.why === 'offline';
  if (notSent.at == null) return offline ? W.sendOffline : W.sendRefused;
  const day = dayWords(notSent.at.date, locale);

  return offline
    ? say.notScheduledOffline(day, notSent.at.time)
    : say.notScheduledRefused(day, notSent.at.time);
}

/** In the demo, Soirely answers a Try again after ANSWER_SECONDS (#172703). Then focus goes to the countdown's Cancel, back to Try again if it failed again, or to the box once a Schedule goes, said only then. */
function useRetryAnswer(
  talk: Talk,
  draft: Draft,
  index: number | undefined,
  refs: { retry: RefObject<ViewInstance | null>; cancel: RefObject<ViewInstance | null> },
) {
  const notSent = draft.notSent;
  const waiting = notSent?.waiting === true;
  const onAnswer = useEffectEvent(() => {
    if (index == null || notSent == null) return;
    talk.dispatch({ type: 'answeredEarlier', index });
    if (notSent.again != null) {
      setTimeout(() => moveScreenReaderFocus(refs.retry.current), 350);
      return;
    }
    if (notSent.at == null) {
      setTimeout(() => moveScreenReaderFocus(refs.cancel.current), 350);
      return;
    }
    readOut(say.scheduledSaid(dayWords(notSent.at.date, talk.locale), notSent.at.time));
    setTimeout(() => focusChecked(talk.bodyRef), 350);
  });

  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setTimeout(() => onAnswer(), ANSWER_SECONDS * 1000);

    return () => clearTimeout(timer);
  }, [waiting]);
}

/** An earlier message counting down is said at 10, 5 and 0, as the box's own is (MessagesScreen). */
function useEarlierSaid(draft: Draft, earlier: boolean) {
  const step = draft.step;
  const seconds = draft.seconds;
  const count = resultOf(draft).count;

  useEffect(() => {
    if (!earlier) return;
    if (step === 'countdown') {
      const words = spokenAt(seconds, count);
      if (words != null) readOut(words);
    } else if (step === 'sending' && seconds === 0) readOut(say.queued(count));
  }, [earlier, step, seconds, count]);
}

/** A message the hosts sent: their words, then where it went and what happened (the receipt once it is sent). */
function SentMessage({
  talk,
  draft,
  last,
  follow = false,
  index,
}: {
  talk: Talk;
  draft: Draft;
  last: boolean;
  follow?: boolean;
  /** Its place among the thread's earlier messages, for one that failed or counts after a Cancel (sc-134137). */
  index?: number;
}) {
  const result = resultOf(draft);
  const of = last || index == null ? 'draft' : earlierOf(draft, index);
  const retryRef = useRef<ViewInstance>(null);
  const cancelRef = useRef<ViewInstance>(null);
  useRetryAnswer(talk, draft, index, { retry: retryRef, cancel: cancelRef });
  useEarlierSaid(draft, !last && index != null);
  useBesideSaid({
    draft,
    beside: !last && index != null,
    locale: talk.locale,
    refs: { cancel: cancelRef, retry: retryRef, head: talk.headRef },
  });
  const view = draft.step === 'sent' ? reachViewOf(talk.m, of) : null;
  const time = draft.step === 'sent' || !last || follow ? say.byAt(READER, draft.time) : draft.time;
  const held = last && bubbleHeld(talk.m, draft);
  const sendingCount = sendingReach(talk.m, draft);
  const nobody = matchedNobody(draft);
  const bits: Bit[] = nobody
    ? []
    : !held && (draft.step === 'sending' || draft.step === 'sent')
      ? [{ word: W.onTheirPage, where: 'page' }, { word: time }]
      : [{ word: draft.time }];

  return (
    <>
      <HostBubble
        subject={draft.subject}
        text={draft.body}
        bits={bits}
        greyed={nobody}
        faded={draft.step === 'failed' || draft.unsure != null}
        settles={last && draft.step === 'sending'}
      />
      {last && draft.step === 'countdown' && !unconfirmedShown(draft) && (
        <CountdownLine
          seconds={draft.seconds}
          cancelRef={talk.refFor('cancel')}
          onCancel={talk.onCancelCountdown}
        />
      )}
      {linesUnder(draft, last, held).map((line) =>
        line.kind === 'sending' ? (
          <SendingLine
            key={line.kind}
            {...(sendingCount == null ? {} : { reach: sendingCount })}
            onWho={() => talk.onWhoSent(of)}
          />
        ) : line.kind === 'queued' ? (
          <StatusLine key={line.kind} text={line.text} />
        ) : line.kind === 'unconfirmed' ? (
          <UnconfirmedCancelLine key={line.kind} words={UNCONFIRMED_WORDS[line.status.language]} />
        ) : (
          <NotCancelledLine key={line.kind} line={line.line} />
        ),
      )}
      {nobody && <SystemLine text={sayNobody.line(draft.at?.time ?? draft.time)} glyph="x" />}
      {!last && index != null && draft.unsure != null && (
        <View style={styles.beside}>
          <UnsureStatus
            unsure={draft.unsure}
            onCheck={() => talk.dispatch({ type: 'checkEarlier', index })}
          />
        </View>
      )}
      {view != null && (
        <Receipt
          reached={view.parts[0]?.count ?? result.reached}
          of={result.count}
          seen={result.seen}
          onWho={() => talk.onWhoSent(of)}
          bar={view.parts}
          {...(isPageOnly({ draft }, 'draft') ? { line: view.line } : {})}
          {...(draft.heldReport == null ? {} : { line: null })}
        />
      )}
      {last && draft.step === 'sent' && draft.heldReport != null && (
        <StillHeld talk={talk} report={draft.heldReport} />
      )}
      {last && draft.step === 'sent' && talk.m.heldAfterSend != null && (
        <HeldSentLine held={talk.m.heldAfterSend} />
      )}
      {last && draft.step === 'failed' && (
        <FailedLine retryRef={talk.refFor('retry')} onRetry={talk.onRetry} />
      )}
      {!last && index != null && draft.step === 'countdown' && (
        <CountdownLine
          seconds={draft.seconds}
          cancelRef={cancelRef}
          onCancel={() => talk.dispatch({ type: 'cancelEarlier', index })}
        />
      )}
      {!last && index != null && draft.notSent != null && (
        <FailedLine
          text={notSentWords(draft.notSent, talk.locale)}
          waiting={draft.notSent.waiting === true}
          retryRef={retryRef}
          onRetry={() => talk.dispatch({ type: 'retryEarlier', index })}
        />
      )}
      {last && ownResend(talk)}
    </>
  );
}

/** What of this message still waits for credits and the way to the event's queue, both gone with its last hold (sc-203693). */
function StillHeld({ talk, report }: { talk: Talk; report: HeldReport }) {
  return (
    <>
      <HeldSentLine
        held={stillHeldOf(report)}
        wide={talk.wide}
        shortcutRef={talk.refFor('heldQueue')}
        shortcut={
          shortcutShown(report)
            ? {
                label: HELD_QUEUE_WORDS[report.language].title,
                onPress: talk.onHeldQueue,
              }
            : null
        }
      />
      {!talk.m.resending && <HeldSteps talk={talk} report={report} />}
    </>
  );
}

/** The same steps under the message and in Who it reached, so either can change while it is open (sc-203693). */
export function HeldSteps({ talk, report }: { talk: Talk; report: HeldReport }) {
  const steps = heldStepsOf(report);
  if (steps.length === 0) return null;

  return (
    <DemoOnly title="Demo only">
      {steps.map(({ step, label }) => (
        <TextAction
          key={step}
          label={label}
          plain
          wraps
          onPress={() => talk.dispatch({ type: 'heldStep', step })}
          testID={`messages.held.demo.${step}`}
        />
      ))}
    </DemoOnly>
  );
}

interface Own {
  head?: ReactNode;
  headPinned?: boolean | undefined;
  send?: ReactNode;
  line?: string | undefined;
  stream: ReactNode;
  bare?: boolean | undefined;
  align: 'end' | 'start';
  foot: ReactNode;
  mini?: boolean | undefined;
  writing: boolean;
}

/** The active thread's own messages, after whatever it follows up: those sent, then the one being written, checked or sent. */
function ownParts(talk: Talk, followUp: string): Own {
  const { m, dispatch } = talk;
  const draft = m.draft;
  const thread = m.thread;
  if (draft == null || thread == null)
    return { stream: null, align: 'end', foot: null, writing: false };
  const locked = followsUp(thread);
  const toWord = say.toGroup(locked ? followChip(draft) : draftChip(draft));
  const sentBefore = thread.earlier.map((one, index) => (
    <SentMessage key={index} talk={talk} draft={one} last={false} index={index} />
  ));
  const earlier = [
    ...sentBefore,
    ...(locked
      ? [<SystemLine key="followUp" text={say.followUpLine(resultOf(draft).count)} mark="group" />]
      : []),
  ];
  const head = (
    <ToHead
      draft={draft}
      picking={m.picking}
      locked={locked}
      held={heldAtCheck(draft)}
      toRef={talk.refFor('to')}
      onTo={talk.onTo}
      onChannel={(key) => dispatch({ type: 'channel', key })}
    />
  );
  const composer = (tools: boolean, onConfirm?: () => void) => (
    <>
      {draft.numbersLost != null && (
        <View style={styles.aboveBox} testID="messages.numbersLost">
          <RefusedLine key={draft.numbersLost} words={W.figuresFailed} />
        </View>
      )}
      <ToRefusedAtSend draft={draft} />
      <NewComposer
        draft={draft}
        tools={tools}
        held={heldAtCheck(draft)}
        autoFocus={draft.cancelled}
        locale={talk.locale}
        subjectRef={talk.subjectRef}
        bodyRef={talk.bodyRef}
        sendRef={talk.refFor('send')}
        insertRef={talk.refFor('insert')}
        onSubject={(text) => dispatch({ type: 'subject', text })}
        onBody={(text) => dispatch({ type: 'body', text })}
        onCaret={talk.onCaret}
        onInsert={talk.onInsert}
        onPreview={() => dispatch({ type: 'preview' })}
        previewOff={previewOffOf(m)}
        onSend={talk.onSend}
        onConfirm={onConfirm}
      />
    </>
  );

  const resend = ownResend(talk);
  if (m.resending && writing(draft))
    return {
      stream: (
        <>
          {sentBefore}
          {resend}
        </>
      ),
      align: 'end',
      foot: null,
      mini: false,
      writing: false,
    };
  if (draft.step === 'write')
    return {
      head,
      headPinned: locked,
      send: (
        <SendButton
          ref={talk.refFor('send')}
          on={draft.body.trim() !== ''}
          onPress={talk.onSend}
          testID="messages.send"
        />
      ),
      stream: (
        <>
          {earlier}
          {draft.cancelled && (talk.wide || draft.failedBeside != null) && (
            <StatusLine text={W.cancelled} />
          )}
          {draft.failedBeside != null && (
            <NotSentBeside text={notSentWords(draft.failedBeside, talk.locale)} />
          )}
          {m.stopRefusedIn === 'composer' && <Held>{stopRefusal(m, 'composer')}</Held>}
        </>
      ),
      align: 'end',
      foot: stopFoot(m, composer(true)),
      writing: true,
    };
  if (draft.step === 'preview')
    return {
      bare: true,
      stream: (
        <Preview
          draft={draft}
          columns={talk.columns}
          phone={!talk.wide}
          as={previewOf(m)}
          dispatch={dispatch}
        />
      ),
      align: 'start',
      foot: (
        <PreviewBar
          sendRef={talk.refFor('send')}
          onEdit={() => dispatch({ type: 'edit' })}
          onSend={talk.onSend}
        />
      ),
      writing: true,
    };
  const closedNote = cannotTextNote(draft.cannotText, m.clock);
  const note = closedNote ?? clockNote(m.clock);
  if (draft.step === 'check')
    return {
      head: talk.wide ? head : undefined,
      headPinned: locked,
      line: talk.wide ? undefined : checkLine(toWord, draft.channels, talk.locale),
      stream: (
        <>
          {earlier}
          <Held
            atFoot={
              draft.unsure != null ||
              sendWaits(draft) ||
              draft.going === 'refused' ||
              (draft.going === 'offline' && (draft.chosen != null || locked))
            }
          >
            <CheckCard
              draft={draft}
              locale={talk.locale}
              headRef={talk.checkRef}
              goRef={talk.refFor('go')}
              laterRef={talk.refFor('later')}
              statusRef={talk.refFor('status')}
              onCheckStatus={() => dispatch({ type: 'checkStatus' })}
              onGo={talk.onConfirm}
              onLater={talk.onLater}
              onChange={talk.onChangeIt}
              onKeep={() => dispatch({ type: 'keepScheduled' })}
              onChannel={talk.wide && locked ? undefined : talk.onChannel}
              onSeeAll={(count) => talk.ownDesign(say.seeAll(count))}
              balance={m.balance}
              waits={m.waits}
              clock={m.clock}
              onWithout={(drops) => {
                for (const action of sendWithout(drops)) dispatch(action);
              }}
            />
            {note != null && (
              <DemoOnly title={draft.cannotText?.closes == null ? SMSW.demoTitle : CTW.demoClosed}>
                <Text size={13.5} weight="medium" style={styles.note}>
                  {note}
                </Text>
              </DemoOnly>
            )}
          </Held>
        </>
      ),
      align: 'end',
      foot: composer(
        false,
        !talk.wide && locked && draft.unsure == null ? talk.onConfirm : undefined,
      ),
      writing: true,
    };

  return {
    line:
      draft.heldReport != null
        ? `${toWord} · ${many(talk.locale, toldByOf(draft.heldReport))}`
        : Object.values(draft.channels).some(Boolean)
          ? `${toWord} · ${say.onPageTold(toldBy(draft.channels, talk.locale))}`
          : `${toWord} · ${say.onPage}`,
    stream: (
      <>
        {earlier}
        <SentMessage talk={talk} draft={draft} last follow={thread.earlier.length > 0} />
      </>
    ),
    align: 'end',
    foot: talk.m.resending
      ? null
      : stopFoot(
          m,
          <MiniComposer
            to={followChipLeft(draft)}
            placeholder={followUp}
            locked
            off={draft.step !== 'sent' && draft.step !== 'sending'}
            follow={matchedNobody(draft) ? 0 : composerFollowOf(draft)}
            kept={draft.followLeft === 0 ? talk.m.followRefused : undefined}
            onOpen={() => talk.onFollowUp(thread.base)}
          />,
        ),
    mini: !talk.m.resending,
    writing: false,
  };
}

/** How a scheduled message stands: Scheduled, or how it ended. */
function scheduledWord(draft: Draft, locale: string): string {
  if (draft.caught === true) return STW.rowStatus;
  if (draft.step === 'cancelled') return W.cancelledTag;
  if (draft.outcome === 'sent') return say.onPageTold(toldBy(draft.channels, locale));

  return draft.outcome === 'tooLate' ? W.tooLate : W.scheduled;
}

function endBits(draft: Draft, when: string): Bit[] {
  if (draft.outcome === 'sent')
    return [{ word: W.onTheirPage, where: 'page' }, { word: say.byAt(READER, draft.time) }];
  if (draft.outcome === 'tooLate') return [{ word: W.tooLate, mark: 'notsent' }];
  if (draft.outcome === 'nobody') return [];

  return draft.paused === true && draft.step === 'scheduled'
    ? [{ word: W.scheduled, ring: true }, { word: when }]
    : [];
}

/** A scheduled message (sc-3963): dashed until it goes, with Edit, Send now and Cancel…, each drawn on Messaging-B-Phone-3. */
function scheduledParts(talk: Talk, draft: Draft): Parts {
  const { dispatch } = talk;
  const at = draft.at ?? SCHEDULE_AT;
  const day = dayWords(at.date, talk.locale);
  const cancelled = draft.step === 'cancelled';
  const paused = draft.paused === true && !cancelled && draft.outcome == null;
  const refused = talk.m.refusedSave;
  const end = scheduledEnd(draft, readsOnly(talk.m));
  const shown = draft.was ?? { subject: draft.subject, body: draft.body };
  const bubble = (
    <HostBubble
      subject={shown.subject}
      text={shown.body}
      bits={endBits(draft, say.inZone(day, at.time, W.londonTime))}
      dashed={!cancelled && draft.outcome == null}
      greyed={cancelled || draft.outcome === 'tooLate' || draft.outcome === 'nobody'}
      faded={draft.was != null}
    />
  );
  let rest: ReactNode = null;
  let foot: ReactNode;

  if (end === 'preview')
    return {
      title: messageName(draft),
      bare: true,
      stream: (
        <Preview
          draft={draft}
          columns={talk.columns}
          phone={!talk.wide}
          as={previewOf(talk.m)}
          dispatch={dispatch}
        />
      ),
      align: 'start',
      foot: <PreviewBar onEdit={() => dispatch({ type: 'edit' })} onSave={talk.onSaveScheduled} />,
    };
  if (end === 'cancelled' && draft.caught === true) {
    const caught = caughtWholeLines(draft.channels, ORG, talk.locale);
    rest = (
      <>
        <SystemLine
          text={caught.line}
          {...(caught.more == null ? {} : { more: caught.more })}
          glyph="x"
        />
        {stopRefusal(talk.m, 'composer')}
      </>
    );
    foot = stopFoot(talk.m, null);
  } else if (end === 'cancelled')
    rest = (
      <SystemLine
        text={say.cancelledBy(draft.cancelledBy ?? READER, draft.cancelledAt ?? '')}
        {...(draft.finished === true ? { more: SW.finishedWhy } : {})}
        glyph="x"
      />
    );
  else if (end === 'tooLate') rest = <SystemLine text={SW.tooLateWhy} glyph="clock" />;
  else if (end === 'nobody') rest = <SystemLine text={sayNobody.line(at.time)} glyph="x" />;
  else if (end === 'sent') rest = null;
  else if (end === 'editing') {
    const editingLine = (
      <Text size={13.5} weight="medium" style={[styles.goes, !talk.wide && styles.goesOverFoot]}>
        {paused ? SW.editingPaused : say.editing(day, at.time)}
      </Text>
    );
    rest =
      refused == null ? (
        <>
          {paused && talk.wide && <PausedLine text={pausedWaits()} />}
          {talk.wide && editingLine}
        </>
      ) : (
        <RefusedSave
          refusal={refused}
          alertRef={talk.refFor('refused')}
          onReload={() => {
            dispatch({ type: 'reload' });
            setTimeout(() => moveScreenReaderFocus(talk.headRef.current), 350);
          }}
        />
      );
    // Above the phone's keys the stream can be too short to show the line, so it sits on the composer.
    foot = (
      <>
        {refused == null && !talk.wide && editingLine}
        <ToRefusedAtSend draft={draft} />
        <NewComposer
          draft={draft}
          bodyRef={talk.bodyRef}
          insertRef={talk.refFor('insert')}
          onSubject={(text) => dispatch({ type: 'subject', text })}
          onBody={(text) => dispatch({ type: 'body', text })}
          onCaret={talk.onCaret}
          onInsert={talk.onInsert}
          onPreview={() => dispatch({ type: 'preview' })}
          editing={{ onChangeWhen: talk.onLater, onSave: talk.onSaveScheduled }}
        />
      </>
    );
  } else if (end === 'check')
    rest = (
      <Held>
        <CheckCard
          draft={draft}
          locale={talk.locale}
          headRef={talk.checkRef}
          goRef={talk.refFor('go')}
          onGo={talk.onConfirm}
          onLater={talk.onLater}
          onChange={talk.onChangeIt}
          onKeep={() => dispatch({ type: 'keepScheduled' })}
          onChannel={talk.onChannel}
          onSeeAll={() => talk.ownDesign(say.seeAll(checkOf(draft).cantTell))}
          clock={talk.m.clock}
        />
      </Held>
    );
  else if (end === 'asking')
    rest = (
      <CancelAsk
        subject={messageName(draft)}
        keepRef={talk.refFor('keep')}
        onKeep={() => dispatch({ type: 'askCancel', open: false })}
        onCancel={talk.onCancelScheduled}
      />
    );
  else if (end === 'reads')
    rest = paused ? (
      <PausedLine text={pausedWaits()} />
    ) : (
      <Text size={13.5} weight="medium" style={styles.goes}>
        {say.goesAt(say.inZone(day, at.time, W.londonTime))}
      </Text>
    );
  else if (end === 'actions')
    rest = (
      <>
        {paused ? (
          <PausedLine text={pausedWaits()} />
        ) : (
          <Text size={13.5} weight="medium" style={styles.goes}>
            {say.goesAt(say.inZone(day, at.time, W.londonTime))}
          </Text>
        )}
        <View style={styles.scheduledActions}>
          <TextAction
            ref={talk.refFor('schedEdit')}
            label={W.edit}
            onPress={() => {
              dispatch({ type: 'editScheduled' });
              setTimeout(() => talk.bodyRef.current?.focus(), 400);
            }}
            testID="messages.sched.edit"
          />
          <TextAction
            label={W.sendNow}
            onPress={() => dispatch({ type: 'sendNow' })}
            testID="messages.sched.now"
          />
          <TextAction
            ref={talk.refFor('askCancel')}
            label={W.cancelAsks}
            removes
            onPress={() => dispatch({ type: 'askCancel', open: true })}
            testID="messages.sched.cancel"
          />
        </View>
      </>
    );

  return {
    title: messageName(draft),
    titleLines: 1,
    line:
      draft.outcome === 'nobody'
        ? say.toGroup(draftChip(draft))
        : `${say.toGroup(draftChip(draft))} · ${scheduledWord(draft, talk.locale)}`,
    lead: <GroupTile side={44} />,
    stream: (
      <>
        <DayRule text={at.date === DAYS.today ? W.today : day} />
        {bubble}
        {rest}
      </>
    ),
    align: 'end',
    foot,
  };
}

function draftParts(talk: Talk): Parts {
  const { m } = talk;
  if (m.draft == null) return { title: W.newMessage, stream: null, align: 'end' };
  const sentBefore = (m.thread?.earlier.length ?? 0) > 0;
  const ownEnd = sentBefore && matchedNobody(m.draft);
  if (!ownEnd && (m.draft.at != null || m.draft.step === 'cancelled'))
    return scheduledParts(talk, m.draft);
  const own = ownParts(talk, W.writeAFollowUp);

  return {
    title: draftTitle(m.draft, m.thread),
    titleLines: 1,
    line: own.line,
    lead: <GroupTile side={44} />,
    head: own.head,
    headPinned: own.headPinned,
    send: own.send,
    mini: own.mini,
    bare: own.bare,
    stream:
      own.bare === true || (own.writing && !sentBefore) ? (
        own.stream
      ) : (
        <>
          <DayRule text={W.today} />
          {own.stream}
        </>
      ),
    align: own.align,
    foot: own.foot,
  };
}

/** Mark as done on a message to many while Not reached keeps it in Needs you, Mark as waiting once marked done, and who marked it (AC 23). */
function manyMark(
  talk: Talk,
  key: ManyKey,
  missed: boolean,
): { right?: ReactNode; line?: ReactNode } {
  const { m } = talk;
  const at = m.manyDone[key];

  const line =
    at == null ? undefined : (
      <SystemLine
        text={say.doneByMany(readsOnly(m) ? READER : (m.reader ?? READER), at)}
        glyph="tick"
      />
    );

  if (readsOnly(m)) return { line };
  if (at != null)
    return {
      right: (
        <TextAction
          label={W.markAsWaiting}
          onPress={() => talk.dispatch({ type: 'markManyWaiting', key })}
          testID="messages.waiting"
        />
      ),
      line,
    };
  if (!missed) return {};

  return {
    right: (
      <TextAction
        label={W.markAsDone}
        glyph="tick"
        onPress={() => talk.onManyDone(key)}
        testID="messages.done"
      />
    ),
  };
}

function manyParts(talk: Talk, key: ManyKey): Parts {
  const { m } = talk;
  const own = m.thread?.base === key && m.draft != null ? ownParts(talk, W.writeAFollowUp) : null;
  const gone = key === 'change' ? changeFollowOf(m) : null;
  const follow = gone == null ? followCountOf(m, key) : gone.follow;
  const followUp = (placeholder: string) =>
    own?.foot ??
    stopFoot(
      m,
      <MiniComposer
        to={gone?.to ?? allFollowChip(follow)}
        toWord={gone?.toWord}
        placeholder={placeholder}
        locked
        reason={talk.closed}
        follow={follow}
        kept={key === 'parking' ? m.followRefused : undefined}
        onOpen={() => talk.onFollowUp(key)}
      />,
    );
  const mini = !m.resending && !readsOnly(m) && own?.writing !== true;
  const resending = m.resending && reachedOf(m) === key;
  const today =
    own == null ||
    m.draft == null ||
    (writing(m.draft) && (m.thread?.earlier.length ?? 0) === 0) ? null : (
      <DayRule text={W.today} />
    );

  if (key === 'parking' || key === 'receipts') {
    const held = key === 'receipts';
    const reach = held ? RECEIPTS : parkingListedOf(m, parkingReachOf(m.sample));
    const { parts } = reachViewOf(m, key);
    const told = held ? HELD_CHANNELS : parkingWentOn(m.sample, m.parkingPageOnly);
    const mark = manyMark(talk, key, true);

    return {
      title: PARKING,
      titleLines: 1,
      line:
        own?.writing === true
          ? own.line
          : m.resending && !talk.wide
            ? `${W.toAllGuests} · ${ALL} · ${dayWords(DAYS.parking, talk.locale)}`
            : `${W.toAllGuests} · ${ALL} · ${many(talk.locale, told)}`,
      lead: <GroupTile side={44} />,
      right: own?.writing === true ? undefined : mark.right,
      head: own?.writing === true ? own.head : undefined,
      headPinned: own?.headPinned,
      send: own?.send,
      mini,
      bare: own?.bare,
      stream:
        own?.bare === true ? (
          own.stream
        ) : (
          <>
            <DayRule text={dayWords(DAYS.parking, talk.locale)} />
            <HostBubble
              subject={PARKING}
              text={PARKING_BODY}
              bits={[
                { word: W.onTheirPage, where: 'page' },
                { word: say.byAt(READER, PARKING_TIME) },
              ]}
            />
            {resending ? (
              <Resend talk={talk} of={key} />
            ) : (
              <Receipt
                reached={parts[0]?.count ?? reach.reached}
                of={reach.of}
                seen={reach.seen}
                {...(parts.length === 0 ? {} : { bar: parts })}
                gone={!held && parkingLeftOf(m) === 0}
                onWho={talk.onWho}
              />
            )}
            {mark.line}
            {today}
            {own?.stream}
          </>
        ),
      align: own?.align ?? 'end',
      foot: m.resending ? undefined : readsOnly(m) ? <NoManageCard /> : followUp(W.writeAFollowUp),
    };
  }
  if (key === 'change') {
    const row = m.changeRow ?? {
      what: m.change.what,
      reached: TELL.count - TELL.cannot,
      of: TELL.count,
    };
    const mark = manyMark(talk, key, m.changeRow != null && m.changeRow.reached < m.changeRow.of);
    const card = changeCardOf(m);

    return {
      title: changeTitle(row.what),
      titleLines: 1,
      line:
        own?.writing === true
          ? own.line
          : changeLineOf(row, many(talk.locale, m.changeRow?.channels)),
      lead: <GroupTile side={44} />,
      right: own?.writing === true ? undefined : mark.right,
      head: own?.writing === true ? own.head : undefined,
      headPinned: own?.headPinned,
      send: own?.send,
      mini,
      bare: own?.bare,
      stream:
        own?.bare === true ? (
          own.stream
        ) : (
          <>
            <DayRule text={W.today} />
            <SoirelyCard
              title={card.title}
              lines={[...sentLines(m.change), W.openYourPage]}
              bits={[{ word: W.soirelysOwn }]}
            />
            {card.note == null ? null : (
              <HostBubble
                text={card.note}
                bits={[{ word: W.onTheirPage, where: 'page' }, { word: say.byAt(READER, NOW) }]}
              />
            )}
            <Receipt
              reached={row.reached}
              of={row.of}
              seen={0}
              line={null}
              gone={card.gone}
              onWho={() => talk.ownDesign(W.whoItReached)}
            />
            {mark.line}
            {own?.stream}
          </>
        ),
      align: own?.align ?? 'end',
      foot: readsOnly(m) ? <NoManageCard /> : followUp(W.writeAFollowUp),
    };
  }
  if (key === 'invite') {
    const invite = inviteReceiptOf(m);
    return {
      title: W.invitation,
      line:
        own?.writing === true
          ? own.line
          : `${W.toAllGuests} · ${ALL} · ${channelsWords(SAMPLE_CHANNELS, talk.locale)}`,
      lead: <GroupTile side={44} />,
      head: own?.writing === true ? own.head : undefined,
      headPinned: own?.headPinned,
      send: own?.send,
      mini,
      bare: own?.bare,
      stream:
        own?.bare === true ? (
          own.stream
        ) : (
          <>
            <DayRule text={dayWords(DAYS.invite, talk.locale)} />
            {m.inviteAs !== 'note' && <SystemLine text={say.sentWhenLive(READER)} glyph="events" />}
            <SoirelyCard
              {...inviteCardOf(m)}
              bits={[{ word: W.soirelysOwn }]}
              loading={m.inviteAs === 'loading'}
            />
            {m.inviteAs === 'note' && (
              <HostBubble
                subject={say.noteFrom(HOSTS)}
                text={INVITATION_NOTE}
                bits={[{ word: W.onTheirPage, where: 'page' }, { word: say.byAt(READER, NOW) }]}
              />
            )}
            {resending ? (
              <Resend talk={talk} of="invite" />
            ) : (
              <Receipt
                reached={INVITATION.reached}
                of={INVITATION.of}
                seen={INVITATION.seen}
                onWho={talk.onWhoInvited}
                gone={invite.gone}
              />
            )}
            {invite.nowInvited != null && <SystemLine text={invite.nowInvited} glyph="tick" />}
            {today}
            {own?.stream}
          </>
        ),
      align: own?.align ?? 'end',
      foot: m.resending ? undefined : readsOnly(m) ? <NoManageCard /> : followUp(W.writeToThem),
    };
  }
  return { title: W.invitation, stream: null, align: 'end' };
}

export function partsOf(talk: Talk, open: Exclude<Open, null | { kind: 'reached' }>): Parts {
  if (open.kind === 'guest') return guestParts(talk, open.key);
  if (open.kind === 'draft') return draftParts(talk);
  if (open.key === 'auto')
    return autoSentParts(talk.m.autoSentLoading === true, talk.m.autoBoth ?? false);

  return manyParts(talk, open.key);
}

const styles = StyleSheet.create({
  beside: { alignSelf: 'flex-end', maxWidth: '86%' },
  goesOverFoot: { marginBottom: tokens.spaceSm },
  stopFoot: { gap: tokens.spaceSm },
  aboveBox: { paddingBottom: tokens.spaceSm },
  goes: {
    alignSelf: 'flex-end',
    maxWidth: '86%',
    textAlign: 'right',
    color: tokens.colorInkSecondary,
    lineHeight: 13.5 * 1.45,
  },
  withMore: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  note: { lineHeight: 13.5 * 1.45 },
  rights: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceLg,
  },
  unmatched: {
    gap: tokens.spaceMd,
    paddingVertical: 14,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 18,
    backgroundColor: tokens.colorInset,
    alignItems: 'flex-start',
  },
  unmatchedLine: { lineHeight: 14.5 * 1.45 },
  scheduledActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    columnGap: tokens.spaceXxl,
  },
});
