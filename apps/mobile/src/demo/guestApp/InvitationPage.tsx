import { type RefObject, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { useKeysUp } from '../../components/keyboardWatch.ts';
import { Sheet } from '../../components/Sheet.tsx';
import { useLayout } from '../../layout/useLayout.ts';
import { Artwork, Fade } from './Artwork.tsx';
import { Banner, CodeCard, Cover, Programme } from './EventParts.tsx';
import { ART_COLOURS, LOOK } from './guestAppLook.ts';
import {
  answersClosed,
  bothInvitations,
  codeLetsIn,
  eventOf,
  type GuestState,
  hasCode,
  INVITATIONS,
  type InvitationId,
  partyNow,
  peopleOf,
  reconnect,
  removeInvitation,
  savedCode,
  startAnswer,
  TIME_CHANGE,
  toggleEvent,
  whenOf,
} from './guestAppModel.ts';
import { change, guestState, useGuestState } from './guestAppStore.ts';
import { back, backTo, go, type InvitationTab, swap } from './guestNav.ts';
import { Composer, Conversation } from './Messages.tsx';
import {
  Alone,
  BackPill,
  Button,
  Card,
  CardTitle,
  Icon,
  IconTile,
  Item,
  GuestSwitch,
  Notice,
  Page,
  Quiet,
  ReplyMark,
  replyWords,
  RoundButton,
  sheetBody,
  Rule,
  TopBar,
  Words,
} from './Parts.tsx';
import { Tabs } from './Tabs.tsx';

function InvitationCover({
  id,
  state,
  wide,
  card = true,
}: {
  id: InvitationId;
  state: GuestState;
  wide: boolean;
  card?: boolean;
}) {
  const event = eventOf(id);

  return (
    <Cover id={id} height={wide ? 258 : card ? 404 : 350} wide={wide}>
      <Words size={15} weight="semibold" colour={LOOK.whiteSoft}>
        {event.past === 'over' ? 'You were there' : 'You are invited'}
      </Words>
      <Words size={19} weight="semibold" colour={LOOK.white} line={1.3}>
        {partyNow(state, id)}
      </Words>
      <Words size={34} weight="bold" colour={LOOK.white} line={1.12} heading>
        {event.name}
      </Words>
      <Words size={17} weight="semibold" colour={LOOK.white} line={1.4}>
        {whenOf(state, id)}
      </Words>
      <Words size={17} colour={LOOK.whiteSoft} line={1.4}>
        {event.venue}
      </Words>
      {card && (
        <View style={styles.cardButton}>
          <Button
            label="See the invitation card"
            kind="glass"
            icon="card"
            fits
            onPress={() => go('card', { of: id })}
          />
        </View>
      )}
    </Cover>
  );
}

export function AnswerCard({
  id,
  state,
  onWrite,
  web = false,
  apart = false,
}: {
  id: InvitationId;
  state: GuestState;
  onWrite?: () => void;
  web?: boolean;
  /** Its notice and button under the card, where answering would have been. */
  apart?: boolean;
}) {
  const { reply, guest, on } = state.answers[id];
  const event = eventOf(id);
  const bisi = INVITATIONS[id].first === 'Bisi';
  const people = reply === 'coming' ? peopleOf(id, guest) : null;
  const paused = state.paused && id === 'ireti';
  const closed = answersClosed(state, id);
  const start = () => {
    change((held) => startAnswer(held, id));
    go('answer', web ? { of: id, web: '1' } : { of: id });
  };
  const said =
    reply === 'none'
      ? `Please answer by ${event.answerBy}.`
      : reply === 'maybe'
        ? `You can change it until ${event.answerBy}.`
        : `${bisi ? 'Answered' : `You answered ${replyWords(reply)}`} ${on === 'today' ? 'today' : 'on 12 October'}.`;
  const late =
    id === 'ireti'
      ? `Answers closed on ${event.answerBy}. Contact your host if something has changed.`
      : `Answers closed on ${event.answerBy}. ${reply === 'none' ? 'Write to Adaeze if Bisi would still like to come.' : 'Write to Adaeze if something has changed.'}`;

  const about = (
    <>
      {paused ? (
        <Notice icon="pause">
          This event is paused. Answers are closed. Nothing you sent has been lost, and this page
          will update if the event resumes.
        </Notice>
      ) : apart ? (
        <Notice icon="clock">{late}</Notice>
      ) : (
        <Quiet size={15}>{closed ? late : said}</Quiet>
      )}
      {!paused && closed && onWrite != null && (
        <Button
          label={`Write to ${event.hostFirst}`}
          kind="plain"
          icon="message"
          onPress={onWrite}
        />
      )}
    </>
  );

  return (
    <>
      <Card>
        <CardTitle>{bisi ? 'Bisi’s answer' : 'Your answer'}</CardTitle>
        <ReplyMark reply={reply} size={18} />
        {people != null && <Quiet size={15}>{people}</Quiet>}
        {!apart && about}
        {!paused && !closed && (
          <Button
            label={reply === 'none' ? 'Answer' : bisi ? 'Change this answer' : 'Change my answer'}
            kind={reply === 'none' ? 'primary' : 'plain'}
            onPress={start}
          />
        )}
      </Card>
      {apart && about}
    </>
  );
}

function CalendarCard() {
  const [added, setAdded] = useState<string | null>(null);

  return (
    <Card>
      <CardTitle>Add to calendar</CardTitle>
      <Quiet size={15}>Your calendar updates by itself if the date, time or place changes.</Quiet>
      <View style={styles.pair}>
        {['Apple / Outlook', 'Google Calendar'].map((one) => (
          <Button
            key={one}
            label={one}
            kind={added === one ? 'tint' : 'plain'}
            grows
            onPress={() => setAdded(one)}
          />
        ))}
      </View>
    </Card>
  );
}

export function WhereCard({ id }: { id: InvitationId }) {
  const [opened, setOpened] = useState(false);
  const event = eventOf(id);

  return (
    <Card>
      <CardTitle>Where</CardTitle>
      <Words size={17} weight="semibold">
        {event.shortVenue}
      </Words>
      <Quiet>{event.address}</Quiet>
      {id === 'ireti' && (
        <View style={styles.inset}>
          <Words size={14} weight="semibold" colour={LOOK.second}>
            From Ireti
          </Words>
          <Words line={1.5}>
            Use the garden gate on Mill Lane. The front door is for the kitchen.
          </Words>
        </View>
      )}
      <Button label="Open in maps" kind="plain" icon="pin" onPress={() => setOpened(true)} />
      {opened && <Notice>Your maps app opens here. This demo opens nothing.</Notice>}
    </Card>
  );
}

function SeatCard({ state }: { state: GuestState }) {
  return (
    <Card gap={11}>
      <CardTitle>Your table</CardTitle>
      <View style={styles.row}>
        <View style={styles.table}>
          <Words size={22} weight="bold" colour={LOOK.accent} line={1.1} most={1.2}>
            6
          </Words>
        </View>
        <View style={styles.fill}>
          <Words size={17} weight="semibold">
            Table 6, seat 3
          </Words>
          {state.answers.ireti.guest && <Quiet size={15}>Dapo: Table 6, seat 4</Quiet>}
        </View>
      </View>
    </Card>
  );
}

function PastDetails({ id, state, wide }: { id: InvitationId; state: GuestState; wide: boolean }) {
  if (eventOf(id).past === 'off') {
    return (
      <>
        <Notice kind="bad">
          This event has been called off. It will not go ahead. There is nothing you need to do.
        </Notice>
        <InvitationCover id={id} state={state} wide={wide} card={false} />
        <Card>
          <CardTitle>A message from the hosts</CardTitle>
          <Words line={1.5}>
            “We’re sorry to let you down. Dad is recovering well and we’ll find a new date in
            spring.”
          </Words>
          <Quiet size={14}>Ama and Kojo Osei, 21 October</Quiet>
        </Card>
      </>
    );
  }

  return (
    <>
      <InvitationCover id={id} state={state} wide={wide} />
      <Card>
        <CardTitle>Thank you from Kemi & Seun</CardTitle>
        <Words size={18} weight="medium" line={1.5}>
          “You danced until they turned the lights on. We’ll never forget it.”
        </Words>
      </Card>
      <Quiet size={15}>This event has taken place. This page stays here as a keepsake.</Quiet>
    </>
  );
}

function Details({
  id,
  state,
  wide,
  onWrite,
}: {
  id: InvitationId;
  state: GuestState;
  wide: boolean;
  onWrite: () => void;
}) {
  if (eventOf(id).past != null) return <PastDetails id={id} state={state} wide={wide} />;
  const answerCard = <AnswerCard id={id} state={state} {...(id !== 'ireti' && { onWrite })} />;
  if (id === 'ireti' && state.moment === 'day') {
    return (
      <>
        <Banner id={id} when={whenOf(state, id)} />
        <CodeCard id={id} state={state} title="Show this at the door" sub={codeLetsIn(state, id)} />
        <WhereCard id={id} />
        <SeatCard state={state} />
        <Programme moved />
        {answerCard}
        <Button
          label="See the original card"
          kind="plain"
          icon="card"
          onPress={() => go('card', { of: id })}
        />
      </>
    );
  }
  const others = (
    <>
      <WhereCard id={id} />
      {id === 'ireti' && state.answers.ireti.reply === 'coming' && <SeatCard state={state} />}
      {id === 'ireti' && <Programme moved={false} />}
    </>
  );

  return (
    <>
      <InvitationCover id={id} state={state} wide={wide} card={state.moment !== 'day'} />
      {wide ? (
        <View style={styles.columns}>
          <View style={styles.half}>
            {answerCard}
            <CalendarCard />
          </View>
          <View style={styles.half}>{others}</View>
        </View>
      ) : (
        <>
          {answerCard}
          <CalendarCard />
          {others}
        </>
      )}
      <Quiet size={14}>
        {INVITATIONS[id].first === 'Bisi'
          ? 'This is Bisi’s own invitation. Other guests cannot see the answer.'
          : 'This invitation is for you and your family. Other guests cannot see your answer.'}
      </Quiet>
    </>
  );
}

function NotLoaded({ title, children, id }: { title: string; children: string; id: InvitationId }) {
  return (
    <>
      <Words weight="semibold" colour={LOOK.second}>
        {INVITATIONS[id].first === 'Bisi' ? `${eventOf(id).name} · Bisi Adeyemi` : eventOf(id).name}
      </Words>
      <Alone
        icon="offline"
        title={title}
        fill={LOOK.segment}
        colour={LOOK.second}
        action={<Button label="Try again" kind="plain" onPress={() => change(reconnect)} />}
      >
        {children}
      </Alone>
    </>
  );
}

function checkAgain(id: InvitationId): void {
  const { withdrawing } = guestState();
  change(reconnect);
  if (withdrawing === id) swap('withdrawn');
}

function CodeView({ id, state }: { id: InvitationId; state: GuestState }) {
  if (state.link === 'online') {
    return (
      <>
        <CodeCard
          id={id}
          state={state}
          sub={`${codeLetsIn(state, id)} If it won’t scan, give your name.`}
          mark={
            <View style={styles.mark}>
              <Icon name="tick" size={17} colour={LOOK.doneText} weight={2.6} />
              <Words size={14} weight="semibold" colour={LOOK.doneText}>
                Checked just now
              </Words>
            </View>
          }
        />
        <Quiet size={15} centred>
          Turn your screen brightness up if the scanner struggles.
        </Quiet>
      </>
    );
  }
  const code = savedCode(state, id);
  if (code == null || code === 'expired') {
    return (
      <>
        <Card gap={10} style={styles.roomy}>
          <IconTile name="clock" size={64} fill={LOOK.waitTint} colour={LOOK.waitText} />
          <Words size={24} weight="bold" line={1.2} heading>
            Your code needs a connection
          </Words>
          <Quiet>
            It was last checked more than 24 hours ago, so it’s no longer kept on this phone.
            Connect once and it will be ready again.
          </Quiet>
          <Button label="Try again" onPress={() => checkAgain(id)} />
        </Card>
        <Card gap={8}>
          <View style={styles.row}>
            <IconTile name="search" />
            <View style={styles.fill}>
              <CardTitle>No signal? Give your name</CardTitle>
            </View>
          </View>
          <Quiet>The team at the door can find you on the list. Say:</Quiet>
          <Words size={26} weight="bold" line={1.15}>
            {INVITATIONS[id].lead}
          </Words>
          <Quiet>{eventOf(id).name}</Quiet>
        </Card>
      </>
    );
  }

  return (
    <>
      <CodeCard
        id={id}
        state={state}
        stale
        sub={
          id === 'ireti'
            ? 'Saved until 01:00 tomorrow, when the event ends.'
            : `${code.until}. A saved code lasts 24 hours.`
        }
        mark={
          <View style={styles.mark}>
            <Icon name="offline" size={17} colour={LOOK.ink} />
            <View style={styles.shrinks}>
              <Words size={14} weight="semibold">{`Offline · ${code.checked}`}</Words>
            </View>
          </View>
        }
      />
      <Button label="Check again" kind="text" fits centred onPress={() => checkAgain(id)} />
      <Quiet size={15} centred>
        If it won’t scan, give your name. The host’s team makes the final check.
      </Quiet>
    </>
  );
}

type Asked = 'menu' | 'remove' | null;

function More({ id, beside = false }: { id: InvitationId; beside?: boolean }) {
  const state = useGuestState();
  const [asked, setAsked] = useState<Asked>(null);
  const menu = useRef<ViewInstance>(null);
  const event = eventOf(id);

  return (
    <>
      <RoundButton
        ref={menu}
        icon="more"
        label="More for this invitation"
        onPress={() => setAsked('menu')}
      />
      <MoreSheet
        id={id}
        state={state}
        open={asked === 'menu'}
        opener={menu}
        onClose={() => setAsked(null)}
        onRemove={() => setAsked('remove')}
      />
      <Sheet
        open={asked === 'remove'}
        opener={menu}
        onClose={() => setAsked(null)}
        scrimLabel="Close"
      >
        <View style={sheetBody}>
          <Words size={22} weight="bold" line={1.25} heading>
            {`Remove ${event.name}?`}
          </Words>
          {bothInvitations(state, INVITATIONS[id].event) && (
            <Quiet>{`For ${INVITATIONS[id].party}. The other invitation to this wedding stays.`}</Quiet>
          )}
          <Quiet>
            {`It leaves this app, its notifications stop${hasCode(state, id) ? ' and its saved code is cleared from this phone' : ''}.`}
          </Quiet>
          <Quiet>
            {`${
              state.answers[id].reply === 'none'
                ? 'Bisi hasn’t answered yet, and still can on the web.'
                : `${INVITATIONS[id].first === 'Bisi' ? 'Bisi’s' : 'Your'} answer stays ${replyWords(state.answers[id].reply)}.`
            } The host isn’t told, and your link still works.`}
          </Quiet>
          <Button label="Keep it" kind="text" onPress={() => setAsked(null)} />
          <Button
            label="Remove it"
            kind="plain"
            onPress={() => {
              setAsked(null);
              change((held) => removeInvitation(held, id));
              if (!beside) backTo('list');
            }}
          />
        </View>
      </Sheet>
    </>
  );
}

export function InvitationPane({
  id,
  from = 'invitation',
  beside = false,
}: {
  id: InvitationId;
  from?: InvitationTab | undefined;
  beside?: boolean;
}) {
  const state = useGuestState();
  const { kind } = useLayout();
  const [at, setAt] = useState(from);

  const offline = state.link !== 'online';
  const code = offline ? savedCode(state, id) != null : hasCode(state, id);
  const tab = at === 'code' && !code ? 'invitation' : at;
  const event = eventOf(id);
  const bar = (
    <TopBar
      left={
        beside ? undefined : (
          <BackPill
            label={state.link === 'cold' ? 'Your codes' : 'Invitations'}
            onPress={() => back(state.link === 'cold' ? 'codes' : 'list')}
          />
        )
      }
      right={!offline && <More id={id} beside={beside} />}
    />
  );
  const typing = useKeysUp() && tab === 'messages';
  const writes = tab === 'messages' && !offline && event.past !== 'over';

  return (
    <Page
      key={tab}
      fromEnd={tab === 'messages'}
      bar={bar}
      inPane={beside}
      wide={kind !== 'phone' && tab === 'invitation'}
      dock={
        <>
          {writes && !(state.quiet && id === 'ireti') && <Composer id={id} />}
          {!typing && <Tabs at={tab} code={code} onOpen={setAt} />}
        </>
      }
    >
      {tab === 'invitation' &&
        (offline ? (
          <NotLoaded id={id} title="This invitation didn’t load">
            The time or place may have changed since you last looked, so we won’t show old details.
          </NotLoaded>
        ) : (
          <Details
            id={id}
            state={state}
            wide={kind !== 'phone'}
            onWrite={() => setAt('messages')}
          />
        ))}
      {tab === 'code' && <CodeView id={id} state={state} />}
      {tab === 'messages' &&
        (offline ? (
          <NotLoaded id={id} title="Messages need a connection">
            Anything you’ve already sent is with the host.
          </NotLoaded>
        ) : (
          <Conversation id={id} state={state} />
        ))}
    </Page>
  );
}

function MoreSheet({
  id,
  state,
  open,
  opener,
  onClose,
  onRemove,
}: {
  id: InvitationId;
  state: GuestState;
  open: boolean;
  opener: RefObject<ViewInstance | null>;
  onClose: () => void;
  onRemove: () => void;
}) {
  const event = eventOf(id);
  const on = !state.muted.includes(event.id);
  const both = bothInvitations(state, event.id);
  const leave = (to: () => void) => () => {
    onClose();
    to();
  };

  return (
    <Sheet open={open} opener={opener} onClose={onClose} scrimLabel="Close">
      <View style={sheetBody}>
        <View>
          <Words size={20} weight="bold" line={1.25} heading>
            {event.name}
          </Words>
          <Quiet size={15}>{partyNow(state, id)}</Quiet>
        </View>
        {event.past == null &&
          (state.alerts === 'on' ? (
            <Item
              icon={on ? 'bell' : 'bellOff'}
              title="Notify me about this event"
              sub={`${on ? 'On' : 'Muted'}${both ? ' for both invitations to this wedding' : ''}`}
              trail={
                <GuestSwitch
                  on={on}
                  label={`Notify me about ${event.name}`}
                  onChange={() => change((held) => toggleEvent(held, event.id))}
                />
              }
            />
          ) : (
            <Item
              icon="bellOff"
              quiet
              title={
                state.alerts === 'off'
                  ? 'Notifications are off on this phone'
                  : 'Your phone is blocking notifications'
              }
              sub={`Your choice for ${both ? 'this wedding' : 'this event'} is kept: ${on ? 'on' : 'muted'}.`}
              onPress={leave(() => go('notifications'))}
            />
          ))}
        {event.past == null && <Rule />}
        <Item
          icon="web"
          title="Open on the web"
          sub="Your page works without the app"
          trail={<Icon name="out" size={18} colour={LOOK.third} />}
          onPress={leave(() => go('web', { of: id }))}
        />
        <Rule />
        <Item
          icon="bin"
          quiet
          title="Remove from my invitations…"
          sub="Your answer to the host stays the same"
          onPress={onRemove}
        />
        <Button label="Close" kind="plain" onPress={onClose} />
      </View>
    </Sheet>
  );
}

const CARD_WORDS: Readonly<
  Record<InvitationId, readonly [title: string, ask: string, when: string]>
> = {
  ireti: [
    'Forty years.\nOne very good party.',
    'Ireti Balogun invites you to dinner and dancing',
    'Friday 30 October, six o’clock',
  ],
  wedding: [
    'Three days,\ntwo families.',
    'Adaeze and Tunde invite you to their wedding',
    '5 to 7 November',
  ],
  bisi: [
    'Three days,\ntwo families.',
    'Adaeze and Tunde invite you to their wedding',
    '5 to 7 November',
  ],
  dinner: [
    'Dinner at\nMarlow Hall.',
    'The Harcourt Foundation invites you to dinner',
    'Thursday 19 November, seven o’clock',
  ],
  kemi: ['Kemi\n& Seun.', 'You are invited to our wedding', 'Saturday 12 September'],
  lunch: ['', '', ''],
};

export function InvitationCardScreen({ id }: { id: InvitationId }) {
  const state = useGuestState();
  const [near, setNear] = useState(false);
  const [title, ask, when] = CARD_WORDS[id];
  const { event } = INVITATIONS[id];
  const dark = ART_COLOURS[event][1];

  return (
    <View style={styles.dark}>
      <Page
        bar={
          <TopBar
            left={
              <RoundButton
                icon="close"
                label="Close"
                onPress={() => back('invitation', { of: id })}
              />
            }
            right={
              <RoundButton
                icon={near ? 'minus' : 'plus'}
                label={near ? 'Zoom out' : 'Zoom in'}
                onPress={() => setNear(!near)}
              />
            }
          />
        }
        centred
        dark
        gap={18}
      >
        {id === 'ireti' && state.moment === 'day' && (
          <Card gap={2} style={styles.later}>
            <Words size={17} weight="bold">
              The start is now 19:00
            </Words>
            <Quiet size={15}>The original card below says six o’clock.</Quiet>
          </Card>
        )}
        <View style={[styles.paper, near && styles.near]}>
          <Artwork event={event} />
          <View style={styles.paperWords}>
            <Fade
              colour={dark}
              stops={[
                [0, 0],
                [0.38, 1],
                [1, 1],
              ]}
            />
            <Words size={27} weight="bold" colour={LOOK.white} line={1.15}>
              {title}
            </Words>
            <Words size={17} weight="medium" colour={LOOK.white} line={1.4}>
              {ask}
            </Words>
            <Words size={15} colour={LOOK.whiteSoft} line={1.5}>
              {`${when}\n${eventOf(id).venue}`}
            </Words>
          </View>
        </View>
      </Page>
    </View>
  );
}

export function ChangedScreen() {
  const state = useGuestState();

  return (
    <Page
      bar={
        <TopBar
          left={<BackPill label="Invitations" onPress={() => backTo('list')} />}
          right={<More id="ireti" />}
        />
      }
      dock={
        <Tabs at="invitation" code onOpen={(tab) => swap('invitation', { of: 'ireti', tab })} />
      }
    >
      <Card gap={13}>
        <View style={styles.row}>
          <IconTile name="clock" fill={LOOK.waitTint} colour={LOOK.waitText} />
          <View style={styles.fill}>
            <Words size={19} weight="bold" line={1.2} heading>
              The start time has changed
            </Words>
            <Quiet size={14}>Ireti Balogun, today at 09:14</Quiet>
          </View>
        </View>
        <View style={styles.times}>
          <View style={styles.time}>
            <Quiet size={14}>Was</Quiet>
            <View accessible accessibilityLabel="18:00">
              <Words size={22} weight="semibold" colour={LOOK.second} line={1.2}>
                18:00
              </Words>
              <View style={styles.struck} />
            </View>
          </View>
          <View style={[styles.time, styles.timeNow]}>
            <Words size={14} weight="semibold">
              Now
            </Words>
            <Words size={26} weight="bold" line={1.15}>
              19:00
            </Words>
          </View>
        </View>
        <Words line={1.5}>{`“${TIME_CHANGE}”`}</Words>
        <Button
          label="Reply to Ireti"
          kind="plain"
          icon="message"
          onPress={() => swap('invitation', { of: 'ireti', tab: 'messages' })}
        />
      </Card>
      <InvitationCover id="ireti" state={state} wide={false} card={false} />
      <AnswerCard id="ireti" state={state} />
    </Page>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  shrinks: { flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },

  mark: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  cardButton: { marginTop: 10 },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  columns: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 16 },
  half: { flexGrow: 1, flexShrink: 1, flexBasis: 300, gap: 16 },
  inset: { gap: 2, padding: 14, borderRadius: 14, backgroundColor: LOOK.page },
  table: {
    minWidth: 52,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 26,
    backgroundColor: LOOK.tint,
  },
  roomy: { paddingHorizontal: 22, paddingVertical: 24 },
  dark: { flex: 1, backgroundColor: LOOK.dark },
  later: { width: '100%', maxWidth: 326, alignSelf: 'center' },
  paper: {
    width: '100%',
    maxWidth: 326,
    aspectRatio: 326 / 470,
    alignSelf: 'center',
    justifyContent: 'flex-end',
    borderRadius: 14,
    overflow: 'hidden',
    boxShadow: '0 24px 60px rgba(0,0,0,0.5)',
  },
  near: { transform: [{ scale: 1.18 }] },
  paperWords: { gap: 12, paddingHorizontal: 26, paddingTop: 70, paddingBottom: 30 },
  times: { flexDirection: 'row', borderRadius: 14, backgroundColor: LOOK.page },
  time: { flex: 1, gap: 2, padding: 14 },
  timeNow: { borderLeftWidth: 1, borderLeftColor: LOOK.line },
  struck: {
    position: 'absolute',
    left: 0,
    top: 13,
    width: 58,
    height: 2,
    backgroundColor: LOOK.second,
  },
});
