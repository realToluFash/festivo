import {
  type SsoDraft,
  type SsoFaults,
  type SsoFieldKey,
  SSO_FIELDS,
  emptySsoDraft,
  ssoFaultKey,
  ssoFaultsOf,
  ssoInputOf,
  ssoRefusedField,
} from '@soirely/domain';
import { ApiError, type SingleSignOnInput, type SingleSignOnPage } from '@soirely/api-client';
import { setStringAsync } from 'expo-clipboard';
import { type RefObject, useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, SecondaryButton } from './Buttons.tsx';
import { Code } from './DataParts.tsx';
import { Field, focusChecked, focusRefused, keysStayDown, TextField } from './Field.tsx';
import { Line, RowList, TextAction } from './Summary.tsx';
import { Text } from './Text.tsx';

/** The OpenID Connect fields (sc-610), as the app demo's single sign-on draws the form. */
export function SingleSignOnForm({
  ours,
  organisation,
  domains,
  phone,
  note,
  cancels,
  tell,
  onCancel,
  onSave,
}: {
  ours: SingleSignOnPage['ours'];
  organisation: string;
  domains: string;
  phone: boolean;
  note: string | null;
  cancels: boolean;
  tell: (words: string) => void;
  onCancel: () => void;
  onSave: (input: SingleSignOnInput) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<SsoDraft>(emptySsoDraft);
  const [pressed, setPressed] = useState(false);
  const [faults, setFaults] = useState<SsoFaults>({});
  const [refused, setRefused] = useState<{ field: SsoFieldKey; words: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(false);
  const inputs: Record<SsoFieldKey, RefObject<TextInputInstance | null>> = {
    name: useRef<TextInputInstance>(null),
    issuer: useRef<TextInputInstance>(null),
    clientId: useRef<TextInputInstance>(null),
    clientSecret: useRef<TextInputInstance>(null),
  };
  const errorOf = (key: SsoFieldKey) => {
    const fault = faults[key];

    return refused?.field === key ? refused.words : fault == null ? null : t(fault);
  };
  const check = (key: SsoFieldKey, of: SsoDraft) =>
    setFaults((now) => ({ ...now, [key]: ssoFaultKey(of, key) ?? undefined }));
  const edit = (key: SsoFieldKey, next: SsoDraft) => {
    setDraft(next);
    if (refused?.field === key) setRefused(null);
    if (faults[key] != null) check(key, next);
  };

  async function save(): Promise<void> {
    if (saving) return;

    const found = ssoFaultsOf(draft);
    const failing = SSO_FIELDS.find((key) => found[key] != null);
    setPressed(true);
    setFaults(found);
    setRefused(null);
    setFailed(false);
    if (failing != null) {
      focusChecked(inputs[failing]);
      return;
    }

    keysStayDown();
    setSaving(true);
    try {
      await onSave(ssoInputOf(draft));
    } catch (error) {
      setSaving(false);
      const refusal = error instanceof ApiError ? ssoRefusedField(error.problem.violations) : null;
      if (refusal == null) {
        setFailed(true);
        return;
      }
      setRefused(refusal);
      focusRefused(inputs[refusal.field]);
    }
  }

  const field = (
    key: SsoFieldKey,
    label: string,
    options: { help?: string; url?: boolean; last?: boolean } = {},
  ) => {
    const secret = key === 'clientSecret';
    const error = errorOf(key);

    return (
      <Field
        label={label}
        error={error}
        help={options.help}
        labelAction={
          secret
            ? {
                label: t(shown ? 'sso.hide' : 'sso.show'),
                onPress: () => setShown((now) => !now),
                testID: 'sso.secret.show',
              }
            : undefined
        }
      >
        <TextField
          ref={inputs[key]}
          value={draft[key]}
          onChangeText={(value) => edit(key, { ...draft, [key]: value })}
          onBlur={() => {
            if (pressed) check(key, draft);
          }}
          wrong={error != null}
          submitting={saving}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          keyboardType={options.url === true ? 'url' : 'default'}
          secureTextEntry={secret && !shown}
          returnKeyType={options.last === true ? 'done' : 'next'}
          onSubmitEditing={options.last === true ? () => void save() : undefined}
          submitBehavior={options.last === true ? 'submit' : 'blurAndSubmit'}
          accessibilityLabel={label}
          testID={`sso.field.${key}`}
        />
      </Field>
    );
  };

  return (
    <View style={styles.stack}>
      {!cancels && <Line text={t('sso.intro', { domains, organisation })} />}
      {note != null && <Line quiet={false} text={note} />}
      {field('name', t('sso.name'), {
        help: t('sso.nameHelp', { organisation, provider: draft.name.trim() || 'Okta' }),
      })}
      {field('issuer', t('sso.issuer'), { help: t('sso.issuerHelp'), url: true })}
      {field('clientId', t('sso.clientId'))}
      {field('clientSecret', t('sso.clientSecret'), { last: true })}
      <OurValues ours={ours} tell={tell} />
      {failed && <Line quiet={false} text={t('sso.failed')} />}
      <View style={phone ? styles.buttonsPhone : styles.buttons}>
        <PrimaryButton
          label={t('sso.save')}
          busy={saving}
          grow={!phone}
          onPress={() => void save()}
          testID="sso.save"
        />
        <SecondaryButton
          label={t('sso.cancel')}
          off={saving}
          stacked={phone}
          paired={!phone}
          onPress={onCancel}
          testID="sso.cancel"
        />
      </View>
    </View>
  );
}

/** What Soirely gives the provider: each value in the code face, with Copy, which says Copied only once the clipboard has it. */
export function OurValues({
  ours,
  tell,
}: {
  ours: SingleSignOnPage['ours'];
  tell: (words: string) => void;
}) {
  const { t } = useTranslation();
  const values = [{ label: t('sso.redirectUrl'), value: ours.oidc.redirectUrl }];
  const copy = (value: string) => {
    setStringAsync(value).then(
      (done) => tell(t(done === false ? 'sso.copyFailed' : 'sso.copied')),
      () => tell(t('sso.copyFailed')),
    );
  };

  return (
    <View style={styles.values}>
      <Text size={15} weight="bold" accessibilityRole="header">
        {t('sso.giveThis')}
      </Text>
      <RowList
        items={values.map(({ label, value }) => ({
          key: label,
          row: (
            <View style={styles.value}>
              <View style={styles.words}>
                <Text size={14} weight="medium" style={styles.secondary}>
                  {label}
                </Text>
                <Code text={value} size={14} />
              </View>
              <TextAction
                label={t('sso.copy')}
                glyph="copy"
                onPress={() => copy(value)}
                accessibilityLabel={t('sso.copyLabel', { value: label })}
                testID={`sso.copy.${label}`}
              />
            </View>
          ),
        }))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: tokens.spaceLg },
  words: { flex: 1, minWidth: 0, gap: 2 },
  secondary: { color: tokens.colorInkSecondary },
  values: { gap: tokens.spaceXs },
  value: {
    minHeight: tokens.sizeListRow,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceSm,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceSm,
  },
  buttonsPhone: { gap: tokens.spaceSm, paddingTop: tokens.spaceSm },
});
