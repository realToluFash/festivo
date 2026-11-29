import { ApiError, type SingleSignOnInput, type SingleSignOnPage } from '@soirely/api-client';
import { setStringAsync } from 'expo-clipboard';
import { File } from 'expo-file-system';
import { type ReactNode, type RefObject, useRef, useState } from 'react';
import { Pressable, StyleSheet, type TextInputInstance, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import {
  type Draft,
  type Faults,
  type FieldKey,
  emptyDraft,
  faultKey,
  faultsOf,
  fieldsOf,
  inputOf,
  ourValues,
  refusedField,
} from '../kit/singleSignOn.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, SecondaryButton } from './Buttons.tsx';
import { Code } from './DataParts.tsx';
import { Field, focusChecked, focusRefused, keysStayDown, TextField } from './Field.tsx';
import { RadioMark } from './RadioMark.tsx';
import { Line, RowList, TextAction } from './Summary.tsx';
import { Text } from './Text.tsx';

type InputKey = 'name' | 'url' | 'issuer' | 'clientId' | 'clientSecret';

/** Pick SAML or OpenID Connect, then its fields (sc-610), as the app demo's single sign-on draws the form. */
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
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [pressed, setPressed] = useState(false);
  const [faults, setFaults] = useState<Faults>({});
  const [refused, setRefused] = useState<{ field: FieldKey; words: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(false);
  const inputs: Record<InputKey, RefObject<TextInputInstance | null>> = {
    name: useRef<TextInputInstance>(null),
    url: useRef<TextInputInstance>(null),
    issuer: useRef<TextInputInstance>(null),
    clientId: useRef<TextInputInstance>(null),
    clientSecret: useRef<TextInputInstance>(null),
  };
  const inputOfField = (key: FieldKey) =>
    key === 'metadata' ? (draft.way === 'url' ? inputs.url : null) : inputs[key];
  const errorOf = (key: FieldKey) => {
    const fault = faults[key];

    return refused?.field === key ? refused.words : fault == null ? null : t(fault);
  };
  const check = (key: FieldKey, of: Draft) =>
    setFaults((now) => ({ ...now, [key]: faultKey(of, key) ?? undefined }));
  const edit = (key: FieldKey, next: Draft) => {
    setDraft(next);
    if (refused?.field === key) setRefused(null);
    if (faults[key] != null) check(key, next);
  };

  async function save(): Promise<void> {
    if (saving || draft.protocol == null) return;

    const found = faultsOf(draft);
    const failing = fieldsOf(draft.protocol).find((key) => found[key] != null);
    setPressed(true);
    setFaults(found);
    setRefused(null);
    setFailed(false);
    if (failing != null) {
      const input = inputOfField(failing);
      if (input != null) focusChecked(input);
      return;
    }

    keysStayDown();
    setSaving(true);
    try {
      await onSave(inputOf(draft, draft.protocol));
    } catch (error) {
      setSaving(false);
      const refusal = error instanceof ApiError ? refusedField(error) : null;
      if (refusal == null) {
        setFailed(true);
        return;
      }
      setRefused(refusal);
      const input = inputOfField(refusal.field);
      if (input != null) focusRefused(input);
    }
  }

  async function choose(): Promise<void> {
    try {
      const { result } = await File.pickFileAsync({ mimeTypes: ['application/xml', 'text/xml'] });
      if (result == null) return;
      edit('metadata', { ...draft, file: { name: result.name, xml: await result.text() } });
    } catch {
      setFailed(true);
    }
  }

  const field = (
    key: InputKey,
    label: string,
    options: { help?: string; url?: boolean; last?: boolean } = {},
  ) => {
    const named: FieldKey = key === 'url' ? 'metadata' : key;
    const secret = key === 'clientSecret';
    const error = errorOf(named);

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
          onChangeText={(value) => edit(named, { ...draft, [key]: value })}
          onBlur={() => {
            if (pressed) check(named, draft);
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
      <Text size={15} weight="bold" accessibilityRole="header">
        {t('sso.protocol')}
      </Text>
      <ProtocolCards
        picked={draft.protocol}
        off={saving}
        onPick={(protocol) => {
          setDraft({ ...draft, protocol });
          setPressed(false);
          setFaults({});
          setRefused(null);
        }}
      />
      {draft.protocol != null && (
        <>
          {field('name', t('sso.name'), {
            help: t('sso.nameHelp', { organisation, provider: draft.name.trim() || 'Okta' }),
          })}
          {draft.protocol === 'saml' ? (
            <View style={styles.metadata}>
              <Text size={tokens.typeButton.size} weight="medium">
                {t('sso.metadata')}
              </Text>
              <View accessibilityRole="radiogroup" style={styles.ways}>
                {(['url', 'file'] as const).map((way) => {
                  const label = t(way === 'url' ? 'sso.pasteUrl' : 'sso.uploadFile');

                  return (
                    <Pressable
                      key={way}
                      onPress={() => {
                        setDraft({ ...draft, way });
                        setFaults((now) => ({ ...now, metadata: undefined }));
                        setRefused(null);
                      }}
                      disabled={saving}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: draft.way === way, disabled: saving }}
                      accessibilityLabel={label}
                      style={({ pressed: down }) => [styles.way, down && styles.pressed]}
                      testID={`sso.way.${way}`}
                    >
                      <RadioMark on={draft.way === way} />
                      <Text size={15} weight="semibold" accessible={false}>
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {draft.way === 'url' ? (
                field('url', t('sso.metadataUrl'), {
                  help: t('sso.urlHelp'),
                  url: true,
                  last: true,
                })
              ) : (
                <Field label={t('sso.uploadFile')} error={errorOf('metadata')}>
                  <View style={styles.file}>
                    {draft.file != null && <Code text={draft.file.name} size={15} />}
                    <TextAction
                      label={t(draft.file == null ? 'sso.chooseFile' : 'sso.chooseAnother')}
                      glyph="clipboard"
                      off={saving}
                      onPress={() => void choose()}
                      testID="sso.file"
                    />
                  </View>
                </Field>
              )}
            </View>
          ) : (
            <>
              {field('issuer', t('sso.issuer'), { help: t('sso.issuerHelp'), url: true })}
              {field('clientId', t('sso.clientId'))}
              {field('clientSecret', t('sso.clientSecret'), { last: true })}
            </>
          )}
          <OurValues ours={ours} protocol={draft.protocol} tell={tell} />
          {failed && <Line quiet={false} text={t('sso.failed')} />}
        </>
      )}
      {(draft.protocol != null || cancels) && (
        <View style={phone ? styles.buttonsPhone : styles.buttons}>
          {draft.protocol != null && (
            <PrimaryButton
              label={t('sso.save')}
              busy={saving}
              grow={!phone}
              onPress={() => void save()}
              testID="sso.save"
            />
          )}
          <SecondaryButton
            label={t('sso.cancel')}
            off={saving}
            stacked={phone}
            paired={!phone}
            onPress={onCancel}
            testID="sso.cancel"
          />
        </View>
      )}
    </View>
  );
}

/** The two ways a provider connects, as two radio cards. */
function ProtocolCards({
  picked,
  off,
  onPick,
}: {
  picked: Draft['protocol'];
  off: boolean;
  onPick: (protocol: 'saml' | 'oidc') => void;
}) {
  const { t } = useTranslation();

  return (
    <View accessibilityRole="radiogroup" style={styles.cards}>
      {(['saml', 'oidc'] as const).map((protocol) => {
        const on = picked === protocol;

        return (
          <Pressable
            key={protocol}
            onPress={() => onPick(protocol)}
            disabled={off}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled: off }}
            accessibilityLabel={`${t(`sso.${protocol}`)}. ${t(`sso.${protocol}Line`)}`}
            style={({ pressed }) => [
              styles.card,
              on && styles.cardOn,
              pressed && !off && styles.pressed,
            ]}
            testID={`sso.protocol.${protocol}`}
          >
            <View style={styles.radio} {...hidden}>
              <RadioMark on={on} />
            </View>
            <View style={styles.words}>
              <Text size={16} weight="semibold" accessible={false}>
                {t(`sso.${protocol}`)}
              </Text>
              <Text size={14} weight="medium" accessible={false} style={styles.secondary}>
                {t(`sso.${protocol}Line`)}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** What Soirely gives the provider: each value in the code face, with Copy, which says Copied only once the clipboard has it. */
export function OurValues({
  ours,
  protocol,
  tell,
}: {
  ours: SingleSignOnPage['ours'];
  protocol: 'saml' | 'oidc';
  tell: (words: string) => void;
}) {
  const { t } = useTranslation();
  const values = ourValues(ours, protocol, t);
  const copy = (value: string) => {
    setStringAsync(value).then(
      (done) => tell(t(done === false ? 'sso.copyFailed' : 'sso.copied')),
      () => tell(t('sso.copyFailed')),
    );
  };

  return (
    <View style={styles.values}>
      <Text size={15} weight="bold" accessibilityRole="header">
        {t(protocol === 'saml' ? 'sso.giveThese' : 'sso.giveThis')}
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

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

const styles = StyleSheet.create({
  stack: { gap: tokens.spaceLg },
  cards: { gap: tokens.spaceSm },
  card: {
    minHeight: tokens.sizeHit + tokens.spaceXl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingHorizontal: tokens.spaceLg,
    paddingVertical: tokens.spaceMd,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorCard,
  },
  cardOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccentTint },
  radio: { alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1, minWidth: 0, gap: 2 },
  secondary: { color: tokens.colorInkSecondary },
  pressed: { opacity: tokens.opacityPressed },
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
  metadata: { gap: tokens.spaceXs },
  ways: { flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.spaceXl },
  way: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
  },
  file: { gap: tokens.spaceXxs, alignItems: 'flex-start' },
});
