import { StyleSheet, View } from 'react-native';

import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { PageHeader, SectionCard } from './PagePatternParts.tsx';
import { SampleActionsPage } from './PagePatternScreen.tsx';
import { DESTINATIONS, type Destination, opensSentence } from './pagePatternRules.ts';
import { PROPOSED } from './pagePatternTokens.ts';

export function DestinationScreen({
  to,
  from = 'Back',
}: {
  to: Destination | null;
  from?: string | undefined;
}) {
  const title = to == null ? 'Nothing was named' : DESTINATIONS[to].title;
  const sentence = to == null ? 'This page opens from the shared page pattern.' : opensSentence(to);

  return (
    <SampleActionsPage back={from} title={title}>
      {(tablet, onTitleHeight) => (
        <View style={styles.stack}>
          <PageHeader title={title} tablet={tablet} onTitleHeight={onTitleHeight} />
          <View style={tablet && styles.reading}>
            <SectionCard heading="What this opens">
              <Text size={PROPOSED.typeControl.size} wholeLines={PROPOSED.typeControl.lineHeight}>
                {sentence}
              </Text>
            </SectionCard>
          </View>
        </View>
      )}
    </SampleActionsPage>
  );
}

const styles = StyleSheet.create({
  stack: { gap: tokens.space3xl },
  reading: { width: '100%', maxWidth: PROPOSED.sizeReadingColumn },
});
