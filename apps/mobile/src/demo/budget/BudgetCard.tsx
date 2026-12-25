import type { ReactNode, Ref } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { useShell } from '../../components/settingsShell.ts';
import { CardSays, OnCard, SummaryCard } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { CardBackdrop } from '../../components/EventCard.tsx';
import { Glass } from '../../components/TodayCover.tsx';
import type { Shown } from '../events/EventsModel.ts';
import { figureLine, type CeilingState } from './BudgetModel.ts';
import { CeilingMark, RingMark } from './BudgetParts.tsx';
import { STAFF_ERASED } from '../staffingErased.ts';
import { W, say } from './BudgetWords.ts';

const FIGURE = { phone: 30, portrait: 32, landscape: 34 } as const;

/** The kit's glass tag, taller when its words wrap at the accessibility sizes rather than cut off at 28. */
function CardTag({ word, shape }: { word: string; shape?: ReactNode }) {
  return (
    <Glass height={28} grows style={styles.tag}>
      {shape}
      <Text size={13} weight="semibold" style={styles.tagWord}>
        {word}
      </Text>
    </Glass>
  );
}

function Card({
  event,
  height = 200,
  step,
  children,
  testID,
}: {
  event: Shown;
  height?: number;
  step?: { label: string; onPress: () => void; ref?: Ref<ViewInstance> } | null;
  children: ReactNode;
  testID: string;
}) {
  const { layout } = useShell();

  return (
    <SummaryCard
      size={layout === 'phone' ? 'page' : 'wide'}
      height={height}
      backdrop={<CardBackdrop event={event} />}
      step={step == null ? null : { ...step, testID: `${testID}.step` }}
      testID={testID}
    >
      {children}
    </SummaryCard>
  );
}

/** A's card: the ceiling's state and the count as glass tags, the figures and what they mean, and the one thing that needs you. */
export function BudgetCard({
  event,
  state,
  notPriced,
  excludes = null,
  none = false,
  low,
  high,
  says,
  step,
}: {
  event: Shown;
  /** None while the event has no ceiling of its own (sc-90). */
  state: CeilingState | null;
  notPriced: number;
  /** What the figure leaves out, as staff pay once it is erased (sc-206777). */
  excludes?: string | null;
  /** Nothing is counted once erased staff pay is the only cost. */
  none?: boolean;
  /** Settled and if everybody comes, as printed: equal, the card reads one figure (sc-149071). */
  low: string;
  high: string;
  says: string | null;
  step: { label: string; onPress: () => void; ref?: Ref<ViewInstance> } | null;
}) {
  const { layout } = useShell();

  return (
    <Card event={event} step={says == null ? null : step} testID="budget.card">
      <View style={styles.tags}>
        {state != null && (
          <CardTag
            word={say.state(state)}
            shape={<CeilingMark state={state} side={13} ink={tokens.colorInkOnDark} />}
          />
        )}
        {notPriced > 0 && (
          <CardTag
            word={say.notPriced(notPriced)}
            shape={<RingMark dashed side={13} ink={tokens.colorInkOnDark} />}
          />
        )}
      </View>
      <CardSays
        text={none ? STAFF_ERASED.notCounted : say.range(low, high)}
        size={FIGURE[layout]}
        heading
      />
      {!none && <OnCard text={figureLine(low, high)} />}
      {excludes != null && <OnCard text={excludes} />}
      {says != null && <OnCard text={says} strong />}
    </Card>
  );
}

export function FirstCard({ event }: { event: Shown }) {
  return (
    <Card event={event} testID="budget.card">
      <CardSays text={W.noCostsYet} heading />
      <OnCard text={W.costsOnComputer} />
    </Card>
  );
}

/** Who is paying's own card (sc-91): what has a payer, out of the range, and what has none yet. */
export function PayersCard({
  event,
  count,
  has,
  line,
  excludes = null,
}: {
  event: Shown;
  count: string;
  has: string;
  line: string | null;
  excludes?: string | null;
}) {
  return (
    <Card event={event} testID="budget.payers.card">
      <View style={styles.tags}>
        <CardTag word={count} />
      </View>
      <OnCard text={W.hasAPayer} />
      <CardSays text={has} size={28} heading />
      {line != null && <OnCard text={line} />}
      {excludes != null && <OnCard text={excludes} />}
    </Card>
  );
}

export function PayerCard({
  event,
  note,
  share,
  line,
  notPriced = 0,
  excludes = null,
}: {
  event: Shown;
  note: string;
  share: string;
  line: string | null;
  notPriced?: number;
  excludes?: string | null;
}) {
  return (
    <Card event={event} height={180} testID="budget.payer.card">
      <View style={styles.tags}>
        <CardTag word={note} />
      </View>
      <OnCard text={W.theirShare} />
      <CardSays text={share} size={28} heading />
      {notPriced > 0 && <OnCard text={say.notPriced(notPriced)} strong />}
      {line != null && <OnCard text={line} />}
      {excludes != null && <OnCard text={excludes} />}
    </Card>
  );
}

const styles = StyleSheet.create({
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  tag: {
    alignSelf: 'flex-start',
    flexShrink: 1,
    gap: tokens.spaceXs,
    paddingLeft: 9,
    paddingRight: 11,
    paddingVertical: tokens.spaceXxs,
  },
  tagWord: { flexShrink: 1, color: tokens.colorInkOnDark },
});
