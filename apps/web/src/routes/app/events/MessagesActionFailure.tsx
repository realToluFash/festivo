import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import type { ConversationActionFailure } from './messagesConversations.ts';

type Action =
  | { kind: 'done' }
  | { kind: 'waiting' }
  | { kind: 'choose'; address: string }
  | { kind: 'change'; name: string };

const ACTION_REASON = {
  offline: 'triageOffline',
  refused: 'triageRefused',
  role: 'triageRole',
} as const;

export function MessagesActionFailure({
  action,
  failure,
}: {
  action: Action;
  failure: ConversationActionFailure;
}) {
  const { t } = useTranslation();
  let line: string;
  if (failure === 'unconfirmed') {
    line = t('eventMessages.triageUnconfirmed');
  } else {
    const what =
      action.kind === 'done'
        ? t('eventMessages.triageNotDone')
        : action.kind === 'waiting'
          ? t('eventMessages.triageNotWaiting')
          : action.kind === 'choose'
            ? t('eventMessages.triageNotMatched', { address: action.address })
            : t('eventMessages.triageNotChanged', { name: action.name });
    line = t('eventMessages.triageFailure', {
      what,
      why: t(`eventMessages.${ACTION_REASON[failure]}`),
    });
  }

  return (
    <MessagesFailureAlert
      className={action.kind === 'done' || action.kind === 'waiting' ? 'mg-sort-failed' : undefined}
    >
      {line}
    </MessagesFailureAlert>
  );
}

export function MessagesFailureAlert({
  children,
  className,
}: {
  children: string;
  className?: string | undefined;
}) {
  return (
    <p className={className == null ? 'desk-error' : `desk-error ${className}`} role="alert">
      <Glyph name="alert" size={15} weight={2.2} />
      {children}
    </p>
  );
}
