import type { GuestMessageChannel, GuestMessageCheck } from '@soirely/api-client';
import {
  NotReached,
  type Who,
  answeredWithin,
  smsDestinationGuests,
  smsDestinationLine,
} from '@soirely/domain';
import { type Ref, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { api } from '../../api.ts';
import { currentLocale } from '../../i18n/index.ts';
import { smsReachWords, whatsAppReachWords } from '../../kit/channelLines.ts';
import {
  CHANNELS,
  answerFor,
  audienceInput,
  channelPressHandler,
} from '../../kit/guestMessages.ts';
import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { MessageGlyph } from '../MessageMarks.tsx';
import { Text } from '../Text.tsx';
import { TextAction } from '../Summary.tsx';
import { useReadOut } from '../ReadOut.tsx';

const INK2 = tokens.colorInkSecondary;
const MARK = 15;
const REACH_WAIT_MS = 300;
const PAID: readonly GuestMessageChannel[] = ['sms', 'whatsapp'];

const CHIP_KEY = { email: 'email', sms: 'sms', whatsapp: 'whatsApp' } as const;

function ChannelTick({
  channel,
  on,
  onPress,
  off,
  testID,
  ref,
}: {
  channel: GuestMessageChannel;
  on: boolean;
  onPress: () => void;
  off: boolean;
  testID: string;
  ref?: Ref<ViewInstance> | undefined;
}) {
  const { t } = useTranslation();
  const word = t(`eventMessages.${CHIP_KEY[channel]}`);

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.tick,
        on ? styles.tickOn : styles.tickOff,
        pressed && styles.pressed,
      ]}
      accessibilityRole="checkbox"
      accessibilityLabel={word}
      accessibilityState={{ checked: on, disabled: off }}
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
  off = false,
  tickRef,
}: {
  channels: readonly GuestMessageChannel[];
  onChange: (next: GuestMessageChannel[]) => void;
  /** Where the chips are, for their test ids: under To, or in the check. */
  at: 'channel' | 'check';
  /** Held as they are while Soirely answers Send (sc-134695). */
  off?: boolean;
  /** Each chip, for a screen reader's focus to come back to when a tick redraws the check around it. */
  tickRef?: ((channel: GuestMessageChannel) => Ref<ViewInstance>) | undefined;
}) {
  // Each render starts from the parent's selection, including after Undo or a refused change.
  const press = channelPressHandler(channels, onChange);

  return (
    <View style={styles.ticks}>
      {CHANNELS.map((channel) => (
        <ChannelTick
          key={channel}
          channel={channel}
          on={channels.includes(channel)}
          onPress={() => press(channel)}
          off={off}
          testID={`messages.${at}.${channel}`}
          ref={tickRef?.(channel)}
        />
      ))}
    </View>
  );
}

/** Let them know by and its chips, the row under To. */
export function LetThemKnowBy({
  channels,
  onChange,
  off,
}: {
  channels: readonly GuestMessageChannel[];
  off: boolean;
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
      <ChannelTicks channels={channels} onChange={onChange} at="channel" off={off} />
    </View>
  );
}

export function SmsNames({
  names,
  seeAll,
}: {
  names: readonly string[];
  seeAll: (count: number) => string;
}) {
  const [all, setAll] = useState(false);
  if (names.length === 0) return null;
  const more = names.length > 2 && !all;

  return (
    <View style={styles.names} testID="messages.smsNames">
      {(more ? names.slice(0, 2) : names).map((name, index) => (
        <Text
          key={index}
          size={13.5}
          weight="medium"
          wholeLines={1.45}
          accessible
          style={styles.secondary}
        >
          {name}
        </Text>
      ))}
      {more && (
        <TextAction
          label={seeAll(names.length)}
          onPress={() => setAll(true)}
          testID="messages.smsNames.seeAll"
        />
      )}
    </View>
  );
}

export function ReachLine({ channel, words }: { channel: 'sms' | 'wa'; words: string }) {
  return (
    <View
      style={styles.reach}
      testID={channel === 'wa' ? 'messages.whatsAppReach' : 'messages.smsReach'}
    >
      <View style={styles.markAt}>
        <MessageGlyph name={channel} size={MARK} ink={INK2} />
      </View>
      <Text size={13.5} weight="medium" accessible style={[styles.secondary, styles.words]}>
        {words}
      </Text>
    </View>
  );
}

/** Each ticked paid channel's reach, then "3 by WhatsApp instead of SMS" when both are ticked and WhatsApp takes somebody's text. */
export function ReachLines({
  check,
  channels,
  names = 'all',
}: {
  check: GuestMessageCheck;
  channels: readonly GuestMessageChannel[];
  names?: 'all' | 'outsideCant' | 'none';
}) {
  const { t } = useTranslation();
  const sms = channels.includes('sms');
  const whatsApp = channels.includes('whatsapp');
  const locale = currentLocale();
  const words = sms ? smsReachWords(check, t, locale) : null;
  const guests =
    !sms || names === 'none'
      ? []
      : smsDestinationGuests(check, names === 'outsideCant').map((guest) => {
          const { key, ...values } = smsDestinationLine(guest.country, null, locale);

          return [guest.name, t(`eventMessages.${key}`, values)].join(' · ');
        });
  const hasClosed =
    sms && check.cantBeToldByTexts.some((guest) => guest.reason === 'sms_destination_unavailable');
  useReadOut(hasClosed && names !== 'none' ? [words, ...guests.slice(0, 2)].join('. ') : null);

  return (
    <>
      {words != null && <ReachLine channel="sms" words={words} />}
      <SmsNames names={guests} seeAll={(count) => t('eventMessages.seeAll', { count })} />
      {whatsApp && <ReachLine channel="wa" words={whatsAppReachWords(check, t, currentLocale())} />}
      {sms && whatsApp && check.insteadOfTexts > 0 && (
        <Text
          size={13.5}
          weight="medium"
          accessible
          style={[styles.secondary, styles.instead]}
          testID="messages.instead"
        >
          {t('eventMessages.insteadOfSms', { count: check.insteadOfTexts })}
        </Text>
      )}
    </>
  );
}

/** Keep reach for the same To while ticks refresh it so the rows stay put with the keys up (qa3’s #131922). */
export function useTextsReach(
  eventId: string,
  to: Who,
  writing: boolean,
  channels: readonly GuestMessageChannel[],
): GuestMessageCheck | null {
  const key = writing ? JSON.stringify([eventId, audienceInput(to)]) : null;
  const ticks = channels.join(',');
  const [got, setGot] = useState<{ key: string; answer: GuestMessageCheck } | null>(null);

  if (got != null && got.key !== key) setGot(null);

  useEffect(() => {
    if (key == null) return undefined;
    let current = true;
    const [event, audience] = JSON.parse(key) as [string, ReturnType<typeof audienceInput>];
    const later = setTimeout(() => {
      answeredWithin(
        api.guestMessageCheck(event, { ...audience, channels: [...PAID] }),
        () => new NotReached(),
      ).then(
        (answer) => current && setGot({ key, answer }),
        () => undefined,
      );
    }, REACH_WAIT_MS);

    return () => {
      current = false;
      clearTimeout(later);
    };
  }, [key, ticks]);

  return answerFor(got, key);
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
  names: { paddingLeft: MARK + tokens.spaceXs, gap: 3 },
  markAt: { paddingTop: 2 },
  words: { flex: 1, lineHeight: 13.5 * 1.4 },
  instead: { paddingLeft: MARK + tokens.spaceXs, lineHeight: 13.5 * 1.45 },
});
