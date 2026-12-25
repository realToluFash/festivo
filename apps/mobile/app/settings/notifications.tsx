import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppFrame, FrameTop } from '../../src/components/AppFrame.tsx';
import { bodyEdges } from '../../src/components/bodyEdges.ts';
import { SETTINGS_PAGE, titleFoot } from '../../src/components/listFrame.ts';
import { NotificationsPage } from '../../src/components/NotificationsPage.tsx';
import { Screen } from '../../src/components/Screen.tsx';
import { SettingsPaneTitle } from '../../src/components/SettingsPaneTitle.tsx';
import { SettingsSplit, useBackToSettings } from '../../src/components/SettingsList.tsx';
import type { TextHandle } from '../../src/components/Text.tsx';
import { moveScreenReaderFocus } from '../../src/components/screenReaderFocus.ts';
import { useOffline } from '../../src/offline.ts';
import { settingsListBeside, useLayout } from '../../src/layout/useLayout.ts';

/** Settings > Notification settings in the app, summary first: the card, then the six kinds (sc-30411). */
export default function Notifications() {
  const { t } = useTranslation();
  const backToSettings = useBackToSettings();
  const { kind } = useLayout();
  const alone = !settingsListBeside(kind);
  const title = useRef<TextHandle>(null);
  const [loaded, setLoaded] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const { watch, stale, refreshing } = useOffline({
    loaded,
    reload: () => setRefresh((n) => n + 1),
    focusTitle: () => moveScreenReaderFocus(title.current),
  });

  const titleRefresh = loaded
    ? { visible: refreshing, testID: 'notificationSettings.refreshing' }
    : undefined;

  return (
    <AppFrame
      current="settings"
      top="scrolls"
      listUnderTabs
      aboutTheAccount
      offline={stale}
      titleRefresh={alone ? titleRefresh : undefined}
      titleRef={alone ? title : undefined}
      title={alone ? t('notificationSettings.title') : t('settings.title')}
      back={alone ? backToSettings(t('settings.title')) : undefined}
    >
      <SettingsSplit open="notifications">
        <Screen edges={bodyEdges(kind)} contentStyle={SETTINGS_PAGE[kind]}>
          {alone && <FrameTop style={titleFoot(SETTINGS_PAGE[kind])} />}
          {!alone && (
            <SettingsPaneTitle ref={title} refresh={titleRefresh}>
              {t('notificationSettings.title')}
            </SettingsPaneTitle>
          )}
          <View style={styles.blocks}>
            <NotificationsPage watch={watch} refresh={refresh} onLoaded={setLoaded} />
          </View>
        </Screen>
      </SettingsSplit>
    </AppFrame>
  );
}

const styles = StyleSheet.create({
  blocks: { gap: 18 },
});
