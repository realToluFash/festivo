import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DemoOnly } from '../kit/DemoOnly.tsx';
import { useLayout } from '../kit/layout.ts';
import { CardStack, Thumb } from '../look/Artwork.tsx';
import { Cover, EventRow, PartyRow } from '../look/EventParts.tsx';
import { LOOK, SHADOW } from '../look/look.ts';
import {
  awayOf,
  codeName,
  eventOf,
  type GuestState,
  hasCode,
  INVITATIONS,
  type InvitationId,
  partyNow,
  past,
  reconnect,
  savedCode,
  savedCodes,
  upcoming,
  whenOf,
} from '../state/model.ts';
import { change, useGuestState } from '../state/store.ts';
import { back, backTo, go, type InvitationTab } from '../state/nav.ts';
import { InvitationPane } from './InvitationPage.tsx';
import {
  Alone,
  BackPill,
  Button,
  Card,
  CardTitle,
  Heading,
  Icon,
  Item,
  Items,
  Notice,
  Page,
  Quiet,
  ReplyMark,
  TopBar,
  useLargeText,
  Words,
} from '../look/Parts.tsx';

type Shown = 'upcoming' | 'past';
type Open = (id: InvitationId, tab?: InvitationTab) => void;

const openPage: Open = (of, tab) => go('invitation', tab == null ? { of } : { of, tab });

function Head() {
  return (
    <View style={styles.head}>
      <View style={styles.fill}>
        <Words size={34} weight="bold" line={1.12} heading>
          Invitations
        </Words>
      </View>
      <Pressable
        onPress={() => go('profile')}
        accessibilityRole="button"
        accessibilityLabel="Your profile"
        style={({ pressed }) => [styles.face, pressed && styles.pressed]}
        testID="guest.profile"
      >
        <View style={styles.faceIn}>
          <Words size={14} weight="bold" colour={LOOK.accent} most={1.2}>
            FA
          </Words>
        </View>
      </Pressable>
    </View>
  );
}

function Segments({ shown, onShow }: { shown: Shown; onShow: (shown: Shown) => void }) {
  return (
    <View style={styles.segments} accessibilityRole="tablist">
      {(['upcoming', 'past'] as const).map((one) => (
        <Pressable
          key={one}
          onPress={() => onShow(one)}
          accessibilityRole="tab"
          accessibilityState={{ selected: one === shown }}
          style={[styles.segment, one === shown && styles.segmentOn]}
          testID={`guest.${one}`}
        >
          <Words
            size={15}
            weight="semibold"
            colour={one === shown ? LOOK.ink : LOOK.second}
            centred
            most={1.6}
          >
            {one === 'upcoming' ? 'Upcoming' : 'Past'}
          </Words>
        </Pressable>
      ))}
    </View>
  );
}

function CoverWords({ id, state }: { id: InvitationId; state: GuestState }) {
  const large = useLargeText();

  return (
    <>
      {!large && (
        <View style={styles.chip}>
          <Words size={14} weight="semibold" colour={LOOK.white} line={1.2}>
            {awayOf(state, id)}
          </Words>
        </View>
      )}
      <Words size={32} weight="bold" colour={LOOK.white} line={1.12} heading>
        {eventOf(id).name}
      </Words>
      <Words weight="semibold" colour={LOOK.white} line={1.4}>
        {INVITATIONS[id].event === 'wedding' ? 'Thu 5 to Sat 7 November' : whenOf(state, id)}
      </Words>
      <Words colour={LOOK.whiteSoft} line={1.4}>
        {eventOf(id).venue}
      </Words>
    </>
  );
}

function NextCard({
  id,
  state,
  open,
  height,
}: {
  id: InvitationId;
  state: GuestState;
  open: Open;
  height: number;
}) {
  const large = useLargeText();

  return (
    <View style={styles.next}>
      <Pressable
        onPress={() => open(id)}
        accessibilityRole="button"
        style={({ pressed }) => [styles.nextTop, pressed && styles.pressed]}
        testID={`guest.event.${id}`}
      >
        <Cover id={id} height={height} square>
          <CoverWords id={id} state={state} />
        </Cover>
      </Pressable>
      <View style={[styles.nextFoot, large && styles.stacked]}>
        <View style={!large && styles.nextWords}>
          <Words size={14} colour={LOOK.second} line={1.4}>
            {partyNow(state, id)}
          </Words>
          <ReplyMark reply={state.answers[id].reply} size={16} />
        </View>
        {id === 'ireti' && state.paused ? (
          <Words size={15} weight="semibold" colour={LOOK.waitText}>
            Paused
          </Words>
        ) : (
          hasCode(state, id) && (
            <Button
              label="Your code"
              kind="tint"
              icon="code"
              fits={!large}
              onPress={() => open(id, 'code')}
            />
          )
        )}
      </View>
    </View>
  );
}

function Wedding({
  ids,
  state,
  open,
  first,
  height,
  chosen,
}: {
  ids: readonly InvitationId[];
  state: GuestState;
  open: Open;
  first: boolean;
  height: number;
  chosen: InvitationId | null;
}) {
  const large = useLargeText();
  const [lead] = ids;
  if (lead == null) return null;
  const rows = ids.map((id) => (
    <PartyRow key={id} id={id} state={state} chosen={chosen === id} onPress={() => open(id)} />
  ));
  if (first) {
    return (
      <View style={styles.next}>
        <View style={styles.nextTop}>
          <Cover id={lead} height={height} square>
            <CoverWords id={lead} state={state} />
          </Cover>
        </View>
        <View style={styles.nextRows}>{rows}</View>
      </View>
    );
  }
  if (ids.length === 1) {
    return (
      <EventRow
        id={lead}
        party={partyNow(state, lead)}
        mark={<ReplyMark reply={state.answers[lead].reply} />}
        chosen={chosen === lead}
        onPress={() => open(lead)}
      />
    );
  }
  const event = eventOf(lead);

  return (
    <Card gap={10} style={styles.tight}>
      <View style={styles.weddingTop}>
        {!large && <Thumb event="wedding" />}
        <View style={styles.weddingWords}>
          <Words size={17} weight="semibold" line={1.25} heading>
            {event.name}
          </Words>
          <Words size={14} colour={LOOK.second}>
            {event.shortWhen}
          </Words>
          <Words size={14} colour={LOOK.second}>
            {event.venue}
          </Words>
          <Words size={14} weight="semibold" colour={LOOK.second}>
            2 invitations
          </Words>
        </View>
      </View>
      {rows}
    </Card>
  );
}

function Upcoming({
  state,
  open,
  height = 300,
  grid = false,
  chosen = null,
}: {
  state: GuestState;
  open: Open;
  height?: number;
  grid?: boolean;
  chosen?: InvitationId | null;
}) {
  const ids = upcoming(state);
  const [first] = ids;
  const weddings = ids.filter((id) => INVITATIONS[id].event === 'wedding');
  const weddingFirst = first != null && weddings.includes(first);
  const rest = (
    <>
      {!weddingFirst && weddings.length > 0 && (
        <View style={grid && styles.half}>
          <Wedding
            ids={weddings}
            state={state}
            open={open}
            first={false}
            height={height}
            chosen={chosen}
          />
        </View>
      )}
      {ids.includes('dinner') && (
        <View style={grid && styles.half}>
          <EventRow
            id="dinner"
            party={partyNow(state, 'dinner')}
            mark={<ReplyMark reply={state.answers.dinner.reply} />}
            chosen={chosen === 'dinner'}
            onPress={() => open('dinner')}
          />
        </View>
      )}
    </>
  );

  return (
    <>
      {ids.includes('ireti') && <NextCard id="ireti" state={state} open={open} height={height} />}
      {weddingFirst && (
        <Wedding ids={weddings} state={state} open={open} first height={height} chosen={chosen} />
      )}
      {grid ? <View style={styles.grid}>{rest}</View> : rest}
      <Quiet size={14} centred>
        {state.link === 'online'
          ? 'To add an invitation, open the link the host sent you.'
          : 'Codes saved on this phone work without a connection. Other details need one.'}
      </Quiet>
    </>
  );
}

function SideRows({
  state,
  open,
  chosen,
}: {
  state: GuestState;
  open: Open;
  chosen: InvitationId | null;
}) {
  return (
    <>
      {upcoming(state).map((id) => (
        <EventRow
          key={id}
          id={id}
          brief
          party={partyNow(state, id)}
          mark={<ReplyMark reply={state.answers[id].reply} />}
          chosen={chosen === id}
          onPress={() => open(id)}
        />
      ))}
    </>
  );
}

function PastRows({
  state,
  open,
  chosen = null,
}: {
  state: GuestState;
  open: Open;
  chosen?: InvitationId | null;
}) {
  const ids = past(state);

  return (
    <>
      {ids.includes('lunch') && (
        <EventRow
          id="lunch"
          party={INVITATIONS.lunch.party}
          mark={<ReplyMark reply="off" />}
          chosen={chosen === 'lunch'}
          onPress={() => open('lunch')}
        />
      )}
      {ids.includes('kemi') && (
        <EventRow
          id="kemi"
          party={INVITATIONS.kemi.party}
          mark={<ReplyMark reply="coming" />}
          line="A thank you from the hosts"
          chosen={chosen === 'kemi'}
          onPress={() => open('kemi')}
        />
      )}
      <Quiet size={14} centred>
        A host decides how long their event stays here. When they remove it, it leaves this list.
      </Quiet>
    </>
  );
}

function Empty() {
  return (
    <Page
      bar={<Head />}
      centred
      foot={<Button label="How to find a link" kind="plain" onPress={() => go('find')} />}
    >
      <CardStack />
      <Words size={24} weight="bold" line={1.2} centred heading>
        Your invitations will live here
      </Words>
      <Quiet size={17} centred>
        Open the link a host sent you, then choose Save to my invitations.
      </Quiet>
      <Quiet size={15} centred>
        We don’t search for invitations by your name, email or phone number. Only you can add one.
      </Quiet>
    </Page>
  );
}

function Nothing({ shown }: { shown: Shown }) {
  return shown === 'upcoming' ? (
    <Alone icon="card" title="Nothing coming up">
      To add an invitation, open the link a host sent you, then choose Save to my invitations.
    </Alone>
  ) : (
    <Alone icon="card" title="Nothing in the past">
      Your invitations move here when the event is over or called off.
    </Alone>
  );
}

function Loading() {
  return (
    <Page bar={<Head />}>
      <Segments shown="upcoming" onShow={() => undefined} />
      <View accessible accessibilityLabel="Loading your invitations" style={styles.shapes}>
        <View style={styles.next}>
          <View style={styles.shapeTall} />
          <View style={styles.nextRows}>
            <View style={[styles.line, styles.lineShort]} />
            <View style={styles.line} />
          </View>
        </View>
        {[0, 1].map((row) => (
          <View key={row} style={styles.savedCode}>
            <View style={styles.shapeThumb} />
            <View style={styles.shapeWords}>
              <View style={styles.line} />
              <View style={[styles.line, styles.lineMid]} />
              <View style={[styles.line, styles.lineShort]} />
            </View>
          </View>
        ))}
      </View>
      <DemoOnly title="Demo only: the list arrives">
        <Button label="Finish loading" kind="text" onPress={retry} />
      </DemoOnly>
    </Page>
  );
}

function retry(): void {
  change(reconnect);
}

function Failed() {
  return (
    <Page
      bar={<Head />}
      foot={
        <>
          <Button label="Try again" onPress={retry} />
          <Button label="Show codes saved on this phone" kind="plain" onPress={() => go('codes')} />
        </>
      }
    >
      <Alone
        icon="offline"
        title="Your invitations didn’t load"
        fill={LOOK.segment}
        colour={LOOK.second}
      >
        Nothing is lost. Check your connection and try again.
      </Alone>
    </Page>
  );
}

export function InvitationsScreen({
  beside,
  tab: from = 'invitation',
}: {
  beside: InvitationId | null;
  tab?: InvitationTab | undefined;
}) {
  const state = useGuestState();
  const { kind } = useLayout();
  const [shown, setShown] = useState<Shown>('upcoming');
  const [chosen, setChosen] = useState<{ id: InvitationId; tab: InvitationTab } | null>(
    beside == null ? null : { id: beside, tab: from },
  );
  const empty = upcoming(state).length === 0 && past(state).length === 0;
  if (state.link === 'loading') return <Loading />;
  if (state.link === 'cold') return <Failed />;
  if (empty) return <Empty />;

  const listed = shown === 'upcoming' ? upcoming(state) : past(state);
  const segments = <Segments shown={shown} onShow={setShown} />;
  const offline = state.link === 'dropped' && (
    <Notice kind="offline">You’re offline. This list was last updated today at 17:52.</Notice>
  );
  if (kind === 'tabletLandscape') {
    const id = chosen != null && listed.includes(chosen.id) ? chosen.id : listed[0];
    const tab = chosen?.id === id ? chosen?.tab : undefined;
    const open: Open = (to, at = 'invitation') => setChosen({ id: to, tab: at });

    return (
      <View style={styles.split}>
        <View style={styles.sideList}>
          <Page bar={<Head />} inPane gap={14}>
            {segments}
            {offline}
            {listed.length === 0 ? (
              <Quiet centred>{`No ${shown} invitations.`}</Quiet>
            ) : shown === 'upcoming' ? (
              <SideRows state={state} open={open} chosen={id ?? null} />
            ) : (
              <PastRows state={state} open={open} chosen={id ?? null} />
            )}
          </Page>
        </View>
        <View style={styles.fill}>
          {id == null ? (
            <Page inPane centred>
              <Nothing shown={shown} />
            </Page>
          ) : (
            <InvitationPane
              key={id}
              id={id}
              at={tab}
              onTab={(to) => setChosen({ id, tab: to })}
              beside
            />
          )}
        </View>
      </View>
    );
  }
  const tablet = kind !== 'phone';

  return (
    <Page bar={<Head />} wide={tablet}>
      <View style={tablet && styles.tabletSegments}>{segments}</View>
      {offline}
      {listed.length === 0 ? (
        <Nothing shown={shown} />
      ) : shown === 'upcoming' ? (
        <Upcoming state={state} open={openPage} height={tablet ? 380 : 300} grid={tablet} />
      ) : (
        <PastRows state={state} open={openPage} />
      )}
    </Page>
  );
}

export function FindScreen() {
  return (
    <Page bar={<TopBar left={<BackPill onPress={() => back()} />} />}>
      <Heading title="Find your invitation link">
        It’s in the message the host sent you. It opens your invitation.
      </Heading>
      <Items>
        <Item icon="mail" title="Email" sub="Look for the event’s name in your inbox" />
        <Item icon="phone" title="Text message" sub="Look for a link that starts with soirely" />
        <Item icon="message" title="WhatsApp" sub="Open the message with the invitation" />
      </Items>
      <Card>
        <CardTitle>Can’t find it?</CardTitle>
        <Quiet>
          Ask the host to send your invitation again. We can’t look it up for you, because that
          could show it to the wrong person.
        </Quiet>
      </Card>
    </Page>
  );
}

export function SavedCodesScreen() {
  const state = useGuestState();

  return (
    <Page bar={<TopBar left={<BackPill label="Invitations" onPress={() => back()} />} />} gap={14}>
      <Words size={30} weight="bold" line={1.12} heading>
        Your codes
      </Words>
      {state.link !== 'online' && (
        <Notice kind="offline">
          You’re offline. These codes were saved before you lost connection.
        </Notice>
      )}
      {savedCodes(state).map((id) => {
        const code = savedCode(state, id);

        return (
          <Pressable
            key={id}
            onPress={() => go('invitation', { of: id, tab: 'code' })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.savedCode, pressed && styles.pressed]}
            testID={`guest.saved-code.${id}`}
          >
            <Thumb event={INVITATIONS[id].event} />
            <View style={styles.weddingWords}>
              <Words size={17} weight="semibold" line={1.25}>
                {eventOf(id).name}
              </Words>
              <Words size={14} colour={LOOK.second}>
                {codeName(state, id)}
              </Words>
              {code != null && code !== 'expired' && (
                <Words size={14} weight="semibold" colour={LOOK.doneText}>
                  {code.until}
                </Words>
              )}
            </View>
            <Icon name="next" size={18} colour={LOOK.third} />
          </Pressable>
        );
      })}
      <Items>
        <Item
          icon="search"
          title="A code isn’t here"
          sub="What to do at the door"
          onPress={() => go('no-code')}
        />
      </Items>
    </Page>
  );
}

export function NoCodeScreen() {
  return (
    <Page
      bar={<TopBar left={<BackPill label="Your codes" onPress={() => back('codes')} />} />}
      foot={
        <Button
          label="Try to connect"
          kind="plain"
          onPress={() => {
            change(reconnect);
            backTo('list');
          }}
        />
      }
    >
      <Alone icon="search" title="Give your name at the door">
        The host’s team can find you on the list. Say the name on your invitation and the event.
      </Alone>
      <Card gap={6}>
        <CardTitle>Why it isn’t here</CardTitle>
        <Quiet>
          A code is saved when you open your invitation with a connection. It’s deleted after 24
          hours, or when the event ends.
        </Quiet>
      </Card>
    </Page>
  );
}

export function WithdrawnScreen() {
  return (
    <Page
      bar={<TopBar left={<BackPill label="Invitations" onPress={() => backTo('list')} />} />}
      foot={<Button label="Back to my invitations" kind="plain" onPress={() => backTo('list')} />}
    >
      <Card gap={10} style={styles.roomy}>
        <View style={styles.greyTile}>
          <Icon name="code" size={30} />
        </View>
        <Words size={24} weight="bold" line={1.2} heading>
          This code no longer works
        </Words>
        <Quiet>
          The host has replaced or withdrawn the invitation. The code has been removed from this
          phone.
        </Quiet>
      </Card>
      <Card gap={6}>
        <CardTitle>Still expect to go?</CardTitle>
        <Quiet>Ask the host for a new link. At the door, give your name.</Quiet>
      </Card>
    </Page>
  );
}

export function GoneScreen() {
  return (
    <Page
      bar={<TopBar left={<BackPill label="Invitations" onPress={() => backTo('list')} />} />}
      foot={<Button label="Back to my invitations" onPress={() => backTo('list')} />}
    >
      <Alone
        icon="card"
        title="This invitation is no longer here"
        fill={LOOK.segment}
        colour={LOOK.second}
      >
        The host may have replaced or withdrawn it, or it was removed from this profile. If you
        still expect to go, ask the host for a new link.
      </Alone>
    </Page>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  face: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: LOOK.card,
    boxShadow: SHADOW,
  },
  faceIn: {
    minWidth: 34,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    backgroundColor: LOOK.tint,
  },
  segments: { flexDirection: 'row', padding: 4, borderRadius: 26, backgroundColor: LOOK.segment },
  tabletSegments: { width: 360 },
  segment: { flex: 1, minHeight: 44, justifyContent: 'center', borderRadius: 22 },
  segmentOn: { backgroundColor: LOOK.card, boxShadow: SHADOW },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 6,
    borderRadius: 15,
    backgroundColor: LOOK.glass,
  },
  next: { borderRadius: 28, backgroundColor: LOOK.card, boxShadow: SHADOW },
  nextTop: { borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden' },
  nextFoot: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingLeft: 20,
    paddingRight: 16,
  },
  nextWords: { flexGrow: 1, flexShrink: 1, flexBasis: 150, gap: 2 },
  stacked: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'stretch' },
  nextRows: { gap: 10, padding: 14 },
  tight: { padding: 16 },
  weddingTop: { flexDirection: 'row', gap: 15 },
  weddingWords: { flex: 1, minWidth: 0, gap: 3 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 16 },
  half: { flexGrow: 1, flexBasis: 320 },
  shapes: { gap: 16 },
  shapeTall: {
    height: 300,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: LOOK.line,
  },
  shapeThumb: { width: 60, height: 84, borderRadius: 12, backgroundColor: LOOK.line },
  shapeWords: { flex: 1, gap: 10 },
  line: { width: '75%', height: 14, borderRadius: 7, backgroundColor: LOOK.line },
  lineMid: { width: '56%' },
  lineShort: { width: '38%' },
  split: { flex: 1, flexDirection: 'row', backgroundColor: LOOK.page },
  sideList: { width: 372, borderRightWidth: 1, borderRightColor: LOOK.line },
  savedCode: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 15,
    padding: 16,
    borderRadius: 22,
    backgroundColor: LOOK.card,
    boxShadow: SHADOW,
  },
  roomy: { paddingHorizontal: 22, paddingVertical: 24 },
  greyTile: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: LOOK.offline,
  },
});
