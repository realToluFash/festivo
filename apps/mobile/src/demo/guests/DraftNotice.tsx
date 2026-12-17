import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { PrimaryButton } from '../../components/Buttons.tsx';
import { GlyphMark } from '../../components/StatusMark.tsx';
import { Text } from '../../components/Text.tsx';
import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';

/** sc-185025: the circle and its sentence share one row of their own, so the sentence never competes with Make live for the circle's line. */
export function DraftNotice({
  locale,
  onMakeLive,
}: {
  locale: 'en' | 'fr';
  onMakeLive: () => void;
}) {
  const { i18n } = useTranslation();
  const t = useMemo(() => i18n.getFixedT(locale), [i18n, locale]);
  const { fontScale } = useWindowDimensions();
  const stacked = atAccessibilitySizes(fontScale);

  return (
    <View style={[styles.row, stacked && styles.stacked]} testID="events.draftRow">
      <View style={[styles.says, !stacked && styles.saysBeside]}>
        <View style={stacked && styles.markTop}>
          <GlyphMark mark={tokens.marks.notStarted} />
        </View>
        <Text size={tokens.typeBody.size} style={styles.line} testID="events.draftLine">
          {t('eventLive.guestsBlocked')}
        </Text>
      </View>
      <PrimaryButton
        label={t('eventLive.makeLive')}
        onPress={onMakeLive}
        grow={stacked}
        testID="events.makeLive"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceMd,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    backgroundColor: tokens.colorInset,
  },
  stacked: { flexDirection: 'column', alignItems: 'stretch' },
  says: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  saysBeside: { flexGrow: 1, flexShrink: 1, flexBasis: 180 },
  markTop: { alignSelf: 'flex-start', marginTop: tokens.spaceXxs },
  line: { flex: 1, minWidth: 0 },
});
