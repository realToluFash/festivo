import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import type { OrganisationEvent } from '@soirely/api-client';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppFrame } from '../../../src/components/AppFrame.tsx';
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
import { outsideOn } from '../../../src/kit/outsideEvent.ts';
import { goToArea, goUpToEvent } from '../../../src/kit/upToEvent.ts';
import { useServerNow } from '../../../src/kit/serverNow.ts';
import { useLayout } from '../../../src/layout/useLayout.ts';
import { NOT_OFFLINE, type ScreenOffline } from '../../../src/offline.ts';
import { useSignedIn } from '../../../src/signedIn.ts';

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
  const refreshing = offline.refreshing ? (
    <Refreshing testID="timeline.allDates.refreshing" />
  ) : null;

  return (
    <AppFrame
      current="events"
      title={t('timeline.allDates')}
      titleRef={title}
      untitled
      shownTitle={t('timeline.allDates')}
      offline={offline.stale}
      besideBack={phone ? refreshing : undefined}
      back={phone ? { label: t('runView.back'), onPress: back } : eventUp}
      backInBody={kind === 'tabletLandscape'}
      inEvent={{
        area: 'overview',
        onArea: (area) => (area === 'overview' ? back() : goToArea(navigation, router, id, area)),
        card,
        outside: outside == null ? undefined : { id: outside.id, role: outside.role },
      }}
    >
      <Screen edges={bodyEdges(kind)} contentStyle={pushedBody(kind)}>
        {!phone && (
          <PushedBack
            label={t('runView.back')}
            onPress={back}
            swipe={kind === 'tabletPortrait' ? eventUp.onPress : null}
            testID="timeline.allDates.back"
          />
        )}
        <PushedTitle
          kind={kind}
          title={t('timeline.allDates')}
          titleRef={title}
          beside={phone ? null : refreshing}
        />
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
