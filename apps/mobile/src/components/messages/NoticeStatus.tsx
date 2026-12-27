import type { GuestMessageDelivery } from '@soirely/api-client';
import { channelWord, conversationNoticeNotSentWords } from '@soirely/domain';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { currentLocale } from '../../i18n/index.ts';
import { wholeLineHeight } from '../../layout/textSize.ts';
import { DeliveryMark } from '../MessageMarks.tsx';
import { Text } from '../Text.tsx';

const SIZE = 13;
const LINE = 1.45;

export function NoticeStatus({
  delivery,
  language,
  isAnswer = false,
  alignWithFirstLine = false,
  onLines,
  testID,
}: {
  delivery: Pick<
    GuestMessageDelivery,
    'channel' | 'state' | 'reason' | 'country' | 'held' | 'waitsForMorning'
  > &
    Partial<Pick<GuestMessageDelivery, 'code'>>;
  language?: string | undefined;
  isAnswer?: boolean;
  alignWithFirstLine?: boolean;
  onLines?: (count: number) => void;
  testID?: string;
}) {
  const { t } = useTranslation();
  const [firstLine, setFirstLine] = useState(wholeLineHeight(SIZE, SIZE, LINE));
  const channel = channelWord(delivery.channel, t);
  const wait = delivery.state === 'queued' && delivery.waitsForMorning === true;
  const off = delivery.state === 'not_sent';
  const state = off
    ? conversationNoticeNotSentWords(delivery, isAnswer, language, currentLocale(), t)
    : delivery.held === 'credits'
      ? t('eventMessages.held.waitingForCredits')
      : wait
        ? t('eventMessages.waitingUntil', { time: '09:00' })
        : t(
            {
              not_sent: 'eventMessages.stateNotSent',
              queued: 'eventMessages.sending',
              sent: 'eventMessages.stateSent',
              delivered: 'eventMessages.stateDelivered',
              read: 'eventMessages.stateRead',
              bounced: 'eventMessages.stateBounced',
              reported_as_spam: 'eventMessages.stateReportedAsSpam',
            }[delivery.state],
          );
  const words = [channel, off ? t('eventMessages.stateNotSent') : null, state]
    .filter(Boolean)
    .join(' · ');
  const mark = off
    ? 'notsent'
    : delivery.state === 'queued'
      ? 'sending'
      : delivery.state === 'bounced'
        ? 'bounced'
        : 'delivered';

  if (alignWithFirstLine) {
    return (
      <View style={styles.row} accessible accessibilityLabel={words} testID={testID}>
        <View style={[styles.markBox, { height: firstLine }]}>
          <DeliveryMark mark={mark} />
        </View>
        <Text
          size={SIZE}
          wholeLines={LINE}
          muted
          accessible={false}
          onTextLayout={({ nativeEvent: { lines } }) => {
            onLines?.(lines.length);
            const height = lines[0]?.height;
            if (height != null && height > 0) setFirstLine(height);
          }}
        >
          {words}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.meta}>
      <DeliveryMark mark={mark} />
      <Text size={SIZE} muted>
        {words}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', columnGap: 5 },
  markBox: { justifyContent: 'center' },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 5, rowGap: 2 },
});
