import { hostNameOf, makeLiveHostError } from '@soirely/domain';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { MakeLiveAlert } from '../../components/MakeLiveAlert.tsx';
import { ReadOut } from '../../components/ReadOut.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { CheckMark } from '../../components/SecurityTwoFactor.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import type { RemindersTick, WaLang } from '../messages/AutomaticModel.ts';
import { OWNER, type WaitsCheck } from '../messages/CheckWaits.ts';
import { formatCount } from '../messages/MessagesSample.ts';
import { type Routes, routesSaid } from '../messages/CannotText.ts';
import { WaitBlock } from '../messages/WaitBlock.tsx';
import { ChannelReach } from '../messages/WhatsAppParts.tsx';
import { onSendPress, refusalOf } from '../messages/SoirelyStop.ts';
import { StopNotice, StopRefusalLine } from '../messages/SoirelyStopParts.tsx';
import { LIVE, t } from './EventsWords.ts';
import {
  type LiveAction,
  type MakeLive,
  MAKING_MS,
  type Reach,
  SENDING_MS,
  liveAlertOf,
  makeLiveStart,
  reachedOf,
  reduceMakeLive,
  routesIn,
} from './MakeLive.ts';
import { offerRemindersLine, offerRemindersTick, offerWhatsAppTick } from './MakeLiveReminders.ts';

/** Make live's run: the answers come back after a beat, and `onLive` turns the page Live, with Host 1 when it was asked. */
export function useMakeLive(
  state: string | null,
  reach: Reach,
  onLive: (host: string | null) => void,
) {
  const [s, setS] = useState(() => makeLiveStart(state));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useRef(onLive);

  useEffect(() => {
    live.current = onLive;
  }, [onLive]);
  useEffect(
    () => () => {
      if (timer.current != null) clearTimeout(timer.current);
    },
    [],
  );

  const act = (action: LiveAction) => setS((now) => reduceMakeLive(now, action, reach));
  const answer = (action: LiveAction, ms: number, then?: () => void) => {
    timer.current = setTimeout(() => {
      then?.();
      act(action);
    }, ms);
  };

  return {
    s,
    open: (asksHost: boolean) => act({ type: 'open', asksHost }),
    keep: () => act({ type: 'keep' }),
    typed: () => act({ type: 'typed' }),
    closeToast: () => act({ type: 'toastClosed' }),
    confirm: (typed: string) => {
      const { turn } = s;
      if (turn.at !== 'question' || turn.making) return;
      const hostError = turn.host == null ? null : makeLiveHostError(typed, t);
      act({ type: 'confirm', hostError });
      if (hostError != null) return;
      const host = turn.host == null ? null : hostNameOf(typed);
      answer({ type: 'made' }, MAKING_MS, () => live.current(host));
    },
    send: () => {
      if (s.turn.at !== 'offer' || s.turn.sending) return;
      act({ type: 'send' });
      if (onSendPress(s.soirelyStop) === 'carryOn') answer({ type: 'sent' }, SENDING_MS);
    },
  };
}

/** sc-3963's lines for these figures: Email goes either way and the texts that wait, with no way past them here. */
function waitsView(reach: Reach, waiting: number, whatsApp: number): WaitsCheck {
  return {
    check: {
      count: reach.guests,
      told: [
        { key: 'email', count: reachedOf(reach) - reach.texts.length },
        { key: 'sms', count: reach.texts.length },
      ],
      cantTell: reach.unreachable,
      smsOff: 0,
      names: [],
      seeAll: false,
      credits: 0,
      after: formatCount(reach.balance),
      whatsApp: false,
    },
    told: '',
    either: true,
    waiting: [
      ...(whatsApp > 0 ? [{ key: 'wa' as const, count: whatsApp }] : []),
      ...(waiting > 0 ? [{ key: 'sms' as const, count: waiting }] : []),
    ],
    way: null,
  };
}

/** A's alert on every layout, in its own window so the question can turn into the offer, its title taking focus as it does. */
export function MakeLiveAsk({
  live,
  reach,
  reminders,
  missed,
  whatsApp,
  name,
  hosts,
  opener,
  onKeep,
  onConfirm,
  onTyped,
  onSend,
  onChangeDates,
}: {
  live: MakeLive;
  reach: Reach;
  reminders: number;
  /** Guests invited by SMS with no email address, who would miss the reminders without it (sc-163997). */
  missed: number;
  /** sc-181859's figure and missed count for the guests invited by WhatsApp. */
  whatsApp: { reminders: number; missed: number; lang?: WaLang | undefined };
  name: string;
  hosts: readonly string[];
  opener: RefObject<ScreenReaderTarget | null>;
  onKeep: () => void;
  onConfirm: (typed: string) => void;
  onTyped: () => void;
  onSend: () => void;
  onChangeDates: () => void;
}) {
  const alert = liveAlertOf(live.turn, reach, name, hosts);
  const routes = routesIn(live.turn, reach);
  const laterLast = routes != null && alert?.turn === 'stopped' ? alert.later : null;
  const [typed, setTyped] = useState(() =>
    live.turn.at === 'question' ? (live.turn.host?.kept ?? '') : '',
  );

  const confirm = () => {
    if (alert?.turn === 'offer') onSend();
    else if (alert?.turn === 'told') onChangeDates();
    else onConfirm(typed);
  };
  const credits = alert?.credits;
  const offer = alert?.turn === 'offer';
  const remindersWords =
    offer && credits != null ? offerRemindersLine(credits, reminders, true, false) : null;
  const tick = offer && credits != null ? offerRemindersTick(credits, reminders, missed) : null;
  const [ticked, setTicked] = useState(false);
  const whatsAppTick =
    offer && credits != null
      ? offerWhatsAppTick(credits, whatsApp.reminders, whatsApp.missed, whatsApp.lang)
      : null;
  const [whatsAppTicked, setWhatsAppTicked] = useState(false);
  const sending = live.turn.at === 'offer' && live.turn.sending;
  const extra = [
    offer && live.soirelyStop != null && (
      <StopNotice key="stop" stop={live.soirelyStop} testID="event.makeLive.soirelyStop.notice" />
    ),
    routes != null && (
      <OfferReach key="reach" routes={routes} refused={alert?.turn === 'stopped'} />
    ),
    laterLast != null && (
      <Text
        key="later"
        size={15}
        weight="medium"
        style={[styles.label, styles.secondary]}
        testID="event.makeLive.later"
      >
        {laterLast}
      </Text>
    ),
    credits?.line != null && (
      <Text
        key="credits"
        size={13.5}
        weight="medium"
        style={styles.small}
        testID="event.makeLive.credits"
      >
        {credits.line}
      </Text>
    ),
    credits != null && credits.waiting + (credits.whatsAppWaiting ?? 0) > 0 && (
      <WaitBlock
        key="waits"
        view={waitsView(reach, credits.waiting, credits.whatsAppWaiting ?? 0)}
        waits={OWNER}
        onWithout={() => {}}
        linesOnly
      />
    ),
    remindersWords != null && (
      <Text
        key="reminders"
        size={13.5}
        weight="medium"
        style={styles.small}
        testID="event.makeLive.reminders"
      >
        {remindersWords}
      </Text>
    ),
    tick != null && (
      <RemindersTickBox
        key="remindersTick"
        tick={tick}
        ticked={ticked}
        disabled={sending}
        onTick={() => setTicked((now) => !now)}
        testID="event.makeLive.remindersTick"
      />
    ),
    whatsAppTick != null && (
      <RemindersTickBox
        key="whatsAppTick"
        tick={whatsAppTick}
        ticked={whatsAppTicked}
        disabled={sending}
        onTick={() => setWhatsAppTicked((now) => !now)}
        testID="event.makeLive.whatsAppTick"
      />
    ),
    offer && (live.soirelyStop?.refused ?? 0) > 0 && (
      <StopRefusalLine
        key="refused"
        refusal={refusalOf('invitations')}
        press={live.soirelyStop?.refused ?? 0}
        testID="event.makeLive.soirelyStop.refused"
      />
    ),
  ].filter(Boolean);

  return (
    <MakeLiveAlert
      alert={
        alert == null
          ? null
          : {
              ...alert,
              later: laterLast == null ? alert.later : null,
              host:
                alert.host == null
                  ? null
                  : { label: LIVE.hostLabel, help: LIVE.hostExplainer, error: alert.host.error },
              hostsNow:
                alert.hostsNow == null ? null : { line: LIVE.hostsNow, names: alert.hostsNow },
            }
      }
      typed={typed}
      opener={opener}
      extra={extra.length > 0 ? extra : undefined}
      onTyped={(text) => {
        setTyped(text);
        onTyped();
      }}
      onKeep={onKeep}
      onConfirm={confirm}
      testID="event.makeLive"
    />
  );
}

/** Who a text reaches and, by name, who it can't (sc-201616); read out after the reason once refused. */
function OfferReach({ routes, refused }: { routes: Routes; refused: boolean }) {
  const lines = (
    <>
      <ChannelReach channel="sms" line={routes.line} />
      {[...routes.names, routes.more].filter(Boolean).map((words) => (
        <Text key={words} size={13.5} weight="medium" style={[styles.small, styles.secondary]}>
          {words}
        </Text>
      ))}
    </>
  );
  const box = { style: styles.reach, testID: 'event.makeLive.reach' };

  return refused ? (
    <ReadOut words={routesSaid(routes)} {...box}>
      {lines}
    </ReadOut>
  ) : (
    <View {...box}>{lines}</View>
  );
}

const BOX_HEIGHT = Platform.OS === 'android' ? tokens.sizeHitPhonePrimary : tokens.sizeHit;

/** Unticked each time the offer opens; it never holds the send back. Sending ticked turns the event's setting on in the same request (sc-163997). */
function RemindersTickBox({
  tick,
  ticked,
  disabled,
  onTick,
  testID,
}: {
  tick: RemindersTick;
  ticked: boolean;
  disabled: boolean;
  onTick: () => void;
  testID: string;
}) {
  const said = [tick.cost, tick.missed].filter(Boolean).join(' ');

  return (
    <Pressable
      style={styles.box}
      disabled={disabled}
      onPress={onTick}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: ticked, disabled }}
      accessibilityLabel={tick.label}
      accessibilityHint={said}
      testID={testID}
    >
      <CheckMark on={ticked} />
      <View style={styles.grow}>
        <Text size={15} weight="semibold" accessible={false} style={styles.label}>
          {tick.label}
        </Text>
        <Text size={13.5} accessible={false} style={[styles.small, styles.secondary]}>
          {tick.cost}
        </Text>
        {tick.missed != null && (
          <Text
            size={13.5}
            accessible={false}
            style={[styles.small, styles.secondary]}
            testID={`${testID}.missed`}
          >
            {tick.missed}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  small: { lineHeight: 13.5 * 1.4, fontVariant: ['tabular-nums'] },
  label: { lineHeight: 15 * 1.4 },
  secondary: { color: tokens.colorInkSecondary },
  grow: { flex: 1, gap: 2 },
  reach: { gap: 3 },
  box: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    minHeight: BOX_HEIGHT,
    paddingVertical: tokens.spaceSm,
  },
});
