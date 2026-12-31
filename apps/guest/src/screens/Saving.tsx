import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useLayout } from '../kit/layout.ts';
import { Artwork, Fade } from '../look/Artwork.tsx';
import { CodeEntry, REFUSED_CODE } from '../look/CodeEntry.tsx';
import { CodeCard, Cover, Mini } from '../look/EventParts.tsx';
import { ART_COLOURS, LOOK } from '../look/look.ts';
import {
  codeLetsIn,
  contactProblem,
  eventOf,
  hasCode,
  hiddenContact,
  INVITATIONS,
  type InvitationId,
  IRETI_SENT_TO,
  partyNow,
  peopleOf,
  replyIsNew,
  sameContact,
  saveIreti,
  startAnswer,
  whenOf,
} from '../state/model.ts';
import { change, useGuestState } from '../state/store.ts';
import { back, go, startAt, swap } from '../state/nav.ts';
import { AnswerCard, WhereCard } from './InvitationPage.tsx';
import {
  BackPill,
  Button,
  Card,
  CardTitle,
  FieldError,
  GuestField,
  Heading,
  Icon,
  Notice,
  Page,
  Quiet,
  Radio,
  ReplyMark,
  TopBar,
  Words,
} from '../look/Parts.tsx';
import { SoirelyMark } from '../look/SoirelyMark.tsx';

function WebHead() {
  return (
    <View style={styles.webHead}>
      <View style={styles.row}>
        <SoirelyMark size={30} />
        <Words size={21} weight="bold">
          Soirely
        </Words>
      </View>
      <View style={styles.row}>
        <Icon name="web" size={18} />
        <Quiet size={15}>English</Quiet>
      </View>
    </View>
  );
}

/** The offer is made once: the web page has none from here on, whatever the guest does next. */
function getApp(): void {
  change((held) => ({ ...held, offerClosed: true, waiting: true }));
  go('welcome');
}

export function WebScreen({ id }: { id: InvitationId }) {
  const state = useGuestState();
  const { kind } = useLayout();
  const { reply } = state.answers[id];
  const coming = reply === 'coming';
  const over = eventOf(id).past != null;
  const offers =
    id === 'ireti' && !state.saved.includes(id) && !state.offerClosed && replyIsNew(state, id);

  return (
    <Page bar={<WebHead />}>
      <Cover id={id} height={kind === 'phone' ? 270 : 320}>
        {coming && !over && INVITATIONS[id].first === 'Folake' ? (
          <>
            <Words size={30} weight="bold" colour={LOOK.white} line={1.12} heading>
              See you there, Folake.
            </Words>
            <Words size={18} weight="semibold" colour={LOOK.white}>
              {eventOf(id).name}
            </Words>
          </>
        ) : (
          <>
            <Words size={15} weight="semibold" colour={LOOK.whiteSoft}>
              {partyNow(state, id)}
            </Words>
            <Words size={30} weight="bold" colour={LOOK.white} line={1.12} heading>
              {eventOf(id).name}
            </Words>
          </>
        )}
        <Words weight="semibold" colour={LOOK.white} line={1.4}>
          {whenOf(state, id)}
        </Words>
        <Words colour={LOOK.whiteSoft} line={1.4}>
          {eventOf(id).venue}
        </Words>
      </Cover>
      {eventOf(id).past === 'off' && (
        <Notice kind="bad">
          This event has been called off. It will not go ahead. There is nothing you need to do.
        </Notice>
      )}
      {!over && (
        <AnswerCard
          id={id}
          state={state}
          web
          onWrite={() => go('invitation', { of: id, tab: 'messages' })}
        />
      )}
      {offers && (
        <Card gap={12} style={styles.offer}>
          <View style={styles.offerTop}>
            <View style={styles.appIcon}>
              <SoirelyMark size={34} />
            </View>
            <View style={styles.fill}>
              <Words size={17} weight="bold" line={1.25} heading>
                Keep this in Soirely Guest
              </Words>
              <Quiet size={15}>
                Your invitations and door codes in one app. It’s optional, and this page always
                works.
              </Quiet>
            </View>
          </View>
          <View style={styles.pair}>
            <Button label="Get the app" kind="tint" grows onPress={getApp} />
            <Button
              label="No thanks"
              kind="text"
              onPress={() => change((held) => ({ ...held, offerClosed: true }))}
            />
          </View>
        </Card>
      )}
      {hasCode(state, id) && (
        <CodeCard
          id={id}
          state={state}
          title="Show this at the door"
          sub={`${codeLetsIn(state, id)} If it won’t scan, give your name.`}
        />
      )}
      {!over && <WhereCard id={id} />}
    </Page>
  );
}

export function SaveScreen() {
  const state = useGuestState();
  const { reply, guest, on } = state.answers.ireti;

  return (
    <Page
      bar={
        <TopBar
          right={
            <Button
              label="Open on the web"
              kind="white"
              icon="web"
              fits
              onPress={() => go('web', { of: 'ireti' })}
            />
          }
        />
      }
      foot={
        <>
          <Button label="Save to my invitations" onPress={() => go('save-contact')} />
          <Button
            label="Change my answer without saving"
            kind="plain"
            onPress={() => {
              change((held) => startAnswer(held, 'ireti'));
              go('answer', { of: 'ireti', web: '1' });
            }}
          />
        </>
      }
    >
      <Cover id="ireti" height={380}>
        <Words size={15} weight="semibold" colour={LOOK.whiteSoft}>
          You are invited
        </Words>
        <Words size={19} weight="semibold" colour={LOOK.white}>
          {partyNow(state, 'ireti')}
        </Words>
        <Words size={34} weight="bold" colour={LOOK.white} line={1.12} heading>
          Ireti at 40
        </Words>
        <Words size={17} weight="semibold" colour={LOOK.white}>
          {whenOf(state, 'ireti')}
        </Words>
        <Words size={17} colour={LOOK.whiteSoft}>
          {eventOf('ireti').venue}
        </Words>
        <View style={styles.cardButton}>
          <Button
            label="See the invitation card"
            kind="glass"
            icon="card"
            fits
            onPress={() => go('card', { of: 'ireti' })}
          />
        </View>
      </Cover>
      <Card gap={6}>
        <ReplyMark reply={reply} size={17} />
        {reply === 'coming' && <Quiet size={15}>{peopleOf('ireti', guest)}</Quiet>}
        {reply === 'coming' && (
          <Quiet size={15}>
            {`You answered Coming on the web ${on === 'today' ? 'today' : 'on 12 October'}.`}
          </Quiet>
        )}
      </Card>
    </Page>
  );
}

const OTHER = 'Another email or number';
const OFFERED = [IRETI_SENT_TO, '+44 7700 900 142', OTHER];

export function SaveContactScreen({ again }: { again: boolean }) {
  const isNew = useGuestState().contacts.length === 0;
  const [chosen, setChosen] = useState<string | null>(isNew ? OTHER : again ? null : IRETI_SENT_TO);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const send = () => {
    const value = chosen === OTHER ? typed : (chosen ?? '');
    const problem = contactProblem(value);
    setError(problem);
    if (problem == null) go('save-code', { value: value.trim() });
  };

  return (
    <Page bar={<TopBar left={<BackPill onPress={() => back('save')} />} />} gap={20}>
      <Mini id="ireti" />
      <Heading title="Check it’s yours">
        {`${isNew ? 'Type' : 'Choose'} the email or phone number the host sent this to. We’ll send it a code.`}
      </Heading>
      {!isNew && (
        <View style={styles.choices} accessibilityRole="radiogroup">
          {OFFERED.map((value) => (
            <Radio
              key={value}
              label={value}
              on={chosen === value}
              onPress={() => {
                setChosen(value);
                setError(null);
              }}
            />
          ))}
        </View>
      )}
      {chosen === OTHER && (
        <GuestField
          label="Email or phone number"
          value={typed}
          onChangeText={(text) => {
            setTyped(text);
            setError(null);
          }}
          error={error}
          hint="For a number, start with the country code, such as +44"
          autoCapitalize="none"
          autoFocus
          onSubmitEditing={send}
        />
      )}
      <Button label="Send a code" off={chosen == null} onPress={send} />
    </Page>
  );
}

export function SaveCodeScreen({ value }: { value: string }) {
  const [code, setCode] = useState('');
  const [wrong, setWrong] = useState(false);
  const [fresh, setFresh] = useState(false);
  const full = (typed: string) => {
    if (typed === REFUSED_CODE) {
      setWrong(true);
      return;
    }
    if (!sameContact(value, IRETI_SENT_TO)) {
      swap('save-refused');
      return;
    }
    change(saveIreti);
    swap('saved');
  };

  return (
    <Page bar={<TopBar left={<BackPill onPress={() => back('save-contact')} />} />} gap={18}>
      <Mini id="ireti" />
      <Heading title="Enter the code">
        {`${fresh ? 'We’ve sent a new code to' : 'Sent to'} ${hiddenContact(value)}. It works for 10 minutes.`}
      </Heading>
      <CodeEntry
        value={code}
        wrong={wrong}
        onChange={(typed) => {
          setCode(typed);
          setWrong(false);
        }}
        onFull={full}
      />
      {wrong && <FieldError>That code didn’t work. Ask for a new one.</FieldError>}
      {fresh ? (
        <Quiet size={15}>The code before this one no longer works.</Quiet>
      ) : (
        <Button
          label="Send a new code"
          kind="text"
          fits
          onPress={() => {
            setCode('');
            setWrong(false);
            setFresh(true);
          }}
        />
      )}
    </Page>
  );
}

export function SaveRefusedScreen() {
  return (
    <Page
      bar={<TopBar left={<BackPill onPress={() => back('save-contact')} />} />}
      gap={20}
      foot={
        <>
          <Button label="Open on the web" icon="web" onPress={() => go('web', { of: 'ireti' })} />
          <Button
            label="Try another contact"
            kind="plain"
            onPress={() => swap('save-contact', { fresh: '1' })}
          />
        </>
      }
    >
      <Mini id="ireti" />
      <Heading title="We couldn’t save this invitation">
        You can still use it on the web: reply, see the details and show your code.
      </Heading>
      <Card gap={8}>
        <CardTitle>What you can try</CardTitle>
        <Quiet>Use the email or phone number the host sent it to.</Quiet>
        <Quiet>Ask the host to check your contact details and send a new link.</Quiet>
      </Card>
    </Page>
  );
}

export function SavedScreen() {
  const state = useGuestState();

  return (
    <Page
      centred
      gap={24}
      foot={
        <>
          <Button label="See my invitation" onPress={() => openIreti()} />
          {state.alerts !== 'on' && (
            <Button
              label="Tell me when something changes"
              kind="text"
              onPress={() => go(state.alerts === 'blocked' ? 'notifications' : 'alerts-offer')}
            />
          )}
        </>
      }
    >
      <View style={styles.savedCard}>
        <Artwork event="ireti" />
        <Fade
          colour={ART_COLOURS.ireti[1]}
          stops={[
            [0, 0],
            [0.45, 0],
            [0.75, 0.95],
            [1, 1],
          ]}
        />
        <View style={styles.savedWords}>
          <Words size={24} weight="bold" colour={LOOK.white} line={1.15}>
            Ireti at 40
          </Words>
          <Words size={15} weight="semibold" colour={LOOK.whiteSoft}>
            Fri 30 Oct
          </Words>
        </View>
      </View>
      <View style={styles.choices}>
        <Words size={28} weight="bold" line={1.15} centred heading>
          Saved to your invitations
        </Words>
        <Quiet size={17} centred>
          {`For ${partyNow(state, 'ireti').replace(/\.$/u, '')}. The host isn’t told that you use this app.`}
        </Quiet>
      </View>
    </Page>
  );
}

/** The list goes under the invitation, so its Back opens the list and not the steps that saved it. */
export function openIreti(): void {
  startAt('list');
  go('invitation', { of: 'ireti' });
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0, gap: 3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  webHead: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  offer: { borderWidth: 1, borderColor: LOOK.line, boxShadow: 'none' },
  offerTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  appIcon: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LOOK.line,
    backgroundColor: LOOK.card,
  },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cardButton: { marginTop: 10 },
  choices: { gap: 10 },
  savedCard: {
    width: 206,
    height: 288,
    alignSelf: 'center',
    borderRadius: 22,
    overflow: 'hidden',
    transform: [{ rotate: '-3deg' }],
    boxShadow: '0 24px 60px rgba(20,22,28,0.3)',
  },
  savedWords: { position: 'absolute', left: 20, right: 20, bottom: 22 },
});
