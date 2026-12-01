import { roleHolds } from '@soirely/domain';
import { Redirect } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { api } from '../../src/api.ts';
import { DataFrame } from '../../src/components/DataAndControl.tsx';
import { Glyph } from '../../src/components/Glyph.tsx';
import { PlanRow } from '../../src/components/PlanParts.tsx';
import { useBackToSettings } from '../../src/components/SettingsList.tsx';
import {
  CardSays,
  FailedBlock,
  GlassTag,
  Line,
  LoadingBlock,
  OnCard,
  RowList,
  Section,
  SummaryCard,
} from '../../src/components/Summary.tsx';
import type { TextHandle } from '../../src/components/Text.tsx';
import { moveScreenReaderFocus } from '../../src/components/screenReaderFocus.ts';
import { DESTINATION_HREF, listedFor, PLAN, planListed } from '../../src/kit/appNav.ts';
import {
  type PlanLoad,
  planReaderLine,
  planRefused,
  planRows,
  planStatus,
} from '../../src/kit/plan.ts';
import { useLayout } from '../../src/layout/useLayout.ts';
import { useOffline } from '../../src/offline.ts';
import { forgetPermission, reloadSignedIn, useSignedIn } from '../../src/signedIn.ts';
import { tokens } from '../../src/theme/tokens.ts';

/** Settings › Plan as its demo draws it (sc-3948): the plan's name and status, what it allows, and one line for whoever reads it. The app shows the plan and never sells it. */
export default function Plan() {
  const { t } = useTranslation();
  const backToSettings = useBackToSettings();
  const { kind } = useLayout();
  const { organisation, pausedIn } = useSignedIn();
  const title = useRef<TextHandle>(null);
  const listed = planListed(listedFor(organisation, pausedIn));
  const organisationId = listed ? organisation?.id : undefined;
  const [loadFor, setLoadFor] = useState<{ id: string; load: PlanLoad } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [refused, setRefused] = useState(false);
  const load: PlanLoad =
    loadFor != null && loadFor.id === organisationId ? loadFor.load : { kind: 'loading' };
  const { watch, stale, refreshing } = useOffline({
    loaded: load.kind === 'loaded',
    reload: () => setAttempt((n) => n + 1),
    focusTitle: () => moveScreenReaderFocus(title.current),
  });

  // Read each time Plan opens, and for whichever organisation is in use; nothing updates it while it stays open.
  useEffect(() => {
    if (organisationId == null) return;
    let live = true;

    watch(Promise.all([api.billingPlan(organisationId), api.billingUsage(organisationId)])).then(
      ([plan, usage]) =>
        live && setLoadFor({ id: organisationId, load: { kind: 'loaded', read: { plan, usage } } }),
      (error: unknown) => {
        if (!live) return;
        if (planRefused(error)) {
          forgetPermission('billing.read');
          setRefused(true);
          void reloadSignedIn().catch(() => {});
          return;
        }
        setLoadFor((before) =>
          before?.id === organisationId && before.load.kind === 'loaded'
            ? before
            : { id: organisationId, load: { kind: 'failed' } },
        );
      },
    );

    return () => {
      live = false;
    };
  }, [organisationId, attempt, watch]);

  if (refused || (organisation != null && !listed))
    return <Redirect href={DESTINATION_HREF.settings} />;

  const body = (() => {
    if (load.kind === 'loading' || organisation == null)
      return <LoadingBlock words={t('plan.loading')} height={120} />;
    if (load.kind === 'failed')
      return (
        <FailedBlock
          title={t('plan.failed')}
          line={t('plan.failedLine')}
          onRetry={() => {
            if (organisationId != null)
              setLoadFor({ id: organisationId, load: { kind: 'loading' } });
            setAttempt((n) => n + 1);
          }}
          testID="plan.retry"
        />
      );
    const { plan, usage } = load.read;
    const status = planStatus(t, plan);

    return (
      <>
        <SummaryCard
          size={kind === 'tabletPortrait' ? 'wide' : 'page'}
          height={status?.line != null ? 170 : 120}
          testID="plan.card"
        >
          <CardSays
            text={t(`plan.planName.${plan.plan}`)}
            size={kind === 'tabletLandscape' ? 26 : 24}
            heading
            testID="plan.name"
          />
          {status != null && (
            <View style={styles.status}>
              <GlassTag
                word={status.word}
                shape={
                  <Glyph name={status.shape} size={13} ink={tokens.colorInkOnDark} weight={2.4} />
                }
                testID="plan.status"
              />
            </View>
          )}
          {status?.line != null && <OnCard text={status.line} />}
        </SummaryCard>
        <View>
          <Section title={t('plan.allows')}>
            <RowList
              items={planRows(t, usage).map((row) => ({
                key: row.key,
                row: <PlanRow row={row} />,
              }))}
            />
          </Section>
          <View style={styles.line} testID="plan.line">
            <Line size={14} text={planReaderLine(t, roleHolds(organisation, 'billing.manage'))} />
          </View>
        </View>
      </>
    );
  })();

  return (
    <DataFrame
      title={t('plan.title')}
      back={backToSettings(t('settings.title'))}
      stale={stale}
      refreshing={refreshing}
      refreshingTestID="plan.refreshing"
      titleRef={title}
      open={PLAN}
    >
      {body}
    </DataFrame>
  );
}

const styles = StyleSheet.create({
  status: { flexDirection: 'row' },
  line: { paddingTop: tokens.spaceXs },
});
