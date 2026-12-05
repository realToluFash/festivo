import type { GuestMessageChannel, GuestMessageCheck } from '@soirely/api-client';
import { NotReached, answeredWithin } from '@soirely/domain';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { api } from '../../api.ts';
import { currentLocale } from '../../i18n/index.ts';
import { smsReachWords, whatsAppReachWords } from '../../kit/channelLines.ts';
import { CHANNELS, type ToChoice, audienceInput, toggled } from '../../kit/guestMessages.ts';
import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { MessageGlyph } from '../MessageMarks.tsx';
import { Text } from '../Text.tsx';

const INK2 = tokens.colorInkSecondary;
const MARK = 15;
const REACH_WAIT_MS = 300;

const CHIP_KEY = { email: 'email', sms: 'sms', whatsapp: 'whatsApp' } as const;

function ChannelTick({
  channel,
  on,
  onPress,
  testID,
}: {
  channel: GuestMessageChannel;
  on: boolean;
  onPress: () => void;
  testID: string;
}) {
  const { t } = useTranslation();
  const word = t(`eventMessages.${CHIP_KEY[channel]}`);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.tick,
        on ? styles.tickOn : styles.tickOff,
        pressed && styles.pressed,
      ]}
      accessibilityRole="checkbox"
      accessibilityLabel={word}
      accessibilityState={{ checked: on }}
      testID={testID}
    >
      {on && <Glyph name="tick" size={15} ink={tokens.colorAccentText} weight={2.8} />}
      <Text
        size={14}
        weight="semibold"
        accessible={false}
        style={on ? styles.accent : styles.secondary}
      >
        {word}
      </Text>
    </Pressable>
  );
}

/** Email, SMS and WhatsApp as tick chips, wrapping to a second line rather than cutting a word (sc-126757). */
export function ChannelTicks({
  channels,
  onChange,
  at,
}: {
  channels: readonly GuestMessageChannel[];
  onChange: (next: GuestMessageChannel[]) => void;
  /** Where the chips are, for their test ids: under To, or in the check. */
  at: 'channel' | 'check';
}) {
  return (
    <View style={styles.ticks}>
      {CHANNELS.map((channel) => (
        <ChannelTick
          key={channel}
          channel={channel}
          on={channels.includes(channel)}
          onPress={() => onChange(toggled(channels, channel))}
          testID={`messages.${at}.${channel}`}
        />
      ))}
    </View>
  );
}

/** Let them know by and its chips, the row under To. */
export function LetThemKnowBy({
  channels,
  onChange,
}: {
  channels: readonly GuestMessageChannel[];
  onChange: (next: GuestMessageChannel[]) => void;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.row}>
      <View style={styles.byWord}>
        <Text size={14} weight="semibold" style={styles.secondary}>
          {t('eventMessages.letThemKnowBy')}
        </Text>
      </View>
      <ChannelTicks channels={channels} onChange={onChange} at="channel" />
    </View>
  );
}

function ReachLine({ channel, words }: { channel: 'sms' | 'wa'; words: string }) {
  return (
    <View
      style={styles.reach}
      testID={channel === 'wa' ? 'messages.whatsAppReach' : 'messages.smsReach'}
    >
      <View style={styles.markAt}>
        <MessageGlyph name={channel} size={MARK} ink={INK2} />
      </View>
      <Text size={13.5} weight="medium" style={[styles.secondary, styles.words]}>
        {words}
      </Text>
    </View>
  );
}

/** Each ticked paid channel's reach, then "3 by WhatsApp instead of SMS" when both are ticked and WhatsApp takes somebody's text. */
export function ReachLines({
  check,
  channels,
}: {
  check: GuestMessageCheck;
  channels: readonly GuestMessageChannel[];
}) {
  const { t } = useTranslation();
  const sms = channels.includes('sms');
  const whatsApp = channels.includes('whatsapp');

  return (
    <>
      {sms && <ReachLine channel="sms" words={smsReachWords(check, t, currentLocale())} />}
      {whatsApp && <ReachLine channel="wa" words={whatsAppReachWords(check, t, currentLocale())} />}
      {sms && whatsApp && check.insteadOfTexts > 0 && (
        <Text
          size={13.5}
          weight="medium"
          style={[styles.secondary, styles.instead]}
          testID="messages.instead"
        >
          {t('eventMessages.insteadOfSms', { count: check.insteadOfTexts })}
        </Text>
      )}
    </>
  );
}

/** The figures under the chips while writing: asked a moment after the last tick, so only the last tick's show; none while no paid channel is ticked or when they cannot be loaded. */
export function useTextsReach(
  eventId: string,
  to: ToChoice,
  channels: readonly GuestMessageChannel[],
): GuestMessageCheck | null {
  const asks = channels.includes('sms') || channels.includes('whatsapp');
  const key = asks ? JSON.stringify([to, channels]) : null;
  const [got, setGot] = useState<{ key: string; check: GuestMessageCheck } | null>(null);

  useEffect(() => {
    if (key == null) return undefined;
    let current = true;
    const [choice, ticked] = JSON.parse(key) as [ToChoice, GuestMessageChannel[]];
    const later = setTimeout(() => {
      answeredWithin(
        api.guestMessageCheck(eventId, { ...audienceInput(choice), channels: ticked }),
        () => new NotReached(),
      ).then(
        (check) => current && setGot({ key, check }),
        () => current && setGot(null),
      );
    }, REACH_WAIT_MS);

    return () => {
      current = false;
      clearTimeout(later);
    };
  }, [eventId, key]);

  return key != null && got?.key === key ? got.check : null;
}

const styles = StyleSheet.create({
  secondary: { color: INK2 },
  accent: { color: tokens.colorAccentText },
  pressed: { opacity: tokens.opacityPressed },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  byWord: { minHeight: tokens.sizeHit, justifyContent: 'center' },
  ticks: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  tick: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingHorizontal: 14,
    borderRadius: 22,
  },
  tickOn: { paddingLeft: 11, backgroundColor: tokens.colorAccentTint },
  tickOff: {
    backgroundColor: tokens.colorCard,
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
  },
  reach: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  markAt: { paddingTop: 2 },
  words: { flex: 1, lineHeight: 13.5 * 1.4 },
  instead: { paddingLeft: MARK + tokens.spaceXs, lineHeight: 13.5 * 1.45 },
});
