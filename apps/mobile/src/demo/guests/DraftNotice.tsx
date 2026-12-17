import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { PrimaryButton } from '../../components/Buttons.tsx';
import { GlyphMark } from '../../components/StatusMark.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';

import { draftNoticeLayout } from './DraftNoticeLayout.ts';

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
  const box = useMemo(() => draftNoticeLayout(fontScale), [fontScale]);

  return (
    <View style={[styles.notice, box.row]} testID="events.draftRow">
      <View style={box.says}>
        <View style={box.mark}>
          <GlyphMark mark={tokens.marks.notStarted} />
        </View>
        <Text size={tokens.typeBody.size} style={box.line} testID="events.draftLine">
          {t('eventLive.guestsBlocked')}
        </Text>
      </View>
      <PrimaryButton
        label={t('eventLive.makeLive')}
        onPress={onMakeLive}
        grow={box.stacked}
        testID="events.makeLive"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    paddingVertical: tokens.spaceMd,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    backgroundColor: tokens.colorInset,
  },
});
