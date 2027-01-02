import { type RefObject, useEffect, useRef } from 'react';

import { Glyph } from '../../../components/Glyph.tsx';
import { TextAction } from '../../../components/SettingsParts.tsx';
import './inviteGuestListFailure.css';

export const INVITE_LIST_FILL_MS = 900;

export function InviteGuestListFailure({
  again = false,
  retryRef,
  checking,
  onRetry,
  message,
  retryLabel,
}: {
  again?: boolean;
  retryRef?: RefObject<HTMLButtonElement | null>;
  checking: boolean;
  onRetry: () => void;
  message: string;
  retryLabel: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const retry = retryRef ?? button;

  useEffect(() => {
    if (again) retry.current?.focus();
  }, [again, retry]);

  return (
    <div className="mgi-list-failed" role="alert">
      <p className="mg-why">
        <Glyph name="alert" size={16} weight={2.2} />
        <span>{message}</span>
      </p>
      <TextAction ref={retry} label={retryLabel} checking={checking} onClick={onRetry} />
    </div>
  );
}

export function InviteGuestListBones() {
  return (
    <div className="mg-preview-bones" aria-hidden="true">
      <div className="mg-preview-cols">
        <div className="mg-bone-page">
          <span className="mg-bone-cover" />
          <span className="mg-bone-text is-long" />
          <span className="mg-bone-text" />
          <span className="mg-bone-text is-short" />
        </div>
      </div>
    </div>
  );
}
