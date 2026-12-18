import { ApiError, type Enquiry } from '@soirely/api-client';
import { neverReached } from '@soirely/domain';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';

import { api } from '../../../api.ts';
import { ConfirmDialog } from '../../../components/ConfirmDialog.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { useDialogKeys } from '../../../dialogFocus.ts';
import { LIST } from './enquiryWords.ts';

/** The list was reached by deleting an enquiry, so it says so; its tab and filter are the ones Enquiries kept (sc-31235). */
export function deletedOf(state: unknown): boolean {
  return (state as { deleted?: unknown } | null)?.deleted === true;
}

export function Hourglass() {
  return (
    <svg
      className="enq-hourglass"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 3h12M6 21h12M7 3v3a5 5 0 0 0 10 0V3M7 21v-3a5 5 0 0 1 10 0v3" />
    </svg>
  );
}

export function ErasedChip() {
  const { t } = useTranslation();

  return (
    <span className="enq-erased-chip">
      <span className="enq-erased-ring" aria-hidden="true" />
      {t('enquiries.erase.erased')}
    </span>
  );
}

export function WarningNote({ children }: { children: ReactNode }) {
  return (
    <p className="enq-warning" role="note">
      <Hourglass />
      <span>{children}</span>
    </p>
  );
}

type MadeEvent = Enquiry['event'];

/** Where Delete would be on a Won enquiry, with the way to the event it became. */
export function WonNote({ event }: { event: MadeEvent }) {
  const { t } = useTranslation();

  return (
    <div className="enq-won-note" role="note">
      <Glyph name="info" size={17} weight={2.3} />
      <p>
        {t('enquiries.erase.deleteEventFirst')}
        {event != null && (
          <>
            {' '}
            <Link to={`/app/events/${encodeURIComponent(event.id)}`}>{event.name}</Link>
          </>
        )}
      </p>
    </div>
  );
}

/** Delete enquiry… with its consequence, or for a Won one why it cannot go; a Member sees neither. */
export function DeleteFoot({
  enquiry,
  manages,
  onOpen,
}: {
  enquiry: Enquiry;
  manages: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation();

  if (!manages) return null;
  if (!enquiry.may.delete)
    return enquiry.status === 'won' ? <WonNote event={enquiry.event} /> : null;

  return (
    <div className="enq-delete">
      <button type="button" className="button enq-delete-open" onClick={onOpen}>
        {t('enquiries.erase.deleteOpen')}
      </button>
      <p className="desk-note">
        {t(
          enquiry.erasedAt == null
            ? 'enquiries.erase.deleteLine'
            : 'enquiries.erase.deleteLineErased',
        )}
      </p>
    </div>
  );
}

function Refusal({ words }: { words: string }) {
  return (
    <div className="notice notice-broken" role="alert">
      <span className="mark mark-broken" aria-hidden="true">
        ✕
      </span>
      <div className="notice-body">
        <p>{words}</p>
      </div>
    </div>
  );
}

function RaceDialog({ event, onClose }: { event: MadeEvent; onClose: () => void }) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => close.current?.focus(), []);
  useDialogKeys(dialog, onClose, false);

  return (
    <>
      <div className="dialog-scrim" aria-hidden="true" />
      <div
        ref={dialog}
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="enq-race-title"
        aria-describedby="enq-race-body"
      >
        <div className="dialog-heading">
          <h2 id="enq-race-title">{t('enquiries.erase.deleteTitle')}</h2>
          <div id="enq-race-body" className="dialog-body">
            <WonNote event={event} />
          </div>
        </div>
        <div className="dialog-actions">
          <button ref={close} type="button" className="button" onClick={onClose}>
            {t('enquiries.erase.close')}
          </button>
        </div>
      </div>
    </>
  );
}

type Asking = 'none' | 'confirm' | 'deleting' | 'failed' | 'offline' | 'race';

/** The confirm and what Delete does: back where the enquiry was opened from with "Enquiry deleted.", and no Undo, since the client asked for it gone. */
export function useDelete({
  organisationId,
  enquiry,
  stacks,
  onWon,
}: {
  organisationId: string;
  enquiry: Enquiry;
  stacks: boolean;
  onWon: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [asking, setAsking] = useState<Asking>('none');
  const [made, setMade] = useState<MadeEvent>(null);

  async function go(): Promise<void> {
    if (!navigator.onLine) {
      setAsking('offline');
      return;
    }

    setAsking('deleting');
    try {
      await api.deleteEnquiry(organisationId, enquiry.id);
    } catch (error) {
      if (error instanceof ApiError && error.is('enquiry_has_event')) {
        setMade(
          await api.enquiry(organisationId, enquiry.id).then(
            (now) => now.event,
            () => null,
          ),
        );
        setAsking('race');
      } else setAsking(neverReached(error) && !navigator.onLine ? 'offline' : 'failed');
      return;
    }

    void navigate(LIST, { state: { deleted: true } });
  }

  const dialog =
    asking === 'none' ? null : asking === 'race' ? (
      <RaceDialog
        event={made}
        onClose={() => {
          setAsking('none');
          onWon();
        }}
      />
    ) : (
      <ConfirmDialog
        id="enq-delete"
        title={t('enquiries.erase.deleteTitle')}
        keep={t('enquiries.erase.keepIt')}
        go={
          asking === 'deleting'
            ? t('enquiries.erase.deleting')
            : asking === 'failed' || asking === 'offline'
              ? t('enquiries.tryAgain')
              : t('enquiries.erase.delete')
        }
        pending={asking === 'deleting'}
        stacks={stacks}
        refusal={
          asking === 'failed' ? (
            <Refusal words={t('enquiries.erase.notDeleted')} />
          ) : asking === 'offline' ? (
            <Refusal words={t('enquiries.erase.offline')} />
          ) : undefined
        }
        onKeep={() => setAsking('none')}
        onGo={() => void go()}
      >
        <p>
          {enquiry.erasedAt == null
            ? t('enquiries.erase.deleteBody', { client: enquiry.clientName ?? '' })
            : t('enquiries.erase.deleteBodyErased')}
          {asking === 'deleting' && (
            <span className="enq-deleting">
              <span className="pending-spinner" aria-hidden="true" />
            </span>
          )}
        </p>
      </ConfirmDialog>
    );

  return { open: () => setAsking('confirm'), dialog };
}
