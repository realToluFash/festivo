import { Pressable, StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import { PlainCard } from './StageCards.tsx';
import { Chevron, Mark, type StageGlyph, Tile, Words, useMarkSize } from './StageMarks.tsx';
import type { Door } from './overviewStagesRules.ts';
import type { Replies, StageSample } from './overviewStagesSample.ts';
import { BOARD } from './overviewStagesTokens.ts';

const SECONDARY = tokens.colorInkSecondary;

const DOORS: Record<Door, { glyph: StageGlyph; colour: string; title: string; line: string }> = {
  people: {
    glyph: 'users',
    colour: BOARD.colorGuests,
    title: 'Guests, hosts and team',
    line: '',
  },
  about: {
    glyph: 'info',
    colour: BOARD.colorAbout,
    title: 'About this event',
    line: 'Dates, venue, reply date, type, currency, name and cover',
  },
  settings: {
    glyph: 'settings',
    colour: tokens.colorInk,
    title: 'Event settings',
    line: 'Guests’ page, your notifications, manage this event',
  },
};

type OpenDoor = (door: Door) => void;

function DoorInside({ door, event }: { door: Door; event: StageSample }) {
  const { glyph, colour, title, line } = DOORS[door];
  const people = door === 'people';

  return (
    <>
      <Tile glyph={glyph} colour={colour} door />
      <View style={styles.words}>
        <Words size={16} weight="semibold">
          {title}
        </Words>
        <Words size={13.5} line={1.4} weight="medium" ink={SECONDARY}>
          {people && event.peopleStrong != null && (
            <Words size={13.5} line={1.4} weight="semibold">
              {`${event.peopleStrong} `}
            </Words>
          )}
          {people ? event.peopleLine : line}
        </Words>
      </View>
      <Chevron />
    </>
  );
}

function heardDoor(door: Door, event: StageSample): string {
  const { title, line } = DOORS[door];
  if (door !== 'people') return `${title}. ${line}`;

  return `${title}. ${[event.peopleStrong, event.peopleLine].filter((part) => part != null).join(' ')}`;
}

export function DoorsCard({
  doors,
  event,
  across,
  open,
}: {
  doors: readonly Door[];
  event: StageSample;
  across: boolean;
  open: OpenDoor;
}) {
  return (
    <PlainCard testID="demo.overviewStages.doors">
      <View style={across ? styles.across : styles.stacked}>
        {doors.map((door, index) => (
          <Pressable
            key={door}
            onPress={() => open(door)}
            style={({ pressed }) => [
              across ? styles.part : styles.door,
              across && index > 0 && styles.partBeside,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={heardDoor(door, event)}
            testID={`demo.overviewStages.door.${door}`}
          >
            {!across && index > 0 && <View style={styles.rule} />}
            <DoorInside door={door} event={event} />
          </Pressable>
        ))}
      </View>
    </PlainCard>
  );
}

const REPLIES: readonly { key: keyof Replies; word: string }[] = [
  { key: 'coming', word: 'Coming' },
  { key: 'maybe', word: 'Not sure yet' },
  { key: 'noReply', word: 'No reply' },
  { key: 'held', word: 'Held' },
  { key: 'notComing', word: 'Not coming' },
];

/** Before the day, Guests, hosts and team stands in a card of its own, with the replies once guests can answer. */
export function PeopleCard({ event, open }: { event: StageSample; open: OpenDoor }) {
  const { replies } = event;
  if (replies == null)
    return <DoorsCard doors={['people']} event={event} across={false} open={open} />;

  return (
    <PlainCard testID="demo.overviewStages.people">
      <Pressable
        onPress={() => open('people')}
        style={({ pressed }) => [styles.people, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`${heardDoor('people', event)}. ${REPLIES.map(
          ({ key, word }) => `${word} ${replies[key]}`,
        ).join(', ')}`}
        testID="demo.overviewStages.door.people"
      >
        <View style={styles.peopleHead}>
          <DoorInside door="people" event={event} />
        </View>
        <View style={styles.bar}>
          {REPLIES.map(({ key }) => (
            <View key={key} style={[styles.share, { flexGrow: replies[key] }, SHARES[key]]}>
              {key === 'held' && <View style={styles.heldHalf} />}
            </View>
          ))}
        </View>
        <View style={styles.legend}>
          {REPLIES.map(({ key, word }) => (
            <View key={key} style={styles.legendItem}>
              <ReplyMark reply={key} />
              <Words size={13} ink={SECONDARY}>
                {word}
              </Words>
              <Words size={13} weight="semibold" figures>
                {String(replies[key])}
              </Words>
            </View>
          ))}
        </View>
      </Pressable>
    </PlainCard>
  );
}

function ReplyMark({ reply }: { reply: keyof Replies }) {
  const side = useMarkSize(14);

  return (
    <View
      style={[styles.mark, { width: side, height: side, borderRadius: side / 2 }, MARKS[reply]]}
    >
      {reply === 'coming' && (
        <Glyph name="tick" size={8} ink={tokens.colorInkOnDark} weight={3.2} />
      )}
      {reply === 'maybe' && (
        <Mark name="unsure" size={10} ink={BOARD.colorReplyMaybeInk} weight={3} />
      )}
      {reply === 'held' && <View style={styles.heldHalf} />}
      {reply === 'notComing' && <View style={styles.dash} />}
    </View>
  );
}

const OPEN_REPLY = { borderWidth: 1.5, borderColor: BOARD.colorReplyGrey };

const SHARES = StyleSheet.create({
  coming: { backgroundColor: BOARD.colorDone },
  maybe: {
    borderWidth: 1.5,
    borderColor: BOARD.colorReplyMaybe,
    backgroundColor: BOARD.colorReplyMaybeFill,
  },
  noReply: { ...OPEN_REPLY, backgroundColor: tokens.colorCard },
  held: { ...OPEN_REPLY, backgroundColor: tokens.colorCard },
  notComing: { backgroundColor: BOARD.colorReplyGrey },
});

const MARKS = StyleSheet.create({
  coming: { backgroundColor: BOARD.colorDone },
  maybe: {
    borderWidth: 2,
    borderColor: BOARD.colorReplyMaybe,
    backgroundColor: BOARD.colorReplyMaybeFill,
  },
  noReply: OPEN_REPLY,
  held: OPEN_REPLY,
  notComing: { backgroundColor: BOARD.colorReplyGrey },
});

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  words: { flex: 1, minWidth: 0, gap: tokens.spaceHair },
  stacked: { padding: tokens.spaceXxs },
  across: { flexDirection: 'row' },
  door: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacePillEnd,
    paddingVertical: 11,
    paddingLeft: tokens.spaceXl,
    paddingRight: tokens.spacePillEnd,
  },
  rule: {
    position: 'absolute',
    left: 66,
    right: 0,
    top: 0,
    height: 1,
    backgroundColor: BOARD.colorHairline,
  },
  part: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceLg,
    paddingLeft: tokens.spacePillEnd,
    paddingRight: tokens.spaceMd,
  },
  partBeside: { borderLeftWidth: 1, borderLeftColor: tokens.colorBorder },
  people: {
    paddingTop: tokens.spacePillEnd,
    paddingRight: tokens.spacePillEnd,
    paddingBottom: tokens.spaceLg,
    paddingLeft: tokens.spaceXl,
  },
  peopleHead: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacePillEnd },
  bar: {
    flexDirection: 'row',
    gap: tokens.spaceHair,
    paddingTop: tokens.spaceLg,
    paddingHorizontal: tokens.spaceHair,
    paddingBottom: tokens.spaceHair,
  },
  share: {
    flexBasis: 0,
    minWidth: tokens.spaceSm,
    height: tokens.spaceSm,
    borderRadius: tokens.spaceXxs,
    overflow: 'hidden',
  },
  heldHalf: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: '50%',
    backgroundColor: BOARD.colorReplyGrey,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: tokens.spacePillEnd,
    rowGap: tokens.spaceXs,
    paddingTop: tokens.spaceMd,
    paddingHorizontal: tokens.spaceHair,
    paddingBottom: tokens.spaceXxs,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  mark: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  dash: { width: 6, height: 2, borderRadius: 1, backgroundColor: tokens.colorInkOnDark },
});
