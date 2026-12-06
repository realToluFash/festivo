import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import type { OrganisationEvent } from '@soirely/api-client';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppFrame } from '../../../src/components/AppFrame.tsx';
import { NightView } from '../../../src/components/NightView.tsx';
import { PushedBack, useEventUp } from '../../../src/components/PushedTop.tsx';
import { useSidebarCard } from '../../../src/components/sidebarCard.ts';
import { type TextHandle } from '../../../src/components/Text.tsx';
import { goToArea, goToEndNow, goUpToEvent } from '../../../src/kit/upToEvent.ts';
import { useLayout } from '../../../src/layout/useLayout.ts';

/** /events/<id>/night (sc-3895): Run of show, the night run press by press while the event is happening. */
export default function EventNight() {
  const { t } = useTranslation();
  const { kind } = useLayout();
  const { id = '', track } = useLocalSearchParams<{ id?: string; track?: string }>();
  const navigation = useNavigation();
  const phone = kind === 'phone';
  const back = () => goToArea(navigation, router, id, 'schedule');
  const title = useRef<TextHandle>(null);
  const [event, setEvent] = useState<OrganisationEvent | null>(null);
  const card = useSidebarCard(event?.id === id ? event : null);
  const eventUp = useEventUp(id);

  return (
    <AppFrame
      current="events"
      title={t('runView.title')}
      titleRef={title}
      untitled
      shownTitle={t('runView.title')}
      back={phone ? { label: t('runView.back'), onPress: back } : eventUp}
      backInBody={kind === 'tabletLandscape'}
      inEvent={{
        area: 'schedule',
        onArea: (area) =>
          area === 'overview'
            ? goUpToEvent(navigation, router, id)
            : goToArea(navigation, router, id, area),
        card,
      }}
    >
      <NightView
        eventId={id}
        kind={kind}
        back={
          phone ? null : (
            <PushedBack
              label={t('runView.back')}
              onPress={back}
              swipe={kind === 'tabletPortrait' ? eventUp.onPress : null}
              testID="night.back"
            />
          )
        }
        title={t('runView.title')}
        titleRef={title}
        onEvent={setEvent}
        onEndNow={() => goToEndNow(navigation, router, id)}
        track={track}
      />
    </AppFrame>
  );
}
