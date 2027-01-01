import { type LayoutChangeEvent, type StyleProp, type TextStyle, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import type { SampleEvent } from '../events/EventsSample.ts';
import { Words } from './StageMarks.tsx';
import { eventNamed } from './eventNamed.ts';

const SIZE = 13;
const LINE = 1.35;
/** How tall one line of it is, at text ×1. */
export const EVENT_LINE = SIZE * LINE;

/** Which event a page is about, in words that take no press: a button they come over answers at its whole height. An iPad on its side names it in the sidebar, so it goes without. */
export function EventNamed({
  event,
  language,
  style,
  onLayout,
  testID,
}: {
  event: SampleEvent;
  language: Parameters<typeof eventNamed>[1];
  style?: StyleProp<TextStyle>;
  onLayout?: ((event: LayoutChangeEvent) => void) | undefined;
  testID: string;
}) {
  return (
    <View pointerEvents="none">
      <Words
        size={SIZE}
        line={LINE}
        ink={tokens.colorInkSecondary}
        figures
        accessible
        style={style}
        onLayout={onLayout}
        testID={testID}
      >
        {eventNamed(event, language)}
      </Words>
    </View>
  );
}
