import type { Companion, GuestDetails, GuestNeeds } from '@soirely/api-client';
import {
  REPLY_KEY,
  type ReplyWord,
  companionShown,
  householdCount,
  householdRows,
  shownReply,
} from '@soirely/domain';
import { type ReactNode, type Ref, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import { AllergyChip, LOOK, ReplyMark } from '../guestList/GuestListParts.tsx';
import type { Standing as Mark } from '../guestList/guestListRules.ts';
import { PillWords, Words, useMarkSize, useTextScale } from '../overviewStages/StageMarks.tsx';
import {
  CARD_SIDE,
  Card,
  Door,
  Facts,
  Heading,
  Help,
  MARK_COLUMN,
  Pair,
  type Press,
  Rule,
  said,
  useRoom,
} from './GuestPageParts.tsx';
import {
  type Conversation,
  type Seat,
  type Section,
  type Stands,
  markedOf,
  partyOf,
} from './guestPageRules.ts';
import { useSpeech } from './GuestPageSpeech.tsx';
import { ZONE } from './guestPageSample.ts';
import {
  contactRows,
  conversationWords,
  heldLine,
  invitationWords,
  needsRows,
  replyRows,
  seatWords,
  story,
  whoRows,
} from './guestPageWords.ts';

const SECONDARY = tokens.colorInkSecondary;
const REPLY_GOES_UNDER = 1.5;

export interface CardsProps {
  guest: GuestDetails;
  stands: Stands;
  seat: Seat | null;
  conversation: Conversation | null;
  /** The companion whose row opened the page. */
  from: string | null;
  marked: Ref<ViewInstance>;
  /** The day their link was replaced, where the page has just found that out. */
  changed?: Ref<ViewInstance> | undefined;
  onSeat: Press;
  onConversation: Press;
}

export function PageCard({ section, ...props }: CardsProps & { section: Section }): ReactNode {
  switch (section) {
    case 'needs':
      return <NeedsCard {...props} />;
    case 'companions':
      return <PartyCard {...props} />;
    case 'seat':
      return <SeatCard {...props} />;
    case 'conversation':
      return (
        <Card doors testID="demo.guestPage.conversationCard">
          <ConversationDoor {...props} />
        </Card>
      );
    case 'contact':
      return <ContactCard {...props} />;
    case 'who':
      return <WhoCard {...props} />;
    case 'invitation':
      return <InvitationCard {...props} />;
    case 'reply':
      return <ReplyCard {...props} />;
  }
}

function useCompanionName(guest: GuestDetails): (at: number) => string {
  const { t } = useSpeech();
  const names = guest.companions.map((one) => one.fullName);

  return (at) => companionShown(t, guest.fullName, names, at);
}

function NeedsCard({ guest }: CardsProps) {
  const { t } = useSpeech();
  const room = useRoom();
  const nameOf = useCompanionName(guest);
  const people = [
    { key: guest.id, name: guest.fullName, needs: guest.needs ?? null },
    ...guest.companions.map((one, at) => ({
      key: one.id,
      name: nameOf(at),
      needs: one.needs ?? null,
    })),
  ].map((person) => ({ ...person, ...needsRows(t, person), note: person.needs?.note ?? null }));
  const having = people.filter(
    ({ allergies, rows, note }) => allergies.length > 0 || rows.length > 0 || note != null,
  );
  const named = having.some(({ key }) => key !== guest.id);

  return (
    <Card testID="demo.guestPage.needs">
      <Heading glyph="clipboard" title={t('guestNeeds.needs')} />
      {having.length === 0 && (
        <Words
          size={15}
          line={1.45}
          ink={SECONDARY}
          accessible
          style={{ paddingTop: room(12), paddingBottom: room(11) }}
          testID="demo.guestPage.noNeeds"
        >
          {story(t, 'noNeeds')}
        </Words>
      )}
      {having.map((person, index) => (
        <View key={person.key}>
          {index > 0 && <Rule />}
          {named && (
            <Words
              size={13}
              weight="semibold"
              ink={SECONDARY}
              accessible
              accessibilityRole="header"
              style={{ paddingTop: room(12) }}
            >
              {person.name}
            </Words>
          )}
          <PersonNeeds allergies={person.allergies} rows={person.rows} note={person.note} />
        </View>
      ))}
    </Card>
  );
}

function PersonNeeds({
  allergies,
  rows,
  note,
}: ReturnType<typeof needsRows> & { note: GuestNeeds['note'] }) {
  const { t } = useSpeech();
  const room = useRoom();
  const lock = useMarkSize(14);

  return (
    <>
      {allergies.length > 0 && (
        <View
          style={[styles.allergies, { minHeight: room(48), paddingVertical: room(12) }]}
          accessible
          accessibilityLabel={said([t('guestNeeds.allergies'), allergies.join(', ')])}
          testID="demo.guestPage.needs.allergies"
        >
          <Pair label={t('guestNeeds.allergies')}>
            <View style={styles.chipsEnd}>
              {allergies.map((word) => (
                <AllergyChip key={word} word={word} />
              ))}
            </View>
          </Pair>
        </View>
      )}
      {allergies.length > 0 && rows.length > 0 && <Rule />}
      <Facts rows={rows} testID="demo.guestPage.needs" />
      {note != null && (
        <>
          {(allergies.length > 0 || rows.length > 0) && <Rule />}
          <View
            style={[styles.note, { paddingTop: room(12), paddingBottom: room(11) }]}
            accessible
            accessibilityLabel={said([t('guestNeeds.privateNote'), note])}
            testID="demo.guestPage.needs.note"
          >
            <View style={styles.noteLabel}>
              <Glyph name="lock" size={lock} ink={SECONDARY} weight={2} />
              <Words size={13} weight="semibold" ink={SECONDARY} style={styles.shrink}>
                {t('guestNeeds.privateNote')}
              </Words>
            </View>
            <Words size={15} line={1.45}>
              {note}
            </Words>
          </View>
        </>
      )}
    </>
  );
}

/** The app's reply word as the Guest list's own mark draws it. */
export function markOf(word: ReplyWord): Mark {
  return word === 'walkIn' ? 'noReply' : word;
}

function PartyCard({ guest, stands, from, marked }: CardsProps) {
  const { t } = useSpeech();
  const nameOf = useCompanionName(guest);
  const lit = markedOf(guest, from);
  const household = partyOf(guest) === 'household';
  const count = householdCount(guest);
  const [holder] = householdRows(guest);
  const allergiesOf = (one: Companion) =>
    stands.manages && one.needs != null ? needsRows(t, one).allergies : [];

  return (
    <Card testID="demo.guestPage.companions">
      <Heading
        glyph="users"
        title={t(household ? 'guestList.householdTitle' : 'guestList.companionsTitle')}
        end={
          household && (
            <PillWords size={15} weight="semibold" ink={SECONDARY} figures accessible>
              {t('guestList.householdComing', { count: count.coming, people: count.people })}
            </PillWords>
          )
        }
      />
      {household && holder != null && (
        <Person
          name={guest.fullName}
          state={holder.state}
          help={t('guestList.invitationHolder')}
          testID="demo.guestPage.holder"
        />
      )}
      {guest.companions.map((one, at) => {
        const on = one.id === lit;

        return (
          <View key={one.id}>
            {(at > 0 || household) && <Rule />}
            <Person
              ref={on ? marked : undefined}
              name={nameOf(at)}
              unnamed={one.fullName == null}
              state={one.state as ReplyWord}
              allergies={allergiesOf(one)}
              help={one.state === 'held' ? heldLine(t) : null}
              lit={on}
              testID={`demo.guestPage.companion.${at}`}
            />
          </View>
        );
      })}
    </Card>
  );
}

function Person({
  name,
  unnamed = false,
  state,
  allergies = [],
  help,
  lit = false,
  ref,
  testID,
}: {
  name: string;
  unnamed?: boolean;
  state: ReplyWord;
  allergies?: readonly string[];
  help: string | null;
  lit?: boolean;
  ref?: Ref<ViewInstance> | undefined;
  testID: string;
}) {
  const { t } = useSpeech();
  const word = t(REPLY_KEY[state]);
  const room = useRoom();
  const side = room(CARD_SIDE);
  const scale = useTextScale();
  const [wraps, setWraps] = useState(false);

  return (
    <View
      ref={ref}
      style={[
        styles.person,
        wraps && styles.personAtTop,
        {
          minHeight: room(48),
          marginHorizontal: -side,
          paddingVertical: room(12),
          paddingHorizontal: side,
        },
        lit && styles.lit,
      ]}
      accessible
      accessibilityLabel={said([name, word, allergies.join(', '), help])}
      accessibilityState={lit ? { selected: true } : {}}
      testID={testID}
    >
      <View style={{ width: room(MARK_COLUMN) }}>
        <ReplyMark standing={markOf(state)} size={20} />
      </View>
      <View style={styles.grow}>
        {scale > REPLY_GOES_UNDER ? (
          <Pair label={name} value={word} quiet={unnamed} />
        ) : (
          <View style={styles.nameAndReply}>
            <Words
              size={17}
              ink={unnamed ? SECONDARY : tokens.colorInk}
              style={styles.grow}
              onLayout={(event) => setWraps(event.nativeEvent.layout.height > 17 * scale * 2)}
            >
              {name}
            </Words>
            <PillWords size={17} ink={SECONDARY}>
              {word}
            </PillWords>
          </View>
        )}
        {allergies.length > 0 && (
          <View style={styles.chips}>
            {allergies.map((allergy) => (
              <AllergyChip key={allergy} word={allergy} />
            ))}
          </View>
        )}
        {help != null && <Help>{help}</Help>}
      </View>
    </View>
  );
}

function SeatCard(props: CardsProps) {
  const { guest, stands, seat, conversation, onSeat } = props;
  const { t } = useSpeech();
  const room = useRoom();
  const words = seatWords(t, guest, seat);

  return (
    <Card doors testID="demo.guestPage.seatCard">
      <Door
        glyph="seat"
        label={t('seating.seatBlock')}
        value={words.value}
        help={words.help}
        onPress={stands.seats ? onSeat : null}
        testID="demo.guestPage.seat"
      />
      {stands.manages && conversation != null && (
        <>
          <Rule inset={room(MARK_COLUMN)} />
          <ConversationDoor {...props} />
        </>
      )}
    </Card>
  );
}

function ConversationDoor({ conversation, onConversation }: CardsProps) {
  const { t } = useSpeech();
  if (conversation == null) return null;
  const words = conversationWords(t, conversation);

  return (
    <Door
      glyph="request"
      label={t('guestList.theirConversation')}
      value={words.value}
      help={[words.help]}
      onPress={onConversation}
      testID="demo.guestPage.conversation"
    />
  );
}

function ContactCard({ guest }: CardsProps) {
  const speech = useSpeech();

  return (
    <Card testID="demo.guestPage.contact">
      <Heading glyph="mail" title={story(speech.t, 'contactHeading')} />
      <Facts rows={contactRows(speech, guest, ZONE)} testID="demo.guestPage.contact" />
    </Card>
  );
}

function WhoCard({ guest, stands }: CardsProps) {
  const speech = useSpeech();

  return (
    <Card testID="demo.guestPage.who">
      <Heading glyph="person" title={story(speech.t, 'detailsHeading')} />
      <Facts rows={whoRows(speech, guest, stands.manages, ZONE)} testID="demo.guestPage.who" />
    </Card>
  );
}

function InvitationCard({ guest, stands, changed }: CardsProps) {
  const speech = useSpeech();
  const room = useRoom();
  const { rows, note } = invitationWords(speech, guest, stands, ZONE);

  return (
    <Card testID="demo.guestPage.invitation">
      <Heading glyph="link" title={speech.t('guestList.invitation')} />
      <Facts
        rows={rows}
        testID="demo.guestPage.invitation"
        marked={{ key: 'replaced', ref: changed }}
      />
      {note != null && (
        <>
          <Rule />
          <Words
            size={15}
            line={1.45}
            ink={SECONDARY}
            accessible
            style={{ paddingVertical: room(13) }}
            testID="demo.guestPage.invitation.note"
          >
            {note}
          </Words>
        </>
      )}
    </Card>
  );
}

function ReplyCard({ guest, stands }: CardsProps) {
  const speech = useSpeech();
  const reply = shownReply(guest);
  const word = speech.t(REPLY_KEY[reply]);

  return (
    <Card testID="demo.guestPage.reply">
      <Heading
        glyph="inbox"
        title={speech.t('guestList.replyHeading')}
        end={
          <View
            style={styles.replyEnd}
            accessible
            accessibilityLabel={word}
            testID="demo.guestPage.reply.word"
          >
            <ReplyMark standing={markOf(reply)} size={16} />
            <PillWords size={15} weight="semibold" style={styles.shrink}>
              {word}
            </PillWords>
          </View>
        }
      />
      <Facts rows={replyRows(speech, guest, stands, ZONE)} testID="demo.guestPage.reply" />
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  allergies: { justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 5 },
  chipsEnd: {
    flexGrow: 1,
    maxWidth: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 6,
  },
  note: { gap: 3 },
  noteLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  person: { flexDirection: 'row', alignItems: 'center' },
  personAtTop: { alignItems: 'flex-start' },
  nameAndReply: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  lit: { backgroundColor: LOOK.selected, boxShadow: `inset 3px 0 0 ${tokens.colorAccent}` },
  replyEnd: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 7 },
});
