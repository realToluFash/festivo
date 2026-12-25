import { router } from 'expo-router';
import { type ComponentRef, type RefObject, useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, type TextInputInstance, View } from 'react-native';

import { PrimaryButton, SecondaryButton } from '../../components/Buttons.tsx';
import {
  CodeField,
  Field,
  FieldError,
  focusChecked,
  keysStayDown,
} from '../../components/Field.tsx';
import { Notice } from '../../components/Notice.tsx';
import { PasswordField } from '../../components/PasswordField.tsx';
import { ProviderButton } from '../../components/ProviderSignIn.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import {
  FocusedScreen,
  Line,
  Row,
  RowList,
  RowShapes,
  Section,
  SectionFailed,
  TextAction,
} from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { OnlyOwnerDelete, TransferFirst } from './DeleteOrganisation.tsx';
import {
  APPLE_STEPS,
  type Act,
  type FieldView,
  type Flow,
  type Owned,
  type Typed,
  type View as Step,
  W,
  countsOf,
  goesWith,
  keepsTyped,
  missedLine,
  receiptOf,
  sorted,
  viewOf,
} from './deleteAccountModel.ts';
import type { Deletion } from './useDeletion.ts';

type Opener = RefObject<ScreenReaderTarget | null>;

/** Your account's last section: a quiet way in, never red (sc-206806). */
export function DeleteSection({
  onOpen,
  opener,
}: {
  onOpen: () => void;
  opener: RefObject<ComponentRef<typeof View> | null>;
}) {
  return (
    <Section title={W.section}>
      <TextAction
        ref={opener}
        label={W.wayIn}
        consequence={W.wayInLine}
        onPress={onOpen}
        testID="account.delete"
      />
    </Section>
  );
}

/** For somebody signed in with only a phone number: quieter than Sign out, and under a rule away from it. */
export function DeleteWay({
  onOpen,
  opener,
}: {
  onOpen: () => void;
  opener: RefObject<ComponentRef<typeof View> | null> | null;
}) {
  return (
    <View style={styles.way}>
      <TextAction ref={opener} label={W.wayIn} plain onPress={onOpen} testID="delete.way" />
    </View>
  );
}

/** Every step over the page it was opened from, on one focused screen. */
export function DeleteFlow({ deletion, opener }: { deletion: Deletion; opener: Opener }) {
  const { flow, act, turn } = deletion;
  const typed = useRef<Typed>({});
  const [told, setTold] = useState<string | null>(null);
  const at = flow?.step.at;
  const [emptied, setEmptied] = useState(0);
  const receipt = flow == null ? 'receipt' : receiptOf(flow.who);

  useEffect(() => {
    if (at === 'receipt') router.replace(`/demo/delete-account?state=${receipt}`);
  }, [at, receipt]);

  useEffect(() => {
    typed.current = {};
  }, [at]);

  if (flow == null || at === 'receipt') return null;

  const view = viewOf(flow);
  const confirm = at === 'confirm';
  const wrong = Math.max(
    0,
    view.fields.findIndex((field) => field.error != null),
  );
  const go = (which: Act) => {
    keysStayDown();
    act(which, typed.current);
    if (keepsTyped(which)) return;
    typed.current = {};
    setEmptied((count) => count + 1);
  };

  return (
    <FocusedScreen
      open
      title={view.title}
      verb={
        confirm || view.verb == null
          ? null
          : {
              label: view.verb.label,
              on: true,
              onPress: () => go('continue'),
              testID: 'delete.continue',
            }
      }
      cancels={!confirm}
      waits={view.verb?.busy === true}
      onCancel={() => act('keep')}
      cancelTestID="delete.cancel"
      opener={opener}
      toTop={turn}
      toast={told == null ? null : { words: told, onClose: () => setTold(null) }}
      testID="delete.screen"
    >
      {view.notice != null && (
        <Notice
          tone="attention"
          mark="!"
          title={view.notice.title}
          {...(view.notice.body == null ? {} : { body: view.notice.body })}
          answer={turn}
        />
      )}
      {view.facts.length > 0 && <Facts facts={view.facts} />}
      {at !== 'orgs' && view.lines.map((line) => <Line key={line} text={line} />)}
      <StepLink
        view={view}
        onPrivacy={() =>
          setTold('Demo: the Privacy notice opens in the browser, at How long we keep it.')
        }
      />
      {at === 'orgs' && <Organisations deletion={deletion} flow={flow} view={view} />}
      {view.fields.map((field, index) => (
        <StepField
          key={`${at}.${field.key}.${emptied}`}
          field={field}
          recovery={at === 'second'}
          turn={turn}
          first={index === wrong}
          onType={(text) => {
            typed.current = { ...typed.current, [field.key]: text };
          }}
          onDone={() => go('continue')}
        />
      ))}
      {view.provider != null && (
        <ProviderButton
          provider={view.provider}
          label={view.provider === 'apple' ? 'Continue with Apple' : 'Continue with Google'}
          onPress={() => go('continue')}
          testID="delete.provider"
        />
      )}
      {confirm ? (
        <Answers view={view} onKeep={() => act('keep')} onDelete={() => go('continue')} />
      ) : (
        view.quiet.length > 0 && (
          <View style={styles.quiet}>
            {view.quiet.map((each) => (
              <TextAction
                key={each.act}
                label={each.label}
                wraps
                figures
                off={each.off === true}
                onPress={() => go(each.act)}
                testID={`delete.${each.act}`}
              />
            ))}
          </View>
        )
      )}
      {view.help != null && <Line text={view.help} />}
    </FocusedScreen>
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

export function StepLink({ view, onPrivacy }: { view: Step; onPrivacy: () => void }) {
  const { link } = view;
  if (link == null) return null;

  return (
    <TextAction
      label={`${link.before} ${link.label}.`}
      wraps
      onPress={() =>
        link.to === 'privacy'
          ? onPrivacy()
          : void Linking.openURL(APPLE_STEPS).catch(() => undefined)
      }
      testID={`delete.link.${link.to}`}
    />
  );
}

function StepField({
  field,
  recovery,
  turn,
  first,
  onType,
  onDone,
}: {
  field: FieldView;
  recovery: boolean;
  turn: number;
  /** The one a press sends the focus to, of those it found wrong. */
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
  view,
  onKeep,
  onDelete,
}: {
  view: Step;
  onKeep: () => void;
  onDelete: () => void;
}) {
  const { kind } = useLayout();
  const busy = view.verb?.busy === true;
  const keep = (
    <PrimaryButton key="keep" label={W.keep} off={busy} onPress={onKeep} testID="delete.keep" />
  );
  const remove = (
    <SecondaryButton
      key="delete"
      label={view.verb?.label ?? W.go}
      off={busy}
      stacked
      onPress={onDelete}
      testID="delete.go"
    />
  );

  return (
    <View style={kind === 'phone' ? styles.stack : styles.pair}>
      {(kind === 'phone' ? [remove, keep] : [keep, remove]).map((button) => (
        <View key={button.key} style={kind === 'phone' ? undefined : styles.grow}>
          {button}
        </View>
      ))}
    </View>
  );
}

function Organisations({ deletion, flow, view }: { deletion: Deletion; flow: Flow; view: Step }) {
  const { step } = flow;
  const [open, setOpen] = useState<{ org: Owned; which: 'transfer' | 'delete' } | null>(null);
  const opener = useRef<ComponentRef<typeof View>>(null);
  if (step.at !== 'orgs') return null;
  if (step.load === 'loading') return <RowShapes count={2} words={W.loading} />;
  if (step.load === 'failed')
    return (
      <SectionFailed
        title={view.title}
        line={W.loadFailed}
        onRetry={() => deletion.setFlow({ ...flow, step: { ...step, load: 'loading' } })}
        testID="delete.orgs.failed"
      />
    );

  const settle = (how: 'Transferred' | 'Deleted') => {
    if (open != null) deletion.setFlow(sorted(flow, open.org.id, how));
    setOpen(null);
  };

  return (
    <View ref={opener} style={styles.stack}>
      {view.lines.map((line) => (
        <Line key={line} text={line} />
      ))}
      <RowList
        items={flow.owned.map((org) => ({
          key: org.id,
          row: (
            <OrganisationRow
              org={org}
              missed={step.missed === org.id ? deletion.turn : null}
              onTransfer={() => setOpen({ org, which: 'transfer' })}
              onDelete={() => setOpen({ org, which: 'delete' })}
            />
          ),
        }))}
      />
      {open?.which === 'transfer' && (
        <TransferFirst
          open
          organisation={open.org.name}
          opener={opener}
          onClose={() => setOpen(null)}
          onTransferred={() => settle('Transferred')}
        />
      )}
      {open?.which === 'delete' && (
        <OnlyOwnerDelete
          open
          organisation={open.org.name}
          goes={goesWith(open.org)}
          opener={opener}
          onClose={() => setOpen(null)}
          onDeleted={() => settle('Deleted')}
        />
      )}
    </View>
  );
}

function OrganisationRow({
  org,
  missed,
  onTransfer,
  onDelete,
}: {
  org: Owned;
  missed: number | null;
  onTransfer: () => void;
  onDelete: () => void;
}) {
  return (
    <View>
      <Row
        title={org.name}
        tag={org.done == null ? null : { kind: 'yes', word: org.done }}
        line={org.done === 'Deleted' ? undefined : countsOf(org).join(' · ')}
      />
      {missed != null && <FieldError message={missedLine(org.name)} answer={missed} />}
      {org.done == null && !org.heir && <Line size={14} text={W.noHeir} />}
      {org.done == null && (
        <View style={styles.acts}>
          {org.heir && (
            <TextAction
              label={W.transfer}
              accessibilityLabel={`${W.transfer}, ${org.name}`}
              onPress={onTransfer}
              testID={`delete.${org.id}.transfer`}
            />
          )}
          <TextAction
            label={W.deleteOrg}
            accessibilityLabel={`${W.deleteOrg}, ${org.name}`}
            onPress={onDelete}
            testID={`delete.${org.id}.delete`}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  way: {
    alignSelf: 'stretch',
    marginTop: tokens.spaceMd,
    paddingTop: tokens.spaceSm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tokens.colorInsetBorder,
  },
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
