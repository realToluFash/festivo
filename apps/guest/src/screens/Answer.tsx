import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Cover, Mini } from '../look/EventParts.tsx';
import { LOOK } from '../look/look.ts';
import {
  answersClosed,
  changeDraft,
  draftReady,
  draftUnchanged,
  eventOf,
  type GuestState,
  INVITATIONS,
  type InvitationId,
  peopleOf,
  type Reply,
  sendAnswer,
  whenOf,
} from '../state/model.ts';
import { change, useGuestState } from '../state/store.ts';
import { back, backTo, go } from '../state/nav.ts';
import { WebHead } from '../look/WebHead.tsx';
import { AnswerCard } from './InvitationPage.tsx';
import { useBackToInvitation, useOpenSent } from './useBackToInvitation.ts';
import {
  BackPill,
  Button,
  Card,
  GuestField,
  GuestSwitch,
  Heading,
  Icon,
  Notice,
  Page,
  Quiet,
  Radio,
  ReplyMark,
  Rule,
  TopBar,
  Words,
} from '../look/Parts.tsx';

const CHOICES: readonly Exclude<Reply, 'none'>[] = ['coming', 'no', 'maybe'];

const isBisi = (id: InvitationId): boolean => INVITATIONS[id].first === 'Bisi';
const sendWords = (id: InvitationId): string =>
  isBisi(id) ? 'Send Bisi’s answer' : 'Send my answer';
const nothingSent = (id: InvitationId): string =>
  `Nothing is sent until you select ${sendWords(id)}.`;

function choiceWords(id: InvitationId, reply: Exclude<Reply, 'none'>): string {
  if (isBisi(id)) {
    return { coming: 'Yes, Bisi will be there', no: 'Sorry, Bisi can’t', maybe: 'Not sure yet' }[
      reply
    ];
  }

  return { coming: 'Yes, I’ll be there', no: 'Sorry, I can’t', maybe: 'I’m not sure yet' }[reply];
}

function AnswerBar({ id, web }: { id: InvitationId; web: boolean }) {
  const toInvitation = useBackToInvitation(id);
  if (web) return <WebHead />;

  return (
    <TopBar left={<BackPill label="Back to the invitation" onPress={() => toInvitation()} />} />
  );
}

function BackToWebPage({ id }: { id: InvitationId }) {
  return (
    <Button
      label="Back to the invitation"
      kind="text"
      onPress={() => backTo('web', { of: id })}
      testID="guest.back-to-web"
    />
  );
}

const onward = (id: InvitationId, web: boolean) =>
  web ? ({ of: id, web: '1' } as const) : { of: id };

export function AnswerScreen({ id, web }: { id: InvitationId; web: boolean }) {
  const state = useGuestState();
  const toInvitation = useBackToInvitation(id);
  const chosen = state.draft?.id === id ? state.draft.reply : null;
  if (answersClosed(state, id) || (state.paused && id === 'ireti')) {
    return (
      <Page bar={<AnswerBar id={id} web={web} />} gap={20} foot={web && <BackToWebPage id={id} />}>
        <Mini id={id} />
        <AnswerCard
          apart
          id={id}
          state={state}
          web={web}
          onWrite={() => toInvitation('messages')}
        />
      </Page>
    );
  }

  return (
    <Page
      bar={<AnswerBar id={id} web={web} />}
      gap={20}
      foot={
        <>
          <Button
            label="Next"
            off={chosen == null}
            onPress={() =>
              go(
                chosen === 'coming' && INVITATIONS[id].guest != null ? 'who' : 'check',
                onward(id, web),
              )
            }
          />
          {web && <BackToWebPage id={id} />}
        </>
      }
    >
      <Mini id={id} />
      <Heading title={isBisi(id) ? 'Will Bisi be there?' : 'Will you be there?'}>
        {`Please answer by ${eventOf(id).answerBy}. You can change your answer any time before then.`}
      </Heading>
      <View style={styles.choices} accessibilityRole="radiogroup">
        {CHOICES.map((reply) => (
          <Radio
            key={reply}
            label={choiceWords(id, reply)}
            on={chosen === reply}
            onPress={() => change((held) => changeDraft(held, { reply }))}
          />
        ))}
      </View>
      <Quiet size={14}>{nothingSent(id)}</Quiet>
    </Page>
  );
}

export function WhoScreen({ id, web }: { id: InvitationId; web: boolean }) {
  const { draft } = useGuestState();
  const { lead, guest } = INVITATIONS[id];
  const coming = draft?.guest ?? false;
  if (guest == null) return null;

  return (
    <Page
      bar={<AnswerBar id={id} web={web} />}
      gap={20}
      foot={
        <>
          <Button label="Next" onPress={() => go('check', onward(id, web))} />
          <Button
            label="Back"
            kind="text"
            onPress={() => back('answer', onward(id, web))}
            testID="guest.step-back"
          />
        </>
      }
    >
      <Mini id={id} />
      <Heading title="Who’s coming with you?">
        {`${id === 'dinner' ? 'The host has' : id === 'wedding' ? 'Adaeze has' : 'Ireti has'} saved places for you and up to 1 other.`}
      </Heading>
      <Card gap={12}>
        <View style={styles.row}>
          <View style={styles.ticked}>
            <Icon name="tick" size={22} colour={LOOK.doneText} weight={2.6} />
          </View>
          <View style={styles.fill}>
            <Words size={17} weight="semibold">
              {lead}
            </Words>
            <Quiet size={14}>That’s you</Quiet>
          </View>
          <ReplyMark reply="coming" />
        </View>
        <Rule />
        <View style={styles.row}>
          <GuestSwitch
            on={coming}
            label={`${guest.name} is coming`}
            onChange={(on) => change((held) => changeDraft(held, { guest: on }))}
          />
          <View style={styles.fill}>
            <Words size={17} weight="semibold">
              {guest.name}
            </Words>
            <Quiet size={14}>{coming ? 'Coming with you' : 'Not coming'}</Quiet>
          </View>
          {coming && <ReplyMark reply="coming" />}
        </View>
      </Card>
    </Page>
  );
}

function CheckRow({
  title,
  children,
  named,
  onChange,
}: {
  title: string;
  children: ReactNode;
  named: string;
  onChange: () => void;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.fill}>
        <Quiet size={14}>{title}</Quiet>
        {children}
      </View>
      <Button label="Change" named={named} kind="text" fits onPress={onChange} />
    </View>
  );
}

export function CheckScreen({ id, web }: { id: InvitationId; web: boolean }) {
  const state = useGuestState();
  const { draft } = state;
  const { guest } = INVITATIONS[id];
  const coming = draft?.reply === 'coming';
  const openSent = useOpenSent(id);
  const send = () => {
    if (change(sendAnswer).draft != null) return;
    if (web) backTo('web', { of: id });
    else openSent();
  };

  return (
    <Page
      bar={<AnswerBar id={id} web={web} />}
      gap={20}
      foot={
        <Button
          label="Back"
          kind="text"
          onPress={() => back('answer', onward(id, web))}
          testID="guest.step-back"
        />
      }
    >
      <Mini id={id} />
      <Heading title="Check and send" />
      {draft?.failed === true && (
        <Notice kind="bad">
          Your answer was not sent. Everything you chose is still here. Try again.
        </Notice>
      )}
      <Card gap={12}>
        <CheckRow
          title={isBisi(id) ? 'Bisi’s answer' : 'Your answer'}
          named="Change the answer"
          onChange={() => backTo('answer', onward(id, web))}
        >
          <ReplyMark reply={draft?.reply ?? 'none'} size={17} />
        </CheckRow>
        {coming && guest != null && (
          <>
            <Rule />
            <CheckRow
              title="Coming"
              named="Change who’s coming"
              onChange={() => backTo('who', onward(id, web))}
            >
              <Words size={17} weight="semibold">
                {peopleOf(id, draft.guest)}
              </Words>
            </CheckRow>
          </>
        )}
        {coming && id === 'ireti' && draft.guest && (
          <>
            <Rule />
            <CheckRow
              title="For the kitchen"
              named="Change Dapo’s food needs"
              onChange={() => go('kitchen', onward(id, web))}
            >
              <Words size={17} weight="semibold">
                {draft.note.trim() === '' ? 'Nothing for Dapo' : `Dapo: ${lowerFirst(draft.note)}`}
              </Words>
            </CheckRow>
          </>
        )}
      </Card>
      <Button
        label={draft?.failed === true ? 'Try again' : sendWords(id)}
        off={!draftReady(state)}
        onPress={send}
        testID="guest.send-answer"
      />
      {draft?.failed !== true && (
        <Quiet size={14}>
          {draftUnchanged(state) ? 'The host already has this answer.' : nothingSent(id)}
        </Quiet>
      )}
    </Page>
  );
}

const lowerFirst = (text: string): string => `${text.charAt(0).toLowerCase()}${text.slice(1)}`;

export function KitchenScreen({ id, web }: { id: InvitationId; web: boolean }) {
  const { draft } = useGuestState();

  return (
    <Page
      bar={<AnswerBar id={id} web={web} />}
      gap={20}
      foot={<Button label="Back to check" onPress={() => back('check', onward(id, web))} />}
    >
      <Mini id={id} />
      <Heading title="What should the kitchen know?">
        For Dapo Adeyemi. Ireti’s team can see it.
      </Heading>
      <GuestField
        label="Allergies and food needs"
        hint="It’s sent with your answer."
        value={draft?.note ?? ''}
        onChangeText={(note) => change((held) => changeDraft(held, { note }))}
        multiline
      />
    </Page>
  );
}

function sentWords(state: GuestState, id: InvitationId): string {
  const { reply } = state.answers[id];
  if (reply !== 'coming') return 'Your answer has been sent.';

  return `See you there, ${INVITATIONS[id].first}.`;
}

export function SentScreen({ id }: { id: InvitationId }) {
  const state = useGuestState();
  const { reply, guest } = state.answers[id];
  const toInvitation = useBackToInvitation(id);

  return (
    <Page
      foot={
        <>
          <Button label="Back to the invitation" onPress={() => toInvitation()} />
          <Button label="All my invitations" kind="text" onPress={() => backTo('list')} />
        </>
      }
    >
      <Cover id={id} height={420}>
        <View style={styles.tick}>
          <Icon name="tick" size={26} colour={LOOK.done} weight={2.8} />
        </View>
        <Words size={32} weight="bold" colour={LOOK.white} line={1.12} heading>
          {sentWords(state, id)}
        </Words>
        <Words size={18} weight="semibold" colour={LOOK.white}>
          {eventOf(id).name}
        </Words>
        <Words colour={LOOK.white}>{whenOf(state, id)}</Words>
        <Words colour={LOOK.whiteSoft}>{eventOf(id).venue}</Words>
      </Cover>
      <Card gap={6}>
        <ReplyMark reply={reply} size={17} />
        {reply === 'coming' && <Quiet size={15}>{peopleOf(id, guest)}</Quiet>}
      </Card>
    </Page>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0, gap: 2 },
  choices: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  ticked: { width: 52, alignItems: 'center' },
  tick: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
    borderRadius: 26,
    backgroundColor: LOOK.card,
  },
});
