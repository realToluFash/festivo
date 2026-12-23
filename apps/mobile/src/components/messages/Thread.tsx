import type {
  GuestMessageChannel,
  GuestMessageCheck,
  GuestMessageDetails,
} from '@soirely/api-client';
import { byGuest, dayLineWords, heldCountsOf, numberFormat } from '@soirely/domain';
import { type ReactNode, type Ref, type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { currentLocale } from '../../i18n/index.ts';
import {
  answering,
  cantBeTold,
  type Going,
  messageDateTime,
  plainWords,
  sentMessageTime,
} from '../../kit/guestMessages.ts';
import { morningWait, toldWords } from '../../kit/channelLines.ts';
import { creditLines } from '../../kit/checkCredits.ts';
import { focusSettled, takesFocus, watchFocusAtZero } from '../../kit/focusAtZero.ts';
import type { NotCancelled } from '../../kit/notCancelled.ts';
import {
  forgetQueued,
  heldAsSending,
  queuedHere,
  queuedSaid,
  readsAsSending,
  releaseOnceSaid,
  sayQueued,
} from '../../kit/queuedAtZero.ts';
import { unsureLine } from '../../kit/unconfirmedSend.ts';
import { tokens } from '../../theme/tokens.ts';
import { ReadOutAlertLine } from '../AlertLine.tsx';
import { Glyph } from '../Glyph.tsx';
import { DeliveryMark, type MarkKey, MessageGlyph } from '../MessageMarks.tsx';
import { ReadOut, readOut } from '../ReadOut.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { TextAction, TurningMark } from '../Summary.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { UnconfirmedSend } from './UnconfirmedSend.tsx';
import { ChannelTicks, ReachLines } from './LetThemKnowBy.tsx';
import { HeldSentLine } from './HeldPage.tsx';
import { WaysPast } from './WaysPast.tsx';

const INK2 = tokens.colorInkSecondary;
const CANT_SHOWN = 2;

/** A sent message's day and time in the event's zone, as the day line above it is (sc-125897). */
export function whenWords(at: string, timeZone: string): string {
  return messageDateTime(at, timeZone, currentLocale());
}

/** The day line above a day's first message in a conversation (sc-124596): Today, or the day, in the event's zone; the rules are drawn, the words are read. */
export function DayRule({ at, now, timeZone }: { at: string; now: Date; timeZone: string }) {
  const { t } = useTranslation();

  return (
    <View style={styles.day}>
      <View style={styles.rule} />
      <Text size={12.5} weight="semibold" style={styles.secondary}>
        {dayLineWords(at, now, currentLocale(), timeZone) ?? t('eventMessages.dayToday')}
      </Text>
      <View style={styles.rule} />
    </View>
  );
}

export function FailedMessageLine({
  onRetry,
  retryRef,
  text,
  label,
  waiting = false,
}: {
  onRetry: () => void;
  retryRef?: Ref<ViewInstance> | undefined;
  text: string;
  label: string;
  waiting?: boolean;
}) {
  return (
    <View style={styles.right}>
      {!waiting && (
        <ReadOut words={text} interrupts accessibilityRole="alert" style={styles.failedMessage}>
          <View style={styles.markTop}>
            <Glyph name="alert" size={15} ink={tokens.colorBroken} weight={2.2} />
          </View>
          <Text size={14} weight="medium" style={[styles.failedMessageText]}>
            {text}
          </Text>
        </ReadOut>
      )}
      <TextAction
        ref={retryRef}
        label={label}
        glyph="refresh"
        onPress={onRetry}
        off={waiting}
        testID="messages.retry"
      />
    </View>
  );
}

/** The words as they are on the guest's page; a token shows as its word. */
export function Bubble({
  subject,
  message,
  line,
  onPage = false,
  look = 'sent',
  focusId,
  nativeID,
}: {
  subject: string | null;
  message: string;
  line?: string | undefined;
  /** The message it shows, which takes the screen reader's focus when its countdown's Cancel had it at 0 (sc-147622). */
  focusId?: string | undefined;
  nativeID?: string | undefined;
  /** Sent: the line opens with the page mark and On their page, as the demo's sent message. */
  onPage?: boolean;
  /** Dashed until a Scheduled message goes, dimmed while it is open in the box; greyed once it ended without going (sc-3963). */
  look?: 'sent' | 'dashed' | 'dashedDim' | 'greyed' | 'faded';
}) {
  const { t } = useTranslation();
  const heading = plainWords(t, subject?.trim() ?? '');
  const ink =
    look === 'sent' || look === 'faded'
      ? styles.onAccent
      : look === 'greyed'
        ? styles.secondary
        : styles.ink;
  const bubble = useRef<ViewInstance>(null);

  useEffect(() => {
    if (focusId == null) return undefined;
    const take = () => {
      if (takesFocus(focusId)) moveScreenReaderFocus(bubble.current);
    };
    take();

    return watchFocusAtZero(take);
  }, [focusId]);

  return (
    <View style={styles.right}>
      <View
        ref={bubble}
        accessible
        nativeID={nativeID}
        style={[
          styles.host,
          (look === 'dashed' || look === 'dashedDim') && styles.dashed,
          (look === 'dashedDim' || look === 'faded') && styles.dim,
          look === 'greyed' && styles.greyed,
        ]}
      >
        {heading !== '' && (
          <Text size={15.5} weight="bold" style={ink}>
            {heading}
          </Text>
        )}
        <Text size={15} weight="medium" style={[ink, styles.words]}>
          {plainWords(t, message)}
        </Text>
      </View>
      {line != null && onPage ? (
        <View
          style={styles.meta}
          accessible
          accessibilityLabel={`${t('eventMessages.onTheirPage')}, ${line}`}
        >
          <MessageGlyph name="page" size={14} ink={INK2} />
          <Text
            size={13}
            weight="medium"
            accessible={false}
            style={[styles.secondary, styles.shrink, styles.end]}
          >
            {`${t('eventMessages.onTheirPage')} · ${line}`}
          </Text>
        </View>
      ) : (
        line != null && (
          <Text size={13} weight="medium" style={[styles.secondary, styles.end]}>
            {line}
          </Text>
        )
      )}
    </View>
  );
}

export type ReachPart = { key: string; mark: MarkKey; count: number };

const BAR: Record<MarkKey, string> = {
  delivered: tokens.marks.done.fill,
  sent: tokens.marks.done.fill,
  sending: tokens.colorAttention,
  waiting: tokens.colorAttention,
  bounced: tokens.colorBroken,
  notsent: tokens.colorBroken,
  unconfirmed: tokens.colorInkTertiary,
  optout: tokens.colorMarkEmpty,
  none: tokens.colorControlBorder,
};

/** One bar in parts, a part per group of guests, on a track for the rest of `of`; read as its `label` where it has one, else hidden beside the words that say it. */
export function ReachBar({
  parts,
  of,
  height = 8,
  label,
}: {
  parts: readonly ReachPart[];
  of: number;
  height?: number;
  label?: string | undefined;
}) {
  const rest = of - parts.reduce((sum, part) => sum + part.count, 0);

  return (
    <View
      style={[styles.bar, { height, borderRadius: height / 2 }]}
      {...(label == null
        ? {
            accessibilityElementsHidden: true,
            importantForAccessibility: 'no-hide-descendants' as const,
          }
        : { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel: label })}
    >
      {parts
        .filter((part) => part.count > 0)
        .map((part) => (
          <View
            key={part.key}
            style={[styles.barPart, { flex: part.count, backgroundColor: BAR[part.mark] }]}
          />
        ))}
      {rest > 0 && <View style={{ flex: rest }} />}
    </View>
  );
}

export function SendingLine({ words }: { words: string }) {
  return (
    <View style={styles.sending} testID="messages.sending">
      <TurningMark side={18} />
      <Text size={14} weight="semibold" style={styles.figures}>
        {words}
      </Text>
    </View>
  );
}

/** What a step just did, said on screen where the next thing to write is: Cancel in the ten seconds on an iPad, as the demo's `cancelled`. */
export function StatusLine({ words }: { words: string }) {
  return (
    <View style={styles.status} testID="messages.status">
      <View style={styles.statusMark}>
        <Glyph name="info" size={15} ink={INK2} weight={2.2} />
      </View>
      <Text size={14} weight="medium" style={[styles.grow, styles.statusWords]}>
        {words}
      </Text>
    </View>
  );
}

const NOT_CANCELLED_KEY = {
  offline: 'eventMessages.notCancelledOffline',
  retry: 'eventMessages.notCancelledRetry',
  went: 'eventMessages.notCancelledWent',
} as const;

/** The message that took the screen reader's focus at 0 is said first, then its It went (sc-147622). */
const AFTER_THE_MESSAGE_MS = 1500;

/** What each message's line last said, so the line moving from under the countdown to above the receipt is not said twice. */
const saidLines = new Map<string, string>();

/** No line on the screen, or the screen left: the next Cancel that fails is said, even with the words and count of an earlier one. */
export function forgetSaidLines(): void {
  saidLines.clear();
}

/** A Cancel that did not stop it (sc-134174): under the countdown, then above who it reached. Said once as its words change, and again for each Cancel that fails (`tries`). */
export function NotCancelledLine({
  id,
  line,
  tries,
}: {
  id: string;
  line: NotCancelled;
  tries: number;
}) {
  const { t } = useTranslation();
  const words = t(NOT_CANCELLED_KEY[line]);
  const key = `${tries} ${words}`;

  useEffect(() => {
    if (saidLines.get(id) === key) return undefined;
    saidLines.set(id, key);
    readOut(words, takesFocus(id) ? { afterMs: AFTER_THE_MESSAGE_MS } : undefined);

    return undefined;
  }, [id, key, words]);

  return (
    <View style={styles.right} testID="messages.notCancelled">
      <View style={styles.notCancelled}>
        <View style={styles.statusMark}>
          <Glyph name="alert" size={15} ink={tokens.colorAttention} weight={2.2} />
        </View>
        <Text size={14} weight="medium" style={[styles.statusWords, styles.shrink]}>
          {words}
        </Text>
      </View>
    </View>
  );
}

/** A conversation's messages on the screen: once they leave it, whatever replaced them, none of them claims its queued line (sc-165308). */
export function ConversationOnScreen({ children }: { children: ReactNode }) {
  useEffect(() => forgetQueued, []);

  return children;
}

/** Message queued, under a message Soirely is sending (sc-161763), drawn as it is said, once (sc-165308). */
export function QueuedLine({
  id,
  count,
  onSaid,
}: {
  id: string;
  count: number;
  onSaid?: () => void;
}) {
  const { t } = useTranslation();
  const words = t('eventMessages.queued', { count });
  const [shown, setShown] = useState(() => queuedSaid(id));
  const said = useRef(onSaid);

  useEffect(() => {
    said.current = onSaid;
  });

  useEffect(() => {
    if (shown) return undefined;

    return readOut(words, {
      ...(takesFocus(id) ? { afterMs: AFTER_THE_MESSAGE_MS } : {}),
      onSaid: () => {
        sayQueued(id);
        setShown(true);
        said.current?.();
      },
    });
  }, [id, words, shown]);

  return shown ? <StatusLine words={words} /> : null;
}

/** The line under a sent message's words: who sent it, and when. */
export function sentLine(message: GuestMessageDetails, now: Date, timeZone: string): string {
  return `${message.sentBy} · ${sentMessageTime(message, now, timeZone, currentLocale())}`;
}

/** A message the host wrote, its bubble one view from the countdown to sent, so focus the screen reader put on it stays without being moved again (sc-147622). */
export function HostMessage({
  id,
  subject,
  message,
  line,
  onPage = false,
  faded = false,
  countdownFocus,
  children,
}: {
  id: string;
  subject: string | null;
  message: string;
  line?: string | undefined;
  /** Sent: the line opens with the page mark, and how far it has got follows. */
  onPage?: boolean;
  faded?: boolean;
  countdownFocus?: string | undefined;
  children: ReactNode;
}) {
  return (
    <View style={onPage ? styles.stream : styles.counting}>
      <Bubble
        subject={subject}
        message={message}
        line={line}
        focusId={id}
        nativeID={countdownFocus == null ? undefined : `${countdownFocus}.bubble`}
        onPage={onPage}
        look={faded ? 'faded' : 'sent'}
      />
      {children}
    </View>
  );
}

/** Under a sent message's words: how far it has got, Who it reached from its first delivery (sc-3966, 19 Dec), that it is queued, a Cancel that did not stop it, and once it reads as sent its receipt. */
export function SentMessage({
  message,
  notCancelled = null,
  onWho,
}: {
  message: GuestMessageDetails;
  notCancelled?: ReactNode;
  onWho: () => void;
}) {
  const { t } = useTranslation();
  const counts = {
    count: message.reached,
    total: byGuest(message.deliveries).length + (message.untold?.length ?? 0),
  };
  const { id } = message;
  // One already done as it reads as sent reads as sending, its queued line drawn, while that line is said (sc-165308).
  const [telling, setTelling] = useState(() => heldAsSending(id));
  const [told, setTold] = useState(false);
  const sending = readsAsSending(id, message.sending, telling);

  useEffect(() => {
    if (!told) return undefined;

    return releaseOnceSaid(() => setTelling(false));
  }, [told]);

  useEffect(() => {
    if (!sending) focusSettled(id);
  }, [id, sending]);

  return (
    <>
      {sending ? (
        <SendingLine
          words={
            message.reached === 0
              ? t('eventMessages.sending')
              : `${t('eventMessages.sending')} · ${t('eventMessages.reachedSoFar', counts)}`
          }
        />
      ) : (
        notCancelled
      )}
      {sending && message.deliveries.length > 0 && (
        <View style={styles.right}>
          <WhoItReached onWho={onWho} />
        </View>
      )}
      {sending && queuedHere(id) && (
        <QueuedLine id={id} count={message.people ?? counts.total} onSaid={() => setTold(true)} />
      )}
      {sending ? (
        notCancelled
      ) : (
        <View style={styles.right}>
          {!message.noRecipientsLeft && (
            <View style={styles.receipt}>
              <ReachBar
                parts={[{ key: 'delivered', mark: 'delivered', count: counts.count }]}
                of={counts.total}
              />
            </View>
          )}
          <Text size={14} weight="semibold" style={[styles.figures, styles.end]}>
            {message.noRecipientsLeft
              ? t('eventMessages.noRecipientsLeft')
              : t('eventMessages.reached', counts)}
          </Text>
          <WhoItReached onWho={onWho} />
        </View>
      )}
      {!sending && <HeldSentLine counts={heldCountsOf(message.deliveries)} />}
    </>
  );
}

/** A text action keeps to its own start, so a box of its width is what the column ends against. */
function WhoItReached({ onWho }: { onWho: () => void }) {
  const { t } = useTranslation();

  return (
    <View>
      <TextAction
        label={t('eventMessages.whoItReached')}
        after="chevron"
        onPress={onWho}
        testID="messages.who"
      />
    </View>
  );
}

/** The check's card, for a check whose words are its own. */
export function CheckFrame({ children, testID }: { children: ReactNode; testID: string }) {
  return (
    <View style={styles.card} testID={testID}>
      {children}
    </View>
  );
}

/** Check it before it goes: a card in the conversation, never a dialog over it. */
export function CheckCard({
  check,
  headRef,
  goRef,
  onGo,
  onChange,
  instead,
  changeLabel,
  onLater,
  laterRef,
  channels,
  ticked = channels,
  onChannels,
  busy = false,
  going,
  onCheckStatus,
  statusRef,
  waysPast,
  resend,
  tickRef,
}: {
  check: GuestMessageCheck;
  /** What it goes by: what is ticked, or the channels a Scheduled message was written with. */
  channels: readonly GuestMessageChannel[];
  /** What the chips show ticked, ahead of `channels` while the figures for a tick load. */
  ticked?: readonly GuestMessageChannel[] | undefined;
  /** The chips again, on a message not yet sent, with the reach lines under the counts (sc-126757). */
  onChannels?: ((next: GuestMessageChannel[]) => void) | undefined;
  /** Send waits while the figures for a tick are still being counted. */
  busy?: boolean | undefined;
  /** Send to {count} people pressed: everything greyed until Soirely answers, then the line saying why it was not sent (sc-134695). */
  going?: Going | undefined;
  /** Check status, in place of every other action while the send is unconfirmed (sc-203546). */
  onCheckStatus?: (() => void) | undefined;
  statusRef?: Ref<ViewInstance> | undefined;
  headRef: RefObject<TextHandle | null>;
  goRef?: Ref<ViewInstance> | undefined;
  onGo: () => void;
  onChange: () => void;
  /** Send now on a Scheduled message: the line saying when it was to go, in place of where it goes. */
  instead?: string | undefined;
  /** Keep it scheduled, in place of Change it. */
  changeLabel?: string | undefined;
  /** Later…, between Send and Change it, on a message not yet scheduled (sc-3963). */
  onLater?: (() => void) | undefined;
  laterRef?: Ref<ViewInstance> | undefined;
  /** Resend to the {n} not reached's check (sc-3966): ticks without counts, who still can't be told, and those whose delivery was not confirmed. */
  resend?: { inProgress: number; held: number; notConfirmed: number } | undefined;
  /** Each chip, as `ChannelTicks` takes it. */
  tickRef?: ((channel: GuestMessageChannel) => Ref<ViewInstance>) | undefined;
  /** The ways past too few credits, under the wait lines (sc-114844). */
  waysPast?:
    | {
        event: { id: string; organisationId: string };
        billing: boolean;
        onWithout?: (without: GuestMessageChannel[]) => void;
      }
    | undefined;
}) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const told = channels.length > 0;
  const onlyPages =
    check.cantBeTold.length === check.people &&
    check.cantBeToldByTexts.some((guest) => guest.reason === 'sms_destination_unavailable');
  const names = told ? cantBeTold(check, t, currentLocale()) : [];
  const figure = numberFormat(currentLocale());
  const send = t('eventMessages.sendTo', { count: check.people });
  const android = Platform.OS === 'android';
  const heading = t('eventMessages.cannotUndo', { count: check.people });
  const lead =
    instead ??
    `${t('eventMessages.goesOnPage')} ${toldWords(onlyPages ? [] : channels, t, currentLocale())}`;
  const emailCount = `${t('eventMessages.email')} · ${figure.format(check.toldByEmail)}`;
  const smsCount = `${t('eventMessages.sms')} · ${figure.format(check.toldByTexts)}`;
  const whatsAppCount = `${t('eventMessages.whatsApp')} · ${figure.format(check.toldByWhatsApp)}`;
  const emailNoCredits = t('eventMessages.emailNoCredits');
  const smsOff =
    channels.includes('email') && !channels.includes('sms')
      ? check.cantBeTold.filter((one) => one.smsOff).length
      : 0;
  const smsOffText = smsOff > 0 ? t('eventMessages.smsOff', { count: smsOff }) : null;
  const notConfirmed =
    resend != null && resend.notConfirmed > 0
      ? t('eventMessages.who.notConfirmedIncluded', { count: resend.notConfirmed })
      : null;
  const cantBeToldText =
    names.length === 0
      ? null
      : resend == null
        ? t('eventMessages.cantBeTold', { count: names.length })
        : t('eventMessages.who.stillCant', { count: names.length });
  const morning = told ? morningWait(check, channels, t, currentLocale()) : null;
  const waiting = answering(going);
  const notSent = going?.notSent ?? null;
  const unsure = going?.unsure;

  return (
    <View style={styles.card} testID="messages.check">
      <Text
        ref={headRef}
        size={18}
        weight="bold"
        accessibilityRole="header"
        accessibilityLabel={android ? `${heading} ${lead}` : undefined}
      >
        {heading}
      </Text>
      <Text
        size={14}
        weight="medium"
        style={styles.secondary}
        importantForAccessibility={android ? 'no' : undefined}
      >
        {lead}
      </Text>
      {onChannels != null && (
        <ChannelTicks
          channels={ticked}
          onChange={onChannels}
          at="check"
          off={waiting}
          tickRef={tickRef}
        />
      )}
      {resend != null && <LeftOut inProgress={resend.inProgress} held={resend.held} />}
      {notConfirmed != null && (
        <Text
          size={14}
          weight="medium"
          style={styles.figures}
          accessibilityLabel={android ? notConfirmed : undefined}
        >
          {notConfirmed}
        </Text>
      )}
      <View style={styles.pills}>
        {resend == null && channels.includes('email') && check.toldByEmail > 0 && (
          <View style={styles.pill}>
            <Glyph name="mail" size={15} ink={tokens.colorInk} weight={2.2} />
            <Text
              size={13.5}
              weight="semibold"
              style={styles.figures}
              accessibilityLabel={android ? emailCount : undefined}
            >
              {emailCount}
            </Text>
          </View>
        )}
        {resend == null && channels.includes('sms') && check.toldByTexts > 0 && (
          <View style={styles.pill}>
            <MessageGlyph name="sms" size={15} ink={tokens.colorInk} weight={2.2} />
            <Text
              size={13.5}
              weight="semibold"
              style={styles.figures}
              accessibilityLabel={android ? smsCount : undefined}
            >
              {smsCount}
            </Text>
          </View>
        )}
        {resend == null && channels.includes('whatsapp') && check.toldByWhatsApp > 0 && (
          <View style={styles.pill}>
            <MessageGlyph name="wa" size={15} ink={tokens.colorInk} weight={2.2} />
            <Text
              size={13.5}
              weight="semibold"
              style={styles.figures}
              accessibilityLabel={android ? whatsAppCount : undefined}
            >
              {whatsAppCount}
            </Text>
          </View>
        )}
      </View>
      {(onChannels != null ||
        check.cantBeToldByTexts.some((guest) => guest.reason === 'sms_destination_unavailable')) &&
        resend == null && <ReachLines check={check} channels={channels} names="outsideCant" />}
      {resend == null && smsOffText != null && (
        <Text
          size={14}
          weight="semibold"
          style={styles.figures}
          accessibilityLabel={android ? smsOffText : undefined}
        >
          {smsOffText}
        </Text>
      )}
      {cantBeToldText != null && (
        <View style={styles.cant}>
          <Text
            size={14}
            weight="semibold"
            style={styles.figures}
            accessibilityLabel={android ? cantBeToldText : undefined}
          >
            {cantBeToldText}
          </Text>
          {(all ? names : names.slice(0, CANT_SHOWN)).map((name, at) => (
            <Text key={at} size={13.5} weight="medium" style={styles.secondary}>
              {name}
            </Text>
          ))}
          {!all && names.length > CANT_SHOWN && (
            <TextAction
              label={t('eventMessages.seeAll', { count: names.length })}
              onPress={() => setAll(true)}
              testID="messages.check.seeAll"
            />
          )}
        </View>
      )}
      {(told && !onlyPages && unsure == null ? creditLines(check, channels) : []).map((line) => {
        if (line.kind === 'uses') {
          const credits = t(`eventMessages.${line.key}`, { count: line.count });
          const uses =
            line.after == null
              ? credits
              : `${credits} ${t('eventMessages.creditsAfter', { count: line.after })}`;

          return (
            <Text
              key={line.kind}
              size={13.5}
              weight="medium"
              style={[styles.small, styles.figures]}
              accessibilityLabel={android ? uses : undefined}
            >
              {uses}
            </Text>
          );
        }

        if (line.kind === 'emailFree') {
          return (
            <Text
              key={line.kind}
              size={13.5}
              weight="medium"
              style={[styles.small, styles.figures]}
              accessibilityLabel={android ? emailNoCredits : undefined}
            >
              {emailNoCredits}
            </Text>
          );
        }

        if (line.kind === 'emailEitherWay') {
          return (
            <View key={line.kind} style={styles.waitRow}>
              <View style={styles.markTop}>
                <Glyph name="mail" size={15} ink={INK2} weight={2} />
              </View>
              <Text size={13.5} weight="medium" style={[styles.shrink, styles.small]}>
                {t('eventMessages.emailEitherWay')}
              </Text>
            </View>
          );
        }

        const waits = t(`eventMessages.${line.key}`, { count: line.count });
        return (
          <View key={line.key} style={styles.waitRow} testID={`messages.check.waits.${line.key}`}>
            <View style={styles.markTop}>
              <DeliveryMark mark="sending" side={15} />
            </View>
            <Text
              size={13.5}
              weight="semibold"
              style={[styles.shrink, styles.small, styles.figures]}
              accessibilityLabel={android ? waits : undefined}
            >
              {waits}
            </Text>
          </View>
        );
      })}
      {waysPast != null && unsure == null && (
        <WaysPast check={check} channels={channels} busy={busy} off={waiting} {...waysPast} />
      )}
      {morning != null && (
        <View style={styles.waitRow} testID="messages.check.quiet">
          <View style={styles.markTop}>
            <Glyph name="clock" size={15} ink={INK2} weight={2.2} />
          </View>
          <Text size={13.5} weight="semibold" style={[styles.shrink, styles.small]}>
            {morning}
          </Text>
        </View>
      )}
      {unsure != null ? (
        <UnconfirmedSend
          line={unsureLine(unsure, t)}
          label={t('eventMessages.checkStatus')}
          looking={unsure.looking}
          statusRef={statusRef}
          onCheck={() => onCheckStatus?.()}
        />
      ) : (
        <View style={styles.actions}>
          <Pressable
            ref={goRef}
            onPress={onGo}
            disabled={busy || waiting}
            style={({ pressed }) => [
              styles.big,
              (busy || waiting) && styles.bigOff,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={send}
            accessibilityState={{ disabled: busy || waiting, busy }}
            testID="messages.check.go"
          >
            <Text
              size={16}
              weight="semibold"
              accessible={false}
              style={busy || waiting ? styles.secondary : styles.onAccent}
            >
              {send}
            </Text>
          </Pressable>
          {onLater != null && (
            <TextAction
              ref={laterRef}
              label={t('eventMessages.later')}
              onPress={onLater}
              off={waiting}
              testID="messages.check.later"
            />
          )}
          <TextAction
            label={changeLabel ?? t('eventMessages.changeIt')}
            onPress={onChange}
            off={waiting}
            testID={changeLabel == null ? 'messages.check.change' : 'messages.check.keep'}
          />
        </View>
      )}
      {notSent != null && (
        <ReadOutAlertLine key={notSent} text={notSent} testID="messages.check.notSent" />
      )}
    </View>
  );
}

/** The resend check's lines for whoever it leaves out, in progress or held, each only when there are some. */
export function LeftOut({ inProgress, held }: { inProgress: number; held: number }) {
  const { t } = useTranslation();

  return (
    <>
      {inProgress > 0 && (
        <Text size={14} weight="medium" style={styles.figures}>
          {t('eventMessages.who.leftOutInProgress', { count: inProgress })}
        </Text>
      )}
      {held > 0 && (
        <Text size={14} weight="medium" style={styles.figures}>
          {t('eventMessages.who.leftOutHeld', { count: held })}
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  failedMessage: {
    maxWidth: '86%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceXs,
  },
  failedMessageText: { color: tokens.colorBroken, lineHeight: 14 * 1.45, textAlign: 'right' },
  grow: { flex: 1, minWidth: 0 },
  status: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceMd,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: 14,
    backgroundColor: tokens.colorInset,
  },
  statusMark: { paddingTop: tokens.spaceHair },
  statusWords: { lineHeight: 14 * 1.45 },
  shrink: { flexShrink: 1 },
  secondary: { color: INK2 },
  day: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  rule: { flex: 1, height: 1, backgroundColor: tokens.colorBorder },
  onAccent: { color: tokens.colorInkOnDark },
  ink: { color: tokens.colorInk },
  dashed: {
    backgroundColor: tokens.colorAccentTint,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: tokens.colorAccent,
  },
  dim: { opacity: 0.6 },
  greyed: { backgroundColor: tokens.colorInset },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  end: { textAlign: 'right' },
  words: { lineHeight: 15 * 1.45 },
  stream: { gap: 14 },
  counting: { gap: tokens.spaceMd },
  right: { alignItems: 'flex-end', gap: 5 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '86%' },
  host: {
    maxWidth: '86%',
    paddingVertical: 11,
    paddingHorizontal: 14,
    gap: tokens.spaceXxs,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: tokens.spaceXs,
    backgroundColor: tokens.colorAccent,
  },
  receipt: { width: '86%', maxWidth: 500 },
  notCancelled: {
    maxWidth: '86%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceXs,
  },
  bar: {
    flexDirection: 'row',
    gap: tokens.spaceHair,
    overflow: 'hidden',
    backgroundColor: tokens.colorInsetBorder,
  },
  barPart: { minWidth: 4 },
  sending: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: tokens.spaceSm,
  },
  card: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'flex-end',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceXl,
    paddingHorizontal: 18,
    borderRadius: tokens.space3xl,
    borderWidth: 2,
    borderColor: tokens.colorAccent,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.popover.ios,
    elevation: tokens.elevationNative.popover.android.elevation,
  },
  pill: {
    alignSelf: 'flex-start',
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingLeft: 9,
    paddingRight: tokens.spaceLg,
    borderRadius: tokens.spaceXl,
    backgroundColor: tokens.colorInset,
  },
  cant: { gap: 3 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  small: { lineHeight: 13.5 * 1.45 },
  markTop: { paddingTop: 2 },
  waitRow: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 18 },
  big: {
    minHeight: tokens.sizeHitPhonePrimary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingVertical: tokens.spaceXs,
    borderRadius: tokens.space3xl,
    backgroundColor: tokens.colorAccent,
  },
  bigOff: { backgroundColor: tokens.colorInsetBorder },
});
