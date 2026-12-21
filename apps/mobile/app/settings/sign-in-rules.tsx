import type { SignInRulesPage, SingleSignOnPage } from '@soirely/api-client';
import { roleName, ssoLiveOf } from '@soirely/domain';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { api } from '../../src/api.ts';
import { AnswerHeading } from '../../src/components/AnswerHeading.tsx';
import { AppFrame, FrameTop } from '../../src/components/AppFrame.tsx';
import { besideRow } from '../../src/components/BesideBack.tsx';
import { Refreshing } from '../../src/components/Refreshing.tsx';
import { bodyEdges } from '../../src/components/bodyEdges.ts';
import {
  LIST_GAP,
  PANE_TITLE_ROW,
  SETTINGS_PAGE,
  titleFoot,
} from '../../src/components/listFrame.ts';
import { PausedSettingsSection } from '../../src/components/PausedSettings.tsx';
import { Screen } from '../../src/components/Screen.tsx';
import { SettingsSplit, useBackToSettings } from '../../src/components/SettingsList.tsx';
import { StandChanges, StandRules } from '../../src/components/SignInRulesStand.tsx';
import { SingleSignOnRow } from '../../src/components/SingleSignOnRow.tsx';
import {
  CardSays,
  FailedBlock,
  LoadingBlock,
  OnCard,
  Section,
  SummaryCard,
} from '../../src/components/Summary.tsx';
import { type TextHandle } from '../../src/components/Text.tsx';
import { moveScreenReaderFocus } from '../../src/components/screenReaderFocus.ts';
import { useOffline } from '../../src/offline.ts';
import { dateLocale, useShownLanguage } from '../../src/i18n/index.ts';
import { SECTION_HREF } from '../../src/kit/appNav.ts';
import { limitFromElsewhere } from '../../src/kit/signInRules.ts';
import {
  changeRows,
  managedAreas,
  ruleLabel,
  rulesCard,
  type StandRules as Rules,
  type StandViewer,
  standFoot,
  whereYouStand,
} from '../../src/kit/whereYouStand.ts';
import { type LayoutKind, settingsListBeside, useLayout } from '../../src/layout/useLayout.ts';
import { PROVIDER_NAMES } from '../../src/providerSignIn.ts';
import { markRulesSeen, useRulesSeen } from '../../src/signInRulesSeen.ts';
import { rereadOrganisations, useSignedIn } from '../../src/signedIn.ts';
import { PANE_TITLE, paneTitle } from '../../src/components/topTitle.ts';

/** `tapped` when it answers Try again, so focus moves to it (sc-11173). */
type Load =
  | { kind: 'loading' }
  | { kind: 'loaded'; page: SignInRulesPage; tapped: boolean }
  | { kind: 'failed'; tapped: boolean };

/** While the pill names a paused organisation, its row opens the paused page, and nothing of the organisation is read (sc-86077). */
export default function SignInRulesRoute() {
  const { pausedIn } = useSignedIn();

  return pausedIn == null ? <SignInRules /> : <PausedSettingsSection open="signInRules" />;
}

/** Settings > Sign-in rules as its demo draws it (sc-30412): where you stand on each rule, then what changed. */
function SignInRules() {
  const { t } = useTranslation();
  const backToSettings = useBackToSettings();
  const { kind } = useLayout();
  const { account, organisation } = useSignedIn();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const alone = !settingsListBeside(kind);
  const organisationId = organisation?.id;
  const language = useShownLanguage();
  const loadedFor = useRef<string | null>(null);
  const retried = useRef(false);
  const heading = useRef<TextHandle>(null);
  const [refresh, setRefresh] = useState(0);
  const { watch, stale, refreshing } = useOffline({
    loaded: load.kind === 'loaded',
    reload: () => setRefresh((n) => n + 1),
    focusTitle: () => moveScreenReaderFocus(heading.current),
  });
  // What this device had shown before the page opened, since opening it counts as seeing the change.
  const seenNow = useRulesSeen(organisationId ?? '');
  const [seenBefore, setSeenBefore] = useState<{ id: string; at: string | null } | null>(null);

  if (organisationId != null && seenNow !== undefined && seenBefore?.id !== organisationId)
    setSeenBefore({ id: organisationId, at: seenNow });

  useEffect(() => {
    if (organisationId == null) return;
    let live = true;
    const askedAgain = loadedFor.current === organisationId;
    const tapped = retried.current;
    retried.current = false;

    watch(api.signInRules(organisationId)).then(
      (page) => {
        if (!live) return;
        loadedFor.current = organisationId;
        setLoad({ kind: 'loaded', page, tapped });
      },
      () =>
        live &&
        setLoad((before) =>
          askedAgain && before.kind === 'loaded' ? before : { kind: 'failed', tapped },
        ),
    );

    return () => {
      live = false;
    };
  }, [organisationId, attempt, refresh, language, watch]);

  useEffect(() => {
    if (organisation != null && seenBefore?.id === organisation.id) markRulesSeen(organisation);
  }, [organisation, seenBefore]);

  // Wherever the page stands alone the frame's title is its heading, so Try again's answer lands there.
  useEffect(() => {
    if (alone && load.kind === 'loaded' && load.tapped) moveScreenReaderFocus(heading.current);
  }, [alone, load]);

  const manages = organisation?.permissions.includes('organisation.manage') === true;
  const [sso, setSso] = useState<SingleSignOnPage | null>(null);

  useEffect(() => {
    if (organisationId == null || !manages) return;
    let live = true;

    // The rules stand on their own: without this answer the page only lacks the single sign-on section.
    api.singleSignOn(organisationId).then(
      (page) => {
        if (live) setSso(page);
      },
      () => undefined,
    );

    return () => {
      live = false;
    };
  }, [organisationId, manages, attempt, refresh]);

  const title = t('settings.signInRules');
  const refreshingWords = refreshing ? <Refreshing testID="signInRules.refreshing" /> : null;
  const locale = dateLocale();
  const now = new Date();

  const body = (() => {
    if (load.kind === 'loading' || organisation == null)
      return <LoadingBlock words={t('signInRules.loading')} />;
    if (load.kind === 'failed')
      return (
        <FailedBlock
          title={t('signInRules.stand.loadFailedTitle')}
          line={t('signInRules.stand.loadFailedLine')}
          onRetry={() => {
            void rereadOrganisations();
            retried.current = true;
            setLoad({ kind: 'loading' });
            setAttempt((n) => n + 1);
          }}
          testID="signInRules.retry"
        />
      );

    const { page } = load;
    const held = [...organisation.permissions, ...organisation.withheldUntilTwoFactor];
    const linked = account?.providers[0]?.provider;
    const rules: Rules = {
      providerOnly: page.providerOnly,
      inactivityTimeoutDays: page.inactivityTimeoutDays,
      administratorsNeedTwoFactor: page.administratorsNeedTwoFactor,
      everyoneNeedsTwoFactor: page.everyoneNeedsTwoFactor,
      twoFactorDeadline: page.twoFactorDeadline?.at ?? null,
      elsewhere: limitFromElsewhere(page.inactivityLimit, organisation.id),
      ownTwoFactor: page.ownTwoFactor,
    };
    const viewer: StandViewer = {
      organisation: organisation.name,
      role: roleName(t, organisation.role),
      manages: managedAreas(held),
      setsRules: held.includes('organisation.manage'),
      linked: page.ownProvider && linked != null ? PROVIDER_NAMES[linked] : null,
    };
    const exempt = rules.everyoneNeedsTwoFactor && sso != null && ssoLiveOf(sso) != null;
    const rows = whereYouStand(t, rules, viewer, locale, now).map((row) =>
      exempt && row.key === 'twoFactor' ? { ...row, line: `${row.line}\n${t('sso.exempt')}` } : row,
    );
    const card = rulesCard(t, rows, viewer);

    return (
      <>
        <SummaryCard
          size={kind === 'tabletPortrait' ? 'wide' : 'page'}
          height={card.step == null ? 170 : 210}
          step={
            card.step == null
              ? null
              : {
                  label: card.step.label,
                  onPress: () => router.push(SECTION_HREF.security),
                  testID: 'signInRules.step',
                }
          }
          testID="signInRules.card"
        >
          <CardSays text={card.says} size={kind === 'tabletLandscape' ? 26 : 24} heading />
          <OnCard text={card.line} />
        </SummaryCard>
        <Section title={t('signInRules.stand.whereTitle')} foot={standFoot(t, rules)}>
          <StandRules rules={rows.map((rule) => ({ ...rule, label: ruleLabel(t, rule) }))} />
        </Section>
        {sso != null && <SingleSignOnRow page={sso} organisation={organisation} />}
        <Section
          title={t('signInRules.stand.changedTitle')}
          foot={
            viewer.setsRules
              ? undefined
              : t('signInRules.askOwner', { organisation: organisation.name })
          }
        >
          <StandChanges
            changes={changeRows(t, page.changes, seenBefore?.at ?? null, locale, now)}
            none={{
              title: t('signInRules.stand.noChangesTitle'),
              line: t('signInRules.stand.noChangesLine'),
            }}
            newWord={t('signInRules.stand.new')}
          />
        </Section>
      </>
    );
  })();

  return (
    <AppFrame
      current="settings"
      top="scrolls"
      listUnderTabs
      offline={stale}
      besideTitle={alone ? refreshingWords : undefined}
      title={alone ? title : t('settings.title')}
      titleRef={alone ? heading : undefined}
      back={alone ? backToSettings(t('settings.title')) : undefined}
    >
      <SettingsSplit open="signInRules">
        <Screen edges={bodyEdges(kind)} contentStyle={CONTENT[kind]}>
          {alone && <FrameTop style={titleFoot(CONTENT[kind])} />}
          {!alone && (
            <View style={[besideRow.row, PANE_TITLE_ROW]}>
              <View style={styles.shrink}>
                <AnswerHeading
                  ref={heading}
                  size={PANE_TITLE}
                  weight="bold"
                  style={paneTitle}
                  answer={load.kind === 'loaded' && load.tapped ? load : undefined}
                >
                  {title}
                </AnswerHeading>
              </View>
              {refreshingWords}
            </View>
          )}
          {body}
        </Screen>
      </SettingsSplit>
    </AppFrame>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1, minWidth: 0 },
});

const CONTENT = {
  phone: { ...SETTINGS_PAGE.phone, gap: LIST_GAP },
  tabletPortrait: { ...SETTINGS_PAGE.tabletPortrait, gap: LIST_GAP },
  tabletLandscape: { ...SETTINGS_PAGE.tabletLandscape, gap: LIST_GAP },
} satisfies Record<LayoutKind, object>;
