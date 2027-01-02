import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { PageHeader, SectionCard } from '../pagePattern/PagePatternParts.tsx';
import { PatternPage } from '../pagePattern/PagePatternScreen.tsx';
import { Words } from './StageMarks.tsx';
import { DESTINATIONS, type Destination, opensSentence } from './overviewStagesRules.ts';
import { staged } from './overviewStagesSample.ts';
import { visitNow } from './overviewStagesVisit.ts';

const STOPS = 'The demo stops here, and nothing has changed.';

/** `event` is the one it was opened from, named here because two can be under way at once. */
export function StageDestination({
  to,
  event,
}: {
  to: Destination | null;
  event?: string | undefined;
}) {
  const told = event == null ? undefined : visitNow().events[event]?.told;
  const from = told == null ? null : staged(told);
  const title = to == null ? 'Nothing was named' : DESTINATIONS[to].title;
  const sentence =
    to == null ? 'This page opens from the event’s Overview.' : opensSentence(to, from?.event.name);

  return (
    <PatternPage back="Back">
      {(_side, tablet) => (
        <View style={styles.page}>
          <PageHeader
            title={title}
            keyLine={
              from == null
                ? undefined
                : [from.event.name, from.when, from.venue]
                    .filter((part) => part != null)
                    .join(' · ')
            }
            tablet={tablet}
          />
          <SectionCard heading="What this opens">
            <Words size={17} accessible>
              {to == null ? sentence : `${sentence} ${STOPS}`}
            </Words>
          </SectionCard>
        </View>
      )}
    </PatternPage>
  );
}

const styles = StyleSheet.create({ page: { gap: tokens.spaceXl } });
