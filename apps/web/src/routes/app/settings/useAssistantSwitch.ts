import type { AssistantSwitch } from '@soirely/api-client';
import { type RefObject, useCallback, useEffect, useState } from 'react';

import { api } from '../../../api.ts';
import { useOffline } from '../../../offline.ts';

export type AssistantSwitchLoad =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; page: AssistantSwitch };

/** The organisation's Assistant switch (sc-3991); `reload` asks afresh. */
export function useAssistantSwitch(
  organisationId: string,
  title: RefObject<HTMLElement | null>,
  /** False while a page that shows this beside another load still waits on that one. */
  alongside = true,
): { load: AssistantSwitchLoad; reload: () => void; refreshing: boolean } {
  const [load, setLoad] = useState<AssistantSwitchLoad>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => {
    setLoad((before) => (before.kind === 'failed' ? { kind: 'loading' } : before));
    setAttempt((n) => n + 1);
  }, []);
  const { watch, refreshing } = useOffline({
    loaded: alongside && load.kind === 'loaded',
    reload,
    title,
  });

  useEffect(() => {
    let current = true;

    watch(api.assistantSwitch(organisationId)).then(
      (page) => {
        if (current) setLoad({ kind: 'loaded', page });
      },
      () => {
        if (current) setLoad((before) => (before.kind === 'loaded' ? before : { kind: 'failed' }));
      },
    );

    return () => {
      current = false;
    };
  }, [organisationId, attempt, watch]);

  return { load, reload, refreshing };
}
