import { router, useIsFocused } from 'expo-router';
import type { TFunction } from 'i18next';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { forgetUnsynced } from '../kit/doorStore.ts';
import { showUnsynced, useUnsynced } from '../kit/doorUnsynced.ts';
import { backToEvents } from '../kit/eventTop.ts';
import { chosenHref, wayBack } from '../kit/outsideEvent.ts';
import { useServerNow } from '../kit/serverNow.ts';
import { rereadAccount, useSignedIn } from '../signedIn.ts';
import { StepScreen } from '../steps/StepScreen.tsx';
import { EventNotFound, OutsideNotFound } from './Events.tsx';
import { Notice } from './Notice.tsx';
import { useReadOut } from './ReadOut.tsx';
import { useSystemBack } from './useSystemBack.ts';

/** Offline arrivals the device never heard back about (sc-203584): unconfirmed, not lost, as one may be saved with its answer missed. */
export function UnsyncedWarning({ count }: { count: number }) {
  const { t } = useTranslation();
  if (count === 0) return null;

  return (
    <Notice
      tone="attention"
      mark="!"
      title={t('checkIn.unsynced', { count })}
      body={t('checkIn.unsyncedAsk')}
    />
  );
}

/** The refusal and its warning in one breath, so a screen reader hears them once. */
export function refusalSaid(t: TFunction, unsynced: number): string {
  const refused = t('eventsScreen.notFound');
  return unsynced === 0
    ? refused
    : `${refused}. ${t('checkIn.unsynced', { count: unsynced })}. ${t('checkIn.unsyncedAsk')}`;
}

export function useDoorWayOn(eventId: string, unavailable: boolean, cameFrom?: string) {
  const { t } = useTranslation();
  const signedIn = useSignedIn();
  const accountId = signedIn.account?.id ?? null;
  const unsynced = useUnsynced(accountId, eventId);
  const taken = useRef<string | null>(null);
  const now = useServerNow();
  const focused = useIsFocused();
  const way = wayBack(signedIn, eventId, cameFrom, now);
  const back = way.kind === 'event' ? way.event.name : null;
  useSystemBack(unavailable, () => {});

  useEffect(() => {
    if (unavailable && focused) void rereadAccount().catch(() => undefined);
  }, [unavailable, focused]);

  // The warning stays drawn while this screen slides away, and is gone from the other door screen left under it.
  useEffect(
    () => () => {
      if (taken.current != null) showUnsynced(taken.current, eventId, 0);
    },
    [eventId],
  );

  return {
    focused,
    unsynced,
    member: way.kind === 'events',
    back,
    label:
      way.kind === 'events'
        ? t('eventsScreen.backToEvents')
        : back == null
          ? t('outsideEvent.continue')
          : t('outsideEvent.backTo', { name: back }),
    go: () => {
      if (accountId != null) {
        taken.current = accountId;
        void forgetUnsynced(accountId, eventId);
      }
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
  unsynced,
  onBack,
}: {
  member: boolean;
  back: string | null;
  unsynced: number;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const focused = useIsFocused();
  useReadOut(focused ? refusalSaid(t, unsynced) : null);

  const warning = <UnsyncedWarning count={unsynced} />;

  return (
    <StepScreen>
      {member ? (
        <EventNotFound warning={warning} onBack={onBack} />
      ) : (
        <OutsideNotFound back={back} warning={warning} onBack={onBack} />
      )}
    </StepScreen>
  );
}
