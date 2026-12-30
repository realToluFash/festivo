import type { StyleProp, TextStyle } from 'react-native';

import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { Words } from '../overviewStages/StageMarks.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import { eventLine } from './writeLines.ts';

/** The event over a sheet or a question that covers its page. On its side an iPad names it in the menu beside. */
export function EventLine({ style }: { style?: StyleProp<TextStyle> }) {
  const speech = useSpeech();
  const layout = useShellLayout();
  if (layout === 'landscape') return null;

  return (
    <Words size={13} line={1.35} ink={tokens.colorInkSecondary} figures accessible style={style}>
      {eventLine(speech)}
    </Words>
  );
}
