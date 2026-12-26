import {
  type DeletionAct,
  type DeletionView,
  type OwnedOrganisation,
  type Provider,
  deletionView,
} from '@soirely/api-client';
import { roleName } from '@soirely/domain';
import { openBrowserAsync } from 'expo-web-browser';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, type TextInputInstance, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import {
  APPLE_STEPS,
  type AccountDeletion,
  deletionWords,
  useAccountDeletion,
} from '../accountDeletion.ts';
import { api } from '../api.ts';
import { config } from '../config.ts';
import { hostDeletion } from '../deletionAsked.ts';
import { currentLocale } from '../i18n/index.ts';
import { legalAddress } from '../kit/legalAddress.ts';
import { useLayout } from '../layout/useLayout.ts';
import { passkeysHere } from '../passkey.ts';
import { PROVIDER_NAMES } from '../providerSignIn.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, SecondaryButton } from './Buttons.tsx';
import { CodeField, Field, FieldError, focusChecked, keysStayDown } from './Field.tsx';
import { Notice } from './Notice.tsx';
import { type Candidate, DeleteScreen, TransferScreen } from './OrganisationOwnership.tsx';
import { PasswordField } from './PasswordField.tsx';
import { ProviderButton } from './ProviderSignIn.tsx';
import type { ScreenReaderTarget } from './screenReaderFocus.ts';
import {
  FocusedScreen,
  Line,
  Row,
  RowList,
  RowShapes,
  Section,
  SectionFailed,
  TextAction,
} from './Summary.tsx';
import { Text } from './Text.tsx';

/** Your account's last section: a quiet way in, never red (sc-206806). */
export function DeleteSection({
  checking = false,
  onOpen,
  opener,
}: {
  checking?: boolean;
  onOpen: () => void;
  opener: RefObject<ViewInstance | null>;
}) {
  const { t } = useTranslation();

  return (
    <Section title={t('deleteAccount.section')}>
      <TextAction
        ref={opener}
        label={t('deleteAccount.wayIn')}
        consequence={t('deleteAccount.wayInLine')}
        checking={checking ? t('deleteAccount.loading') : null}
        onPress={onOpen}
        testID="account.delete"
      />
    </Section>
  );
}

export type StepTyped = Record<string, string>;

export interface DrawnField {
  key: string;
  label: string;
  secret: boolean;
  help?: string | null;
  error: string | null;
}

/** One step in words, whoever decided it: the account's own deletion, or the demo's sample. */
export interface DrawnStep<Act extends string = string> {
  at: string;
  title: string;
  lines: readonly string[];
  notice: { title: string; body?: string | null } | null;
  facts: readonly string[];
  link: { words: string; to: string; onPress: () => void } | null;
  fields: readonly DrawnField[];
  providers: readonly Provider[];
  verb: string | null;
  busy: boolean;
  quiet: readonly { act: Act; label: string; off?: boolean }[];
  help: string | null;
}

/** Every step over the page it was opened from, on one focused screen. */
export function DeleteStep<Act extends string>({
  step,
  turn,
  opener,
  onAct,
  onProvider,
  onKeep,
  keepsTyped,
  toast = null,
  organisations,
}: {
  step: DrawnStep<Act>;
  /** One more with each answered press: the first wrong field takes the focus again. */
  turn: number;
  opener: RefObject<ScreenReaderTarget | null>;
  onAct: (act: Act | 'continue', typed: StepTyped) => void;
  onProvider: (provider: Provider) => void;
  onKeep: () => void;
  keepsTyped: (act: Act | 'continue') => boolean;
  toast?: { words: string; onClose: () => void } | null;
  /** The organisations' rows, which take the lines' place. */
  organisations: ReactNode;
}) {
  const typed = useRef<StepTyped>({});
  const [emptied, setEmptied] = useState(0);
  const { at, busy } = step;
  const confirm = at === 'confirm';
  const wrong = Math.max(
    0,
    step.fields.findIndex((field) => field.error != null),
  );

  useEffect(() => {
    typed.current = {};
  }, [at]);

  const go = (act: Act | 'continue') => {
    keysStayDown();
    onAct(act, typed.current);
    if (keepsTyped(act)) return;
    typed.current = {};
    setEmptied((count) => count + 1);
  };

  return (
    <FocusedScreen
      open
      title={step.title}
      verb={
        confirm || step.verb == null
          ? null
          : {
              label: step.verb,
              on: !busy,
              onPress: () => go('continue'),
              testID: 'delete.continue',
            }
      }
      cancels={!confirm}
      waits={busy}
      onCancel={onKeep}
      cancelTestID="delete.cancel"
      opener={opener}
      toTop={turn}
      toast={toast}
      testID="delete.screen"
    >
      {step.notice != null && (
        <Notice
          tone="attention"
          mark="!"
          title={step.notice.title}
          {...(step.notice.body == null ? {} : { body: step.notice.body })}
          answer={turn}
        />
      )}
      {step.facts.length > 0 && <Facts facts={step.facts} />}
      {organisations == null && step.lines.map((line) => <Line key={line} text={line} />)}
      <StepLink link={step.link} />
      {organisations}
      {step.fields.map((field, index) => (
        <StepField
          key={`${at}.${field.key}.${emptied}`}
          field={field}
          recovery={at === 'second'}
          busy={busy}
          turn={turn}
          first={index === wrong}
          onType={(text) => {
            typed.current = { ...typed.current, [field.key]: text };
          }}
          onDone={() => go('continue')}
        />
      ))}
      {step.providers.map((provider) => (
        <ProviderChoice
          key={provider}
          provider={provider}
          busy={busy}
          onPress={() => onProvider(provider)}
        />
      ))}
      {confirm ? (
        <Answers
          verb={step.verb ?? ''}
          busy={busy}
          onKeep={onKeep}
          onDelete={() => go('continue')}
        />
      ) : (
        step.quiet.length > 0 && (
          <View style={styles.quiet}>
            {step.quiet.map((each) => (
              <TextAction
                key={each.act}
                label={each.label}
                wraps
                figures
                off={each.off === true || busy}
                onPress={() => go(each.act)}
                testID={`delete.${each.act}`}
              />
            ))}
          </View>
        )
      )}
      {step.help != null && <Line text={step.help} />}
    </FocusedScreen>
  );
}

function ProviderChoice({
  provider,
  busy,
  onPress,
}: {
  provider: Provider;
  busy: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();

  return (
    <ProviderButton
      provider={provider}
      label={t('waysCard.continueWith', { provider: PROVIDER_NAMES[provider] })}
      onPress={onPress}
      busy={busy}
      testID={`delete.provider.${provider}`}
    />
  );
}

function Facts({ facts }: { facts: readonly string[] }) {
  return (
    <View style={styles.facts}>
      {facts.map((fact) => (
        <View key={fact} style={styles.fact}>
          <View style={styles.dot} />
          <Text size={17} style={styles.grow}>
            {fact}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function StepLink({ link }: { link: DrawnStep<string>['link'] }) {
  if (link == null) return null;

  return (
    <TextAction label={link.words} wraps onPress={link.onPress} testID={`delete.link.${link.to}`} />
  );
}

function StepField({
  field,
  recovery,
  busy,
  turn,
  first,
  onType,
  onDone,
}: {
  field: DrawnField;
  recovery: boolean;
  busy: boolean;
  turn: number;
  first: boolean;
  onType: (text: string) => void;
  onDone: () => void;
}) {
  const input = useRef<TextInputInstance>(null);
  const wrong = field.error != null;

  useEffect(() => {
    if (turn > 0 && wrong && first) focusChecked(input);
  }, [turn, wrong, first]);

  const shared = {
    ref: input,
    wrong,
    submitting: busy,
    onChangeText: onType,
    returnKeyType: 'done' as const,
    onSubmitEditing: onDone,
    submitBehavior: 'submit' as const,
    testID: `delete.${field.key}`,
  };

  return (
    <Field
      label={field.label}
      error={field.error}
      errorAttempt={turn}
      {...(field.help == null ? {} : { help: field.help })}
    >
      {field.secret ? (
        <PasswordField
          {...shared}
          accessibilityLabel={field.label}
          autoComplete={field.key === 'newPassword' ? 'new-password' : 'current-password'}
          textContentType={field.key === 'newPassword' ? 'newPassword' : 'password'}
        />
      ) : (
        <CodeField
          {...shared}
          accessibilityLabel={field.label}
          takesRecoveryCode={recovery}
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
        />
      )}
    </Field>
  );
}

/** The two answers: side by side on a tablet with the way back first, stacked on a phone with it last. */
function Answers({
  verb,
  busy,
  onKeep,
  onDelete,
}: {
  verb: string;
  busy: boolean;
  onKeep: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const { kind } = useLayout();
  const phone = kind === 'phone';
  const keep = (
    <PrimaryButton
      key="keep"
      label={t('deleteAccount.keep')}
      off={busy}
      onPress={onKeep}
      testID="delete.keep"
    />
  );
  const remove = (
    <SecondaryButton
      key="delete"
      label={verb}
      off={busy}
      stacked
      onPress={onDelete}
      testID="delete.go"
    />
  );

  return (
    <View style={phone ? styles.stack : styles.pair}>
      {(phone ? [remove, keep] : [keep, remove]).map((button) => (
        <View key={button.key} style={phone ? undefined : styles.grow}>
          {button}
        </View>
      ))}
    </View>
  );
}

/** In the root layout, for a sheet that has closed by the time its flow opens. */
export function HostedDeletion() {
  const deletion = useAccountDeletion();
  const opener = useRef<ScreenReaderTarget | null>(null);
  const { open } = deletion;

  useEffect(
    () =>
      hostDeletion((asked) => {
        opener.current = asked.current;
        open();
      }),
    [open],
  );

  return <DeleteFlow deletion={deletion} opener={opener} />;
}

/** The account's own deletion, drawn while there is one. */
export function DeleteFlow({
  deletion,
  opener,
}: {
  deletion: AccountDeletion;
  opener: RefObject<ScreenReaderTarget | null>;
}) {
  const drawn = useDrawnStep(deletion.state);
  if (deletion.state == null || drawn == null || drawn.at === 'receipt') return null;

  return (
    <DeleteStep<DeletionAct>
      step={drawn}
      turn={deletion.state.turn}
      opener={opener}
      onAct={deletion.act}
      onProvider={(provider) => deletion.act(provider, {})}
      onKeep={deletion.keep}
      keepsTyped={(act) => act === 'continue' || act === 'help'}
      organisations={
        drawn.at === 'orgs' ? <Organisations deletion={deletion} lines={drawn.lines} /> : null
      }
    />
  );
}

export function useDrawnStep(state: AccountDeletion['state']): DrawnStep<DeletionAct> | null {
  const { t } = useTranslation();
  if (state == null) return null;
  const view = deletionView(state, passkeysHere());
  const say = (phrase: DeletionView['title']) => deletionWords(phrase, t);

  return {
    at: state.step.at,
    title: say(view.title),
    lines: view.lines.map(say),
    notice:
      view.notice == null
        ? null
        : {
            title: say(view.notice.title),
            body: view.notice.body == null ? null : say(view.notice.body),
          },
    facts: view.facts.map(say),
    link: view.link == null ? null : { ...LINKS[view.link], words: t(LINKS[view.link].key) },
    fields: view.fields.map((field) => ({
      key: field.key,
      label: say(field.label),
      secret: field.secret,
      help: field.help == null ? null : say(field.help),
      error:
        field.error == null ? null : 'said' in field.error ? field.error.said : say(field.error),
    })),
    providers: view.providers,
    verb: view.verb == null ? null : say(view.verb),
    busy: state.busy,
    quiet: view.quiet.map((each) => ({ ...each, label: say(each.label) })),
    help: view.help ? t('deleteAccount.write', { address: config.privacyAddress }) : null,
  };
}

const appleSteps = () => void Linking.openURL(APPLE_STEPS).catch(() => undefined);

const LINKS = {
  privacy: {
    key: 'deleteAccount.links.privacy',
    to: 'privacy',
    onPress: () =>
      void openBrowserAsync(
        `${legalAddress(config.webBaseUrl, 'privacy', currentLocale())}#how-long-we-keep-it`,
      ).catch(() => undefined),
  },
  apple: { key: 'deleteAccount.links.apple', to: 'apple', onPress: appleSteps },
  appleRemove: { key: 'deleteAccount.links.appleRemove', to: 'apple', onPress: appleSteps },
} as const;

type Opened =
  | { org: OwnedOrganisation; which: 'transfer'; candidates: readonly Candidate[] }
  | { org: OwnedOrganisation; which: 'delete' };

function Organisations({
  deletion,
  lines,
}: {
  deletion: AccountDeletion;
  lines: readonly string[];
}) {
  const { t } = useTranslation();
  const { flow, state, act } = deletion;
  const [open, setOpen] = useState<Opened | null>(null);
  const [reading, setReading] = useState<{ id: string; failed: boolean } | null>(null);
  const opener = useRef<ViewInstance>(null);
  const step = state?.step;
  if (flow == null || state == null || step?.at !== 'orgs') return null;
  if (step.load === 'loading') return <RowShapes count={2} words={t('deleteAccount.loading')} />;
  if (step.load === 'failed')
    return (
      <SectionFailed
        title={t('deleteAccount.organisations')}
        line={t('deleteAccount.loadFailed')}
        onRetry={() => act('retry', {})}
        testID="delete.orgs.failed"
      />
    );

  const proof = flow.proof();
  const close = () => setOpen(null);
  const settle = (how: 'transferred' | 'deleted') => {
    if (open != null) flow.settled(open.org.id, how);
    close();
  };

  async function transfer(org: OwnedOrganisation): Promise<void> {
    if (reading?.failed === false) return;
    setReading({ id: org.id, failed: false });
    try {
      const active = await api.everyMember(org.id, 'active');
      setReading(null);
      setOpen({
        org,
        which: 'transfer',
        candidates: active
          .filter((one) => !one.self)
          .map((one) => ({ id: one.id, name: one.user.name, role: roleName(t, one.role) })),
      });
    } catch {
      setReading({ id: org.id, failed: true });
    }
  }

  return (
    <View ref={opener} style={styles.stack}>
      {lines.map((line) => (
        <Line key={line} text={line} />
      ))}
      <RowList
        items={state.owned.map((org) => ({
          key: org.id,
          row: (
            <OrganisationRow
              org={org}
              missed={step.missed === org.id ? state.turn : null}
              reading={reading?.id === org.id ? reading : null}
              onTransfer={() => void transfer(org)}
              onDelete={() => setOpen({ org, which: 'delete' })}
            />
          ),
        }))}
      />
      {open?.which === 'transfer' && (
        <TransferScreen
          open
          organisation={open.org}
          calls={api}
          candidates={open.candidates}
          via="password"
          standing={
            proof == null
              ? null
              : {
                  proof,
                  onExpired: () => {
                    close();
                    flow.expired();
                  },
                }
          }
          opener={opener}
          onClose={close}
          onDone={() => settle('transferred')}
        />
      )}
      {open?.which === 'delete' && (
        <DeleteScreen
          open
          organisation={open.org}
          calls={api}
          onlyOwner
          opener={opener}
          onClose={close}
          onDeleted={() => settle('deleted')}
        />
      )}
    </View>
  );
}

export function OrganisationRow({
  org,
  missed,
  reading = null,
  onTransfer,
  onDelete,
}: {
  org: OwnedOrganisation;
  missed: number | null;
  reading?: { failed: boolean } | null;
  onTransfer: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const organisation = org.name;
  const counts = [
    t('ownership.events', { count: org.events }),
    t('ownership.guests', { count: org.guests }),
    t('ownership.members', { count: org.members }),
  ].join(' · ');

  return (
    <View>
      <Row
        title={organisation}
        tag={org.done == null ? null : { kind: 'yes', word: t(`deleteAccount.${org.done}`) }}
        line={org.done === 'deleted' ? undefined : counts}
      />
      {missed != null && org.done == null && (
        <FieldError message={t('deleteAccount.missed', { organisation })} answer={missed} />
      )}
      {org.done == null && !org.canTransfer && <Line size={14} text={t('deleteAccount.noHeir')} />}
      {org.done == null && (
        <View style={styles.acts}>
          {org.canTransfer && (
            <TextAction
              label={t('deleteAccount.transfer')}
              accessibilityLabel={t('deleteAccount.transferNamed', { organisation })}
              checking={reading?.failed === false ? t('deleteAccount.loading') : null}
              onPress={onTransfer}
              testID={`delete.${org.id}.transfer`}
            />
          )}
          <TextAction
            label={t('deleteAccount.deleteOrganisation')}
            accessibilityLabel={t('deleteAccount.deleteNamed', { organisation })}
            onPress={onDelete}
            testID={`delete.${org.id}.delete`}
          />
        </View>
      )}
      {reading?.failed === true && <FieldError message={t('ownership.failed')} answer={reading} />}
    </View>
  );
}

const styles = StyleSheet.create({
  facts: { gap: tokens.spaceSm },
  fact: { flexDirection: 'row', gap: tokens.spaceMd },
  dot: {
    width: 6,
    height: 6,
    marginTop: 9,
    borderRadius: 3,
    backgroundColor: tokens.colorInkSecondary,
  },
  grow: { flex: 1 },
  quiet: { alignItems: 'flex-start' },
  stack: { gap: tokens.spaceMd },
  pair: { flexDirection: 'row', gap: tokens.spaceMd },
  acts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.spaceXl },
});
