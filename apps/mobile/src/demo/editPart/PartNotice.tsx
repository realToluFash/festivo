import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { cityOf } from '../enquiries/TellClientModel.ts';
import { NoticeCard, SAPPHIRE } from '../guestPage/GuestPageParts.tsx';
import { PillWords } from '../overviewStages/StageMarks.tsx';
import type { Speech } from '../replyBy/replyByWords.ts';
import type { Flow } from './partFlow.ts';
import { cityTime, said } from './partWords.ts';

function Told({
  urgent = false,
  ...notice
}: ComponentProps<typeof NoticeCard> & { urgent?: boolean }) {
  const { title, line } = notice;
  useReadOut(line == null || notice.alike === true ? title : `${title} ${line}`, {
    interrupts: urgent,
  });

  return <NoticeCard {...notice} />;
}

/** Why a part was not saved, over its card. */
export function PartNotice({
  flow,
  speech,
  onLatest,
  onEvents,
  testID,
}: {
  flow: Flow;
  speech: Speech;
  onLatest: () => void;
  onEvents: () => void;
  testID: string;
}) {
  const { t } = speech;
  const notRead = flow.notRead ? said(speech, 'notRead') : null;
  useReadOut(notRead, { interrupts: true, quietAtMount: true });

  switch (flow.refusal) {
    case null:
      return null;
    case 'notSaved':
      return <Told look="ruby" urgent title={t('eventEdit.notSaved')} testID={testID} />;
    case 'changed':
      return (
        <Told
          look="ruby"
          urgent
          title={t('eventEdit.changedElsewhere')}
          line={notRead ?? undefined}
          alike
          fix={{
            label: t('eventEdit.showLatest'),
            onPress: onLatest,
            off: flow.waits === 'latest',
            testID: `${testID}.latest`,
          }}
          testID={testID}
        />
      );
    case 'forbidden':
      return <Told look="slate" title={said(speech, 'forbidden')} testID={testID} />;
    case 'gone':
      return (
        <Told
          look="ruby"
          urgent
          beside
          title={t('notifications.eventGone')}
          fix={{
            label: t('eventsScreen.backToEvents'),
            onPress: onEvents,
            testID: `${testID}.events`,
          }}
          testID={testID}
        />
      );
    case 'ended':
      return (
        <Told
          look="slate"
          title={`${t('eventEdit.scheduleConcluded')} ${said(speech, 'notKept')}`}
          testID={testID}
        />
      );
    case 'inUse':
      return <Told look="ruby" urgent title={t('eventEdit.currencyInUse')} testID={testID} />;
  }
}

/** A venue in another zone than the event's: either answer keeps the venue. */
export function ZoneOffer({
  venue,
  zone,
  off,
  onUse,
  onKeep,
  speech,
  testID,
}: {
  venue: string;
  zone: string;
  off: boolean;
  onUse: () => void;
  onKeep: () => void;
  speech: Speech;
  testID: string;
}) {
  const phone = useShellLayout() === 'phone';
  const theirs = cityTime(speech, venue);
  const ways = [
    { key: 'use', label: said(speech, 'useZone', { cityTime: theirs }), onPress: onUse },
    {
      key: 'keep',
      label: said(speech, 'keepZone', { cityTime: cityTime(speech, zone) }),
      onPress: onKeep,
    },
  ];

  return (
    <Told
      look="sapphire"
      title={said(speech, 'zoneTitle', {
        city: cityOf(venue, speech.language),
        cityTime: theirs,
      })}
      line={said(speech, 'zoneLine')}
      testID={testID}
    >
      <View style={[styles.ways, !phone && styles.waysBeside]}>
        {ways.map(({ key, label, onPress }) => (
          <Pressable
            key={key}
            onPress={onPress}
            disabled={off}
            style={({ pressed }) => [styles.way, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled: off }}
            testID={`${testID}.${key}`}
          >
            <PillWords
              size={14}
              line={1.25}
              weight="semibold"
              ink={SAPPHIRE[0]}
              style={styles.shrink}
            >
              {label}
            </PillWords>
          </Pressable>
        ))}
      </View>
    </Told>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1 },
  pressed: { opacity: tokens.opacityPressed },
  ways: { alignItems: 'flex-start', gap: 8 },
  waysBeside: { flexDirection: 'row', flexWrap: 'wrap' },
  way: {
    minHeight: 44,
    maxWidth: '100%',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
});
