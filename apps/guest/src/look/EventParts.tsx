import type { ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { DoorQr } from './DoorQr.tsx';
import { Artwork, Fade, Thumb } from './Artwork.tsx';
import { ART_COLOURS, LIFT, LOOK, SHADOW } from './look.ts';
import {
  codeLetsIn,
  codeName,
  eventOf,
  type GuestState,
  INVITATIONS,
  type InvitationId,
  partyNow,
  whenOf,
} from '../state/model.ts';
import {
  Card,
  CardTitle,
  Icon,
  Quiet,
  ReplyMark,
  replyWords,
  useLargeText,
  Words,
} from './Parts.tsx';

export function Cover({
  id,
  height,
  children,
  square = false,
  wide = false,
}: {
  id: InvitationId;
  height: number;
  children: ReactNode;
  square?: boolean;
  /** Words at the left of the art, not under it. */
  wide?: boolean;
}) {
  const { event } = INVITATIONS[id];
  const large = useLargeText();

  return (
    <View
      style={[
        styles.cover,
        { minHeight: height, backgroundColor: ART_COLOURS[event][1] },
        square && styles.square,
      ]}
    >
      {wide ? (
        <>
          <View style={styles.wideArt}>
            <Artwork event={event} />
          </View>
          <Fade
            colour={ART_COLOURS[event][1]}
            across
            stops={[
              [0, 1],
              [0.38, 1],
              [0.68, 0],
            ]}
          />
        </>
      ) : (
        <View style={styles.coverArt}>
          <Artwork event={event} />
        </View>
      )}
      <View
        style={[styles.coverWords, wide && styles.wideWords, !wide && large && styles.artAbove]}
      >
        {!wide && (
          <Fade
            colour={ART_COLOURS[event][1]}
            stops={[
              [0, 0],
              [0.22, 0.85],
              [0.4, 0.97],
              [1, 1],
            ]}
          />
        )}
        {children}
      </View>
    </View>
  );
}

export function Banner({
  id,
  when,
  onCard = false,
}: {
  id: InvitationId;
  when: string;
  onCard?: boolean;
}) {
  const { event } = INVITATIONS[id];
  const dark = ART_COLOURS[event][1];

  return (
    <View style={[styles.banner, onCard && styles.bannerOnCard, { backgroundColor: dark }]}>
      <Artwork event={event} />
      <Fade
        colour={dark}
        across
        stops={[
          [0, 1],
          [0.48, 1],
          [0.82, 0],
        ]}
      />
      <View style={styles.bannerWords}>
        <Words size={24} weight="bold" colour={LOOK.white} line={1.15} heading>
          {eventOf(id).name}
        </Words>
        {when !== '' && (
          <Words weight="semibold" colour={LOOK.white} line={1.4}>
            {when}
          </Words>
        )}
      </View>
    </View>
  );
}

export function Mini({ id, party }: { id: InvitationId; party?: string }) {
  const large = useLargeText();

  return (
    <View style={styles.mini}>
      {!large && <Thumb event={INVITATIONS[id].event} width={46} height={62} />}
      <View style={styles.fill}>
        <Words size={18} weight="bold" line={1.25}>
          {eventOf(id).name}
        </Words>
        <Words size={15} colour={LOOK.second}>
          {party ?? INVITATIONS[id].party}
        </Words>
      </View>
    </View>
  );
}

export function PartyRow({
  id,
  state,
  onPress,
  chosen = false,
}: {
  id: InvitationId;
  state: GuestState;
  onPress: () => void;
  chosen?: boolean;
}) {
  const party = partyNow(state, id);
  const { reply } = state.answers[id];
  const large = useLargeText();

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${party.replace(/\.$/u, '')}. ${replyWords(reply)}`}
      accessibilityState={{ selected: chosen }}
      style={({ pressed }) => [styles.partyRow, chosen && styles.chosen, pressed && styles.pressed]}
      testID={`guest.party.${id}`}
    >
      <View style={[styles.partyWords, large && styles.partyStacked]}>
        <Words size={15} weight="semibold" line={1.3}>
          {party}
        </Words>
        <ReplyMark reply={reply} size={14} />
      </View>
      <Icon name="next" size={18} colour={LOOK.third} />
    </Pressable>
  );
}

export function EventRow({
  id,
  party,
  line,
  mark,
  onPress,
  chosen = false,
  brief = false,
}: {
  id: InvitationId;
  party: string;
  line?: string;
  mark: ReactNode;
  onPress: () => void;
  chosen?: boolean;
  /** In the narrow list beside an invitation, which says where. */
  brief?: boolean;
}) {
  const event = eventOf(id);
  const large = useLargeText();

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: chosen }}
      style={({ pressed }) => [styles.eventRow, chosen && styles.chosen, pressed && styles.pressed]}
      testID={`guest.event.${id}`}
    >
      {!large && <Thumb event={INVITATIONS[id].event} />}
      <View style={styles.eventWords}>
        <Words size={17} weight="semibold" line={1.25}>
          {event.name}
        </Words>
        <Words size={14} colour={LOOK.second}>
          {brief ? event.shortWhen : `${event.shortWhen} · ${event.town ?? event.shortVenue}`}
        </Words>
        <Words size={14} colour={LOOK.second}>
          {party}
        </Words>
        {mark}
        {line != null && (
          <Words size={14} weight="semibold" colour={LOOK.accent}>
            {line}
          </Words>
        )}
      </View>
      <Icon name="next" size={18} colour={LOOK.third} />
    </Pressable>
  );
}

const QR_MOST = 340;

export function CodeCard({
  id,
  state,
  mark,
  sub,
  title,
  stale = false,
}: {
  id: InvitationId;
  state: GuestState;
  mark?: ReactNode;
  sub?: string;
  /** Without the event's banner, as on the day's own page. */
  title?: string;
  /** Saved, so the time on it may have changed. */
  stale?: boolean;
}) {
  const { width } = useWindowDimensions();
  const large = useLargeText();
  const when = stale ? '' : whenOf(state, id);
  const side = Math.min(QR_MOST, width - 100);

  return (
    <View style={styles.code}>
      {title == null && !large && <Banner id={id} onCard when={when} />}
      <View style={styles.codeBody}>
        {title == null && large && (
          <View style={styles.codeHead}>
            <Words size={24} weight="bold" line={1.15} centred heading>
              {eventOf(id).name}
            </Words>
            {when !== '' && (
              <Words weight="semibold" line={1.4} centred>
                {when}
              </Words>
            )}
          </View>
        )}
        {title != null && (
          <Words size={18} weight="bold" centred heading>
            {title}
          </Words>
        )}
        {mark}
        <DoorQr code={`guest-${id}`} side={title == null ? side : side * 0.86} />
        <Words size={19} weight="bold" line={1.25} centred>
          {codeName(state, id)}
        </Words>
        <Quiet size={15} centred>
          {sub ?? codeLetsIn(state, id)}
        </Quiet>
      </View>
    </View>
  );
}

const PROGRAMME = [
  ['18:00', '19:00', 'Doors and welcome drinks'],
  ['19:00', '20:00', 'Dinner'],
  ['20:30', '21:30', 'Speeches and cake'],
  ['21:00', '22:00', 'Dancing'],
  ['01:00', '01:00', 'Goodnight'],
] as const;

export function Programme({ moved }: { moved: boolean }) {
  return (
    <Card gap={11}>
      <CardTitle>Programme</CardTitle>
      {PROGRAMME.map(([first, now, what]) => (
        <View key={what} style={styles.part}>
          <View style={styles.time}>
            <Words weight="semibold" line={1.4}>
              {moved ? now : first}
            </Words>
          </View>
          <View style={styles.fill}>
            <Words line={1.4}>{what}</Words>
          </View>
        </View>
      ))}
      <Words size={14} colour={LOOK.second}>
        Times in London.
      </Words>
    </Card>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  cover: { borderRadius: 28, overflow: 'hidden', justifyContent: 'flex-end' },
  square: { borderRadius: 0 },
  coverArt: { position: 'absolute', top: 0, left: 0, right: 0, height: 480 },
  coverWords: {
    paddingTop: 58,
    paddingHorizontal: 22,
    paddingBottom: 22,
    gap: 7,
    alignItems: 'flex-start',
  },
  wideArt: { position: 'absolute', top: 0, right: 0, bottom: 0, width: '64%' },
  wideWords: { maxWidth: '62%', paddingTop: 22 },
  artAbove: { paddingTop: 150 },
  banner: {
    minHeight: 92,
    borderRadius: 22,
    overflow: 'hidden',
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingVertical: 16,
  },
  bannerOnCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  bannerWords: { maxWidth: '68%' },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  partyRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: LOOK.page,
  },
  partyWords: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 10,
    rowGap: 4,
  },
  partyStacked: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'flex-start' },
  chosen: { borderColor: LOOK.accent, backgroundColor: LOOK.tint },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 15,
    padding: 14,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: LOOK.card,
    boxShadow: SHADOW,
  },
  eventWords: { flex: 1, minWidth: 0, gap: 3 },
  code: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    borderRadius: 28,
    backgroundColor: LOOK.card,
    boxShadow: LIFT,
  },
  codeHead: { gap: 6 },
  codeBody: { alignItems: 'center', gap: 10, padding: 22 },
  part: { flexDirection: 'row', gap: 16 },
  time: { minWidth: 52 },
});
