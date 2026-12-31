import { StyleSheet } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Row, type RowProps } from '../SummaryRows.tsx';
import { Text } from '../Text.tsx';

export function ConversationListRow({
  stacked,
  line,
  time,
  ...row
}: Omit<RowProps, 'below' | 'line' | 'titleLines' | 'value'> & {
  stacked: boolean;
  line: string;
  time: string;
}) {
  if (!stacked) return <Row {...row} titleLines={1} line={line} value={time} />;

  return (
    <Row
      {...row}
      accessibilityLabel={[row.title, row.tag?.word, line, time].filter(Boolean).join('. ')}
      below={
        <>
          <Text
            size={14}
            weight="medium"
            numberOfLines={2}
            accessible={false}
            style={styles.secondary}
          >
            {line}
          </Text>
          <Text
            size={15}
            weight="medium"
            accessible={false}
            style={[styles.secondary, styles.figures]}
          >
            {time}
          </Text>
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
});
