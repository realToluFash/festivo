import { type ReactNode, useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useBlocker } from 'react-router';

import { ConfirmDialog } from '../../../components/ConfirmDialog.tsx';

/** Holds every way out while the form is sending, lets it go on if the send left nothing unsaved, asks before one loses what was typed, and lets go once `release` has been called for a navigation the form makes itself. */
export function useLeaveGuard({
  dirty,
  busy,
  body,
}: {
  dirty: boolean;
  busy: boolean;
  body: string;
}): {
  release: () => void;
  dialog: ReactNode;
  /** The question as answers, for a page that asks it in its own dialog. */
  asking: { keep: () => void; go: () => void } | null;
} {
  const { t } = useTranslation();
  const released = useRef(false);
  const blocker = useBlocker(
    useCallback(() => !released.current && (busy || dirty), [busy, dirty]),
  );

  useEffect(() => {
    if (!dirty) return;

    const ask = (event: BeforeUnloadEvent): void => event.preventDefault();
    window.addEventListener('beforeunload', ask);

    return () => window.removeEventListener('beforeunload', ask);
  }, [dirty]);

  useEffect(() => {
    if (blocker.state === 'blocked' && !busy && !dirty) blocker.proceed();
  }, [blocker, busy, dirty]);

  const release = useCallback(() => {
    released.current = true;
  }, []);

  const asks = blocker.state === 'blocked' && !busy && dirty;
  const dialog = asks ? (
    <ConfirmDialog
      id="event-leave"
      title={t('eventEdit.leaveTitle')}
      keep={t('eventEdit.keepEditing')}
      go={t('eventEdit.leave')}
      pending={false}
      opensPage
      onGo={() => blocker.proceed()}
      onKeep={() => blocker.reset()}
    >
      <p>{body}</p>
    </ConfirmDialog>
  ) : null;

  const asking = asks ? { keep: () => blocker.reset(), go: () => blocker.proceed() } : null;

  return { release, dialog, asking };
}
