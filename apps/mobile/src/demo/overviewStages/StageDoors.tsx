import { Pressable, StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import { PlainCard } from './StageCards.tsx';
import {
  Chevron,
  Mark,
  type StageGlyph,
  Tile,
  Words,
  useMarkSize,
  useStacked,
} from './StageMarks.tsx';
import { DOORS, type Door, guestsLine, settingsLine } from './overviewStagesRules.ts';
import type { GuestCounts, StageSample } from './overviewStagesSample.ts';
import { BOARD } from './overviewStagesTokens.ts';

const SECONDARY = tokens.colorInkSecondary;

const DOOR: Record<Door, { glyph: StageGlyph; colour: string; title: string }> = {
  people: { glyph: 'users', colour: BOARD.colorGuests, title: 'Guests, hosts and team' },
  about: { glyph: 'info', colour: BOARD.colorAbout, title: 'About this event' },
  settings: { glyph: 'settings', colour: tokens.colorInk, title: 'Event settings' },
};

const ABOUT = 'Dates, venue, reply date, type, currency, name and cover';

type OpenDoor = (door: Door) => void;

function lineOf(door: Door, event: StageSample): { strong: string | null; line: string } {
  if (door === 'people') return event.people;

  return { strong: null, line: door === 'about' ? ABOUT : settingsLine(event.reader) };
}

function heardDoor(door: Door, event: StageSample): string {
  const { strong, line } = lineOf(door, event);

  return `${DOOR[door].title}. ${[strong, line].filter((part) => part != null).join(' ')}`;
}

function DoorLine({ door, event }: { door: Door; event: StageSample }) {
  const { strong, line } = lineOf(door, event);

  return (
    <Words size={13.5} line={1.4} weight="medium" ink={SECONDARY}>
      {strong != null && (
        <Words size={13.5} line={1.4} weight="semibold">
          {`${strong} `}
        </Words>
      )}
      {line}
    </Words>
  );
}

/** The three ways into the rest of the event, the page's last card: stacked, or across in three equal parts on an iPad on its side. */
export function DoorsCard({
  event,
  across,
  open,
}: {
  event: StageSample;
  across: boolean;
  open: OpenDoor;
}) {
  const under = useStacked() && !across;

  return (
    <PlainCard testID="demo.overviewStages.doors">
      <View style={across ? null : styles.stacked}>
        <Words
          size={17}
          weight="bold"
          accessible
          accessibilityRole="header"
          style={across ? styles.headingAcross : styles.heading}
        >
          This event
        </Words>
        <View style={across ? styles.across : null}>
          {DOORS.map((door, index) => {
            const { glyph, colour, title } = DOOR[door];

            return (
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
                {under ? (
                  <View style={styles.words}>
                    <View style={styles.doorTop}>
                      <Tile glyph={glyph} colour={colour} door />
                      <Words size={16} weight="semibold" style={styles.grow}>
                        {title}
                      </Words>
                      <Chevron />
                    </View>
                    <DoorLine door={door} event={event} />
                  </View>
                ) : (
                  <>
                    <View style={across && styles.tileAcross}>
                      <Tile glyph={glyph} colour={colour} door />
                    </View>
                    {across ? (
                      <View style={styles.words}>
                        <View style={styles.titleAcross}>
                          <Words size={16} weight="semibold" style={styles.grow}>
                            {title}
                          </Words>
                          <Chevron />
                        </View>
                        <DoorLine door={door} event={event} />
                      </View>
                    ) : (
                      <>
                        <View style={styles.words}>
                          <Words size={16} weight="semibold">
                            {title}
                          </Words>
                          <DoorLine door={door} event={event} />
                        </View>
                        <Chevron />
                      </>
                    )}
                  </>
                )}
              </Pressable>
            );
          })}
        </View>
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

type Replies = Pick<GuestCounts, 'coming' | 'maybe' | 'noReply' | 'held' | 'notComing'>;

/** Planning's room in one bar: who is invited and how they have answered, which opens Guests. */
export function GuestsCard({ guests, onPress }: { guests: GuestCounts; onPress: () => void }) {
  const { line, replies } = guestsLine(guests);
  const heard = replies
    ? `${line}. ${REPLIES.map(({ key, word }) => `${word} ${guests[key]}`).join(', ')}`
    : line;

  return (
    <PlainCard testID="demo.overviewStages.guests">
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.people, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`Guests. ${heard}. Opens Guests`}
        testID="demo.overviewStages.guests.open"
      >
        <View style={styles.peopleHead}>
          <Tile glyph="users" colour={BOARD.colorGuests} door />
          <View style={styles.words}>
            <Words size={16} weight="semibold">
              Guests
            </Words>
            <Words size={13.5} line={1.4} weight="medium" ink={SECONDARY} figures>
              {line}
            </Words>
          </View>
          <Chevron />
        </View>
        {replies && (
          <>
            <View style={styles.bar}>
              {REPLIES.filter(({ key }) => guests[key] > 0).map(({ key }) => (
                <View key={key} style={[styles.share, { flexGrow: guests[key] }, SHARES[key]]}>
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
                    {String(guests[key])}
                  </Words>
                </View>
              ))}
            </View>
          </>
        )}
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
  grow: { flex: 1, minWidth: 0 },
  stacked: { padding: tokens.spaceXxs },
  heading: { paddingTop: tokens.spaceLg, paddingHorizontal: tokens.spaceXl, paddingBottom: 2 },
  headingAcross: { paddingTop: 9, paddingHorizontal: tokens.spacePillEnd, paddingBottom: 1 },
  across: { flexDirection: 'row' },
  tileAcross: { marginTop: 3 },
  titleAcross: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  doorTop: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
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
    alignItems: 'flex-start',
    gap: tokens.spaceLg,
    paddingTop: 7,
    paddingRight: tokens.spaceMd,
    paddingBottom: 9,
    paddingLeft: tokens.spacePillEnd,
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
    minHeight: tokens.spaceLg + tokens.spaceSm + tokens.spaceHair,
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
