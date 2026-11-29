import { useLocalSearchParams } from 'expo-router';
import { createContext, useContext, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { useShell } from '../../components/settingsShell.ts';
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
} from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { SeenBy } from './Frame.tsx';
import { useLoad } from './MembersLoading.tsx';
import {
  type PlanRowWords,
  type PlanSample,
  planRows,
  planSample,
  planStateOf,
  PW,
  READER,
  readerLine,
  statusOf,
} from './PlanModel.ts';
import { SummaryPage } from './SummaryPage.tsx';

/** Whether Plan is the page open, so the Settings list lights its row on its side. */
export const PlanOpenContext = createContext(false);

export function usePlanOpen(): boolean {
  return useContext(PlanOpenContext);
}

/** Plan's tile in the Settings list, beside the organisation's rows. */
export function PlanTile({ side }: { side: number }) {
  return (
    <View
      style={[styles.tile, { width: side, height: side, borderRadius: Math.round(side * 0.3) }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Glyph
        name="wallet"
        size={Math.round(side * 0.52)}
        ink={tokens.colorInkOnDark}
        weight={2.1}
      />
    </View>
  );
}

/** Settings › Plan in B: the plan's name and status on the card, what it allows below, then the reader's one line. */
export function PlanSection() {
  const { state } = useLocalSearchParams<{ state?: string }>();
  const name = planStateOf(state);
  const sample = useMemo(() => planSample(name), [name]);
  const page = <PlanPage key={`${name}:${state ?? ''}`} sample={sample} />;

  return sample.manages ? page : <SeenBy looking={READER}>{page}</SeenBy>;
}

function PlanPage({ sample }: { sample: PlanSample }) {
  const shell = useShell();
  const { load, retry } = useLoad(sample.load);
  const pane = shell.layout === 'landscape';

  if (load !== 'loaded')
    return (
      <SummaryPage title={PW.title}>
        {load === 'failed' ? (
          <View accessibilityRole="alert">
            <FailedBlock
              title={PW.failed}
              line={PW.failedLine}
              onRetry={retry}
              testID="plan.retry"
            />
          </View>
        ) : (
          <View accessibilityRole="progressbar" accessibilityLiveRegion="polite">
            <LoadingBlock words={PW.loading} height={120} />
          </View>
        )}
      </SummaryPage>
    );

  const status = statusOf(sample);

  return (
    <SummaryPage title={PW.title}>
      <SummaryCard
        size={shell.layout === 'portrait' ? 'wide' : 'page'}
        height={status?.line != null ? 170 : 120}
        testID="plan.card"
      >
        <CardSays text={sample.plan} size={pane ? 26 : 24} heading testID="plan.name" />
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
        <Section title={PW.allows}>
          <RowList
            items={planRows(sample).map((row) => ({ key: row.key, row: <PlanRow row={row} /> }))}
          />
        </Section>
        <View style={styles.line} testID="plan.line">
          <Line size={14} text={readerLine(sample.manages)} />
        </View>
      </View>
    </SummaryPage>
  );
}

/** Label, figure and how it is counted, read as one; no bar and no Full. */
function PlanRow({ row }: { row: PlanRowWords }) {
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`${row.label}. ${row.figure}. ${row.source}`}
      testID={`plan.${row.key}`}
    >
      <Text size={13} weight="semibold" accessible={false} style={styles.secondary}>
        {row.label}
      </Text>
      <Text size={17} weight="semibold" accessible={false}>
        {row.figure}
      </Text>
      <Text size={14} weight="medium" accessible={false} style={styles.secondary}>
        {row.source}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.optionAmber },
  status: { flexDirection: 'row' },
  row: { paddingVertical: tokens.spaceLg, gap: tokens.spaceXxs },
  secondary: { color: tokens.colorInkSecondary },
  line: { paddingTop: tokens.spaceXs },
});
