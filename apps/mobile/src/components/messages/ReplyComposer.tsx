import type { AnswerCheck, GuestMessageChannel } from '@soirely/api-client';
import { ApiError } from '@soirely/api-client';
import { answerChannelWord, channelWord, notSentOnKey } from '@soirely/domain';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { api } from '../../api.ts';
import { tokens } from '../../theme/tokens.ts';
import { TextField } from '../Field.tsx';
import { DeliveryMark, MessageGlyph } from '../MessageMarks.tsx';
import { readOut } from '../ReadOut.tsx';
import { Pill } from '../SettingsParts.tsx';
import { TextAction } from '../SummaryRows.tsx';
import { Text } from '../Text.tsx';
import { SendButton, WhyNot } from './Composer.tsx';

const CHANNELS = ['email', 'sms', 'whatsapp'] as const;
const REACHED = {
  email: 'toldByEmail',
  sms: 'toldByTexts',
  whatsapp: 'toldByWhatsApp',
} as const;

export function ReplyComposer({
  eventId,
  organisationId,
  guestId,
  name,
  language,
  own,
  closed,
  billing,
  onChanged,
}: {
  eventId: string;
  organisationId: string;
  guestId: string;
  name: string | null;
  language?: string | undefined;
  own: readonly GuestMessageChannel[];
  closed: string | null;
  billing: boolean;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [chosen, setChosen] = useState<GuestMessageChannel | null>(null);
  const [check, setCheck] = useState<AnswerCheck | null>(null);
  const [alternatives, setAlternatives] = useState<GuestMessageChannel[]>([]);
  const [sending, setSending] = useState(false);
  const [windowClosed, setWindowClosed] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [requesting, setRequesting] = useState(false);
  const [asked, setAsked] = useState<string | null>(null);
  const key = useRef<string | null>(null);
  const ownKey = own.join(',');

  useEffect(() => {
    if (closed != null) return;
    let active = true;
    api.answerCheck(eventId, guestId, chosen == null ? null : [chosen]).then(
      async (found) => {
        if (!active) return;
        setCheck(found);
        const refuses = found.cantBeTold.some(
          (row) => row.guestId === guestId && row.reasons.length > 0,
        );
        const held = found.textsHeld > 0 || found.whatsAppHeld > 0;
        if (!refuses && !held) return;
        const remaining = CHANNELS.filter((channel) => !found.channels.includes(channel));
        if (remaining.length === 0) return;
        try {
          const other = await api.answerCheck(eventId, guestId, remaining);
          if (active)
            setAlternatives(
              remaining.filter(
                (channel) =>
                  other[REACHED[channel]] > 0 &&
                  (channel !== 'sms' || other.textsWaiting + other.textsHeld === 0) &&
                  (channel !== 'whatsapp' || other.whatsAppWaiting + other.whatsAppHeld === 0),
              ),
            );
        } catch {
          if (active) setAlternatives([]);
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
      setAlternatives([]);
      setRevision((was) => was + 1);
      onChanged();
    } catch (error) {
      if (error instanceof ApiError && error.is('whatsapp_window_closed')) {
        setWindowClosed(true);
        setCheck(null);
        setAlternatives([]);
        setRevision((was) => was + 1);
        readOut(t('eventMessages.answerWindowClosed'));
        return;
      }
      if (error instanceof ApiError && error.status === 409) {
        setCheck(null);
        setAlternatives([]);
        setRevision((was) => was + 1);
        onChanged();
      }
      setFailure('eventMessages.askNotSent');
    } finally {
      setSending(false);
    }
  };

  const askOwner = async () => {
    if (requesting) return;
    setRequesting(true);
    try {
      const reply = await api.askOwnersForCredits(organisationId, eventId);
      const sent = t('eventMessages.ownersSent', { count: reply });
      setAsked(sent);
      readOut(sent);
    } catch {
      const failed = t('eventMessages.askNotSent');
      setAsked(failed);
      readOut(failed);
    } finally {
      setRequesting(false);
    }
  };

  return (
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
          {closed == null && check?.smsNotice != null && (
            <Text size={13.5} style={styles.secondary}>
              {[
                t('eventMessages.sms'),
                t('eventMessages.smsParts', { count: check.smsNotice.parts }),
                t(check.smsNotice.unicode ? 'eventMessages.smsUnicode' : 'eventMessages.smsGsm'),
              ].join(' · ')}
            </Text>
          )}
          {closed == null && held == null && check?.credits != null && check.credits.used > 0 && (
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
      {closed == null &&
        reasons.map(({ channel, reason }) => (
          <View key={channel} style={styles.line}>
            <DeliveryMark
              mark={reason === 'opted_out' || reason === 'unsubscribed' ? 'optout' : 'notsent'}
            />
            <Text size={13.5} style={styles.grow}>
              {t(`eventMessages.${notSentOnKey(channel, reason)}`, {
                language: t(`languageNamesInSentence.${language ?? 'en'}`),
              })}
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
        <View style={held == null ? styles.answer : styles.waits}>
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
                <TextAction
                  label={t('eventMessages.askOwner')}
                  off={requesting}
                  onPress={() => void askOwner()}
                />
              )}
              {asked != null && (
                <Text size={13.5} accessibilityLiveRegion="polite">
                  {asked}
                </Text>
              )}
            </>
          )}
          {alternatives.length > 0 ? (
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
                      setAlternatives([]);
                      setChosen(other);
                    }}
                  />
                ))}
              </View>
            </>
          ) : (
            refused && (
              <Text size={13.5} style={styles.secondary}>
                {t('eventMessages.noOtherChannel')}
              </Text>
            )
          )}
        </View>
      )}
      <View style={styles.inputRow}>
        <TextField
          value={text}
          placeholder={t('eventMessages.writeAnswer')}
          accessibilityLabel={t('eventMessages.yourAnswer')}
          editable={closed == null && !sending}
          onChangeText={(value) => {
            key.current = null;
            setText(value);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          multiline
          style={[styles.input, focused && styles.active]}
          testID="messages.answer"
        />
        <SendButton
          on={closed == null && !sending && check != null && text.trim() !== ''}
          why={closed}
          onPress={() => void send()}
          testID="messages.answer.send"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  answer: { gap: tokens.spaceXs },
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
    maxHeight: 140,
    paddingHorizontal: 14,
    paddingVertical: tokens.spaceMd,
    borderRadius: 22,
    borderWidth: 1.5,
    fontSize: 16,
  },
  active: { borderWidth: 2, borderColor: tokens.colorAccent },
});
