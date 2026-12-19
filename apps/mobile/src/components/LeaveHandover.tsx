import { ApiError, refusalTitle } from '@soirely/api-client';
import { type RefObject, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import { refusedHandTo } from '../kit/handover.ts';
import { HandoverAsk, type LeadsWork, NotLoadedAsk, type Sending } from './Handover.tsx';
import type { ScreenReaderTarget } from './screenReaderFocus.ts';

/** Leave's Ask (sc-614): what the leaver leads first, then who takes it, nobody meaning every other owner; Leave as it was when they lead nothing. It opens once `leads` is in, or the failed Ask does (sc-120407). */
export function LeaveHandover({
  open,
  opener,
  leads,
  organisation,
  onKeep,
  onOnlyOwner,
  onGone,
}: {
  open: boolean;
  opener: RefObject<ScreenReaderTarget | null>;
  leads: LeadsWork;
  organisation: { id: string; name: string };
  onKeep: () => void;
  /** Refused last_owner: they became the only owner while the Ask stood open. */
  onOnlyOwner: () => void;
  onGone: () => void;
}) {
  const { t } = useTranslation();
  const name = organisation.name;
  const { work } = leads;
  const [to, setTo] = useState<string | null>(null);
  const [sending, setSending] = useState<Sending>('asking');
  const [failed, setFailed] = useState<string | null>(null);
  const count = work?.events.length ?? 0;
  const verb = {
    label: t('ownership.leave', { organisation: name }),
    testID: 'organisation.leave.confirm',
    removes: true,
  };

  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setTo(null);
      setSending('asking');
      setFailed(null);
    }
  }

  async function go(sendingSaid: () => Promise<void>): Promise<void> {
    if (sending === 'sending' || work == null) return;
    setSending('sending');
    setFailed(null);

    try {
      await api.leaveOrganisation(organisation.id, count === 0 ? null : to);
    } catch (error) {
      if (refusedHandTo(error)) {
        setSending('refused');
        leads.reread();

        return;
      }
      if (error instanceof ApiError && error.is('last_owner')) {
        await sendingSaid();
        setSending('asking');
        onOnlyOwner();

        return;
      }
      setFailed(refusalTitle(error, t('ownership.failed')));
      setSending('failed');

      return;
    }
    await sendingSaid();
    onGone();
  }

  const title = t('ownership.leaveTitle', { organisation: name });
  const keep = { label: t('ownership.stay'), testID: 'organisation.leave.stay' };

  return (
    <>
      <NotLoadedAsk
        open={leads.check === 'notLoaded'}
        opener={opener}
        title={title}
        line={t('ownership.leaveBody', { organisation: name })}
        failed={t('handover.notLoadedYou')}
        keep={keep}
        onKeep={leads.close}
        onTryAgain={leads.tryAgain}
        testID="organisation.leave"
      />
      {work != null && (
        <HandoverAsk
          open={open}
          opener={opener}
          work={work}
          words={{
            title,
            lead: t('handover.youLead', { count }),
            tail: t('ownership.leaveBody', { organisation: name }),
            keep,
            verb,
            busy: t('handover.busyLeave'),
            failed: failed ?? t('handover.failedLeave'),
          }}
          plain={{ line: t('ownership.leaveBody', { organisation: name }), verb }}
          organisation={name}
          nobody
          to={to}
          sending={sending}
          onPick={setTo}
          onKeep={onKeep}
          onConfirm={(sendingSaid) => void go(sendingSaid)}
          testID="organisation.leave"
        />
      )}
    </>
  );
}
