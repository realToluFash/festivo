import {
  type SsoDraft,
  type SsoFieldKey,
  type SsoFaults,
  SSO_FIELDS,
  emptySsoDraft,
  ssoFaultKey,
  ssoFaultsOf,
  ssoInputOf,
  ssoRefusedField,
} from '@soirely/domain';
import { ApiError, type SingleSignOnInput, type SingleSignOnPage } from '@soirely/api-client';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Field, Head, Note, TextAction } from '../../../components/SettingsParts.tsx';
import { offButton } from '../../../offButton.ts';
import { focusWhenFree } from '../../../layers.ts';
import { ValueRows } from './SingleSignOnValues.tsx';

/** Save checks what it can before it sends, and the server's refusal lands under its field. */
export function SingleSignOnForm({
  ours,
  organisation,
  domains,
  changing,
  note,
  onCancel,
  onSave,
}: {
  ours: SingleSignOnPage['ours'];
  organisation: string;
  domains: string;
  changing: boolean;
  note: string | null;
  onCancel: () => void;
  onSave: (input: SingleSignOnInput) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<SsoDraft>(emptySsoDraft);
  const [pressed, setPressed] = useState(false);
  const [shown, setShown] = useState<SsoFaults>({});
  const [refused, setRefused] = useState<{ field: SsoFieldKey; words: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const name = useRef<HTMLInputElement>(null);
  const issuer = useRef<HTMLInputElement>(null);
  const clientId = useRef<HTMLInputElement>(null);
  const clientSecret = useRef<HTMLInputElement>(null);
  const refs: Record<SsoFieldKey, RefObject<HTMLInputElement | null>> = {
    name,
    issuer,
    clientId,
    clientSecret,
  };

  useEffect(() => {
    if (changing) focusWhenFree(() => name.current);
  }, [changing]);
  const errorOf = (field: SsoFieldKey) => {
    const key = shown[field];

    return refused?.field === field ? refused.words : key == null ? null : t(key);
  };
  const check = (field: SsoFieldKey, of: SsoDraft) =>
    setShown((now) => ({ ...now, [field]: ssoFaultKey(of, field) ?? undefined }));
  const edit = (field: SsoFieldKey, next: SsoDraft) => {
    setDraft(next);
    if (refused?.field === field) setRefused(null);
    if (shown[field] != null) check(field, next);
  };
  const left = (field: SsoFieldKey) => {
    if (pressed) check(field, draft);
  };

  async function save(): Promise<void> {
    if (saving) return;

    const faults = ssoFaultsOf(draft);
    const failing = SSO_FIELDS.find((field) => faults[field] != null);
    setPressed(true);
    setShown(faults);
    setRefused(null);
    setFailed(false);
    if (failing != null) {
      refs[failing].current?.focus();
      return;
    }

    setSaving(true);
    try {
      await onSave(ssoInputOf(draft));
    } catch (error) {
      setSaving(false);
      const refusal = error instanceof ApiError ? ssoRefusedField(error.problem.violations) : null;
      if (refusal == null) setFailed(true);
      else {
        setRefused(refusal);
        refs[refusal.field].current?.focus();
      }
    }
  }

  const text = (field: SsoFieldKey, label: string, help?: string) => (
    <div className="sso-field" onBlur={() => left(field)}>
      <Field
        label={label}
        value={draft[field]}
        inputRef={refs[field]}
        {...(help == null ? {} : { help })}
        secret={field === 'clientSecret'}
        autoComplete="off"
        error={errorOf(field)}
        onChange={(value) => edit(field, { ...draft, [field]: value })}
      />
    </div>
  );

  return (
    <div className="sso-form">
      {!changing && <Note strong>{t('sso.intro', { domains, organisation })}</Note>}
      {note != null && <Note strong>{note}</Note>}
      <div className="sso-fields">
        {text(
          'name',
          t('sso.name'),
          t('sso.nameHelp', { organisation, provider: draft.name.trim() || 'Okta' }),
        )}
        {text('issuer', t('sso.issuer'), t('sso.issuerHelp'))}
        {text('clientId', t('sso.clientId'))}
        {text('clientSecret', t('sso.clientSecret'))}
      </div>
      <section className="desk-block">
        <Head title={t('sso.giveThis')} level={3} />
        <ValueRows values={[{ label: t('sso.redirectUrl'), value: ours.oidc.redirectUrl }]} />
      </section>
      {failed && (
        <p className="desk-line" role="alert">
          {t('sso.failed')}
        </p>
      )}
      <div className="sso-buttons">
        <TextAction label={t('sso.cancel')} onClick={onCancel} />
        <button
          type="button"
          className="button button-primary"
          aria-busy={saving}
          {...offButton(saving, { dim: false })}
          onClick={() => void save()}
        >
          {t('sso.save')}
        </button>
      </div>
    </div>
  );
}
