import { useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  EdgeSwipeBack,
  type EdgeSwipeHandlers,
  EdgeSwipeStrip,
} from '../../components/useEdgeSwipeBack.ts';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { EDGE_SWIPE_WIDTH } from '../../kit/systemBack.ts';

/** While the page is in front, iOS's own swipe closes neither the page nor, with that one off, the whole demo. */
export function useSwipeOff(off = true): void {
  const navigation = useNavigation();

  useFocusEffect(
    useCallback(() => {
      if (!off) return undefined;
      const demo = navigation.getParent();
      navigation.setOptions({ gestureEnabled: false });
      demo?.setOptions({ gestureEnabled: false });

      return () => demo?.setOptions({ gestureEnabled: true });
    }, [navigation, off]),
  );
}

/** The platform's own ways back, doing what ‹ does: a tab's page lies over the event's other pages, and the stack's swipe would only go back to one of those (sc-190507). */
export function RootBack({ onBack }: { onBack: () => void }) {
  const [swipe, setSwipe] = useState<EdgeSwipeHandlers | undefined>(undefined);
  useSwipeOff();
  useSystemBack(true, onBack);

  return (
    <EdgeSwipeStrip.Provider value={setSwipe}>
      <EdgeSwipeBack active onBack={onBack} />
      {swipe != null && <View {...swipe} style={styles.strip} testID="demo.rootBack.edge" />}
    </EdgeSwipeStrip.Provider>
  );
}

const styles = StyleSheet.create({
  strip: { position: 'absolute', left: 0, top: 0, bottom: 0, width: EDGE_SWIPE_WIDTH },
});
