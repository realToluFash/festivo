import type { TaggedEvent } from '@soirely/api-client';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { api } from '../api.ts';
import { tokens } from '../theme/tokens.ts';
import { LineIcon } from './AccountCard.tsx';
import { AlertLine } from './AlertLine.tsx';
import { SwitchTrack } from './ConfettiSwitch.tsx';
import { Row, Section } from './SummaryRows.tsx';
import { Text } from './Text.tsx';

export function GuestsPage({
  eventId,
  enabled,
  manage,
  onSaved,
}: {
  eventId: string;
  enabled: boolean;
  manage: boolean;
  onSaved: (saved: TaggedEvent) => void;
}) {
  const { t } = useTranslation();
  const [pending, setPending] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const on = pending ?? enabled;
  const busy = pending != null;
  const fixed = busy || !manage;
  const label = t('guestPageWriting.switch');
  const description = t('guestPageWriting.switchLine');

  async function change() {
    if (fixed) return;
    setPending(!enabled);
    setFailed(false);
    try {
      const result = await api.setGuestPageWriting(eventId, !enabled);
      onSaved(result);
    } catch {
      setFailed(true);
    } finally {
      setPending(null);
    }
  }

  return (
    <Section title={t('guestPageWriting.heading')}>
      <View style={styles.dashed} testID="event.guestsPage">
        <Row
          title={t('guestPageWriting.preview')}
          line={t('guestPageWriting.previewLine')}
          lead={<LineIcon name="eye" />}
          pad={tokens.spaceXxs}
        />
      </View>
      <Pressable
        onPress={() => void change()}
        disabled={fixed}
        style={({ pressed }) => [styles.writeRow, pressed && styles.pressed]}
        accessibilityRole="switch"
        accessibilityLabel={`${label}. ${description}`}
        accessibilityState={{ checked: on, busy, disabled: fixed }}
        testID="event.guestsCanWrite"
      >
        <Row
          title={label}
          line={description}
          lead={<LineIcon name="chat" />}
          off={busy}
          trail={
            <View style={styles.switchAt}>
              <SwitchTrack on={on} />
              <Text
                size={13.5}
                weight="semibold"
                accessible={false}
                style={[styles.switchWord, on ? styles.wordOn : styles.wordOff]}
              >
                {t(on ? 'eventMute.on' : 'eventMute.off')}
              </Text>
            </View>
          }
        />
      </Pressable>
      {!manage && (
        <Text size={14} weight="medium" style={styles.writeNote}>
          {t('guestPageWriting.readOnly')}
        </Text>
      )}
      {failed && (
        <View style={styles.writeAlert}>
          <AlertLine text={t('guestPageWriting.notSaved')} />
        </View>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  dashed: {
    gap: tokens.spaceXs,
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: 14,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: tokens.colorControlBorder,
    borderRadius: 18,
  },
  writeRow: { marginTop: tokens.spaceSm },
  pressed: { opacity: tokens.opacityPressed },
  switchAt: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  switchWord: { minWidth: 26 },
  wordOn: { color: tokens.colorAccentText },
  wordOff: { color: tokens.colorInkSecondary },
  writeNote: { paddingLeft: 40, color: tokens.colorInkSecondary, lineHeight: 14 * 1.45 },
  writeAlert: { paddingLeft: 40, paddingTop: tokens.spaceXxs },
});
