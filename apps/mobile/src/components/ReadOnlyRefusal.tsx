import { type ReadOnlyRefusal, readOnlyWayPastOf } from '@soirely/domain';
import { type RefObject } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { layerSheetFoot } from '../kit/sheet.ts';
import { tokens } from '../theme/tokens.ts';
import { SheetLayer } from './FormLayers.tsx';
import { useShellLayout } from './settingsShell.ts';
import { Glyph } from './Glyph.tsx';
import { Pill } from './SettingsParts.tsx';
import { Sheet } from './Sheet.tsx';
import { Text } from './Text.tsx';
import { type ScreenReaderTarget } from './screenReaderFocus.ts';

interface RefusalProps {
  refusal: ReadOnlyRefusal;
  /** Holds billing.manage: told the payment cannot be made in the app, with no link or button. */
  billing: boolean;
  onBack: () => void;
  testID?: string | undefined;
}

/** sc-3937 in the app: new work refused while the organisation is read-only, a bottom sheet on a phone and a centred card on a tablet. */
export function ReadOnlyRefusalSheet({
  refusal,
  opener,
  ...props
}: Omit<RefusalProps, 'refusal'> & {
  refusal: ReadOnlyRefusal | null;
  opener: RefObject<ScreenReaderTarget | null>;
}) {
  return (
    <Sheet
      open={refusal != null}
      onClose={props.onBack}
      opener={opener}
      wide
      {...(props.testID == null ? {} : { testID: props.testID })}
    >
      {refusal != null && <ReadOnlyRefusalBody refusal={refusal} {...props} />}
    </Sheet>
  );
}

/** The same refusal over a focused screen, in that screen's window: its `over` layer. */
export function ReadOnlyRefusalLayer(props: RefusalProps) {
  return (
    <SheetLayer label={props.refusal.back} alert onClose={props.onBack}>
      <ReadOnlyRefusalBody {...props} inLayer />
    </SheetLayer>
  );
}

function ReadOnlyRefusalBody({
  refusal,
  billing,
  onBack,
  testID = 'readOnly',
  inLayer = false,
}: RefusalProps & { inLayer?: boolean }) {
  const { t } = useTranslation();
  const phone = useShellLayout() === 'phone';
  const insets = useSafeAreaInsets();
  const foot = inLayer
    ? layerSheetFoot({ os: Platform.OS, phone, bottomInset: insets.bottom })
    : null;

  return (
    <View style={[styles.sheet, foot != null && { paddingBottom: foot }]} accessibilityRole="alert">
      <View style={styles.titleRow}>
        <View style={styles.hard}>
          <Glyph name="x" size={14} ink={tokens.colorInk} weight={2.6} />
        </View>
        <Text size={20} weight="bold" accessibilityRole="header" style={styles.grow}>
          {refusal.title}
        </Text>
      </View>
      <View style={styles.safe}>
        <Glyph name="shield" size={16} ink={tokens.colorAccentText} weight={2.2} />
        <Text size={14.5} weight="semibold" style={[styles.grow, styles.safeInk]}>
          {refusal.safe}
        </Text>
      </View>
      <Text size={15} weight="medium" testID={`${testID}.wayPast`}>
        {readOnlyWayPastOf(billing, 'app') === 'inApp' ? t('readOnly.inApp') : t('readOnly.ask')}
      </Text>
      <Pill
        label={refusal.back}
        kind="secondary"
        height={tokens.sizeHitPhonePrimary}
        onPress={onBack}
        testID={`${testID}.back`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: 14, paddingHorizontal: tokens.spaceXxl, paddingTop: 22, paddingBottom: 34 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  hard: {
    width: 24,
    height: 24,
    marginTop: 2,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  grow: { flex: 1, minWidth: 0 },
  safe: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: tokens.colorAccentTint,
  },
  safeInk: { color: tokens.colorAccentText },
});
