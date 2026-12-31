import { type Ref, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { MarkSlot } from '../../components/ReplyMark.tsx';
import { Row, RowList, TextAction } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { type Shown, daysWords } from '../events/EventsModel.ts';
import type { Layout } from './GuestsParts.tsx';
import type { SampleGuest } from './GuestsSample.ts';
import { say } from './GuestsWords.ts';
import { NDW } from './NewDates.ts';

const FIRST = 2;

/** The key a row here is found by, apart from the same guest's row in the list under it. */
export const datesRow = (key: string): string => `dates.${key}`;
export const DATES_HEAD = 'dates';

/** sc-219127: under the card, each Coming guest whose yes is not yet for the current dates. */
export function YetToConfirm({
  event,
  layout,
  locale,
  waiting,
  lit,
  onOpen,
  onAll,
  refFor,
}: {
  event: Shown;
  layout: Layout;
  locale: string;
  waiting: readonly SampleGuest[];
  lit: string | null;
  onOpen: (guest: string, from: string) => void;
  onAll: (next: string) => void;
  refFor: (key: string) => Ref<ViewInstance>;
}) {
  const [all, setAll] = useState(false);
  const wide = layout === 'landscape';
  const rows = all ? waiting : waiting.slice(0, FIRST);
  const next = waiting[FIRST];
  const title = NDW.title(event);
  const count = NDW.parties(waiting.length);
  const days = daysWords(event, locale, false);

  return (
    <View testID="guests.newDates">
      <View
        ref={refFor(DATES_HEAD)}
        accessible
        accessibilityRole="header"
        accessibilityLabel={`${title}, ${count}. ${days}`}
        style={styles.head}
      >
        <View style={styles.titles}>
          <Text size={18} weight="bold" accessible={false} style={styles.title}>
            {`${title} ·`}
          </Text>
          <Text size={18} weight="semibold" accessible={false} style={styles.count}>
            {count}
          </Text>
        </View>
        <Text size={15} weight="medium" accessible={false} style={styles.days}>
          {days}
        </Text>
      </View>
      {waiting.length === 0 && (
        <Text size={15} weight="medium" style={styles.nobody} testID="guests.newDates.nobody">
          {NDW.nobody}
        </Text>
      )}
      <View style={wide && styles.reach}>
        <RowList
          gutter={wide ? 10 : 0}
          items={rows.map((guest) => {
            const asked = guest.newDates === 'asked';
            const status = asked ? NDW.asked : NDW.notAsked;
            const selected = lit === guest.key;

            return {
              key: guest.key,
              inset: 40,
              selected,
              row: (
                <Row
                  ref={refFor(datesRow(guest.key))}
                  title={guest.name}
                  line={status}
                  lead={
                    asked ? (
                      <View style={styles.slot}>
                        <Glyph name="clock" size={22} ink={tokens.colorInkSecondary} weight={2} />
                      </View>
                    ) : (
                      <MarkSlot kind="notyet" />
                    )
                  }
                  opens
                  selected={selected}
                  gutter={wide ? 10 : 0}
                  pad={11}
                  onPress={() => onOpen(guest.key, datesRow(guest.key))}
                  accessibilityLabel={`${guest.name}. ${status}`}
                  testID={`guests.newDates.${guest.key}`}
                />
              ),
            };
          })}
        />
      </View>
      {!all && next != null && (
        <TextAction
          label={say.showAll(waiting.length)}
          figures
          onPress={() => {
            setAll(true);
            onAll(datesRow(next.key));
          }}
          testID="guests.newDates.showAll"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { gap: tokens.spaceXxs, paddingBottom: tokens.spaceXs },
  titles: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 5 },
  title: { letterSpacing: -0.18, lineHeight: 18 * 1.25 },
  count: {
    color: tokens.colorInkSecondary,
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.18,
    lineHeight: 18 * 1.25,
  },
  days: { color: tokens.colorInkSecondary, lineHeight: 15 * 1.4 },
  nobody: { paddingTop: tokens.spaceXs, lineHeight: 15 * 1.45 },
  reach: { marginHorizontal: -10 },
  slot: { width: 28, alignItems: 'center' },
});
