import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { MarkSlot } from '../../components/ReplyMark.tsx';
import { Row, RowList } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { BlockHead } from './GuestsParts.tsx';
import type { SampleGuest } from './GuestsSample.ts';
import { REPLY_WORD, W, say } from './GuestsWords.ts';
import { HW, householdCount, householdRows } from './Household.ts';

const HOUSE = [
  'M3 10a2 2 0 0 1 .7-1.5l7-6a2 2 0 0 1 2.6 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8',
] as const;

export function HouseIcon() {
  return (
    <View
      style={styles.icon}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
        {HOUSE.map((d) => (
          <Path
            key={d}
            d={d}
            stroke={tokens.colorInkSecondary}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </Svg>
    </View>
  );
}

/** Under the reply, a house and the words: the reply stands for everyone on the invitation. */
export function answeredAsHouseholdItem() {
  return {
    key: 'household',
    inset: 40,
    row: (
      <Row title={HW.answeredAsHousehold} lead={<HouseIcon />} testID="guest.answeredAsHousehold" />
    ),
  };
}

/** Companions as Household: the named guest first, each person's state as its mark and word. */
export function HouseholdBlock({ g }: { g: SampleGuest }) {
  const { coming, people } = householdCount(g);

  return (
    <View testID="guest.household">
      <BlockHead
        title={HW.household}
        right={
          <Text size={15} weight="semibold" style={[styles.secondary, styles.figures]}>
            {HW.ofComing(coming, people)}
          </Text>
        }
      />
      <RowList
        items={householdRows(g).map((person, index) => {
          const word = person.kind === 'held' ? W.heldLine : REPLY_WORD[person.kind];
          return {
            key: `h${index}`,
            inset: 40,
            row: (
              <Row
                title={person.name}
                line={person.holder ? HW.holderLine(word) : say.companionOf(word)}
                lead={<MarkSlot kind={person.kind} />}
                testID={`guest.household.${index}`}
              />
            ),
          };
        })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
});
