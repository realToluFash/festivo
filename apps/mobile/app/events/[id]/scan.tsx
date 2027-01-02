import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';

import { SCAN_BACK } from '../../../src/components/ScannerTop.tsx';
import { ScannerView } from '../../../src/components/ScannerView.tsx';
import { UnofferedFocus } from '../../../src/components/UnofferedFocus.tsx';
import { CHECK_IN_FROM, checkInHrefOf } from '../../../src/kit/myNight.ts';
import { CAME_FROM } from '../../../src/kit/outsideEvent.ts';
import { useLayout } from '../../../src/layout/useLayout.ts';

/** /events/<id>/scan (sc-1301): Scan a code, opened from Check-in's card; the camera fills the screen, with no frame around it. */
export default function EventScan() {
  const { kind } = useLayout();
  const {
    id = '',
    [CHECK_IN_FROM]: from,
    [CAME_FROM]: cameFrom,
  } = useLocalSearchParams<{
    id?: string;
    [CHECK_IN_FROM]?: string;
    [CAME_FROM]?: string;
  }>();
  const checkIn = (ask?: { focus: string; tap: string }) => {
    const href = checkInHrefOf(id, from, ask);
    return { ...href, params: { ...href.params, [CAME_FROM]: cameFrom } };
  };

  return (
    <UnofferedFocus style={styles.fill} headId={SCAN_BACK}>
      <ScannerView
        key={id}
        eventId={id}
        kind={kind}
        cameFrom={cameFrom}
        onBack={() => {
          if (router.canGoBack()) router.back();
          else router.replace(checkIn());
        }}
        onSearch={() => router.dismissTo(checkIn({ focus: 'search', tap: String(Date.now()) }))}
      />
    </UnofferedFocus>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
