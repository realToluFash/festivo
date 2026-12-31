import { type ReactNode, type RefObject, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { router } from 'expo-router';

import { DemoOnly } from '../kit/DemoOnly.tsx';
import { Sheet } from '../kit/Sheet.tsx';
import { CardStack } from '../look/Artwork.tsx';
import { LOOK } from '../look/look.ts';
import {
  alertsLine,
  NOTHING_SAVED,
  openProfile,
  recoveryMatches,
  SECOND_CODE,
  START,
  upcoming,
  verifiedCount,
} from '../state/model.ts';
import { change, useGuestState } from '../state/store.ts';
import { back, backTo, enter, go, type GuestScreen, startAt, swap } from '../state/nav.ts';
import {
  Alone,
  BackPill,
  Button,
  Card,
  CardTitle,
  GuestField,
  Heading,
  Icon,
  IconTile,
  Item,
  Items,
  Notice,
  Page,
  Quiet,
  sheetBody,
  TopBar,
  Words,
} from '../look/Parts.tsx';
import type { GuestGlyphName } from '../look/glyphs.ts';
import { BOARDS_OPEN } from '../kit/build.ts';
import { PasskeyAsk } from './PasskeyAsk.tsx';
import { SoirelyMark } from '../look/SoirelyMark.tsx';

export function WelcomeScreen() {
  const { waiting } = useGuestState();

  return (
    <Page
      centred
      gap={22}
      foot={
        <>
          <Button label="Set up my profile" onPress={() => go('privacy')} />
          <Button label="I already have one" kind="plain" onPress={() => go('open-profile')} />
          {waiting && (
            <Button
              label="Just open my invitation on the web"
              kind="text"
              onPress={() => backTo('web', { of: 'ireti' })}
            />
          )}
        </>
      }
    >
      <View style={styles.brand}>
        <SoirelyMark size={44} />
        <Words size={26} weight="bold">
          Soirely Guest
        </Words>
      </View>
      <CardStack />
      <Words size={36} weight="bold" line={1.1} centred heading>
        {'Every invitation,\none place'}
      </Words>
      <Quiet size={17} centred>
        Keep your invitations and door codes together, and hear when something changes.
      </Quiet>
    </Page>
  );
}

const POINTS: readonly (readonly [GuestGlyphName, string, string])[] = [
  ['shield', 'Soirely looks after it', 'Soirely Ltd is responsible for your profile.'],
  ['card', 'What it keeps', 'The contacts you verify and the invitations you save, from any host.'],
  [
    'person',
    'Hosts aren’t told',
    'They can’t see that you have a profile, or your other invitations.',
  ],
  ['web', 'It’s optional', 'Your invitation always works on the web.'],
];

export function PrivacyScreen({ ticked }: { ticked: boolean }) {
  const { waiting } = useGuestState();
  const [adult, setAdult] = useState(ticked);
  const [notice, setNotice] = useState(false);
  const opener = useRef<ViewInstance>(null);

  return (
    <>
      <Page
        bar={<TopBar left={<BackPill onPress={() => back('welcome')} />} />}
        gap={14}
        foot={
          <>
            <Button label="Continue" off={!adult} onPress={() => go('passkey')} />
            {waiting && (
              <Button
                label="Use the web instead"
                kind="text"
                onPress={() => backTo('web', { of: 'ireti' })}
              />
            )}
          </>
        }
      >
        <Heading title="Your profile is private" />
        <Card gap={17}>
          {POINTS.map(([icon, title, words]) => (
            <View key={title} style={styles.point}>
              <IconTile name={icon} />
              <View style={styles.fill}>
                <Words size={17} weight="semibold" line={1.3}>
                  {title}
                </Words>
                <Quiet size={15}>{words}</Quiet>
              </View>
            </View>
          ))}
        </Card>
        <Button
          ref={opener}
          label="Read the privacy notice"
          kind="text"
          fits
          onPress={() => setNotice(true)}
        />
        <Pressable
          onPress={() => setAdult(!adult)}
          accessibilityRole="checkbox"
          accessibilityLabel="I am 18 or over"
          accessibilityHint="Under 18? Use your invitation on the web. Nothing about it changes."
          accessibilityState={{ checked: adult }}
          style={styles.point}
          testID="guest.adult"
        >
          <View style={[styles.box, adult && styles.boxOn]}>
            {adult && <Icon name="tick" size={17} colour={LOOK.white} weight={3} />}
          </View>
          <View style={styles.fill}>
            <Words weight="semibold" line={1.4}>
              I am 18 or over
            </Words>
            <Quiet size={14}>
              Under 18? Use your invitation on the web. Nothing about it changes.
            </Quiet>
          </View>
        </Pressable>
      </Page>
      <Sheet open={notice} opener={opener} onClose={() => setNotice(false)} scrimLabel="Close">
        <View style={sheetBody}>
          <Words size={22} weight="bold" heading>
            Privacy notice
          </Words>
          <Quiet>The full notice opens here. It isn’t part of this demo.</Quiet>
          <Button label="Close" kind="plain" onPress={() => setNotice(false)} />
        </View>
      </Sheet>
    </>
  );
}

function PasskeyPage({
  title,
  children,
  more,
  otherwise,
  onMade,
}: {
  title: string;
  children: string;
  more?: string;
  otherwise: GuestScreen;
  onMade: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const opener = useRef<ViewInstance>(null);

  return (
    <>
      <Page bar={<TopBar left={<BackPill onPress={() => back(otherwise)} />} />} gap={20}>
        <IconTile name="key" size={84} />
        <Heading title={title}>{children}</Heading>
        {more != null && <Quiet size={15}>{more}</Quiet>}
        {failed && (
          <Notice kind="bad">Your passkey wasn’t made. Nothing has changed. Try again.</Notice>
        )}
        <Button ref={opener} label="Create a passkey" onPress={() => setAsking(true)} />
      </Page>
      <PasskeyAsk
        open={asking}
        opener={opener}
        making
        onClose={() => setAsking(false)}
        onFailed={() => setFailed(true)}
        onDone={onMade}
      />
    </>
  );
}

export function PasskeyScreen() {
  return (
    <PasskeyPage
      title="Lock it with a passkey"
      more="A code sent to your email or phone can’t open it. That keeps your invitations yours, even on a shared number."
      otherwise="privacy"
      onMade={() => {
        change((held) => ({
          ...NOTHING_SAVED,
          answers: held.answers,
          messages: held.messages,
          moment: held.moment,
          offerClosed: held.offerClosed,
          waiting: held.waiting,
        }));
        swap('recovery-code');
      }}
    >
      Your face, fingerprint or phone passcode opens your profile. There’s no password to remember.
    </PasskeyPage>
  );
}

export function RecoverPasskeyScreen({ then }: { then: GuestScreen }) {
  return (
    <PasskeyPage
      title="Make a new passkey"
      otherwise="recover"
      onMade={() => {
        change((held) => ({ ...openProfile(held), recovery: SECOND_CODE, devices: 1 }));
        startAt('recovered', { then });
      }}
    >
      Your code worked. Make a new passkey to open your profile. Nothing has changed yet.
    </PasskeyPage>
  );
}

function RecoveryPage({
  title,
  words,
  after,
  code,
  onSaved,
  skip,
}: {
  title: string;
  words: string;
  after: string;
  code: string;
  onSaved: () => void;
  skip?: ReactNode;
}) {
  const [done, setDone] = useState<string | null>(null);

  return (
    <Page gap={18}>
      <View style={styles.lower} />
      <Heading title={title}>{words}</Heading>
      <Card gap={14} style={styles.codeCard}>
        <View style={styles.code} accessible accessibilityLabel={`Recovery code ${code}`}>
          {code.split(' ').map((part) => (
            <View key={part} style={styles.codePart}>
              <Words size={24} weight="bold" line={1.2} centred>
                {part}
              </Words>
            </View>
          ))}
        </View>
        <View style={styles.pair}>
          <Button label="Copy" kind="plain" icon="copy" grows onPress={() => setDone('Copied.')} />
          <Button
            label="Save a file"
            kind="plain"
            icon="save"
            grows
            onPress={() => setDone('File saved.')}
          />
        </View>
      </Card>
      {done != null && <Notice kind="good">{done}</Notice>}
      <Notice kind={skip == null ? 'info' : 'warn'} icon={skip == null ? 'shield' : 'alert'}>
        {after}
      </Notice>
      <Button label="I’ve saved it" onPress={onSaved} />
      {skip}
    </Page>
  );
}

export function RecoveryCodeScreen({ asking }: { asking: boolean }) {
  const { recovery, waiting } = useGuestState();
  const [asked, setAsked] = useState(asking);
  const opener = useRef<ViewInstance>(null);
  const onward = () => enter(waiting);

  return (
    <>
      <RecoveryPage
        title="Save your recovery code"
        words="If you lose access to your passkey, you’ll need this code. It works once."
        after="Save it somewhere other than this phone. We can’t show it again."
        code={recovery}
        onSaved={onward}
        skip={
          <Button
            ref={opener}
            label="Continue without saving"
            kind="text"
            onPress={() => setAsked(true)}
          />
        }
      />
      <Sheet open={asked} opener={opener} onClose={() => setAsked(false)} scrimLabel="Close">
        <View style={sheetBody}>
          <Words size={22} weight="bold" line={1.25} heading>
            Continue without the code?
          </Words>
          <Quiet>Your passkey still opens your profile.</Quiet>
          <Quiet>
            If you lose the passkey too, nobody can open this profile, and we can’t show the code
            again. Your invitation links will still work on the web.
          </Quiet>
          <Button label="Go back and save it" onPress={() => setAsked(false)} />
          <Button
            label="Continue without it"
            kind="plain"
            onPress={() => {
              setAsked(false);
              onward();
            }}
          />
        </View>
      </Sheet>
    </>
  );
}

export function RecoveredScreen({ then }: { then: GuestScreen }) {
  const { recovery, waiting } = useGuestState();

  return (
    <RecoveryPage
      title="You’re back in"
      words="Your old passkey and code no longer work. Here is your new recovery code."
      after="Other phones and tablets have been signed out."
      code={recovery}
      onSaved={() => enter(waiting, then)}
    />
  );
}

function OpenWithPasskey({ then, icon = false }: { then: GuestScreen; icon?: boolean }) {
  const [asking, setAsking] = useState(false);
  const opener = useRef<ViewInstance>(null);

  return (
    <>
      <Button
        ref={opener}
        {...(icon && { icon: 'key' as const })}
        label="Open with your passkey"
        onPress={() => setAsking(true)}
      />
      <PasskeyAsk
        open={asking}
        opener={opener}
        onClose={() => setAsking(false)}
        onFailed={() => undefined}
        onDone={() => {
          enter(change(openProfile).waiting, then);
        }}
      />
    </>
  );
}

export function OpenProfileScreen() {
  return (
    <Page bar={<TopBar left={<BackPill onPress={() => back('welcome')} />} />} gap={20}>
      <IconTile name="key" size={84} />
      <Heading title="Open your profile">
        Use the passkey you made when you set it up. It works on any phone where your passkeys are
        saved.
      </Heading>
      <View style={styles.ways}>
        <OpenWithPasskey then="list" />
        <Button label="Use my recovery code" kind="plain" onPress={() => go('recover')} />
        <Button label="I have neither" kind="text" onPress={() => go('no-way-in')} />
      </View>
    </Page>
  );
}

export function SignedOutScreen() {
  return (
    <Page
      foot={
        <>
          <OpenWithPasskey then="changed" icon />
          <Button
            label="Use my recovery code"
            kind="text"
            onPress={() => go('recover', { then: 'changed' })}
          />
        </>
      }
    >
      <Alone icon="shield" title="Open your profile to see this">
        We don’t show whose invitation it is until you’re signed in.
      </Alone>
    </Page>
  );
}

export function RecoverScreen({ typed, then }: { typed: string; then: GuestScreen }) {
  const state = useGuestState();
  const [value, setValue] = useState(typed);
  const [failed, setFailed] = useState(typed !== '');
  const count = value.replaceAll(/[^a-z\d]/giu, '').length;
  const send = () => {
    if (recoveryMatches(state, value)) go('recover-passkey', { then });
    else setFailed(true);
  };

  return (
    <Page
      bar={<TopBar left={<BackPill onPress={() => back('open-profile')} />} />}
      gap={18}
      foot={
        failed && (
          <>
            <Button label="Try again" onPress={send} testID="guest.recover-send" />
            <Button label="I don’t have a code" kind="text" onPress={() => go('no-way-in')} />
          </>
        )
      }
    >
      <Heading title="Enter your recovery code">
        You’ll make a new passkey next. The old one stops working on every device.
      </Heading>
      <GuestField
        label="Recovery code"
        value={value}
        onChangeText={(text) => {
          setValue(text);
          setFailed(false);
        }}
        autoCapitalize="characters"
        hint={`${count} of 16 letters and numbers`}
        error={failed ? 'That code didn’t work. Check it and try again.' : null}
        onSubmitEditing={send}
      />
      {!failed && (
        <Button label="Continue" off={count < 16} onPress={send} testID="guest.recover-send" />
      )}
      {failed && (
        <Quiet size={15}>
          A code works once. If you’ve used this one, look for the newer code you were given
          afterwards.
        </Quiet>
      )}
    </Page>
  );
}

export function NoWayInScreen() {
  const { waiting } = useGuestState();
  const [wrote, setWrote] = useState(false);

  return (
    <Page bar={<TopBar left={<BackPill onPress={() => back('open-profile')} />} />} gap={20}>
      <Heading title="We can’t open that profile">
        Without your passkey or code we can’t tell that it’s yours, so nobody at Soirely can open it
        for you.
      </Heading>
      <Items>
        {waiting ? (
          <Item
            icon="web"
            title="Use your invitation on the web"
            sub="Your link still works"
            onPress={() => go('web', { of: 'ireti' })}
          />
        ) : (
          <Item
            icon="web"
            title="Find your invitation link"
            sub="It opens your invitation on the web"
            onPress={() => go('find')}
          />
        )}
        <Item
          icon="plus"
          title="Start a new profile"
          sub="Ask each host for a new link to save"
          onPress={() => go('privacy')}
        />
        <Item
          icon="mail"
          title="Ask about your data"
          sub="Write to privacy@soirely.example. We reply within one month."
          onPress={() => setWrote(true)}
        />
      </Items>
      {wrote && <Notice>Your email app opens here. This demo sends nothing.</Notice>}
    </Page>
  );
}

type ProfileSheet = 'signOut' | 'passkey' | 'language' | null;

export function ProfileScreen({ asking }: { asking: boolean }) {
  const state = useGuestState();
  const verified = verifiedCount(state);
  const [sheet, setSheet] = useState<ProfileSheet>(asking ? 'signOut' : null);
  const opener = useRef<ViewInstance>(null);
  const close = () => setSheet(null);

  return (
    <>
      <Page
        bar={<TopBar left={<BackPill label="Invitations" onPress={() => back('list')} />} />}
        gap={18}
      >
        <View style={styles.row}>
          <View style={styles.face}>
            <Words size={24} weight="bold" colour={LOOK.accent}>
              FA
            </Words>
          </View>
          <View style={styles.fill}>
            <Words size={28} weight="bold" line={1.14} heading>
              Your profile
            </Words>
            <Quiet>Private to you</Quiet>
          </View>
        </View>
        <Items>
          <Item
            icon="mail"
            title="Emails and phone numbers"
            sub={verified === 0 ? 'None yet' : `${verified} verified`}
            onPress={() => go('contacts')}
          />
          <Item
            icon={state.alerts === 'on' ? 'bell' : 'bellOff'}
            title="Notifications"
            sub={alertsLine[state.alerts]}
            onPress={() => go('notifications')}
          />
          <Item
            icon="key"
            title="Passkey and recovery code"
            sub={state.devices === 1 ? '1 device' : `${state.devices} devices`}
            onPress={() => setSheet('passkey')}
          />
          <Item icon="web" title="Language" sub="English" onPress={() => setSheet('language')} />
        </Items>
        <Items>
          <Item
            icon="shield"
            title="Your data"
            sub="Get a copy, or delete your profile"
            onPress={() => go('data')}
          />
          <Item
            ref={opener}
            icon="leave"
            quiet
            title="Sign out of this phone…"
            sub="Clears saved codes from this phone"
            onPress={() => setSheet('signOut')}
          />
        </Items>
        {BOARDS_OPEN && (
          <DemoOnly title="Demo only: every drawn screen, by its number">
            <Button
              label="All the drawn screens"
              kind="plain"
              onPress={() => router.push('/boards')}
            />
          </DemoOnly>
        )}
      </Page>
      <Sheet open={sheet === 'signOut'} opener={opener} onClose={close} scrimLabel="Close">
        <View style={sheetBody}>
          <Words size={22} weight="bold" line={1.25} heading>
            Sign out of this phone?
          </Words>
          <Quiet>
            Your invitations stay in your profile. This phone forgets them, clears the saved door
            codes and stops notifications.
          </Quiet>
          <Button label="Stay signed in" kind="text" onPress={close} />
          <Button
            label="Sign out"
            kind="plain"
            onPress={() => {
              close();
              startAt('welcome');
            }}
          />
        </View>
      </Sheet>
      <Sheet
        open={sheet === 'passkey' || sheet === 'language'}
        opener={opener}
        onClose={close}
        scrimLabel="Close"
      >
        <View style={sheetBody}>
          <Words size={22} weight="bold" heading>
            {sheet === 'language' ? 'Language' : 'Passkey and recovery code'}
          </Words>
          <Quiet>This page hasn’t been drawn yet, so it isn’t part of this demo.</Quiet>
          <Button label="Close" kind="plain" onPress={close} />
        </View>
      </Sheet>
    </>
  );
}

export function DataScreen() {
  const [got, setGot] = useState(false);

  return (
    <Page bar={<TopBar left={<BackPill label="Profile" onPress={() => back('profile')} />} />}>
      <Words size={30} weight="bold" line={1.12} heading>
        Your data
      </Words>
      <Card>
        <CardTitle>Get a copy</CardTitle>
        <Quiet>Your contacts, saved invitations, devices and choices, in one file.</Quiet>
        <Button label="Get my data" kind="plain" icon="save" onPress={() => setGot(true)} />
        {got && <Notice kind="good">Your file is ready. This demo saves nothing.</Notice>}
      </Card>
      <Card>
        <CardTitle>Delete your profile</CardTitle>
        <Quiet>Ends this profile on every device. Your answers to hosts are not cancelled.</Quiet>
        <Button label="Delete my profile…" kind="plain" onPress={() => go('delete')} />
      </Card>
      <Card>
        <CardTitle>What a host holds</CardTitle>
        <Quiet>
          Each host keeps their own guest list. Ask them directly to see or remove what they hold
          about you.
        </Quiet>
      </Card>
    </Page>
  );
}

function List({ title, lines, goes }: { title: string; lines: readonly string[]; goes: boolean }) {
  return (
    <Card gap={10}>
      <CardTitle>{title}</CardTitle>
      {lines.map((line) => (
        <View key={line} style={styles.point}>
          <Icon
            name={goes ? 'close' : 'tick'}
            size={18}
            colour={goes ? LOOK.second : LOOK.doneText}
            weight={2.6}
          />
          <View style={styles.fill}>
            <Words line={1.4}>{line}</Words>
          </View>
        </View>
      ))}
    </Card>
  );
}

function DeleteCheck({
  open,
  opener,
  onClose,
}: {
  open: boolean;
  opener: RefObject<ViewInstance | null>;
  onClose: () => void;
}) {
  return (
    <PasskeyAsk
      open={open}
      opener={opener}
      why="To delete your profile. This can’t be undone."
      onClose={onClose}
      onCancel={() => backTo('data')}
      onFailed={() => swap('delete-failed')}
      onDone={() => {
        change((held) => ({ ...NOTHING_SAVED, answers: held.answers, messages: held.messages }));
        startAt('deleted');
      }}
    />
  );
}

export function DeleteScreen({ asking }: { asking: boolean }) {
  const state = useGuestState();
  const [asked, setAsked] = useState(asking);
  const opener = useRef<ViewInstance>(null);
  const count = upcoming(state).length;

  return (
    <>
      <Page
        bar={<TopBar left={<BackPill onPress={() => back('data')} />} />}
        foot={
          <>
            <Button label="Keep my profile" kind="text" onPress={() => back('data')} />
            <Button
              ref={opener}
              label="Delete my profile"
              kind="plain"
              onPress={() => setAsked(true)}
            />
          </>
        }
      >
        <Heading title="Delete your profile?" />
        <List
          goes
          title="What goes"
          lines={[
            'Your verified emails and numbers',
            `Your list of ${count} ${count === 1 ? 'invitation' : 'invitations'}`,
            'Saved door codes and notifications',
            'Your passkey and recovery code',
          ]}
        />
        <List
          goes={false}
          title="What stays"
          lines={[
            'Your answers to each host',
            'Your invitation links on the web',
            'What each host has on their own list',
          ]}
        />
        <Quiet size={15}>
          You lose access straight away. We erase the rest within 30 days, and from backups within
          40 days after that. We’ll check it’s you with your passkey first.
        </Quiet>
      </Page>
      <DeleteCheck open={asked} opener={opener} onClose={() => setAsked(false)} />
    </>
  );
}

export function DeleteFailedScreen() {
  const [asked, setAsked] = useState(false);
  const opener = useRef<ViewInstance>(null);

  return (
    <>
      <Page bar={<TopBar left={<BackPill onPress={() => backTo('data')} />} />}>
        <Alone
          icon="key"
          title="We couldn’t check it’s you"
          fill={LOOK.segment}
          colour={LOOK.second}
          action={
            <View style={styles.actions}>
              <Button ref={opener} label="Try again" kind="plain" onPress={() => setAsked(true)} />
              <Button label="Keep my profile" kind="text" onPress={() => backTo('data')} />
            </View>
          }
        >
          Nothing has been deleted. Try your passkey again, or keep your profile as it is.
        </Alone>
      </Page>
      <DeleteCheck open={asked} opener={opener} onClose={() => setAsked(false)} />
    </>
  );
}

export function DeletedScreen() {
  return (
    <Page
      foot={
        <Button
          label="Close"
          kind="plain"
          onPress={() => {
            change(() => ({ ...NOTHING_SAVED, answers: START.answers }));
            swap('welcome');
          }}
        />
      }
    >
      <Alone
        icon="tick"
        title="Your profile is deleted"
        fill={LOOK.doneTint}
        colour={LOOK.doneText}
      >
        Your invitation links still work on the web, and hosts still have your answers.
      </Alone>
    </Page>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  brand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  point: { minHeight: 26, flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  box: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    borderWidth: 2,
    borderColor: LOOK.field,
    backgroundColor: LOOK.card,
  },
  boxOn: { borderColor: LOOK.accent, backgroundColor: LOOK.accent },
  lower: { height: 36 },
  ways: { gap: 12 },
  actions: { width: 200, gap: 6 },
  codeCard: { padding: 14 },
  code: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    padding: 18,
    borderRadius: 20,
    backgroundColor: LOOK.quiet,
  },
  codePart: {
    flexGrow: 1,
    flexBasis: '42%',
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: LOOK.card,
  },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  face: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 32,
    backgroundColor: LOOK.tint,
  },
});
