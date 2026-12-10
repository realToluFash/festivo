import { ApiError, realtimeTopic } from '@soirely/api-client';
import { connection, neverReached } from '@soirely/domain';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { api } from '../api.ts';
import { followTopic } from '../followTopic.ts';
import { followConnection } from './budgetConnection.ts';
import { type BudgetFigures, forgetFigures, keepFigures, keptFigures } from './budgetStore.ts';

export type BudgetSeen =
  | { kind: 'loading' }
  /** No figures ever received here, and no connection: no figures and no zeros. */
  | { kind: 'never' }
  /** Soirely answered with an error before any figures arrived. */
  | { kind: 'failed' }
  /** 403: the event page shows no budget, and nothing of it stays here. */
  | { kind: 'refused' }
  | {
      kind: 'shown';
      figures: BudgetFigures;
      /** Received since the line last opened: only then is it Live, and Mark paid offered. */
      live: boolean;
      /** A fetch is out to bring figures that are not live up to date. */
      getting: boolean;
      failed?: boolean;
      change?: { was: BudgetFigures; seq: number } | undefined;
    };

/** The topics the web's Budget follows: lines, quotes and schedules, and the headcount and arrivals that move the range. */
export const topicsOf = (eventId: string) => [
  realtimeTopic('EventBudget', eventId),
  realtimeTopic('EventHeadcount', eventId),
  realtimeTopic('EventQuotes', eventId),
  realtimeTopic('EventCheckIn', eventId),
];

/** The Budget tab's figures (sc-93): the last ones kept on the device first, then the whole budget fetched again at every gap, never the updates missed replayed. */
export function useBudget({
  id: eventId,
  organisationId,
}: {
  id: string;
  organisationId: string;
}): {
  seen: BudgetSeen;
  retry: () => void;
  /** A figure the server answered a write with, kept as the rest are. */
  answered: (change: (figures: BudgetFigures) => BudgetFigures) => void;
} {
  const [seen, setSeen] = useState<BudgetSeen>({ kind: 'loading' });
  const asked = useRef(0);
  const changes = useRef(0);

  const fetchAll = useCallback(
    (news = false) => {
      const mine = ++asked.current;

      Promise.all([
        api.budget(eventId),
        api.againstPlan(eventId),
        api.quotes(eventId),
        api.payers(eventId),
      ]).then(
        ([budget, plan, quotes, payers]) => {
          if (mine !== asked.current) return;
          const figures = { budget, plan, quotes, payers, at: new Date().toISOString() };
          void keepFigures(eventId, organisationId, figures);
          setSeen((was) => ({
            kind: 'shown',
            figures,
            live: true,
            getting: false,
            failed: false,
            change:
              news && was.kind === 'shown' && was.live
                ? { was: was.figures, seq: ++changes.current }
                : undefined,
          }));
        },
        (error: unknown) => {
          if (mine !== asked.current) return;
          if (
            error instanceof ApiError &&
            (error.problem.status === 403 || error.problem.status === 404)
          ) {
            void forgetFigures(eventId);
            setSeen({ kind: 'refused' });
            return;
          }
          const never = neverReached(error);
          setSeen((was) =>
            was.kind === 'shown'
              ? { ...was, live: false, getting: false, failed: !never }
              : { kind: never ? 'never' : 'failed' },
          );
        },
      );
    },
    [eventId, organisationId],
  );

  const read = useCallback(
    (news = false) => {
      setSeen((was) =>
        was.kind === 'shown'
          ? was.live
            ? was
            : { ...was, getting: true }
          : was.kind === 'refused'
            ? was
            : { kind: 'loading' },
      );
      fetchAll(news);
    },
    [fetchAll],
  );

  useEffect(() => {
    let mounted = true;
    void keptFigures(eventId).then((kept) => {
      if (!mounted || kept == null) return;
      setSeen((was) =>
        was.kind === 'loading' || was.kind === 'never'
          ? { kind: 'shown', figures: kept, live: false, getting: was.kind === 'loading' }
          : was,
      );
    });
    fetchAll();

    const line = followTopic(topicsOf(eventId), {
      subscribe: () => api.budgetSubscription(eventId),
      onGap: () => read(),
      onDrop: () =>
        setSeen((was) => (was.kind === 'shown' && was.live ? { ...was, live: false } : was)),
      onData: (data) => {
        if (data != null) read(true);
      },
    });
    const offline = followConnection(connection, {
      lost: () =>
        setSeen((was) => (was.kind === 'shown' && was.live ? { ...was, live: false } : was)),
      back: () => read(),
    });
    const away = AppState.addEventListener('change', (next) => {
      if (next === 'background')
        setSeen((was) => (was.kind === 'shown' && was.live ? { ...was, live: false } : was));
      if (next === 'active') read();
    });

    return () => {
      mounted = false;
      asked.current += 1;
      line.stop();
      offline();
      away.remove();
    };
  }, [eventId, fetchAll, read]);

  const answered = useCallback(
    (change: (figures: BudgetFigures) => BudgetFigures) =>
      setSeen((was) => {
        if (was.kind !== 'shown') return was;
        const figures = change(was.figures);
        void keepFigures(eventId, organisationId, figures);

        return { ...was, figures };
      }),
    [eventId, organisationId],
  );

  const retry = useCallback(() => read(), [read]);

  return { seen, retry, answered };
}
