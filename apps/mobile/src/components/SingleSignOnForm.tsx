import {
  type SsoDraft,
  type SsoMetadataWay,
  type SsoFaults,
  type SsoFieldKey,
  type SsoProtocol,
  emptySsoDraft,
  ssoFaultKey,
  ssoFaultsOf,
  ssoFieldsOf,
  ssoInputOf,
  ssoOurValues,
  ssoRefusedField,
} from '@soirely/domain';
import { ApiError, type SingleSignOnInput, type SingleSignOnPage } from '@soirely/api-client';
import { setStringAsync } from 'expo-clipboard';
import { File } from 'expo-file-system';
import { type ReactNode, type RefObject, useRef, useState } from 'react';
import { Pressable, StyleSheet, type TextInputInstance, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useFieldRefusal } from '../kit/fieldRefusal.ts';
import { pickedName } from '../kit/pickedName.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, SecondaryButton } from './Buttons.tsx';
import { Code } from './DataParts.tsx';
import { Field, focusChecked, focusRefused, keysStayDown, TextField } from './Field.tsx';
import { RadioMark } from './RadioMark.tsx';
import { Line, RowList, TextAction } from './Summary.tsx';
import { Text } from './Text.tsx';

/** Pick SAML 2.0 or OpenID Connect, then its fields; SAML metadata by its URL or as the file the Owner picks. */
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
  const [, reportRefusal, errorAttempt] = useFieldRefusal<void>(undefined);
  const [faults, setFaults] = useState<SsoFaults>({});
  const [refused, setRefused] = useState<{ field: SsoFieldKey; words: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(false);
  const inputs: Record<SsoFieldKey, RefObject<TextInputInstance | null>> = {
    name: useRef<TextInputInstance>(null),
    metadata: useRef<TextInputInstance>(null),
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
    const failing = ssoFieldsOf(draft.protocol).find((key) => found[key] != null);
    setPressed(true);
    setFaults(found);
    setRefused(null);
    setFailed(false);
    if (failing != null) {
      reportRefusal();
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
      reportRefusal();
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
        errorAttempt={errorAttempt}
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
          value={key === 'metadata' ? draft.metadataUrl : draft[key]}
          onChangeText={(value) =>
            edit(
              key,
              key === 'metadata' ? { ...draft, metadataUrl: value } : { ...draft, [key]: value },
            )
          }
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
      <Text size={15} weight="bold" accessibilityRole="header">
        {t('sso.protocol')}
      </Text>
      <ProtocolCards
        picked={draft.protocol}
        off={saving}
        onPick={(protocol) => {
          setDraft((now) => ({ ...now, protocol }));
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
            <Metadata
              draft={draft}
              error={errorOf('metadata')}
              errorAttempt={errorAttempt}
              busy={saving}
              onWay={(way) => {
                setDraft((now) => ({ ...now, way }));
                setFaults((now) => ({ ...now, metadata: undefined }));
                if (refused?.field === 'metadata') setRefused(null);
              }}
              onFile={(metadataFile) => edit('metadata', { ...draft, metadataFile })}
              url={field('metadata', t('sso.metadataUrl'), {
                help: t('sso.urlHelp'),
                url: true,
                last: true,
              })}
            />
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

/** The provider's metadata: its URL, or the .xml file picked from the device and read here, sent as the web sends it. */
function Metadata({
  draft,
  error,
  errorAttempt,
  busy,
  onWay,
  onFile,
  url,
}: {
  draft: SsoDraft;
  error: string | null;
  errorAttempt?: unknown;
  busy: boolean;
  onWay: (way: SsoMetadataWay) => void;
  onFile: (file: { name: string; xml: string }) => void;
  url: ReactNode;
}) {
  const { t } = useTranslation();
  const ways = { url: t('sso.pasteUrl'), file: t('sso.uploadFile') };
  const pick = async () => {
    const picked = await File.pickFileAsync({ mimeTypes: ['application/xml', 'text/xml'] });
    if (picked.canceled) return;
    onFile({ name: pickedName(picked.result), xml: await picked.result.text() });
  };

  return (
    <View style={styles.metadata}>
      <Text size={tokens.typeButton.size} weight="medium">
        {t('sso.metadata')}
      </Text>
      <View accessibilityRole="radiogroup" style={styles.ways}>
        {(['url', 'file'] as const).map((way) => (
          <Pressable
            key={way}
            onPress={() => onWay(way)}
            disabled={busy}
            accessibilityRole="radio"
            accessibilityState={{ checked: draft.way === way, disabled: busy }}
            accessibilityLabel={ways[way]}
            style={({ pressed }) => [styles.way, pressed && styles.pressed]}
            testID={`sso.way.${way}`}
          >
            <RadioMark on={draft.way === way} />
            <Text size={15} weight="semibold" accessible={false}>
              {ways[way]}
            </Text>
          </Pressable>
        ))}
      </View>
      {draft.way === 'url' ? (
        url
      ) : (
        <Field label={ways.file} error={error} errorAttempt={errorAttempt}>
          <View style={styles.file}>
            {draft.metadataFile != null && <Code text={draft.metadataFile.name} size={15} />}
            <TextAction
              label={t(draft.metadataFile == null ? 'sso.chooseFile' : 'sso.chooseAnother')}
              glyph="clipboard"
              off={busy}
              onPress={() => void pick().catch(() => undefined)}
              testID="sso.file"
            />
          </View>
        </Field>
      )}
    </View>
  );
}

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** How the provider connects: SAML 2.0 or OpenID Connect, each a card with its line. */
function ProtocolCards({
  picked,
  off,
  onPick,
}: {
  picked: SsoProtocol | null;
  off: boolean;
  onPick: (protocol: SsoProtocol) => void;
}) {
  const { t } = useTranslation();

  return (
    <View accessibilityRole="radiogroup" style={styles.cards}>
      {(['saml', 'oidc'] as const).map((protocol) => {
        const on = picked === protocol;
        const title = t(protocol === 'saml' ? 'sso.saml' : 'sso.oidc');
        const line = t(protocol === 'saml' ? 'sso.samlLine' : 'sso.oidcLine');

        return (
          <Pressable
            key={protocol}
            onPress={() => onPick(protocol)}
            disabled={off}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled: off }}
            accessibilityLabel={`${title}. ${line}`}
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
                {title}
              </Text>
              <Text size={14} weight="medium" accessible={false} style={styles.secondary}>
                {line}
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
  protocol: SsoProtocol;
  tell: (words: string) => void;
}) {
  const { t } = useTranslation();
  const values = ssoOurValues(ours, protocol).map(({ key, value }) => ({ label: t(key), value }));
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
  pressed: { opacity: tokens.opacityPressed },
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
