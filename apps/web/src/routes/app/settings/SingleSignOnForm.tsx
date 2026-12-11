import {
  type SsoDraft,
  type SsoFieldKey,
  type SsoFaults,
  type SsoMetadataWay,
  emptySsoDraft,
  ssoFaultKey,
  ssoFaultsOf,
  ssoFieldsOf,
  ssoInputOf,
  ssoOurValues,
  ssoRefusedField,
} from '@soirely/domain';
import { ApiError, type SingleSignOnInput, type SingleSignOnPage } from '@soirely/api-client';
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import { Choices, Field, Head, Note, TextAction } from '../../../components/SettingsParts.tsx';
import { offButton } from '../../../offButton.ts';
import { focusWhenFree } from '../../../layers.ts';
import { ValueRows } from './SingleSignOnValues.tsx';

/** Pick SAML or OpenID Connect, then its fields: Save checks what it can before it sends, and the server's refusal lands under its field. */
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
  const form = useRef<HTMLDivElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const metadataUrl = useRef<HTMLInputElement>(null);
  const metadataFile = useRef<HTMLInputElement>(null);
  const issuer = useRef<HTMLInputElement>(null);
  const clientId = useRef<HTMLInputElement>(null);
  const clientSecret = useRef<HTMLInputElement>(null);
  const refs: Record<SsoFieldKey, RefObject<HTMLInputElement | null>> = {
    name,
    metadata: draft.way === 'url' ? metadataUrl : metadataFile,
    issuer,
    clientId,
    clientSecret,
  };

  useEffect(() => {
    if (changing) focusWhenFree(() => form.current?.querySelector('input') ?? null);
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
    const failing = ssoFieldsOf(draft.protocol).find((field) => faults[field] != null);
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

  const text = (field: SsoFieldKey, label: string, value: string, help?: string) => (
    <div className="sso-field" onBlur={() => left(field)}>
      <Field
        label={label}
        value={value}
        inputRef={refs[field]}
        {...(help == null ? {} : { help })}
        secret={field === 'clientSecret'}
        autoComplete="off"
        error={errorOf(field)}
        onChange={(typed) =>
          edit(
            field,
            field === 'metadata' ? { ...draft, metadataUrl: typed } : { ...draft, [field]: typed },
          )
        }
      />
    </div>
  );
  const protocol = draft.protocol;

  return (
    <div ref={form} className="sso-form">
      {!changing && <Note strong>{t('sso.intro', { domains, organisation })}</Note>}
      {note != null && <Note strong>{note}</Note>}
      <Choices
        legend={t('sso.protocol')}
        hideLegend
        choices={[
          { id: 'saml', name: t('sso.saml'), line: t('sso.samlLine') },
          { id: 'oidc', name: t('sso.oidc'), line: t('sso.oidcLine') },
        ]}
        picked={protocol ?? ''}
        onPick={(picked) => {
          setDraft((now) => ({ ...now, protocol: picked === 'saml' ? 'saml' : 'oidc' }));
          setPressed(false);
          setShown({});
          setRefused(null);
        }}
      />
      {protocol != null && (
        <>
          <div className="sso-fields">
            {text(
              'name',
              t('sso.name'),
              draft.name,
              t('sso.nameHelp', { organisation, provider: draft.name.trim() || 'Okta' }),
            )}
            {protocol === 'saml' ? (
              <Metadata
                draft={draft}
                error={errorOf('metadata')}
                url={text('metadata', t('sso.metadataUrl'), draft.metadataUrl, t('sso.urlHelp'))}
                file={metadataFile}
                onWay={(way) => {
                  setDraft({ ...draft, way });
                  setShown((now) => ({ ...now, metadata: undefined }));
                  setRefused(null);
                }}
                onFile={(chosen) => edit('metadata', { ...draft, metadataFile: chosen })}
                onLeave={() => left('metadata')}
              />
            ) : (
              <>
                {text('issuer', t('sso.issuer'), draft.issuer, t('sso.issuerHelp'))}
                {text('clientId', t('sso.clientId'), draft.clientId)}
                {text('clientSecret', t('sso.clientSecret'), draft.clientSecret)}
              </>
            )}
          </div>
          <section className="desk-block">
            <Head title={t(protocol === 'saml' ? 'sso.giveThese' : 'sso.giveThis')} level={3} />
            <ValueRows
              values={ssoOurValues(ours, protocol).map(({ key, value }) => ({
                label: t(key),
                value,
              }))}
            />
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
        </>
      )}
      {protocol == null && changing && (
        <div className="sso-buttons">
          <TextAction label={t('sso.cancel')} onClick={onCancel} />
        </div>
      )}
    </div>
  );
}

/** The metadata by its URL or as its file: one of the two is required. */
function Metadata({
  draft,
  error,
  url,
  file,
  onWay,
  onFile,
  onLeave,
}: {
  draft: SsoDraft;
  error: string | null;
  url: ReactNode;
  file: RefObject<HTMLInputElement | null>;
  onWay: (way: SsoMetadataWay) => void;
  onFile: (chosen: { name: string; xml: string }) => void;
  onLeave: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const ways: { way: SsoMetadataWay; words: string }[] = [
    { way: 'url', words: t('sso.pasteUrl') },
    { way: 'file', words: t('sso.uploadFile') },
  ];

  return (
    <fieldset className="sso-metadata">
      <legend className="desk-label">{t('sso.metadata')}</legend>
      <div className="sso-ways">
        {ways.map((one) => (
          <label key={one.way} className={draft.way === one.way ? 'sso-way is-picked' : 'sso-way'}>
            <input
              type="radio"
              className="sso-way-radio"
              name={`${id}-way`}
              checked={draft.way === one.way}
              onChange={() => onWay(one.way)}
            />
            {one.words}
          </label>
        ))}
      </div>
      {draft.way === 'url' ? (
        url
      ) : (
        <div className="sso-file">
          <input
            ref={file}
            id={`${id}-file`}
            type="file"
            accept=".xml,application/xml,text/xml"
            className="sso-file-input"
            aria-invalid={error != null}
            aria-describedby={error == null ? undefined : `${id}-error`}
            onBlur={onLeave}
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              if (chosen == null) return;
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === 'string')
                  onFile({ name: chosen.name, xml: reader.result });
              };
              reader.readAsText(chosen);
            }}
          />
          <label htmlFor={`${id}-file`} className="button sso-file-label">
            {draft.metadataFile == null ? t('sso.chooseFile') : t('sso.chooseAnother')}
          </label>
          {draft.metadataFile != null && (
            <p className="desk-line is-ink sso-file-name">{draft.metadataFile.name}</p>
          )}
          {error != null && (
            <p id={`${id}-error`} className="desk-error">
              <Glyph name="alert" size={15} weight={2.2} />
              {error}
            </p>
          )}
        </div>
      )}
    </fieldset>
  );
}
