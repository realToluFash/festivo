import { ApiError, type Membership } from '@soirely/api-client';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { api } from '../../../api.ts';
import {
  type AskWords,
  HandoverAsk,
  NotLoadedAsk,
  type Work,
  refusedHandTo,
} from '../../../components/Handover.tsx';
import { Ask } from '../../../components/SettingsParts.tsx';
import { refreshAccount } from '../../../session.ts';

/** Leave's confirm (sc-614), at every width (sc-105426), opened once what the leaver leads is in (sc-120407): what they lead first, then who takes it, nobody meaning every other owner; Leave as it was when they lead nothing. */
export function LeaveHandover({
  organisation,
  work,
  onKeep,
  onTryAgain,
  onReread,
  onLastOwner,
}: {
  organisation: Membership;
  work: Work;
  onKeep: () => void;
  onTryAgain: () => void;
  onReread: () => void;
  onLastOwner: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [to, setTo] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refused, setRefused] = useState(false);
  const count = work.state === 'loaded' ? work.events.length : 0;
  const words: AskWords = {
    title: t('ownership.leaveTitle', { organisation: organisation.name }),
    lead: t('handover.youLead', { count }),
    last: t('ownership.leaveBody', { organisation: organisation.name }),
    keep: t('ownership.stay'),
    go: t('ownership.leave', { organisation: organisation.name }),
    red: true,
    busy: t('handover.busyLeave'),
    failed: t('handover.failedLeave'),
    notLoaded: t('handover.notLoadedYou'),
  };

  async function go(handTo: string | null): Promise<void> {
    setLeaving(true);
    setFailed(false);
    setRefused(false);

    try {
      await api.leaveOrganisation(organisation.id, handTo);
      await refreshAccount();
      void navigate('/app');
    } catch (error) {
      setLeaving(false);
      if (refusedHandTo(error)) {
        setRefused(true);
        onReread();
      } else if (error instanceof ApiError && error.is('last_owner')) onLastOwner();
      else setFailed(true);
    }
  }

  if (work.state !== 'loaded')
    return <NotLoadedAsk words={words} onKeep={onKeep} onTryAgain={onTryAgain} />;
  if (work.events.length === 0)
    return (
      <Ask
        title={words.title}
        line={words.last}
        keep={words.keep}
        go={words.go}
        busy={leaving ? t('generalDesk.leaving') : undefined}
        failed={failed ? words.failed : undefined}
        onKeep={onKeep}
        onGo={() => void go(null)}
      />
    );

  return (
    <HandoverAsk
      words={words}
      nobody
      events={work.events}
      offered={work.offered}
      viewer={work.viewer ?? ''}
      organisation={organisation.name}
      to={to}
      sending={leaving ? 'sending' : refused ? 'refused' : failed ? 'failed' : 'asking'}
      onPick={setTo}
      onKeep={onKeep}
      onGo={() => void go(to)}
    />
  );
}
