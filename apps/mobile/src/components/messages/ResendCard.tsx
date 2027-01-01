import { ApiError, type GuestMessageChannel } from '@soirely/api-client';
import { type RefObject, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { api } from '../../api.ts';
import { WAITING, type Going } from '../../kit/guestMessages.ts';
import { type ResendFound, resendShown } from '../../kit/resendCheck.ts';
import { tokens } from '../../theme/tokens.ts';
import { ReadOutAlertLine } from '../AlertLine.tsx';
import { refusedByStop, useStopRefusal } from '../MessagesStop.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { TextAction } from '../Summary.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { ChannelTicks } from './LetThemKnowBy.tsx';
import { CheckCard, CheckFrame, LeftOut, SendingLine } from './Thread.tsx';

const STILL_SHOWN = 2;
const SETTLED_MS = 350;

/** Resend to the {n} not reached's check, in the conversation in place of the receipt (sc-3966): only Soirely's notice goes again, on the channels ticked, to whoever is not reached and not in progress, held or marked as told. */
export function ResendCard({
  event,
  billing,
  messageId,
  ticked,
  headRef,
  onSent,
  onChange,
  onBack,
  onConflict,
}: {
  event: { id: string; organisationId: string };
  /** Holds billing.manage: credits are not added in the app, rather than Ask an owner. */
  billing: boolean;
  messageId: string;
  /** The channels the message went on, ticked to start with. */
  ticked: readonly GuestMessageChannel[];
  headRef: RefObject<TextHandle | null>;
  onSent: (people: number) => void;
  /** Change it: the receipt again. */
  onChange: () => void;
  /** Back to Who it reached, when nobody can be told. */
  onBack: () => void;
  onConflict?: () => void;
}) {
  const { t } = useTranslation();
  const initiallyShown = messageId === 'before-you-come' ? 3 : STILL_SHOWN;
  const stopWords = useStopRefusal(null);
  const [channels, setChannels] = useState<GuestMessageChannel[]>(() =>
    ticked.length > 0 ? [...ticked] : ['email'],
  );
  const [counted, setCounted] = useState<{
    channels: readonly GuestMessageChannel[];
    found: ResendFound;
  }>({ channels, found: null });
  const [going, setGoing] = useState<Going | undefined>(undefined);
  const [all, setAll] = useState(false);
  const ticks = useRef<Partial<Record<GuestMessageChannel, ViewInstance | null>>>({});
  const pressed = useRef<GuestMessageChannel | null>(null);
  const failLine = useRef<ViewInstance>(null);
  const checkConflict = useEffectEvent((error: unknown) => {
    if (onConflict == null || !(error instanceof ApiError) || error.status !== 409) return false;
    onConflict();
    return true;
  });
  const tickRef = (channel: GuestMessageChannel) => (node: ViewInstance | null) => {
    ticks.current[channel] = node;
  };
  const tick = (next: GuestMessageChannel[]) => {
    pressed.current =
      next.find((one) => !channels.includes(one)) ??
      channels.find((one) => !next.includes(one)) ??
      null;
    setChannels(next);
  };

  useEffect(() => {
    let current = true;

    api.resendCheck(event.id, messageId, channels).then(
      (found) => current && setCounted({ channels, found }),
      (error: unknown) =>
        current &&
        !checkConflict(error) &&
        setCounted({
          channels,
          found: error instanceof ApiError && error.status === 409 ? 'none' : 'failed',
        }),
    );

    return () => {
      current = false;
    };
  }, [event.id, messageId, channels]);

  const { found } = counted;
  const asked = found != null && found !== 'failed';
  const shown = resendShown(t, found);

  useEffect(() => {
    if (!asked) return undefined;
    const later = setTimeout(() => moveScreenReaderFocus(headRef.current), SETTLED_MS);

    return () => clearTimeout(later);
  }, [asked, headRef]);

  // A tick that moves the check between None of the {n} and Send to {n} draws its chips again, so a screen reader is put back on the one pressed; a recount that takes the chips away puts it on what the check says instead.
  useEffect(() => {
    const channel = pressed.current;
    if (channel == null) return undefined;
    const later = setTimeout(
      () =>
        moveScreenReaderFocus(
          ticks.current[channel] ?? (shown.kind === 'failed' ? failLine.current : headRef.current),
        ),
      SETTLED_MS,
    );

    return () => clearTimeout(later);
  }, [shown.kind, headRef]);

  if (shown.kind === 'counting') return <SendingLine words={t('eventMessages.counting')} />;

  if (shown.kind === 'failed')
    return (
      <CheckFrame testID="messages.resend.failed">
        <View ref={failLine} accessible>
          <ReadOutAlertLine
            text={t('eventMessages.failRefused')}
            testID="messages.resend.failLine"
          />
        </View>
        <TextAction
          label={t('eventMessages.who.backToWho')}
          onPress={onBack}
          testID="messages.resend.back"
        />
      </CheckFrame>
    );

  if (shown.kind === 'none') {
    const { names, still, leftOut } = shown;

    return (
      <CheckFrame testID="messages.resend.none">
        <Text ref={headRef} size={18} weight="bold" accessibilityRole="header">
          {shown.head}
        </Text>
        <Text size={14} weight="medium" style={styles.secondary}>
          {t('eventMessages.who.addFirst')}
        </Text>
        {shown.ticks && (
          <ChannelTicks channels={channels} onChange={tick} at="check" tickRef={tickRef} />
        )}
        {leftOut != null && <LeftOut inProgress={leftOut.inProgress} held={leftOut.held} />}
        {still > 0 && (
          <View style={styles.cant}>
            <Text size={14} weight="semibold" style={styles.figures}>
              {t('eventMessages.who.stillCant', { count: still })}
            </Text>
            {(all ? names : names.slice(0, initiallyShown)).map((name, at) => (
              <Text key={at} size={13.5} weight="medium" style={styles.secondary}>
                {name}
              </Text>
            ))}
            {!all && names.length > initiallyShown && (
              <TextAction
                label={t('eventMessages.seeAll', { count: still })}
                onPress={() => setAll(true)}
                testID="messages.resend.seeAll"
              />
            )}
          </View>
        )}
        <TextAction
          label={t('eventMessages.who.backToWho')}
          onPress={onBack}
          testID="messages.resend.back"
        />
      </CheckFrame>
    );
  }

  const { check } = shown;
  const send = () => {
    if (going?.notSent === null || counted.channels !== channels) return;
    setGoing(WAITING);
    api.resend(event.id, messageId, [...channels], null, check.rates).then(
      () => onSent(check.people),
      (error: unknown) => {
        if (refusedByStop(error)) {
          setGoing({ notSent: stopWords.words });
          return;
        }
        if (onConflict != null && error instanceof ApiError && error.status === 409) {
          onConflict();
          return;
        }
        setGoing({ notSent: t('eventMessages.failRefused') });
      },
    );
  };

  return (
    <CheckCard
      check={check}
      channels={counted.channels}
      ticked={channels}
      onChannels={(next) => {
        setGoing(undefined);
        tick(next);
      }}
      tickRef={tickRef}
      busy={counted.channels !== channels}
      going={going}
      headRef={headRef}
      instead={
        ticked.length === 0
          ? t('eventMessages.who.alreadyOnPageFirstTell')
          : t('eventMessages.who.alreadyOnPage')
      }
      resend={{
        inProgress: check.leftOutInProgress,
        held: check.leftOutHeld,
        notConfirmed: check.notConfirmed,
      }}
      waysPast={{ event, billing }}
      onGo={send}
      onChange={onChange}
    />
  );
}

const styles = StyleSheet.create({
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
  cant: { gap: 3 },
});
