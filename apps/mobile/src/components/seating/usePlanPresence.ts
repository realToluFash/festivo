import {
  type Colleague,
  type ColleagueRing,
  NOBODY_ELSE,
  type OwnChoice,
  type PresenceController,
  type PresenceState,
  colleaguesOf,
  plainTimers,
  presenceController,
  realtimeTopic,
  ringsOf,
  subscribersOn,
  subscribersTopic,
} from '@soirely/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState } from 'react-native';

import { api } from '../../api.ts';
import { config } from '../../config.ts';
import { followTopic } from '../../followTopic.ts';
import { useSignedIn } from '../../signedIn.ts';
import { readOut } from '../ReadOut.tsx';

export interface PlanPresence {
  people: Colleague[];
  rings: Readonly<Record<string, readonly ColleagueRing[]>>;
  lost: boolean;
  tell: (chosen: OwnChoice | null) => void;
}

function readJson(data: string | null): unknown {
  if (data == null) return null;
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

/** True while the app is in front: sent to the background, it has left the plan (pm, 17 Nov 2026). */
function useInFront(): boolean {
  const [inFront, setInFront] = useState(AppState.currentState === 'active');

  useEffect(() => {
    const listening = AppState.addEventListener('change', (now) => setInFront(now === 'active'));
    return () => listening.remove();
  }, []);

  return inFront;
}

/** Who else has the plan open on a tablet, as sc-4719's desk sees them, and telling them what you have chosen: on the same token, choice endpoint and topics (sc-60716). Nobody while the app is in the background, which is leaving. */
export function usePlanPresence(eventId: string, editor: boolean): PlanPresence {
  const { t } = useTranslation();
  const me = useSignedIn().account?.id ?? '';
  const inFront = useInFront();
  const [presence, setPresence] = useState<PresenceState>(NOBODY_ELSE);
  const words = useRef(t);
  const controller = useRef<PresenceController | null>(null);
  const kept = useRef<{
    eventId: string;
    chosen: OwnChoice | null;
    since: string | null;
  } | null>(null);

  useEffect(() => {
    words.current = t;
  });

  useEffect(() => {
    const made = presenceController({
      eventId,
      me,
      editor,
      chosen: kept.current?.eventId === eventId ? kept.current.chosen : null,
      since: kept.current?.eventId === eventId ? kept.current.since : null,
      choose: (chosen, since) => api.chooseOnPlan(eventId, chosen, since),
      sayHere: () => api.sayHereOnPlan(eventId),
      say: (key, name) => words.current(`seating.${key}`, { name }),
      timers: plainTimers,
      update: setPresence,
    });
    controller.current = made;
    return () => {
      kept.current = { eventId, chosen: made.chosen(), since: made.since() };
      if (controller.current === made) controller.current = null;
    };
  }, [eventId, editor, me]);

  const tell = useCallback((chosen: OwnChoice | null) => controller.current?.tell(chosen), []);

  useEffect(() => {
    const hub = config.mercureUrl;
    const presenceOf = controller.current;
    if (!inFront || hub === '' || me === '' || presenceOf == null) return;

    const topic = realtimeTopic('EventSeating', eventId);
    const stop = presenceOf.start();
    let token = '';
    const line = followTopic(
      [topic, realtimeTopic('EventSeatingChoices', eventId), subscribersTopic(topic)],
      {
        subscribe: async () => {
          try {
            const subscription = await api.seatingSubscription(eventId);
            token = subscription.token;
            return subscription;
          } catch (refused) {
            presenceOf.lost();
            throw refused;
          }
        },
        onGap: () =>
          presenceOf.opened({
            list: () => subscribersOn(hub, topic, token),
            reconnect: () => line.reconnect(),
          }),
        onDrop: () => presenceOf.lost(),
        onData: (data) => presenceOf.heard(readJson(data)),
      },
    );

    return () => {
      line.stop();
      stop();
    };
  }, [eventId, editor, inFront, me]);

  useEffect(() => {
    if (presence.spoken !== '') return readOut(presence.spoken);
  }, [presence.spoken]);

  return {
    people: colleaguesOf(presence, me),
    rings: ringsOf(presence, me),
    lost: presence.connection === 'lost',
    tell,
  };
}
