import { type LayoutChangeEvent, type StyleProp, type TextStyle, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import type { SampleEvent } from '../events/EventsSample.ts';
import { Words } from './StageMarks.tsx';
import { eventNamed } from './eventNamed.ts';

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
        size={13}
        line={1.35}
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
