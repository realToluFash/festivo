import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

import type { DeleteAsking } from '../kit/enquiries.ts';
import { sendingName } from '../kit/readOut.ts';
import { tokens } from '../theme/tokens.ts';
import { SheetLayer } from './FormLayers.tsx';
import { Glyph } from './Glyph.tsx';
import { useShellLayout } from './settingsShell.ts';
import { useSendingWords } from './ReadOut.tsx';
import { Pair, Pill } from './SettingsParts.tsx';
import { TextAction, TurningMark } from './Summary.tsx';
import { Text } from './Text.tsx';

/** A dashed ring and the word, white on the control border, as the Cancelled chip is: never colour alone. */
export function ErasedChip({ testID }: { testID?: string }) {
  const { t } = useTranslation();

  return (
    <View style={styles.chip} testID={testID}>
      <View style={styles.ring} />
      <Text size={13} weight="semibold" accessible={false}>
        {t('enquiries.erased.chip')}
      </Text>
    </View>
  );
}

export function WarningLine({ words, testID }: { words: string; testID?: string }) {
  return (
    <View style={styles.warnLine} testID={testID}>
      <Glyph name="clock" size={15} ink={tokens.colorAttentionText} weight={2.4} />
      <Text size={14} weight="semibold" accessible={false} style={styles.warnInk}>
        {words}
      </Text>
    </View>
  );
}

/** At the top of the page, on the attention tint: a note, not a status, so Open stays the status. */
export function WarningNote({ words }: { words: string }) {
  return (
    <View style={styles.warnNote} accessible accessibilityLabel={words} testID="enquiry.warning">
      <Glyph name="clock" size={18} ink={tokens.colorAttentionText} weight={2.4} />
      <Text size={15} weight="semibold" accessible={false} style={[styles.warnInk, styles.grow]}>
        {words}
      </Text>
    </View>
  );
}

export function ErasedStatus({ date }: { date: string }) {
  const { t } = useTranslation();

  return (
    <View style={styles.erasedCard} testID="enquiry.erased">
      <View style={styles.head}>
        <ErasedChip />
      </View>
      <Text size={15} weight="medium" style={styles.lines}>
        {t('enquiries.erased.line', { date })}
      </Text>
    </View>
  );
}

export function DeleteFoot({ erased, onPress }: { erased: boolean; onPress: () => void }) {
  const { t } = useTranslation();

  return (
    <View style={styles.start}>
      <TextAction
        label={t('enquiries.delete.open')}
        removes
        consequence={t(
          erased ? 'enquiries.delete.consequenceErased' : 'enquiries.delete.consequence',
        )}
        onPress={onPress}
        testID="enquiry.delete"
      />
    </View>
  );
}

/** Where Delete would be on a Won enquiry, for an Owner or Admin: why not, and `after` it the way to its event. */
export function WonNote({ after }: { after?: ReactNode }) {
  const { t } = useTranslation();

  return (
    <View style={styles.wonNote} testID="enquiry.won.note">
      <View style={styles.wonHead}>
        <Glyph name="info" size={18} ink={tokens.colorInkSecondary} weight={2.2} />
        <Text size={15} weight="medium" style={[styles.grow, styles.lines]}>
          {t('enquiries.delete.eventFirst')}
        </Text>
      </View>
      {after}
    </View>
  );
}

/** Delete this enquiry?: a sheet on the phone, centred on the iPad, never docked; Keep it is the way back. Won since it opened, it says so and offers Close alone. */
export function DeleteSheet({
  asking,
  body,
  won,
  onKeep,
  onDelete,
  onCloseRace,
}: {
  asking: DeleteAsking;
  body: string;
  won: ReactNode;
  onKeep: () => void;
  onDelete: (sendingSaid: () => Promise<void>) => void;
  onCloseRace: () => void;
}) {
  const { t } = useTranslation();
  const phone = useShellLayout() === 'phone';
  const busy = asking === 'deleting';
  const race = asking === 'race';
  const sendingSaid = useSendingWords(busy ? t('eventDelete.deleting') : undefined);
  const refused =
    asking === 'failed'
      ? t('enquiries.delete.notDeleted')
      : asking === 'offline'
        ? t('enquiries.delete.offline')
        : null;
  const keepLabel = race ? t('toast.close') : t('enquiries.delete.keep');
  const keep = (
    <Pill
      label={keepLabel}
      kind="quiet"
      full={phone}
      height={tokens.sizeHitPhonePrimary}
      busy={busy}
      onPress={race ? onCloseRace : onKeep}
      testID={race ? 'enquiry.delete.close' : 'enquiry.delete.keep'}
    />
  );

  return (
    <SheetLayer onClose={busy ? () => undefined : race ? onCloseRace : onKeep} label={keepLabel}>
      <View style={styles.panel} accessibilityState={{ busy }} testID="enquiry.delete.ask">
        <View style={styles.panelHead}>
          <Text size={20} weight="bold" accessibilityRole="header">
            {t('enquiries.delete.title')}
          </Text>
          {race ? (
            won
          ) : (
            <Text size={15} weight="medium" style={[styles.secondary, styles.lines]}>
              {body}
            </Text>
          )}
        </View>
        {refused != null && (
          <View style={styles.refused} accessibilityRole="alert" testID="enquiry.delete.refused">
            <Glyph name="alert" size={18} ink={tokens.colorBrokenText} weight={2.2} />
            <Text size={15} weight="medium" style={[styles.grow, styles.lines]}>
              {refused}
            </Text>
          </View>
        )}
        {race ? (
          <View style={phone ? undefined : styles.end}>{keep}</View>
        ) : (
          <Pair
            layout={phone ? 'phone' : 'portrait'}
            dismiss={keep}
            confirm={
              busy ? (
                <View
                  style={[styles.busy, phone && styles.busyFull]}
                  accessible
                  accessibilityRole="button"
                  accessibilityState={{ busy: true, disabled: true }}
                  accessibilityLabel={sendingName(
                    Platform.OS,
                    t('eventDelete.delete'),
                    t('eventDelete.deleting'),
                  )}
                  testID="enquiry.delete.busy"
                >
                  <TurningMark side={14} />
                  <Text size={16} weight="semibold" accessible={false} style={styles.secondary}>
                    {t('eventDelete.deleting')}
                  </Text>
                </View>
              ) : (
                <Pill
                  label={refused == null ? t('eventDelete.delete') : t('failedBlock.tryAgain')}
                  kind="dangerQuiet"
                  full={phone}
                  height={tokens.sizeHitPhonePrimary}
                  onPress={() => onDelete(sendingSaid)}
                  testID="enquiry.delete.confirm"
                />
              )
            }
          />
        )}
      </View>
    </SheetLayer>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  lines: { lineHeight: 15 * 1.45 },
  start: { flexDirection: 'row', alignItems: 'flex-start' },
  end: { flexDirection: 'row', justifyContent: 'flex-end' },
  head: { flexDirection: 'row' },
  chip: {
    alignSelf: 'flex-start',
    minHeight: 26,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: tokens.spaceSm,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  ring: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: tokens.colorInk,
  },
  warnLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  warnInk: { flexShrink: 1, color: tokens.colorAttentionText },
  warnNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
    backgroundColor: tokens.colorAttentionTint,
  },
  erasedCard: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    backgroundColor: tokens.colorInset,
  },
  wonNote: {
    gap: tokens.spaceXs,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorNeutralFill,
  },
  wonHead: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  panel: {
    gap: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXxl,
    paddingTop: tokens.spaceXl,
    paddingBottom: tokens.space4xl,
  },
  panelHead: { gap: tokens.spaceSm },
  refused: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorBrokenTint,
  },
  busy: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXxl,
  },
  busyFull: { alignSelf: 'stretch' },
});
