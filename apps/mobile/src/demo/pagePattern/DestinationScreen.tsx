import { Text } from '../../components/Text.tsx';
import { PageHeader, SectionCard } from './PagePatternParts.tsx';
import { PatternPage } from './PagePatternScreen.tsx';
import { DESTINATIONS, type Destination, opensSentence } from './pagePatternRules.ts';
import { PROPOSED } from './pagePatternTokens.ts';

export function DestinationScreen({ to }: { to: Destination | null }) {
  const title = to == null ? 'Nothing was named' : DESTINATIONS[to].title;
  const sentence = to == null ? 'This page opens from the shared page pattern.' : opensSentence(to);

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
