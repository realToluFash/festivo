import { type ReactNode, type RefObject, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useShellLayout } from '../../components/settingsShell.ts';
import { useArrival } from '../layerHooks.ts';
import { Hairline, useStacked } from '../overviewStages/StageMarks.tsx';
import { type BodyHandle, LayerBody, Over } from '../writeToGuests/WriteLayer.tsx';
import { SheetBar } from '../writeToGuests/WriteParts.tsx';
import { MoreFade } from './AutomaticParts.tsx';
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
  list = false,
  body,
  onClose,
  children,
  testID,
}: {
  title: string;
  tall?: boolean;
  startsAtEnd?: boolean;
  /** Rows from edge to edge on white, under a ruled title with no handle over it. */
  list?: boolean;
  body?: RefObject<BodyHandle | null>;
  onClose: () => void;
  children: ReactNode;
  testID: string;
}) {
  const { t } = useWords();
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const stacked = useStacked();
  const { top, bottom } = useSafeAreaInsets();
  const heading = useArrival(false);
  const [more, setMore] = useState(false);

  return (
    <Over
      form="panel"
      drop={top > DEEP && !stacked ? LOWER : 0}
      tall={tall}
      white={list}
      grabbed={!list}
      onClose={onClose}
      head={
        <>
          <SheetBar
            title={title}
            titleRef={heading}
            back={t('eventLive.close')}
            onBack={onClose}
            stacked={stacked}
            gutter={SIDE}
            testID={testID}
          />
          {list && <Hairline />}
        </>
      }
      testID={testID}
    >
      <LayerBody
        {...(body == null ? {} : { handle: body })}
        foot={(phone ? Math.max(bottom - 6, 0) : 0) + FOOT}
        hugs={!tall || layout === 'portrait'}
        startsAtEnd={startsAtEnd}
        onMore={setMore}
        testID={`${testID}.body`}
      >
        <View style={!list && styles.inside}>{children}</View>
      </LayerBody>
      <MoreFade on={list ? 'card' : 'page'} shown={more} />
    </Over>
  );
}

const styles = StyleSheet.create({
  inside: { paddingTop: 4, paddingHorizontal: SIDE },
});
