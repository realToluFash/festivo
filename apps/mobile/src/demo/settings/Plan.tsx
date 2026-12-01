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
import { PlanRow } from '../../components/PlanParts.tsx';
import { tokens } from '../../theme/tokens.ts';
import { SeenBy } from './Frame.tsx';
import { useLoad } from './MembersLoading.tsx';
import {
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
          <FailedBlock title={PW.failed} line={PW.failedLine} onRetry={retry} testID="plan.retry" />
        ) : (
          <LoadingBlock words={PW.loading} height={120} />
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

const styles = StyleSheet.create({
  status: { flexDirection: 'row' },
  line: { paddingTop: tokens.spaceXs },
});
