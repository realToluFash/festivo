import type { ReactNode, Ref } from 'react';
import type { ViewInstance } from 'react-native';

import { Row, type RowTag } from '../SummaryRows.tsx';

interface MessageListRowProps {
  id: string;
  title: string;
  line: string;
  /** What TalkBack hears in place of the line, when the two differ. */
  heardLine?: string | undefined;
  when: string | undefined;
  tag: RowTag | undefined;
  selected: boolean;
  onPress: () => void;
  lead: ReactNode;
  titleLines?: number;
  nativeID?: string | undefined;
  ref?: Ref<ViewInstance> | undefined;
}

export function MessageListRow({
  lead,
  id,
  title,
  line,
  heardLine,
  when,
  tag,
  selected,
  onPress,
  titleLines = 1,
  nativeID,
  ref,
}: MessageListRowProps) {
  return (
    <Row
      ref={ref}
      title={title}
      titleLines={titleLines}
      line={line}
      lineHiddenFromAccessibility={heardLine != null}
      lead={lead}
      value={when}
      tag={tag == null ? undefined : { ...tag, wraps: true }}
      selected={selected}
      gutter={10}
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={[title, heardLine ?? line, when, tag?.word].filter(Boolean).join(', ')}
      accessibilityState={{ selected }}
      testID={`messages.row.${id}`}
      nativeID={nativeID}
    />
  );
}
