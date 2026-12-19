import type { Membership, SingleSignOnPage } from '@soirely/api-client';
import { ssoLiveOf, ssoProviderLine } from '@soirely/domain';
import { Redirect, router } from 'expo-router';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { api } from '../../../src/api.ts';
import { ConfettiSwitch } from '../../../src/components/ConfettiSwitch.tsx';
import { DataFrame } from '../../../src/components/DataAndControl.tsx';
import { Code } from '../../../src/components/DataParts.tsx';
import { SingleSignOnForm, OurValues } from '../../../src/components/SingleSignOnForm.tsx';
import { moveScreenReaderFocus } from '../../../src/components/screenReaderFocus.ts';
import { SingleSignOnTag } from '../../../src/components/SingleSignOnTag.tsx';
import {
  Ask,
  CardSays,
  FailedBlock,
  Line,
  LoadingBlock,
  OnCard,
  PageToast,
  Row,
  RowList,
  Section,
  SummaryCard,
  TextAction,
} from '../../../src/components/Summary.tsx';
import { Text, type TextHandle } from '../../../src/components/Text.tsx';
import { currentLocale } from '../../../src/i18n/index.ts';
import { DATA_HREF, DESTINATION_HREF, SECTION_HREF } from '../../../src/kit/appNav.ts';
import { ssoStatus, type TestPhase } from '../../../src/kit/singleSignOn.ts';
import { settingsListBeside, useLayout } from '../../../src/layout/useLayout.ts';
import { useOffline } from '../../../src/offline.ts';
import { useSignedIn } from '../../../src/signedIn.ts';
import { runSingleSignOnTest } from '../../../src/ssoSignIn.ts';
import { tokens } from '../../../src/theme/tokens.ts';

type Load =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'loaded'; page: SingleSignOnPage; testing?: TestPhase };
type Asked = 'required' | 'change' | 'remove';
type Refusal = 'untested' | 'removeRequired' | 'offRequired';

export default function SingleSignOnRoute() {
  const { organisation } = useSignedIn();

  if (organisation == null) return null;
  if (!organisation.permissions.includes('organisation.manage'))
    return <Redirect href={DESTINATION_HREF.settings} />;

  return <SingleSignOn key={organisation.id} organisation={organisation} />;
}

/** Sign-in rules > Single sign-on (sc-610), as the app demo draws it: an owner connects the identity provider, tests it, then switches it on. */
function SingleSignOn({ organisation }: { organisation: Membership }) {
  const { t } = useTranslation();
  const { kind } = useLayout();
  const insets = useSafeAreaInsets();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [changing, setChanging] = useState(false);
  const [ask, setAsk] = useState<Asked | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const busy = useRef(false);
  const testInFlight = useRef(false);
  const pageRead = useRef<AbortController>(null);
  const title = useRef<TextHandle>(null);
  const opener = useRef<ViewInstance>(null) as RefObject<ViewInstance | null>;
  const testing = load.kind === 'loaded' ? load.testing : undefined;
  const showingResult = load.kind === 'loaded' && testing == null;
  const { watch, stale, refreshing } = useOffline({
    loaded: showingResult,
    reload: () => {
      if (showingResult && !testInFlight.current) setAttempt((n) => n + 1);
    },
    focusTitle: () => moveScreenReaderFocus(title.current),
  });

  useEffect(() => {
    if (testInFlight.current) return;
    const read = new AbortController();
    pageRead.current = read;
    watch(api.singleSignOn(organisation.id, { signal: read.signal })).then(
      (page) => {
        if (!read.signal.aborted) setLoad({ kind: 'loaded', page });
      },
      () => {
        if (!read.signal.aborted)
          setLoad((was) => (was.kind === 'loaded' ? was : { kind: 'failed' }));
      },
    );

    return () => read.abort();
  }, [organisation.id, attempt, watch]);

  const toRules = () => {
    if (kind === 'tabletLandscape') router.replace(SECTION_HREF.signInRules);
    else router.dismissTo(SECTION_HREF.signInRules);
  };
  const back = { label: t('settings.signInRules'), onPress: toRules };

  async function send(change: () => Promise<SingleSignOnPage>, then?: () => void): Promise<void> {
    if (busy.current) return;
    busy.current = true;
    setRefusal(null);

    try {
      setLoad({ kind: 'loaded', page: await change() });
      then?.();
    } catch {
      setToast(t('sso.failed'));
    } finally {
      busy.current = false;
    }
  }

  async function test(page: SingleSignOnPage): Promise<void> {
    if (testInFlight.current || busy.current) return;
    testInFlight.current = true;
    pageRead.current?.abort();
    setRefusal(null);
    setLoad({ kind: 'loaded', page, testing: 'browser' });

    const settle = (next: Load) =>
      setLoad((current) =>
        current.kind === 'loaded' && current.page === page && current.testing != null
          ? next
          : current,
      );

    try {
      await runSingleSignOnTest(organisation.id, async (result) => {
        settle({ kind: 'loaded', page, testing: 'reading' });
        try {
          settle({ kind: 'loaded', page: await watch(result) });
        } catch {
          settle({ kind: 'failed' });
        }
      });
    } catch {
      setToast(t('sso.failed'));
    } finally {
      settle({ kind: 'loaded', page });
      testInFlight.current = false;
    }
  }

  const body = (() => {
    if (load.kind === 'loading') return <LoadingBlock words={t('signInRules.loading')} />;
    if (load.kind === 'failed')
      return (
        <FailedBlock
          title={t('signInRules.stand.loadFailedTitle')}
          line={t('signInRules.stand.loadFailedLine')}
          onRetry={() => {
            setLoad({ kind: 'loading' });
            setAttempt((n) => n + 1);
          }}
          testID="sso.retry"
        />
      );

    const page = load.page;
    const domains = new Intl.ListFormat(currentLocale()).format(page.domains);
    const named = { organisation: organisation.name, domains };
    const status = ssoStatus(page, testing, named, t);
    const provider = page.provider;
    const live = ssoLiveOf(page);
    const words = { ...named, provider: provider?.name ?? '' };
    const held = page.plan === 'free' || page.domains.length === 0;
    const form = page.ownerChanges && !held && (changing || provider == null);
    const says =
      provider != null && !held
        ? `${provider.name} · ${t(provider.protocol === 'saml' ? 'sso.saml' : 'sso.oidc')}`
        : status?.lines[0];
    const lines =
      status == null
        ? []
        : provider != null && !held
          ? [
              ssoProviderLine(provider),
              ...status.lines,
              ...(page.staying == null ? [] : [t('sso.staying', { provider: page.staying.name })]),
            ]
          : status.lines.slice(1);
    const stepKind =
      !page.ownerChanges || status?.step == null || status.step === 'plans' ? null : status.step;
    const step =
      stepKind == null
        ? null
        : {
            label: t(
              stepKind === 'prove'
                ? 'sso.proveDomain'
                : stepKind === 'test'
                  ? 'sso.test'
                  : 'sso.testAgain',
            ),
            onPress: () => {
              if (stepKind === 'prove') router.push(DATA_HREF.emailDomains);
              else void test(page);
            },
            testID: 'sso.step',
          };
    const flip = (which: 'on' | 'required', to: boolean, then?: () => void) =>
      void send(() => api.switchSingleSignOn(organisation.id, which, to), then);
    const refused = (which: Refusal) =>
      refusal === which && (
        <View style={styles.refusal} accessibilityRole="alert">
          <Text size={15} weight="medium" style={styles.broken}>
            {t(
              {
                untested: 'sso.refusedUntested' as const,
                removeRequired: 'sso.refusedRemove' as const,
                offRequired: 'sso.refusedOff' as const,
              }[which],
              words,
            )}
          </Text>
          <TextAction
            label={t(which === 'untested' ? 'sso.test' : 'sso.turnOffRequired')}
            onPress={() => {
              if (which === 'untested') void test(page);
              else flip('required', false, () => which === 'removeRequired' && setAsk('remove'));
            }}
            testID={`sso.refused.${which}`}
          />
        </View>
      );

    return (
      <>
        {!form && status != null && says != null && (
          <SummaryCard
            size={kind === 'tabletPortrait' ? 'wide' : 'page'}
            height={stepKind == null ? 170 : 210}
            step={step}
            testID="sso.card"
          >
            <SingleSignOnTag kind={status.kind} word={status.word} />
            <CardSays text={says} size={kind === 'tabletLandscape' ? 26 : 24} heading />
            {lines.map((line) => (
              <OnCard key={line} text={line} />
            ))}
          </SummaryCard>
        )}
        {!form && <Line text={t('sso.intro', named)} />}
        {form && (
          <SingleSignOnForm
            ours={page.ours}
            organisation={organisation.name}
            domains={domains}
            phone={kind === 'phone'}
            note={changing && live != null ? t('sso.staying', { provider: live.name }) : null}
            cancels={changing}
            tell={setToast}
            onCancel={() => setChanging(false)}
            onSave={async (input) => {
              const next = await api.saveSingleSignOnProvider(organisation.id, input);
              setLoad({ kind: 'loaded', page: next });
              setChanging(false);
            }}
          />
        )}
        {!form && !held && provider != null && (
          <Section
            title={t('sso.provider')}
            foot={page.ownerChanges ? undefined : t('sso.ownerOnly')}
          >
            <RowList
              items={[
                {
                  key: 'provider',
                  row: (
                    <Row
                      title={provider.name}
                      below={
                        <View style={styles.protocol}>
                          <Text size={14} weight="medium" style={styles.secondary}>
                            {t(provider.protocol === 'saml' ? 'sso.saml' : 'sso.oidc')}
                          </Text>
                          <Code text={ssoProviderLine(provider)} size={14} />
                        </View>
                      }
                    />
                  ),
                },
                {
                  key: 'switch',
                  row: (
                    <Row
                      title={t('sso.title')}
                      line={page.on ? t('sso.rowOnLine', words) : t('sso.switchLine')}
                      trail={
                        <ConfettiSwitch
                          on={page.on}
                          label={t('sso.title')}
                          locked={!page.ownerChanges}
                          busy={testing != null}
                          stacked={kind === 'phone'}
                          onChange={(to) => {
                            if (testInFlight.current) return;
                            if (!to && page.required) setRefusal('offRequired');
                            else if (to && page.test !== 'passed') setRefusal('untested');
                            else flip('on', to);
                          }}
                          testID="sso.switch"
                        />
                      }
                    />
                  ),
                },
                ...(page.on
                  ? [
                      {
                        key: 'required',
                        row: (
                          <Row
                            title={t('sso.requiredSwitch')}
                            line={t('sso.requiredHelp', words)}
                            trail={
                              <ConfettiSwitch
                                on={page.required}
                                label={t('sso.requiredSwitch')}
                                locked={!page.ownerChanges}
                                stacked={kind === 'phone'}
                                onChange={(to) => {
                                  if (to) setAsk('required');
                                  else flip('required', false);
                                }}
                                testID="sso.required"
                              />
                            }
                          />
                        ),
                      },
                    ]
                  : []),
              ]}
            />
            {refused('untested')}
            {refused('offRequired')}
            {page.ownerChanges && (
              <View style={styles.actions}>
                {(page.test === 'passed' || page.on) && (
                  <TextAction
                    label={t('sso.testAgain')}
                    off={testing != null}
                    onPress={() => void test(page)}
                    testID="sso.testAgain"
                  />
                )}
                <TextAction
                  label={t('sso.change')}
                  onPress={() => {
                    setRefusal(null);
                    if (live == null) setChanging(true);
                    else setAsk('change');
                  }}
                  testID="sso.change"
                />
                <TextAction
                  label={t('sso.removeButton', words)}
                  removes
                  onPress={() => {
                    if (page.required) setRefusal('removeRequired');
                    else setAsk('remove');
                  }}
                  testID="sso.remove"
                />
              </View>
            )}
            {refused('removeRequired')}
          </Section>
        )}
        {!form && !held && provider != null && page.ownerChanges && (
          <OurValues ours={page.ours} protocol={provider.protocol} tell={setToast} />
        )}
        {!page.ownerChanges && (held || provider == null) && <Line text={t('sso.ownerOnly')} />}
      </>
    );
  })();

  const page = load.kind === 'loaded' ? load.page : null;
  const words = {
    organisation: organisation.name,
    domains: new Intl.ListFormat(currentLocale()).format(page?.domains ?? []),
    provider: page?.provider?.name ?? '',
  };
  const keptName = (page == null ? null : ssoLiveOf(page))?.name ?? words.provider;

  return (
    <DataFrame
      title={t('sso.title')}
      open="signInRules"
      back={back}
      paneBack={settingsListBeside(kind) ? back : null}
      stale={stale}
      refreshing={refreshing}
      titleRef={title}
      over={
        <>
          <Ask
            open={ask === 'required'}
            opener={opener}
            title={t('sso.requireTitle', words)}
            line={t('sso.requireLine', words)}
            body={<Line text={t('sso.requireOwners', words)} />}
            keep={{ label: t('sso.requireKeep'), testID: 'sso.required.keep' }}
            confirm={{ label: t('sso.requireGo'), testID: 'sso.required.confirm' }}
            onKeep={() => setAsk(null)}
            onConfirm={() => {
              setAsk(null);
              void send(() => api.switchSingleSignOn(organisation.id, 'required', true));
            }}
            testID="sso.requiredAsk"
          />
          <Ask
            open={ask === 'change'}
            opener={opener}
            title={t('sso.changeTitle')}
            line={t('sso.changeLine', { provider: keptName })}
            keep={{ label: t('sso.keep', { provider: keptName }), testID: 'sso.change.keep' }}
            confirm={{ label: t('sso.changeGo'), testID: 'sso.change.confirm' }}
            onKeep={() => setAsk(null)}
            onConfirm={() => {
              setAsk(null);
              setChanging(true);
            }}
            testID="sso.changeAsk"
          />
          <Ask
            open={ask === 'remove'}
            opener={opener}
            title={t('sso.removeTitle', words)}
            line={t('sso.removeLine', words)}
            keep={{ label: t('sso.keep', words), testID: 'sso.remove.keep' }}
            confirm={{
              label: t('sso.removeGo', words),
              removes: true,
              testID: 'sso.remove.confirm',
            }}
            onKeep={() => setAsk(null)}
            onConfirm={() => {
              setAsk(null);
              void send(
                () => api.removeSingleSignOnProvider(organisation.id),
                () => setToast(t('sso.removed', words)),
              );
            }}
            testID="sso.removeAsk"
          />
          {toast != null && (
            <PageToast
              words={toast}
              onClose={() => setToast(null)}
              bottom={insets.bottom + tokens.spaceLg}
            />
          )}
        </>
      }
    >
      {body}
    </DataFrame>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: tokens.spaceXl,
    paddingTop: tokens.spaceSm,
  },
  refusal: { gap: tokens.spaceXxs, paddingTop: tokens.spaceSm },
  broken: { color: tokens.colorBrokenText },
  protocol: { gap: 2 },
  secondary: { color: tokens.colorInkSecondary },
});
