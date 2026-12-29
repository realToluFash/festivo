import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { PageHeader, SectionCard } from '../pagePattern/PagePatternParts.tsx';
import { PatternPage } from '../pagePattern/PagePatternScreen.tsx';
import { Words } from './StageMarks.tsx';
import { DESTINATIONS, type Destination, opensSentence } from './overviewStagesRules.ts';

export function StageDestination({ to }: { to: Destination | null }) {
  const title = to == null ? 'Nothing was named' : DESTINATIONS[to].title;
  const sentence = to == null ? 'This page opens from the event’s Overview.' : opensSentence(to);

  return (
    <PatternPage back="Back">
      {(_side, tablet) => (
        <View style={styles.page}>
          <PageHeader title={title} tablet={tablet} />
          <SectionCard heading="What this opens">
            <Words size={17} accessible>
              {sentence}
            </Words>
          </SectionCard>
        </View>
      )}
    </PatternPage>
  );
}

const styles = StyleSheet.create({ page: { gap: tokens.spaceXl } });
