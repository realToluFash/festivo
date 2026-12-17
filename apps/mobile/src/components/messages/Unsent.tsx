import { ApiError, type GuestMessageDetails } from '@soirely/api-client';
import {
  type Counting,
  countdownGone,
  countdownNow,
  countdownReads,
  countdownShows,
  formatEventClock,
  formatEventDate,
  holdCountdown,
  NO_ANSWER_MS,
} from '@soirely/domain';
import { type Ref, type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Easing, StyleSheet, View, type ViewInstance } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { api } from '../../api.ts';
import { cancelWent } from '../../kit/focusAtZero.ts';
import { HEARD_AGAIN_AT, countdownHeard } from '../../kit/countdownHeard.ts';
import { countdownHere } from '../../kit/queuedAtZero.ts';
import { currentLocale, dateLocale } from '../../i18n/index.ts';
import { caughtWholeLines } from '../../kit/messagesStop.ts';
import { REFUSAL_KEY, type SaveRefusal, laterWhen } from '../../kit/scheduledMessages.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { useZoneCity } from '../../zoneCities.ts';
import { tokens } from '../../theme/tokens.ts';
import { Glyph, type GlyphName } from '../Glyph.tsx';
import { MessageGlyph } from '../MessageMarks.tsx';
import { useOrganisationName } from '../MessagesStop.tsx';
import { readOut } from '../ReadOut.tsx';
import {
  moveScreenReaderFocus,
  screenReaderHolds,
  useScreenReaderOn,
} from '../screenReaderFocus.ts';
import { Pill } from '../SettingsParts.tsx';
import { ShapeMark } from '../StatusMark.tsx';
import { TextAction } from '../Summary.tsx';
import { Text } from '../Text.tsx';
import { Bubble, SendingLine } from './Thread.tsx';
import { gate } from './messagesGate.ts';

const INK2 = tokens.colorInkSecondary;
const TICK_MS = 250;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export function laterParts(at: string, timeZone: string): { date: string; time: string } {
  const locale = currentLocale();

  return {
    date: formatEventDate(at, timeZone, locale, false),
    time: formatEventClock(at, timeZone, locale),
  };
}

/** The ten seconds on the message: a ring that sweeps (it steps with Reduce Motion), the second, and Cancel. They run from when it shows, which tells Soirely so, a Cancel holds it until Soirely answers, and at 0 it reads Sending… with no Cancel (sc-134137). Leaving the page does not stop it; the API sends it when they end. */
export function CountdownLine({
  eventId,
  message,
  onCancel,
  onOver,
  cancelRef,
  countdownFocus,
  countdownLineFocus,
  cancelOut = false,
  quietAtEnd = false,
}: {
  eventId: string;
  message: Counting;
  /** A Cancel's answer is still out, or it stopped the message and its row still counts: the countdown says nothing more (sc-166073). */
  cancelOut?: boolean;
  quietAtEnd?: boolean;
  onCancel: () => void;
  /** Its ten seconds are over on the host's clock (sc-134174). */
  onOver?: (() => void) | undefined;
  cancelRef?: RefObject<ViewInstance | null> | undefined;
  countdownFocus?: string | undefined;
  countdownLineFocus?: string | undefined;
}) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const [seconds, setSeconds] = useState(() => {
    countdownShows(message);

    return countdownReads(message, { lowest: 1 });
  });
  const [left] = useState(() => new Animated.Value(seconds / 10));
  const round = 2 * Math.PI * 12;
  const counting = useRef(message);
  const over = useRef(onOver);
  const end = useRef({ quiet: quietAtEnd, waiting: quietAtEnd && cancelOut });
  const own = useRef<ViewInstance>(null);
  const cancel = cancelRef ?? own;
  const holds = useRef(false);
  const reading = useScreenReaderOn();
  const { id } = message;
  const shown = Math.min(seconds, countdownReads(message, { lowest: 1 }));
  const [counted, setCounted] = useState(false);
  const wentOver = useRef(false);
  const [hearing] = useState(() => countdownHeard(seconds));

  useEffect(() => {
    counting.current = message;
    over.current = onOver;
    end.current = { quiet: quietAtEnd, waiting: quietAtEnd && cancelOut };
  });

  useEffect(() => {
    countdownHere(counting.current);
    gate
      .write(() => api.startGuestMessageCountdown(eventId, id))
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 409) countdownGone(counting.current);
      });
  }, [eventId, id]);

  // A Cancel that goes once the ten seconds are over hands the screen reader's focus to the message (sc-147622).
  useEffect(() => {
    if (!reading || countdownFocus != null) return undefined;
    let gone = false;
    const timer = setInterval(() => {
      if (wentOver.current) return;
      void screenReaderHolds(cancel.current).then((now) => {
        if (!gone && !wentOver.current) holds.current = now;
      });
    }, TICK_MS);

    return () => {
      gone = true;
      clearInterval(timer);
    };
  }, [reading, cancel, countdownFocus]);

  // Soirely's word that it went can come before this device's 0, and the Cancel goes with it (sc-147622).
  useEffect(
    () => () => {
      if (!wentOver.current && !end.current.quiet) cancelWent(id, holds.current);
    },
    [id],
  );

  useEffect(() => {
    let ended = false;
    const timer = setInterval(() => {
      const now = countdownNow(counting.current);
      if (!now.sending) setSeconds(now.count);
      if (end.current.waiting) return;
      if (!wentOver.current && now.sending) {
        wentOver.current = true;
        if (!end.current.quiet) {
          cancelWent(counting.current.id, holds.current);
          setCounted(true);
        }
      }
      if (ended || over.current == null || countdownReads(counting.current) > 0) return;
      ended = true;
      over.current?.();
    }, TICK_MS);

    return () => clearInterval(timer);
  }, []);

  const unsaid = useRef(() => {});

  useEffect(() => {
    unsaid.current = readOut(
      t('eventMessages.sendingIn', {
        count: countdownReads(counting.current, { lowest: 1 }),
      }),
    );
  }, [id, t]);

  useEffect(() => {
    if (hearing(shown, cancelOut))
      unsaid.current = readOut(t('eventMessages.sendingIn', { count: HEARD_AGAIN_AT }));
  }, [hearing, shown, cancelOut, t]);

  // TalkBack says words a second after they are handed over, so a Cancel in that second takes back the second it would still say (sc-165308).
  useEffect(() => {
    if (cancelOut) unsaid.current();
  }, [cancelOut]);

  useEffect(() => () => unsaid.current(), []);

  useEffect(() => {
    if (reduced) {
      left.setValue(seconds / 10);

      return undefined;
    }
    const run = Animated.timing(left, {
      toValue: Math.max(seconds - 1, 0) / 10,
      duration: 1000,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    run.start();

    return () => run.stop();
  }, [seconds, reduced, left]);

  // Soirely may yet record it as never going: its queued line waits for it to read as sent (sc-165308).
  if (counted) return <SendingLine words={t('eventMessages.sending')} />;

  return (
    <View style={styles.countdown} testID="messages.countdown">
      <View
        style={styles.ring}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Svg width={28} height={28} viewBox="0 0 28 28">
          <Circle
            cx={14}
            cy={14}
            r={12}
            stroke={tokens.colorInsetBorder}
            strokeWidth={4}
            fill="none"
          />
          <AnimatedCircle
            cx={14}
            cy={14}
            r={12}
            stroke={tokens.colorAccent}
            strokeWidth={4}
            fill="none"
            strokeDasharray={`${round} ${round}`}
            strokeDashoffset={left.interpolate({ inputRange: [0, 1], outputRange: [round, 0] })}
            transform="rotate(-90 14 14)"
          />
        </Svg>
        <View style={styles.ringFigure}>
          <Text
            size={12.5}
            weight="bold"
            accessible={false}
            style={[styles.accent, styles.figures]}
          >
            {shown}
          </Text>
        </View>
      </View>
      <Text size={14.5} weight="semibold" style={styles.figures} nativeID={countdownLineFocus}>
        {t('eventMessages.sendingIn', { count: shown })}
      </Text>
      <TextAction
        ref={cancel}
        label={t('eventMessages.cancel')}
        renderMark={(ink) => <MessageGlyph name="undo" size={17} ink={ink} weight={2.3} />}
        onPress={() => {
          holdCountdown(message, shown, NO_ANSWER_MS);
          onCancel();
        }}
        nativeID={countdownFocus == null ? undefined : `${countdownFocus}.cancel`}
        testID="messages.countdown.cancel"
      />
    </View>
  );
}

export function SystemLine({
  text,
  more,
  glyph,
  testID,
}: {
  text: string;
  more?: string;
  glyph: GlyphName;
  testID?: string;
}) {
  return (
    <View style={styles.system} testID={testID}>
      <View style={styles.markTop}>
        <Glyph name={glyph} size={15} ink={INK2} weight={2.1} />
      </View>
      <View style={styles.grow}>
        <Text size={13.5} weight="medium" style={[styles.secondary, styles.small]}>
          {text}
        </Text>
        {more != null && (
          <Text size={13.5} weight="medium" style={[styles.secondary, styles.small]}>
            {more}
          </Text>
        )}
      </View>
    </View>
  );
}

/** Above a follow-up, while it is written and once it is sent: whom it goes to, the guests the first message went to (sc-3942's words). */
export function FollowLine({ count }: { count: number }) {
  const { t } = useTranslation();

  return (
    <View style={styles.system} testID="messages.followLine">
      <View style={styles.markTop}>
        <MessageGlyph name="group" size={15} ink={INK2} weight={2.1} />
      </View>
      <Text size={13.5} weight="medium" style={[styles.grow, styles.secondary, styles.small]}>
        {t('eventMessages.followLine', { count })}
      </Text>
    </View>
  );
}

/** Where "Goes …" was while the event is paused: two bars with the words, the same line before its time and after it. */
export function PausedLine({ hours }: { hours: number }) {
  const { t } = useTranslation();

  return (
    <View style={styles.system} testID="messages.paused">
      <View style={styles.markTop}>
        <ShapeMark kind="paused" side={15} ink={INK2} />
      </View>
      <Text size={13.5} weight="medium" style={[styles.grow, styles.secondary, styles.small]}>
        {t('eventMessages.pausedWaits', { count: hours })}
      </Text>
    </View>
  );
}

/** Cancel…'s ask, inline under the message: Keep it first and focused; the screen reader's escape keeps it. */
function CancelAsk({
  subject,
  keepRef,
  onKeep,
  onCancel,
}: {
  subject: string;
  keepRef: Ref<ViewInstance>;
  onKeep: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();

  return (
    <View
      style={styles.ask}
      collapsable={false}
      onAccessibilityEscape={onKeep}
      testID="messages.ask"
    >
      <Text
        size={17}
        weight="bold"
        accessibilityRole="header"
        numberOfLines={1}
        style={styles.sentence}
      >
        {t('eventMessages.cancelSubject', { subject })}
      </Text>
      <Text size={14} weight="medium" style={[styles.secondary, styles.line]}>
        {t('eventMessages.cancelLine')}
      </Text>
      <View style={styles.askActions}>
        <TextAction
          ref={keepRef}
          label={t('eventMessages.keepIt')}
          onPress={onKeep}
          testID="messages.ask.keep"
        />
        <Pill
          label={t('eventMessages.cancelMessage')}
          kind="dangerQuiet"
          height={tokens.sizeHit}
          full={false}
          onPress={onCancel}
          testID="messages.ask.cancel"
        />
      </View>
    </View>
  );
}

/** A refused save, where the Editing line was: a red edge and the alert mark with the words, never colour alone; the typed text stays in the box until Reload. */
export function RefusedSave({
  refusal,
  alertRef,
  onReload,
}: {
  refusal: SaveRefusal;
  alertRef: Ref<ViewInstance>;
  onReload: () => void;
}) {
  const { t } = useTranslation();
  const first =
    refusal.kind === 'changed'
      ? t(REFUSAL_KEY.changed, { name: refusal.name })
      : t(REFUSAL_KEY[refusal.kind]);
  const still = t('eventMessages.textStillHere');

  return (
    <View style={styles.refused} testID="messages.refusedSave">
      <View
        ref={alertRef}
        style={styles.said}
        accessible
        accessibilityRole="alert"
        accessibilityLabel={`${first} ${still}`}
      >
        <View style={styles.markTop}>
          <Glyph name="alert" size={18} ink={tokens.colorBroken} weight={2.2} />
        </View>
        <View style={styles.words}>
          <Text size={14.5} weight="bold" accessible={false} style={styles.line}>
            {first}
          </Text>
          <Text size={14} weight="medium" accessible={false} style={styles.line}>
            {still}
          </Text>
        </View>
      </View>
      <View style={styles.reload}>
        <TextAction
          label={t('eventMessages.reload')}
          glyph="refresh"
          onPress={onReload}
          testID="messages.refusedSave.reload"
        />
      </View>
    </View>
  );
}

/** The line over Edit's box: when it still goes, or "Editing." alone while its event is paused. */
export function EditingLine({
  message,
  timeZone,
  overBox = false,
}: {
  message: GuestMessageDetails;
  timeZone: string;
  overBox?: boolean;
}) {
  const { t } = useTranslation();

  return (
    <Text size={13.5} weight="medium" style={[styles.goes, overBox && styles.goesOverBox]}>
      {message.paused
        ? t('eventMessages.editingPaused')
        : t('eventMessages.editing', laterParts(message.goesAt ?? message.sentAt, timeZone))}
    </Text>
  );
}

export interface Held {
  eventId: string;
  timeZone: string;
  /** On a phone the editing line sits on the box and the paused line leaves the stream, as the demo has it above the keys. */
  phone: boolean;
  manage: boolean;
  /** The message is open in the box below, and how its save was refused, if it was. */
  editing: { refused: SaveRefusal | null } | null;
  alertRef: Ref<ViewInstance>;
  /** Focus goes to this message's own Send now once its row shows it: after Keep scheduled, or Cancel in the ten seconds Send now began. */
  focusNow: boolean;
  onFocused: () => void;
  onEdit: () => void;
  onSendNow: () => void;
  onReload: () => void;
  /** Cancelled, or found to have ended already: the page reads it again. */
  onChanged: (said: string | null) => void;
}

/** A message that has not gone (sc-3963): Scheduled and dashed with Edit, Send now and Cancel…, or ended without going, greyed, with nothing to do. */
export function Unsent({
  message,
  held,
  title,
}: {
  message: GuestMessageDetails;
  held: Held;
  title: string;
}) {
  const { t } = useTranslation();
  const organisation = useOrganisationName();
  const [asking, setAsking] = useState(false);
  const busy = useRef(false);
  const keepRef = useRef<ViewInstance>(null);
  const askRef = useRef<ViewInstance>(null);
  const nowRef = useRef<ViewInstance>(null);
  const goesAt = message.goesAt ?? message.sentAt;
  const zone = useZoneCity(held.timeZone);
  const when = laterWhen(zone.t, goesAt, held.timeZone, zone.city, zone.language);
  const endedAt =
    message.endedAt == null
      ? ''
      : formatEventClock(message.endedAt, held.timeZone, currentLocale());

  useEffect(() => {
    if (!asking) return undefined;
    const later = setTimeout(() => moveScreenReaderFocus(keepRef.current), 350);

    return () => clearTimeout(later);
  }, [asking]);

  const nowShows = message.state === 'scheduled' && held.manage && held.editing == null && !asking;
  const { focusNow, onFocused } = held;

  useEffect(() => {
    if (!focusNow || !nowShows) return undefined;
    const later = setTimeout(() => {
      moveScreenReaderFocus(nowRef.current);
      onFocused();
    }, 350);

    return () => clearTimeout(later);
  }, [focusNow, nowShows, onFocused]);

  const keep = () => {
    setAsking(false);
    setTimeout(() => moveScreenReaderFocus(askRef.current), 350);
  };

  const cancel = () => {
    if (busy.current) return;
    busy.current = true;
    api
      .cancelGuestMessage(held.eventId, message.id)
      .then(
        () => {
          setAsking(false);
          held.onChanged(t('eventMessages.cancelledSaid'));
        },
        (error: unknown) => {
          if (error instanceof ApiError && error.status === 409) {
            setAsking(false);
            held.onChanged(null);
          }
        },
      )
      .finally(() => {
        busy.current = false;
      });
  };

  if (message.state === 'scheduled') {
    const editing = held.editing;
    const paused = message.paused;

    return (
      <View style={styles.stream} testID="messages.scheduled">
        <Bubble
          subject={message.subject}
          message={message.message}
          look={editing == null ? 'dashed' : 'dashedDim'}
        />
        {paused && (
          <View style={styles.meta}>
            <View style={styles.dot} />
            <Text
              size={13}
              weight="medium"
              style={styles.secondary}
              accessibilityLanguage={zone.lang}
            >
              {`${zone.t('eventMessages.scheduled')} · ${when}`}
            </Text>
          </View>
        )}
        {paused && (editing == null || !held.phone) && (
          <PausedLine hours={message.tooLateAfterHours} />
        )}
        {editing != null ? (
          editing.refused == null ? (
            !held.phone && <EditingLine message={message} timeZone={held.timeZone} />
          ) : (
            <RefusedSave
              refusal={editing.refused}
              alertRef={held.alertRef}
              onReload={held.onReload}
            />
          )
        ) : (
          !paused && (
            <Text size={13.5} weight="medium" style={styles.goes} accessibilityLanguage={zone.lang}>
              {zone.t('eventMessages.goesAt', { when })}
            </Text>
          )
        )}
        {nowShows && (
          <View style={styles.actions}>
            <TextAction
              label={t('eventMessages.edit')}
              onPress={held.onEdit}
              testID="messages.sched.edit"
            />
            <TextAction
              ref={nowRef}
              label={t('eventMessages.sendNow')}
              onPress={held.onSendNow}
              testID="messages.sched.now"
            />
            <TextAction
              ref={askRef}
              label={t('eventMessages.cancelEllipsis')}
              removes
              onPress={() => setAsking(true)}
              testID="messages.sched.cancel"
            />
          </View>
        )}
        {asking && <CancelAsk subject={title} keepRef={keepRef} onKeep={keep} onCancel={cancel} />}
      </View>
    );
  }

  if (message.state === 'nobody_matched')
    return (
      <View style={styles.stream} testID="messages.nobodyDue">
        <Bubble subject={message.subject} message={message.message} look="greyed" />
        <SystemLine glyph="x" text={t('eventMessages.nobodyDueLine', { time: endedAt })} />
      </View>
    );

  const cancelled = message.state === 'cancelled';
  const caught =
    cancelled && message.reason === 'messages_stopped'
      ? caughtWholeLines(t, message, organisation, dateLocale(), held.timeZone)
      : null;

  return (
    <View style={styles.stream} testID={cancelled ? 'messages.cancelled' : 'messages.tooLate'}>
      <Bubble
        subject={message.subject}
        message={message.message}
        look="greyed"
        line={cancelled ? undefined : t('eventMessages.notSentTooLate')}
      />
      {caught != null ? (
        <SystemLine
          glyph="x"
          text={caught.line}
          {...(caught.more == null ? {} : { more: caught.more })}
        />
      ) : cancelled ? (
        <SystemLine
          glyph="x"
          text={t('eventMessages.cancelledBy', {
            name: message.cancelledBy ?? t('eventMessages.soirely'),
            time: endedAt,
          })}
          {...(message.reason === 'event_finished' ? { more: t('eventMessages.finishedWhy') } : {})}
        />
      ) : (
        <SystemLine
          glyph="clock"
          text={t('eventMessages.tooLateWhy', { count: message.tooLateAfterHours })}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: INK2 },
  accent: { color: tokens.colorAccentText },
  figures: { fontVariant: ['tabular-nums'] },
  stream: { gap: 14 },
  sentence: { lineHeight: 17 * 1.3 },
  line: { lineHeight: 14 * 1.45 },
  small: { lineHeight: 13.5 * 1.45 },
  markTop: { paddingTop: tokens.spaceHair },
  goes: { color: INK2, textAlign: 'right', lineHeight: 13.5 * 1.45 },
  goesOverBox: { marginBottom: tokens.spaceSm },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: tokens.spaceXs,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: INK2,
  },
  system: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceHair,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    columnGap: 18,
  },
  countdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: tokens.spaceMd,
  },
  ring: { width: 28, height: 28 },
  ringFigure: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ask: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'flex-end',
    gap: tokens.spaceSm,
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  askActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    columnGap: 18,
  },
  refused: {
    alignSelf: 'flex-end',
    width: '100%',
    maxWidth: 520,
    paddingTop: 14,
    paddingHorizontal: tokens.spaceXl,
    paddingBottom: tokens.spaceXxs,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: tokens.colorBroken,
    backgroundColor: tokens.colorCard,
  },
  said: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  words: { flex: 1, minWidth: 0, gap: tokens.spaceXxs },
  reload: { paddingLeft: 26 },
});
