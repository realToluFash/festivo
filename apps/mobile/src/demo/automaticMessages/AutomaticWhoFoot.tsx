import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useShellLayout } from '../../components/settingsShell.ts';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Words } from '../overviewStages/StageMarks.tsx';
import { tabFoot } from '../tabFoot.ts';
import { type FrameFoot, useFoot } from '../writeToGuests/WriteFrame.tsx';
import { WideButton } from '../writeToGuests/WriteParts.tsx';
import type { Act } from './automaticFlow.ts';
import { type Hold, INK2 } from './AutomaticParts.tsx';
import { useWords } from './AutomaticSpeech.tsx';
import type { WhoPage } from './automaticWho.ts';
import type { Who } from './automaticWhoFlow.ts';
import { useWhoInset } from './AutomaticWhoHead.tsx';
import { story } from './automaticWords.ts';

const OVER_EDGE = 24;
const BUTTON = 52;
const FADED = 44;
const CLEAR = 24;
const FADE = 'linear-gradient(180deg, rgba(244,244,247,0) 0px, #F4F4F7 32px)';

/** What stands over the end of the list: the way to a resend, or who may send. `room` is what the list leaves under itself. */
export function useWhoFoot(
  who: Who | null,
  page: WhoPage | null,
  act: (one: Act) => void,
  hold: Hold,
): { room: number; foot: FrameFoot | null } {
  const { t } = useWords();
  const phone = useShellLayout() === 'phone';
  const plain = useFoot();
  const { paddingHorizontal: side } = useWhoInset(0);
  const { bottom } = useSafeAreaInsets();
  const [high, setHigh] = useState(BUTTON);
  const alone = phone && who?.receipt === 'written';
  const overTabs = tabFoot(bottom) + PHONE_TAB_BAR + tokens.spaceXl;
  const under = alone ? Math.max(bottom, CLEAR) : phone ? overTabs : OVER_EDGE;
  const tall = under + high + FADED;
  if (who == null || page?.foot == null || who.offers != null || who.resend != null)
    return { room: alone ? bottom + CLEAR : plain, foot: null };
  const standing = (children: ReactNode) => (
    <View
      style={[styles.standing, { bottom: under, left: side, right: side }]}
      onLayout={({ nativeEvent }) => setHigh(nativeEvent.layout.height)}
      pointerEvents="box-none"
    >
      {children}
    </View>
  );

  return {
    room: tall + CLEAR,
    foot: {
      tall,
      image: FADE,
      children: standing(
        page.foot === 'resend' ? (
          <WideButton
            ref={hold('who.resend')}
            label={story(t, 'resendOptions')}
            kind="main"
            glyph="again"
            tall
            onPress={() => act({ do: 'who', act: { do: 'resend' } })}
            testID="demo.automatic.who.resend"
          />
        ) : (
          <View style={styles.line} testID="demo.automatic.who.readOnly">
            <Words size={14} line={1.4} ink={INK2} accessible style={styles.centred}>
              {t('eventMessages.onlySend')}
            </Words>
          </View>
        ),
      ),
    },
  };
}

const styles = StyleSheet.create({
  standing: { position: 'absolute', maxWidth: 560 },
  line: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  centred: { textAlign: 'center' },
});
