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
import { useShownLanguage } from '../../i18n/index.ts';
import { type PlanHeard, planHeard } from '../../kit/seatingLive.ts';
import { useSignedIn } from '../../signedIn.ts';
import { readOut } from '../ReadOut.tsx';

export interface PlanPresence {
  people: Colleague[];
  rings: Readonly<Record<string, readonly ColleagueRing[]>>;
  lost: boolean;
  tell: (chosen: OwnChoice | null) => void;
}

/** What the plan does with what its line hears: a colleague's change, and a gap in which one may have been missed (sc-5034). */
export interface PlanLive {
  heard: (heard: PlanHeard) => void;
  gap: () => void;
}

/** The latest of a render's callbacks, for a line that outlives the render. */
function useLatest<T>(value: T): { current: T } {
  const latest = useRef(value);

  useEffect(() => {
    latest.current = value;
  });

  return latest;
}

function readJson(data: string | null): unknown {
  if (data == null) return null;
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

/** Opened while the app is in front and closed when it leaves (pm, 17 Nov 2026), from AppState's own change rather than a render later: on a busy Android return that render kept the subscribe waiting up to 0.8 s (sc-133063). */
function whileInFront(open: () => () => void): () => void {
  let close = AppState.currentState === 'active' ? open() : null;
  const listening = AppState.addEventListener('change', (now) => {
    if (now === 'active') close ??= open();
    else {
      close?.();
      close = null;
    }
  });

  return () => {
    listening.remove();
    close?.();
  };
}

/** Who else has the plan open on a tablet, as sc-4719's desk sees them, and telling them what you have chosen: on the same token, choice endpoint and topics (sc-60716). Nobody while the app is in the background, which is leaving. The same line carries colleagues' changes to the plan (sc-5034). */
export function usePlanPresence(eventId: string, editor: boolean, live: PlanLive): PlanPresence {
  const { t } = useTranslation();
  const shown = useShownLanguage();
  const me = useSignedIn().account?.id ?? '';
  const [presence, setPresence] = useState<PresenceState>(NOBODY_ELSE);
  const words = useRef(t);
  const onPlan = useLatest(live);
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
    if (hub === '' || me === '' || presenceOf == null) return;

    const topic = realtimeTopic('EventSeating', eventId);

    return whileInFront(() => {
      const stop = presenceOf.start();
      let token = '';
      const line = followTopic(
        [topic, realtimeTopic('EventSeatingChoices', eventId), subscribersTopic(topic)],
        {
          subscribe: async () => {
            try {
              return await api.seatingSubscription(eventId);
            } catch (refused) {
              presenceOf.lost();
              throw refused;
            }
          },
          onToken: (current) => {
            token = current;
          },
          onGap: () => {
            presenceOf.opened({
              list: () => subscribersOn(hub, topic, token),
              reconnect: () => line.reconnect(),
              refused: () => line.refused(),
            });
            onPlan.current.gap();
          },
          onDrop: () => presenceOf.lost(),
          onData: (data) => {
            if (!presenceOf.heard(readJson(data))) onPlan.current.heard(planHeard(data));
          },
        },
      );

      return () => {
        line.stop();
        stop();
      };
    });
  }, [eventId, editor, me, onPlan]);

  useEffect(() => {
    if (presence.spoken !== '') return readOut(presence.spoken);
  }, [presence.spoken]);

  return {
    people: colleaguesOf(presence, me),
    rings: ringsOf(presence, me, shown),
    lost: presence.connection === 'lost',
    tell,
  };
}

/** Colleagues' changes to the plan on a phone, which shows nobody's presence and tells nobody it is there: the seating topic alone, while the app is in front (sc-5034). */
export function usePlanLive(eventId: string, following: boolean, live: PlanLive): void {
  const onPlan = useLatest(live);

  useEffect(() => {
    if (!following) return;

    return whileInFront(() => {
      const line = followTopic(realtimeTopic('EventSeating', eventId), {
        subscribe: () => api.seatingSubscription(eventId),
        onGap: () => onPlan.current.gap(),
        onData: (data) => onPlan.current.heard(planHeard(data)),
      });

      return () => line.stop();
    });
  }, [eventId, following, onPlan]);
}
