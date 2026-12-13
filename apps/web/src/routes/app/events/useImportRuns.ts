import { ApiError, type ImportRun } from '@soirely/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';

export type RunsRefusal = 'notReversible' | 'reversed';

export interface RunsUndo {
  run: string;
  removal: string;
  removed: number;
  kept: number;
}

export interface ImportRuns {
  runs: readonly ImportRun[];
  asking: ImportRun | null;
  reversing: boolean;
  failed: boolean;
  refused: RunsRefusal | null;
  undo: RunsUndo | null;
  told: string | null;
  onAsk: (id: string) => void;
  onKeep: () => void;
  onReverse: () => void;
  onUndo: () => void;
  onGone: () => void;
  onTold: () => void;
}

const REFUSALS: Record<string, RunsRefusal> = {
  import_not_reversible: 'notReversible',
  import_reversed: 'reversed',
};

/** Imports so far (sc-3783): read again whenever the first step shows, so a run just made is on it. A reverse still inside its Undo is erased when the page goes, as running out would. */
export function useImportRuns(eventId: string, showing: boolean): ImportRuns {
  const { t } = useTranslation();
  const [runs, setRuns] = useState<readonly ImportRun[]>([]);
  const [asking, setAsking] = useState<string | null>(null);
  const [reversing, setReversing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refused, setRefused] = useState<RunsRefusal | null>(null);
  const [undo, setUndo] = useState<RunsUndo | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const leaving = useRef<{ eventId: string; removal: string | null }>({ eventId, removal: null });
  const backTo = useRef<string | null>(null);

  useEffect(() => {
    const id = backTo.current;
    if (id == null) return;
    backTo.current = null;
    document.querySelector<HTMLElement>(`[data-run="${id}"]`)?.focus();
  });

  const load = useCallback(() => {
    let current = true;
    api.importRuns(eventId).then(
      (read) => current && setRuns(read),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [eventId]);

  useEffect(() => (showing ? load() : undefined), [showing, load]);

  useEffect(() => {
    leaving.current = { eventId, removal: undo?.removal ?? null };
  });

  useEffect(() => {
    const removal = undo?.removal;
    if (removal == null) return;
    const erase = (): void => void api.eraseGuestsRemoval(eventId, removal).catch(() => undefined);
    window.addEventListener('pagehide', erase);

    return () => window.removeEventListener('pagehide', erase);
  }, [eventId, undo?.removal]);

  useEffect(
    () => () => {
      const { eventId: from, removal } = leaving.current;
      if (removal != null) void api.eraseGuestsRemoval(from, removal).catch(() => undefined);
    },
    [],
  );

  function put(run: ImportRun): void {
    setRuns((was) => was.map((one) => (one.id === run.id ? run : one)));
  }

  function erasePending(): void {
    if (undo != null) void api.eraseGuestsRemoval(eventId, undo.removal).catch(() => undefined);
    setUndo(null);
  }

  function reverse(): void {
    const id = asking;
    if (id == null || reversing) return;
    setReversing(true);
    setFailed(false);
    api.reverseImport(eventId, id).then(
      (done) => {
        erasePending();
        put(done.run);
        setAsking(null);
        setTold(null);
        setUndo({ run: id, removal: done.removal, removed: done.removed, kept: done.kept });
        setReversing(false);
      },
      (error: unknown) => {
        setReversing(false);
        const refusal = error instanceof ApiError ? REFUSALS[error.code] : undefined;
        if (refusal == null) {
          setFailed(true);
          return;
        }
        setAsking(null);
        setRefused(refusal);
        load();
      },
    );
  }

  function undoReverse(): void {
    if (undo == null) return;
    const was = undo;
    setUndo(null);
    api.undoImportReverse(eventId, was.run).then(
      (back) => {
        if (back.run != null) put(back.run);
        backTo.current = was.run;
        setTold(t('guestImport.runs.undone', { count: back.restored }));
      },
      () => {
        setTold(t('guestImport.runs.undoFailed'));
        load();
      },
    );
  }

  return {
    runs,
    asking: runs.find((run) => run.id === asking) ?? null,
    reversing,
    failed,
    refused,
    undo,
    told,
    onAsk: (id) => {
      setRefused(null);
      setFailed(false);
      setAsking(id);
    },
    onKeep: () => {
      backTo.current = asking;
      setAsking(null);
      setFailed(false);
    },
    onReverse: reverse,
    onUndo: undoReverse,
    onGone: erasePending,
    onTold: () => setTold(null),
  };
}
