import type { LinkReplacementNotice } from '@soirely/domain';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { tokens } from '../theme/tokens.ts';
import { LineIcon } from './AccountCard.tsx';
import { DeliveryMark, type MarkKey } from './MessageMarks.tsx';
import { Row } from './SummaryRows.tsx';
import { Text } from './Text.tsx';

const marks: Partial<Record<LinkReplacementNotice, MarkKey>> = {
  pending: 'waiting',
  sent: 'sent',
  notSent: 'notsent',
};

export function LinkReplacedRow({ date, notice }: { date: string; notice: LinkReplacementNotice }) {
  const { t } = useTranslation();
  const title = t('guestList.linkReplacedOn', { date });
  const line = t(`guestList.linkReplacementNotice.${notice}`);
  const mark = marks[notice];

  return (
    <Row
      title={title}
      lead={<LineIcon name="refresh" />}
      below={
        <View style={styles.notice}>
          {mark != null && (
            <View style={styles.mark}>
              <DeliveryMark mark={mark} />
            </View>
          )}
          <Text size={14} weight="medium" style={styles.line}>
            {line}
          </Text>
        </View>
      }
      accessibilityLabel={`${title}, ${line}`}
      testID="guest.replaced"
    />
  );
}

const styles = StyleSheet.create({
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  mark: { paddingTop: 3 },
  line: { color: tokens.colorInkSecondary, flexShrink: 1, lineHeight: 20 },
});
