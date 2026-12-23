import { router, useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { backToEvents } from '../kit/eventTop.ts';
import { chosenHref, wayBack } from '../kit/outsideEvent.ts';
import { useServerNow } from '../kit/serverNow.ts';
import { rereadAccount, useSignedIn } from '../signedIn.ts';
import { StepScreen } from '../steps/StepScreen.tsx';
import { EventNotFound, OutsideNotFound } from './Events.tsx';
import { useReadOut } from './ReadOut.tsx';
import { useSystemBack } from './useSystemBack.ts';

export function useDoorWayOn(eventId: string, unavailable: boolean, cameFrom?: string) {
  const { t } = useTranslation();
  const signedIn = useSignedIn();
  const now = useServerNow();
  const focused = useIsFocused();
  const way = wayBack(signedIn, eventId, cameFrom, now);
  const back = way.kind === 'event' ? way.event.name : null;
  useSystemBack(unavailable, () => {});

  useEffect(() => {
    if (unavailable && focused) void rereadAccount().catch(() => undefined);
  }, [unavailable, focused]);

  return {
    focused,
    member: way.kind === 'events',
    back,
    label:
      way.kind === 'events'
        ? t('eventsScreen.backToEvents')
        : back == null
          ? t('outsideEvent.continue')
          : t('outsideEvent.backTo', { name: back }),
    go: () => {
      if (way.kind === 'events') {
        backToEvents(router);
        return;
      }
      void rereadAccount()
        .catch(() => undefined)
        .then(() => router.dismissTo(way.kind === 'event' ? chosenHref(way.event.id) : '/'));
    },
  };
}

export function CheckInUnavailable({
  member,
  back,
  onBack,
}: {
  member: boolean;
  back: string | null;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const focused = useIsFocused();
  useReadOut(focused ? t('eventsScreen.notFound') : null);

  return (
    <StepScreen>
      {member ? <EventNotFound onBack={onBack} /> : <OutsideNotFound back={back} onBack={onBack} />}
    </StepScreen>
  );
}
