import { Text } from '../../components/Text.tsx';
import { PageHeader, SectionCard } from '../pagePattern/PagePatternParts.tsx';
import { PatternPage } from '../pagePattern/PagePatternScreen.tsx';
import { PROPOSED } from '../pagePattern/pagePatternTokens.ts';
import { DESTINATIONS, type Destination, opensSentence } from './overviewHomeRules.ts';

export function OverviewDestination({ to }: { to: Destination | null }) {
  const title = to == null ? 'Nothing was named' : DESTINATIONS[to].title;
  const sentence = to == null ? 'This page opens from the event’s Overview.' : opensSentence(to);

  return (
    <PatternPage back="Back">
      {(_side, tablet) => (
        <>
          <PageHeader title={title} tablet={tablet} />
          <SectionCard heading="What this opens">
            <Text size={PROPOSED.typeControl.size} wholeLines={PROPOSED.typeControl.lineHeight}>
              {sentence}
            </Text>
          </SectionCard>
        </>
      )}
    </PatternPage>
  );
}
