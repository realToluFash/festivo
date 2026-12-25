import type { AnswerCheck, GuestMessageChannel } from '@soirely/api-client';
import { ApiError } from '@soirely/api-client';
import {
  answerChannelWord,
  answerNoticeAlternatives,
  answerNoticeRefusal,
  channelWord,
} from '@soirely/domain';
import { randomUUID } from 'expo-crypto';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { api } from '../../api.ts';
import { currentLocale } from '../../i18n/index.ts';
import { tokens } from '../../theme/tokens.ts';
import { TextField } from '../Field.tsx';
import { DeliveryMark, MessageGlyph } from '../MessageMarks.tsx';
import { readOut } from '../ReadOut.tsx';
import { Pill } from '../SettingsParts.tsx';
import { Text } from '../Text.tsx';
import { SendButton, WhyNot } from './Composer.tsx';
import { CONVERSATION_SIDE } from './ConversationScroll.tsx';
import { AskOwnerAction, useAskOwner } from './WaysPast.tsx';

export function ReplyComposer({
  eventId,
  timeZone,
  organisationId,
  guestId,
  name,
  language,
  own,
  closed,
  billing,
  onChanged,
  whole,
  cap,
  heardField,
  onFocusChange,
  uprightPhoneKeysUp,
  children,
}: {
  eventId: string;
  timeZone: string;
  organisationId: string;
  guestId: string;
  name: string | null;
  language?: string | undefined;
  own: readonly GuestMessageChannel[];
  closed: string | null;
  billing: boolean;
  onChanged: () => void;
  whole: boolean;
  /** How tall Write your answer may grow before it scrolls inside itself; none lets it grow with its draft. */
  cap: number | undefined;
  /** Hears the height of the row holding Write your answer, which with the pinned transcript's height is the room the field may grow into. */
  heardField?: (height: number) => void;
  onFocusChange?: (focused: boolean) => void;
  uprightPhoneKeysUp: boolean;
  children: (reply: ReactNode, replyLines?: ReactNode) => ReactNode;
}) {
  const { t } = useTranslation();
  const answerLabel = t('eventMessages.yourAnswer');
  const askOwner = useAskOwner({ id: eventId, organisationId });
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [chosen, setChosen] = useState<GuestMessageChannel | null>(null);
  const [check, setCheck] = useState<AnswerCheck | null>(null);
  const [alternatives, setAlternatives] = useState<GuestMessageChannel[] | null>(null);
  const [sending, setSending] = useState(false);
  const [windowClosed, setWindowClosed] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const key = useRef<string | null>(null);
  const ownKey = own.join(',');

  useEffect(() => {
    if (closed != null) return;
    let active = true;
    api.answerCheck(eventId, guestId, chosen == null ? null : [chosen]).then(
      async (found) => {
        if (!active) return;
        setCheck(found);
        setAlternatives(null);
        const refuses = found.cantBeTold.some(
          (row) => row.guestId === guestId && row.reasons.length > 0,
        );
        const held = found.textsHeld > 0 || found.whatsAppHeld > 0;
        if (!refuses && !held) return;
        try {
          const available = await answerNoticeAlternatives(found.channels, (channel) =>
            api.answerCheck(eventId, guestId, [channel]),
          );
          if (active) setAlternatives(available);
        } catch {
          if (active) setAlternatives(null);
        }
      },
      () => {
        if (active) setFailure('eventMessages.loadFailed');
      },
    );
    return () => {
      active = false;
    };
  }, [eventId, guestId, chosen, ownKey, closed, revision]);

  const channel = (chosen == null ? (check?.channels ?? own) : [chosen])[0] ?? null;
  const named = channel == null ? '' : answerChannelWord(channel, t);
  const reasons = check?.cantBeTold.find((row) => row.guestId === guestId)?.reasons ?? [];
  const refused = reasons.length > 0;
  const held =
    check == null ? null : check.whatsAppHeld > 0 ? 'whatsapp' : check.textsHeld > 0 ? 'sms' : null;
  const waiting =
    check == null
      ? null
      : check.whatsAppWaiting > 0
        ? 'whatsapp'
        : check.textsWaiting > 0
          ? 'sms'
          : null;
  const line =
    channel == null
      ? t(
          name == null
            ? 'eventMessages.answerOnGuestPageNoName'
            : 'eventMessages.answerOnGuestPage',
          { name },
        )
      : t(
          refused
            ? name == null
              ? 'eventMessages.cannotTellNoName'
              : 'eventMessages.cannotTell'
            : name == null
              ? 'eventMessages.answerLineNoName'
              : 'eventMessages.answerLine',
          { name, channel: named },
        );

  const send = async () => {
    const message = text.trim();
    if (message === '' || sending || closed != null || check == null) return;
    setSending(true);
    setFailure(null);
    key.current ??= randomUUID();
    try {
      await api.answerGuest(
        eventId,
        guestId,
        {
          message,
          ...(chosen == null ? {} : { channels: [chosen] }),
          rates: check.rates ?? null,
          ...(check.whatsAppSessionOpen === true ? { whatsAppSessionOpen: true } : {}),
        },
        key.current,
      );
      key.current = null;
      setText('');
      setWindowClosed(false);
      setChosen(null);
      setAlternatives(null);
      setRevision((was) => was + 1);
      onChanged();
    } catch (error) {
      if (error instanceof ApiError && error.is('whatsapp_window_closed')) {
        setWindowClosed(true);
        setCheck(null);
        setAlternatives(null);
        setRevision((was) => was + 1);
        readOut(t('eventMessages.answerWindowClosed'));
        return;
      }
      if (error instanceof ApiError && error.status === 409) {
        setCheck(null);
        setAlternatives(null);
        setRevision((was) => was + 1);
        onChanged();
      }
      setFailure('eventMessages.askNotSent');
    } finally {
      setSending(false);
    }
  };

  const lines = (
    <View style={styles.answer}>
      {closed != null && <WhyNot words={closed} />}
      {windowClosed && (
        <View>
          <Text size={14} accessibilityRole="alert" style={styles.broken}>
            {t('eventMessages.answerWindowClosed')}
          </Text>
          {check != null && !refused && (
            <Text size={13.5} style={styles.secondary}>
              {t('eventMessages.answerWindowTemplate')}
            </Text>
          )}
        </View>
      )}
      {failure != null && (
        <Text size={14} accessibilityRole="alert">
          {t(failure)}
        </Text>
      )}
      {closed == null && (
        <View style={styles.line}>
          <MessageGlyph name="page" size={15} ink={tokens.colorInkSecondary} />
          <View style={styles.grow}>
            <Text size={13.5} style={styles.secondary}>
              {line}
            </Text>
            {channel == null && (
              <Text size={13.5} style={styles.secondary}>
                {t('eventMessages.noNoticeChannel')}
              </Text>
            )}
            {check?.smsNotice != null && (
              <Text size={13.5} style={styles.secondary}>
                {[
                  t('eventMessages.sms'),
                  t('eventMessages.smsParts', { count: check.smsNotice.parts }),
                  t(check.smsNotice.unicode ? 'eventMessages.smsUnicode' : 'eventMessages.smsGsm'),
                ].join(' · ')}
              </Text>
            )}
            {held == null && check?.credits != null && check.credits.used > 0 && (
              <Text size={13.5} style={styles.secondary}>
                {t(
                  channel === 'whatsapp'
                    ? 'eventMessages.noticeWhatsAppUses'
                    : 'eventMessages.noticeTextUses',
                  { count: check.credits.used },
                ) +
                  ' ' +
                  t('eventMessages.creditsAfter', { count: check.credits.after })}
              </Text>
            )}
          </View>
        </View>
      )}
      {closed == null &&
        reasons.map((refusal) => (
          <View key={refusal.channel} style={[styles.line, styles.refusalIndent]}>
            <DeliveryMark
              mark={
                refusal.reason === 'opted_out' || refusal.reason === 'unsubscribed'
                  ? 'optout'
                  : 'notsent'
              }
              side={15}
            />
            <Text size={14} weight="semibold" wholeLines={1.45} style={styles.grow}>
              {answerNoticeRefusal(
                refusal,
                {
                  smsStopAt: check?.smsStopAt,
                  language,
                  locale: currentLocale(),
                  timeZone,
                },
                t,
              )}
            </Text>
          </View>
        ))}
      {closed == null && waiting != null && (
        <View style={styles.line}>
          <DeliveryMark mark="sending" />
          <Text size={14} weight="semibold" style={styles.grow}>
            {t(
              waiting === 'whatsapp'
                ? 'eventMessages.whatsAppWaitsUntil'
                : 'eventMessages.textWaitsUntil',
              { time: '09:00' },
            )}
          </Text>
        </View>
      )}
      {closed == null && (held != null || refused) && (
        <View style={held == null ? [styles.answer, styles.refusalIndent] : styles.waits}>
          {held != null && (
            <>
              <View style={styles.line}>
                <DeliveryMark mark="sending" />
                <Text size={14} weight="semibold" style={styles.grow}>
                  {t(held === 'whatsapp' ? 'eventMessages.whatsAppHeld' : 'eventMessages.smsHeld', {
                    count: 1,
                  })}
                </Text>
              </View>
              {billing ? (
                <Text size={13.5} style={styles.secondary}>
                  {t('eventMessages.creditsNotInApp')}
                </Text>
              ) : (
                <AskOwnerAction ownerAsk={askOwner} testID="messages.answer" />
              )}
            </>
          )}
          {alternatives != null && alternatives.length > 0 ? (
            <>
              <Text size={13.5} style={styles.secondary}>
                {t('eventMessages.tellNowBy')}
              </Text>
              <View style={styles.alternatives}>
                {alternatives.map((other) => (
                  <Pill
                    key={other}
                    kind="secondary"
                    height={tokens.sizeHit}
                    full={false}
                    label={channelWord(other, t) ?? ''}
                    accessibilityLabel={t('eventMessages.tellNowAs', {
                      channel: answerChannelWord(other, t),
                    })}
                    onPress={() => {
                      setCheck(null);
                      setAlternatives(null);
                      setChosen(other);
                    }}
                  />
                ))}
              </View>
            </>
          ) : (
            refused &&
            alternatives?.length === 0 && (
              <Text size={13.5} style={styles.secondary}>
                {t('eventMessages.noOtherChannel')}
              </Text>
            )
          )}
        </View>
      )}
    </View>
  );
  const linesInTranscript = uprightPhoneKeysUp && !whole && focused && closed == null;

  return children(
    <View style={[styles.answer, whole && styles.scrolling, uprightPhoneKeysUp && styles.footBar]}>
      {!linesInTranscript && lines}
      <View
        style={styles.inputRow}
        onLayout={(event) => heardField?.(event.nativeEvent.layout.height)}
      >
        <TextField
          value={text}
          placeholder={t('eventMessages.writeAnswer')}
          accessibilityLabel={closed == null ? answerLabel : `${answerLabel}, ${closed}`}
          accessibilityState={{ disabled: closed != null }}
          editable={closed == null && !sending}
          onChangeText={(value) => {
            key.current = null;
            setText(value);
          }}
          onFocus={() => {
            setFocused(true);
            onFocusChange?.(true);
          }}
          onBlur={() => {
            setFocused(false);
            onFocusChange?.(false);
          }}
          multiline
          scrollEnabled={cap != null}
          style={[styles.input, cap != null && { maxHeight: cap }, focused && styles.active]}
          testID="messages.answer"
        />
        <SendButton
          on={closed == null && !sending && check != null && text.trim() !== ''}
          why={closed}
          onPress={() => void send()}
          testID="messages.answer.send"
        />
      </View>
    </View>,
    linesInTranscript ? lines : null,
  );
}

const styles = StyleSheet.create({
  answer: { gap: tokens.spaceXs },
  scrolling: { paddingTop: tokens.spaceSm },
  footBar: {
    marginHorizontal: -CONVERSATION_SIDE,
    paddingHorizontal: CONVERSATION_SIDE,
    backgroundColor: tokens.colorCard,
    paddingVertical: tokens.spaceMd,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  refusalIndent: { paddingLeft: 23 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  broken: { color: tokens.colorBroken },
  waits: {
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  alternatives: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: tokens.spaceMd },
  input: {
    flex: 1,
    minHeight: tokens.sizeHit,
    paddingHorizontal: 14,
    paddingVertical: tokens.spaceMd,
    borderRadius: 22,
    borderWidth: 1.5,
    fontSize: 16,
  },
  active: { borderWidth: 2, borderColor: tokens.colorAccent },
});
