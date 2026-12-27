import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppFrame, FrameTop } from '../../src/components/AppFrame.tsx';
import { bodyEdges } from '../../src/components/bodyEdges.ts';
import { SETTINGS_PAGE, titleFoot } from '../../src/components/listFrame.ts';
import { AccountPage } from '../../src/components/AccountPage.tsx';
import { Screen } from '../../src/components/Screen.tsx';
import { SettingsPaneTitle } from '../../src/components/SettingsPaneTitle.tsx';
import { SettingsSplit, useBackToSettings } from '../../src/components/SettingsList.tsx';
import type { TextHandle } from '../../src/components/Text.tsx';
import { moveScreenReaderFocus } from '../../src/components/screenReaderFocus.ts';
import { useOffline } from '../../src/offline.ts';
import { settingsListBeside, useLayout } from '../../src/layout/useLayout.ts';
import { reloadSignedIn, rereadAccount, useSignedIn } from '../../src/signedIn.ts';

/** Settings > Your account in the app, summary first: you, About you, then the addresses and numbers (sc-30411). */
export default function Account() {
  const { t } = useTranslation();
  const backToSettings = useBackToSettings();
  const { kind } = useLayout();
  const { account } = useSignedIn();
  const alone = !settingsListBeside(kind);
  const title = useRef<TextHandle>(null);
  const [loaded, setLoaded] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const { watch, stale, refreshing } = useOffline({
    loaded,
    reload: () => setRefresh((n) => n + 1),
    focusTitle: () => moveScreenReaderFocus(title.current),
  });

  // The cards draw the signed-in account; this read is what the offline band dates.
  useEffect(() => {
    let live = true;

    watch(rereadAccount()).then(
      () => live && setLoaded(true),
      () => {},
    );

    return () => {
      live = false;
    };
  }, [refresh, watch]);

  const titleRefresh =
    account != null ? { visible: refreshing, testID: 'account.refreshing' } : undefined;

  return (
    <AppFrame
      current="settings"
      top="scrolls"
      listUnderTabs
      aboutTheAccount
      offline={stale}
      titleRefresh={alone ? titleRefresh : undefined}
      titleRef={alone ? title : undefined}
      title={alone ? t('account.title') : t('settings.title')}
      back={alone ? backToSettings(t('settings.title')) : undefined}
    >
      <SettingsSplit open="account">
        <Screen edges={bodyEdges(kind)} contentStyle={SETTINGS_PAGE[kind]}>
          {alone && <FrameTop style={titleFoot(SETTINGS_PAGE[kind])} />}
          {!alone && (
            <SettingsPaneTitle ref={title} refresh={titleRefresh}>
              {t('account.title')}
            </SettingsPaneTitle>
          )}
          {account != null && (
            <View style={styles.blocks}>
              <AccountPage account={account} onChanged={reloadSignedIn} />
            </View>
          )}
        </Screen>
      </SettingsSplit>
    </AppFrame>
  );
}

const styles = StyleSheet.create({
  blocks: { gap: 18 },
});
