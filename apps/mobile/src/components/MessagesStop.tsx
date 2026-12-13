import { readerZoneOf } from '@soirely/domain';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { dateLocale } from '../i18n/index.ts';
import {
  type StopRefusal,
  type StopTail,
  stopNotice,
  stopRefusal,
  stoppedAtOf,
} from '../kit/messagesStop.ts';
import { noteMessagesStopped, useSignedIn } from '../signedIn.ts';
import { tokens } from '../theme/tokens.ts';
import { DeliveryMark } from './MessageMarks.tsx';
import { Notice } from './Notice.tsx';
import { readOut } from './ReadOut.tsx';
import { putKeysAway } from './keyboardWatch.ts';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { Text } from './Text.tsx';

export interface MessagesStop {
  organisation: string;
  stoppedAt: string;
}

/** The organisation in use while Soirely has stopped its messages (sc-156159), else null. */
export function useMessagesStop(): MessagesStop | null {
  const { organisation } = useSignedIn();
  const stoppedAt = organisation?.messagesStoppedAt;

  return organisation == null || stoppedAt == null
    ? null
    : { organisation: organisation.name, stoppedAt };
}

/** The organisation's name for a refusal's words, whether or not the stop was known before the press. */
export function useOrganisationName(): string {
  return useSignedIn().organisation?.name ?? '';
}

/** A refused press tells every screen of the stop: true when Soirely refused it `messages_stopped`. */
export function refusedByStop(error: unknown): boolean {
  const stoppedAt = stoppedAtOf(error);
  if (stoppedAt == null) return false;
  noteMessagesStopped(stoppedAt);

  return true;
}

/** Above the send it concerns, for as long as the stop lasts; it cannot be dismissed. Its time is in the event's zone, as the cancelled lines beside it are, and in the reader's only until the event is read. */
export function MessagesStopNotice({
  timeZone,
  testID,
}: {
  timeZone: string | null;
  testID: string;
}) {
  const { t } = useTranslation();
  const stop = useMessagesStop();
  const readerZone = readerZoneOf(useSignedIn().account?.timezone);
  if (stop == null) return null;
  const zone = timeZone ?? readerZone;
  const notice = stopNotice(t, stop.organisation, stop.stoppedAt, dateLocale(), zone);

  return (
    <View testID={testID}>
      <Notice tone="attention" mark="!" title={notice.title} body={notice.body} />
    </View>
  );
}

/** A refusal in the organisation's words, with the tail its surface keeps. */
export function useStopRefusal(tail: StopTail): StopRefusal {
  const { t } = useTranslation();

  return stopRefusal(t, useOrganisationName(), tail);
}

/** Each press is said at once and takes focus, so the keys go down; a second press replaces the first. */
export function StopRefusalLine({
  refusal,
  press,
  end = false,
  testID,
}: {
  refusal: StopRefusal;
  press: number;
  end?: boolean;
  testID: string;
}) {
  const said = useRef<ViewInstance>(null);

  useEffect(() => {
    if (press === 0) return undefined;
    putKeysAway();
    readOut(refusal.words, { interrupts: true });
    const later = setTimeout(() => moveScreenReaderFocus(said.current), 500);

    return () => clearTimeout(later);
  }, [press, refusal.words]);

  if (press === 0) return null;

  return (
    <View
      ref={said}
      style={[styles.refused, end && styles.end]}
      accessible
      accessibilityRole="alert"
      accessibilityLabel={refusal.words}
      testID={testID}
    >
      <View
        style={styles.markTop}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <DeliveryMark mark="notsent" side={16} />
      </View>
      <View style={styles.words}>
        <Text size={15} weight="semibold" wholeLines={1.4} accessible={false}>
          {refusal.lead}
        </Text>
        {refusal.tail != null && (
          <Text size={15} weight="medium" wholeLines={1.4} accessible={false} style={styles.tail}>
            {refusal.tail}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  refused: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  end: { alignSelf: 'flex-end', width: '100%', maxWidth: 520 },
  markTop: { paddingTop: 3 },
  words: { flex: 1, minWidth: 0, gap: tokens.spaceXxs },
  tail: { color: tokens.colorInkSecondary },
});
