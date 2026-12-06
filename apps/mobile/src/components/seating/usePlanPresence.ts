import {
  BEAT_MS,
  type Colleague,
  type ColleagueRing,
  LEAVING_HOLD_MS,
  NOBODY_ELSE,
  type OwnChoice,
  type PresenceState,
  SILENT_MS,
  asColleagueChoice,
  asPlanBeat,
  asPlanSubscriber,
  asPlanSubscribers,
  beat,
  changed,
  chose,
  colleaguesOf,
  departed,
  listed,
  quieted,
  realtimeTopic,
  ringsOf,
  subscribersTopic,
  subscribersUrl,
  woke,
} from '@soirely/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState } from 'react-native';

import { api } from '../../api.ts';
import { config } from '../../config.ts';
import { followTopic } from '../../followTopic.ts';
import { useSignedIn } from '../../signedIn.ts';
import { readOut } from '../ReadOut.tsx';

const WATCH_MS = 1_000;
const RETRY_MS = 5_000;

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
  const mine = useRef<OwnChoice | null>(null);
  const told = useRef('null');

  const tell = useCallback(
    (chosen: OwnChoice | null, again = false) => {
      mine.current = chosen;
      const key = JSON.stringify(chosen);
      if (!editor || (!again && key === told.current)) return;
      told.current = key;
      api.chooseOnPlan(eventId, chosen).catch(() => {
        told.current = 'unsent';
      });
    },
    [editor, eventId],
  );

  useEffect(() => {
    const hub = config.mercureUrl;
    if (!inFront || hub === '' || me === '') return;

    const say = (key: 'joinedPlan' | 'leftPlan', name: string) => t(`seating.${key}`, { name });
    const topic = realtimeTopic('EventSeating', eventId);
    let token = '';
    let open = false;
    let stopped = false;
    let heardAt = Date.now();
    let watchedAt = Date.now();
    let listing: ReturnType<typeof setTimeout> | undefined;
    const holds: ReturnType<typeof setTimeout>[] = [];
    const lost = () =>
      setPresence((was) => (was.connection === 'lost' ? was : { ...was, connection: 'lost' }));
    const sayHere = () => {
      if (open) api.sayHereOnPlan(eventId).catch(() => undefined);
    };
    const list = (): void => {
      clearTimeout(listing);
      fetch(subscribersUrl(hub, topic), { headers: { Authorization: `Bearer ${token}` } })
        .then((answer) => (answer.ok ? answer.json() : Promise.reject(new Error())))
        .then(
          (body: unknown) => {
            if (stopped) return;
            setPresence((was) => listed(was, asPlanSubscribers(body, topic), Date.now()));
            if (mine.current != null) tell(mine.current, true);
          },
          () => {
            if (stopped || !open) return;
            lost();
            listing = setTimeout(list, RETRY_MS);
          },
        );
    };

    const line = followTopic(
      [topic, realtimeTopic('EventSeatingChoices', eventId), subscribersTopic(topic)],
      {
        subscribe: async () => {
          try {
            const subscription = await api.seatingSubscription(eventId);
            token = subscription.token;
            return subscription;
          } catch (refused) {
            if (!stopped) lost();
            throw refused;
          }
        },
        onGap: () => {
          heardAt = Date.now();
          open = true;
          sayHere();
          list();
        },
        onDrop: () => {
          open = false;
          clearTimeout(listing);
          lost();
        },
        onData: (data) => {
          heardAt = Date.now();
          const said = readJson(data);
          const tab = asPlanSubscriber(said, topic);
          if (tab != null) {
            setPresence((was) => changed(was, tab, me, say, Date.now()));
            if (!tab.active)
              holds.push(
                setTimeout(
                  () => setPresence((was) => departed(was, tab.subscriber, me, say)),
                  LEAVING_HOLD_MS,
                ),
              );
            if (tab.active && tab.userId !== me && mine.current != null) tell(mine.current, true);
            return;
          }
          const here = asPlanBeat(said);
          if (here != null) {
            if (here !== me) setPresence((was) => beat(was, here, Date.now(), say));
            return;
          }
          const choice = asColleagueChoice(said);
          if (choice != null && choice.userId !== me) setPresence((was) => chose(was, choice));
        },
      },
    );

    /** A choice whose send failed goes again at the next beat, not only at the next choice or arrival. */
    const beating = setInterval(() => {
      sayHere();
      if (told.current === 'unsent') tell(mine.current, true);
    }, BEAT_MS);
    /** A tablet held back past a beat heard nobody meanwhile: it says it is here and gives everyone the quiet time afresh, rather than letting them go. */
    const watching = setInterval(() => {
      const now = Date.now();
      const heldBack = now - watchedAt > BEAT_MS;
      watchedAt = now;
      if (heldBack) {
        heardAt = now;
        sayHere();
        setPresence((was) => woke(was, now));
        return;
      }
      if (open && now - heardAt > SILENT_MS) line.reconnect();
      setPresence((was) => quieted(was, now, me, say));
    }, WATCH_MS);

    return () => {
      stopped = true;
      clearTimeout(listing);
      clearInterval(beating);
      clearInterval(watching);
      holds.forEach(clearTimeout);
      line.stop();
      told.current = 'null';
      setPresence(NOBODY_ELSE);
    };
  }, [eventId, inFront, me, t, tell]);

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
