import { type ReactNode, type RefObject, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useShellLayout } from '../../components/settingsShell.ts';
import { useArrival } from '../layerHooks.ts';
import { useStacked } from '../overviewStages/StageMarks.tsx';
import { type BodyHandle, LayerBody, Over } from '../writeToGuests/WriteLayer.tsx';
import { SheetBar } from '../writeToGuests/WriteParts.tsx';
import { useWords } from './AutomaticSpeech.tsx';

const SIDE = 20;
const FOOT = 28;
/** The bar a phone's sheet leaves in sight over it, where the clock's own strip is deep enough to keep it clear. */
const LOWER = 27;
const DEEP = 40;

/** A sheet of this screen: Close, its title, and a body that says when more of it follows. */
export function AutomaticSheet({
  title,
  tall = false,
  startsAtEnd = false,
  body,
  onClose,
  children,
  testID,
}: {
  title: string;
  tall?: boolean;
  startsAtEnd?: boolean;
  body?: RefObject<BodyHandle | null>;
  onClose: () => void;
  children: ReactNode;
  testID: string;
}) {
  const { t } = useWords();
  const phone = useShellLayout() === 'phone';
  const stacked = useStacked();
  const { top, bottom } = useSafeAreaInsets();
  const heading = useArrival(false);
  const [more, setMore] = useState(false);

  return (
    <Over
      form="panel"
      drop={top > DEEP && !stacked ? LOWER : 0}
      tall={tall}
      onClose={onClose}
      head={
        <SheetBar
          title={title}
          titleRef={heading}
          back={t('eventLive.close')}
          onBack={onClose}
          stacked={stacked}
          gutter={SIDE}
          testID={testID}
        />
      }
      testID={testID}
    >
      <LayerBody
        {...(body == null ? {} : { handle: body })}
        foot={(phone ? Math.max(bottom - 6, 0) : 0) + FOOT}
        hugs={!tall}
        startsAtEnd={startsAtEnd}
        onMore={setMore}
        testID={`${testID}.body`}
      >
        <View style={styles.inside}>{children}</View>
      </LayerBody>
      {more && <View style={styles.fade} pointerEvents="none" />}
    </Over>
  );
}

const styles = StyleSheet.create({
  inside: { paddingTop: 4, paddingHorizontal: SIDE },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 64,
    backgroundImage: 'linear-gradient(180deg, rgba(244,244,247,0) 0px, #F4F4F7 30px)',
  },
});
