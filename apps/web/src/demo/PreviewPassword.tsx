import { ApiError } from '@soirely/api-client';
import { PASSWORD_MINIMUM_LENGTH, meetsPasswordLength } from '@soirely/domain';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useTriedOnArrival } from '../components/AccountDialogs.tsx';
import { FieldError } from '../components/FieldError.tsx';
import { Glyph } from '../components/Glyph.tsx';
import type { TwoOpening } from '../components/SecurityDialogs.tsx';
import { Ask, Dialog, Field, Note } from '../components/SettingsParts.tsx';
import '../components/SecurityParts.css';
import { changeRefusal } from '../securityRefusals.ts';
import { PREVIEW_WRONG_CURRENT } from './security.ts';

interface Problems {
  current?: string;
  next?: string;
}

/** Change password while the site is in preview (sc-202137): the product's dialog with no way to a reset, which is closed. */
export function PreviewPasswordDialog({
  email,
  start,
  change,
  onClose,
  onChanged,
}: {
  email: string;
  start: TwoOpening;
  change: (current: string, next: string) => Promise<{ signedOut: number }>;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const currentRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLInputElement>(null);
  const [current, setCurrent] = useState(start.typed ?? '');
  const [next, setNext] = useState(start.second ?? '');
  const [problems, setProblems] = useState<Problems>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const met = meetsPasswordLength(next);

  function show(found: Problems): void {
    setProblems(found);
    if (found.current != null) currentRef.current?.focus();
    else if (found.next != null) nextRef.current?.focus();
  }

  function unfinished(): Problems {
    const found: Problems = {};
    if (current === '') found.current = t('passwordCard.currentBlank');
    if (next === '') found.next = t('passwordCard.newBlank');
    else if (current !== '' && !met)
      found.next = t('register.tooShort', { count: PASSWORD_MINIMUM_LENGTH });

    return found;
  }

  async function save(): Promise<void> {
    if (busy) return;
    const found = unfinished();
    setFailed(null);
    show(found);
    if (found.current != null || found.next != null) return;

    setBusy(true);
    try {
      await change(current, next);
      onChanged();
    } catch (error) {
      setBusy(false);
      if (error instanceof ApiError && error.is('invalid_credentials'))
        return show({ current: PREVIEW_WRONG_CURRENT });
      const refused = changeRefusal(error, t);
      if (refused.field === 'newPassword') show({ next: refused.message });
      else setFailed(refused.message);
    }
  }

  useTriedOnArrival(start.tried, () => void save());

  return (
    <>
      <Dialog
        title={t('passwordCard.change')}
        verb={t('account.save')}
        on={!busy}
        locked={busy}
        first={problems.current != null || current === '' ? currentRef : nextRef}
        onDismiss={() => (current === '' && next === '' ? onClose() : setAsking(true))}
        onConfirm={() => void save()}
      >
        {failed != null && <FieldError id="preview-password-failed" message={failed} />}
        <div className="desk-fields">
          <Field
            label={t('passwordCard.current')}
            value={current}
            secret
            autoComplete="current-password"
            inputRef={currentRef}
            error={problems.current ?? null}
            onChange={(value) => {
              setCurrent(value);
              setProblems(({ current: _, ...rest }) => rest);
            }}
          />
          <Field
            label={t('passwordCard.new')}
            value={next}
            secret
            autoComplete="new-password"
            inputRef={nextRef}
            error={problems.next ?? null}
            onChange={(value) => {
              setNext(value);
              setProblems(({ next: _, ...rest }) => rest);
            }}
          />
        </div>
        <div className="security-rule">
          <div className="security-rule-row">
            <span className={met ? 'desk-mark is-yes' : 'desk-mark is-notyet'} aria-hidden="true">
              {met && <Glyph name="tick" size={10} weight={3.4} />}
            </span>
            <span className="security-rule-name">
              {t('register.ruleLength', { count: PASSWORD_MINIMUM_LENGTH })}
            </span>
            <span className="security-rule-word">
              {met ? t('register.ruleMet') : t('register.ruleNotYet')}
            </span>
          </div>
          <p className="desk-note">{t('register.ruleNote')}</p>
        </div>
        <Note>{t('passwordCard.signsOut')}</Note>
        <Note>{t('passwordCard.emailed', { email })}</Note>
      </Dialog>
      {asking && (
        <Ask
          title={t('account.discardTitle')}
          line={t('security.changeStays')}
          keep={t('account.keepEditing')}
          go={t('account.discard')}
          onKeep={() => setAsking(false)}
          onGo={onClose}
        />
      )}
    </>
  );
}
