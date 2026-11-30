import type { NotificationCategory } from '@soirely/api-client';
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Platform, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useCardWords } from '../../components/Cover.tsx';
import { NotificationsCard } from '../../components/NotificationsCard.tsx';
import { KindsSection } from '../../components/NotificationsKinds.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { CardGlyph, CardSays, OnCard, SummaryCard } from '../../components/Summary.tsx';
import {
  type Channel,
  saveSetting,
  type SwitchesNotifications,
} from '../../kit/notificationSettings.ts';
import {
  cardCounts,
  cardSays,
  type NotificationsPage,
  rowToggled,
  saveAnswered,
  spoken,
  switchSaving,
  unsavedNow,
} from '../../kit/notificationsPage.ts';
import { tokens } from '../../theme/tokens.ts';
import {
  type AlertAnswer,
  alertAnswered,
  NOT_ASKED_KEYS,
  type PushHere,
  pushHereAt,
  switchesBlocked,
  SYSTEM_ALERT,
} from './NotAskedModel.ts';

/** The system's notifications alert, drawn by the system itself; the demo asks nothing of the device. */
function askLikeTheSystem(onAnswer: (answer: AlertAnswer) => void): void {
  const words = Platform.OS === 'android' ? SYSTEM_ALERT.android : SYSTEM_ALERT.ios;

  Alert.alert(words.title, words.message || undefined, [
    { text: words.deny, style: 'cancel', onPress: () => onAnswer('deny') },
    { text: words.allow, onPress: () => onAnswer('allow') },
  ]);
}

/** Settings › Notifications on a device push has never been asked on: the card's line and Turn on push, then the alert's outcome (sc-113227). */
export function NotAskedBody({
  client,
  start,
  locale,
  onHere,
}: {
  client: SwitchesNotifications;
  start: NotificationsPage;
  locale: string;
  onHere: (here: PushHere) => void;
}) {
  const { t } = useTranslation();
  const layout = useShellLayout();
  const [page, setPage] = useState(start);
  const [here, setHere] = useState(() => pushHereAt('notAsked'));
  const mounted = useRef(true);
  const { grid } = page;

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => onHere(here), [here, onHere]);

  useReadOut(spoken(page, t), {
    answer: page.answers,
    interrupts: unsavedNow(page),
    quietAtMount: true,
  });

  if (grid.status !== 'loaded') return null;

  const change = (category: NotificationCategory, channel: Channel, on: boolean): void => {
    const own = { category, channel };
    setPage((now) => switchSaving(now, own, on));
    void saveSetting(client, category, channel, on).then((apply) => {
      if (mounted.current) setPage((now) => saveAnswered(now, apply, own));
    });
  };
  const wide = layout === 'portrait';
  const says = cardSays(grid.settings, t);
  const counts = cardCounts(grid.settings, t);

  return (
    <>
      {here.device === 'notAsked' ? (
        <NotAskedCard
          says={says}
          counts={counts}
          wide={wide}
          onTurnOn={() => askLikeTheSystem((answer) => setHere(alertAnswered(answer)))}
        />
      ) : (
        <NotificationsCard
          says={says}
          counts={counts}
          blocked={here.device === 'blocked'}
          wide={wide}
          onSettings={() => void Linking.openSettings()}
        />
      )}
      <KindsSection
        page={page}
        settings={grid.settings}
        blocked={switchesBlocked(here.device)}
        locale={locale}
        onToggle={(category) => setPage((now) => rowToggled(now, category))}
        onSwitch={change}
      />
    </>
  );
}

/** NotificationsCard as it would be with its second step: the not-asked line, then Turn on push. */
function NotAskedCard({
  says,
  counts,
  wide,
  onTurnOn,
}: {
  says: string;
  counts: string;
  wide: boolean;
  onTurnOn: () => void;
}) {
  const { t } = useTranslation();
  const line = t(NOT_ASKED_KEYS.line);
  const words = useCardWords(line);

  return (
    <SummaryCard
      size={wide ? 'wide' : 'page'}
      height={200}
      words={words.boxes}
      step={{ label: t(NOT_ASKED_KEYS.step), onPress: onTurnOn, testID: 'notifications.step' }}
      testID="notifications.card"
    >
      <View style={styles.face} onLayout={words.onArea}>
        <CardGlyph name="bellOff" side={wide ? 64 : 56} />
        <View style={styles.words} onLayout={words.onWords}>
          <CardSays
            text={says}
            size={wide ? 24 : 22}
            heading
            besideGlyph
            testID="notifications.says"
          />
          <OnCard text={counts} />
        </View>
      </View>
      <View style={styles.line} onLayout={words.onLine}>
        <OnCard text={line} strong />
      </View>
    </SummaryCard>
  );
}

const styles = StyleSheet.create({
  face: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  words: { flexShrink: 1, minWidth: 0, gap: tokens.spaceHair },
  line: { alignSelf: 'flex-start' },
});
