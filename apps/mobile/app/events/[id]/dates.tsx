import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import type { OrganisationEvent } from '@soirely/api-client';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';

import { AppFrame } from '../../../src/components/AppFrame.tsx';
import { BellInPane } from '../../../src/components/BellButton.tsx';
import { bodyEdges } from '../../../src/components/bodyEdges.ts';
import {
  PushedBack,
  PushedTitle,
  pushedBody,
  useEventUp,
} from '../../../src/components/PushedTop.tsx';
import { Refreshing } from '../../../src/components/Refreshing.tsx';
import { Screen } from '../../../src/components/Screen.tsx';
import { useSidebarCard } from '../../../src/components/sidebarCard.ts';
import { type TextHandle } from '../../../src/components/Text.tsx';
import { AllDates } from '../../../src/components/Timeline.tsx';
import { outsideOn, readsOverview } from '../../../src/kit/outsideEvent.ts';
import { goToArea, goUpToEvent } from '../../../src/kit/upToEvent.ts';
import { useServerNow } from '../../../src/kit/serverNow.ts';
import { useLayout } from '../../../src/layout/useLayout.ts';
import { NOT_OFFLINE, type ScreenOffline } from '../../../src/offline.ts';
import { useSignedIn } from '../../../src/signedIn.ts';
import { tokens } from '../../../src/theme/tokens.ts';

/** Every milestone on the event, opened from Coming up's All dates (sc-3624); inside the event, so Overview is current; with its band and Refreshing… (sc-27086). */
export default function EventDates() {
  const { t } = useTranslation();
  const { kind } = useLayout();
  const { id = '' } = useLocalSearchParams<{ id?: string }>();
  const navigation = useNavigation();
  const now = useServerNow();
  const phone = kind === 'phone';
  const back = () => goUpToEvent(navigation, router, id);
  const title = useRef<TextHandle>(null);
  const [offline, setOffline] = useState<ScreenOffline>(NOT_OFFLINE);
  const [event, setEvent] = useState<OrganisationEvent | null>(null);
  const card = useSidebarCard(event?.id === id ? event : null);
  const eventUp = useEventUp(id);
  // Held from outside, the navigation around All dates is the level's own (sc-169463).
  const outside = outsideOn(useSignedIn(), id);
  // Below Can edit, as the demo's held All dates: no ‹ event row upright and no bell anywhere, as on the bare Overview (sc-169463).
  const bare = outside != null && readsOverview(outside.role);
  const upright = kind === 'tabletPortrait';
  const refreshing = offline.refreshing ? (
    <Refreshing testID="timeline.allDates.refreshing" />
  ) : null;

  const pushedTitle = (
    <PushedTitle
      kind={kind}
      title={t('timeline.allDates')}
      titleRef={title}
      beside={phone && !bare ? null : refreshing}
    />
  );

  return (
    <AppFrame
      current="events"
      title={t('timeline.allDates')}
      titleRef={title}
      untitled
      shownTitle={t('timeline.allDates')}
      offline={offline.stale}
      besideBack={phone && !bare ? refreshing : undefined}
      back={
        phone ? { label: t('runView.back'), onPress: back } : bare && upright ? undefined : eventUp
      }
      backInBody={kind === 'tabletLandscape'}
      inEvent={{
        area: 'overview',
        onArea: (area) => (area === 'overview' ? back() : goToArea(navigation, router, id, area)),
        card,
        outside: outside == null ? undefined : { id: outside.id, role: outside.role },
        bare,
      }}
    >
      <Screen
        edges={bodyEdges(kind)}
        topUnderBand={bare && upright ? 18 : undefined}
        contentStyle={{ ...pushedBody(kind), ...(bare && upright ? styles.bareUpright : null) }}
      >
        {!phone && (
          <PushedBack
            label={t('runView.back')}
            onPress={back}
            swipe={upright ? (bare ? back : eventUp.onPress) : null}
            testID="timeline.allDates.back"
          />
        )}
        {bare ? (
          <BellInPane.Provider value={false}>{pushedTitle}</BellInPane.Provider>
        ) : (
          pushedTitle
        )}
        <AllDates
          kind={kind}
          eventId={id}
          now={now}
          heading={title}
          onOffline={setOffline}
          onEvent={setEvent}
        />
      </Screen>
    </AppFrame>
  );
}

const styles = StyleSheet.create({
  bareUpright: { paddingTop: tokens.spaceXl },
});
