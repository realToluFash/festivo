import { type RefObject, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { DemoOnly } from '../kit/DemoOnly.tsx';
import { Sheet } from '../kit/Sheet.tsx';
import { Dusk, Thumb, Violet } from '../look/Artwork.tsx';
import { LOOK } from '../look/look.ts';
import { SoirelyMark } from '../look/SoirelyMark.tsx';
import {
  bothInvitations,
  EVENTS,
  eventsListed,
  INVITATIONS,
  partyLeft,
  toggleEvent,
  upcoming,
} from '../state/model.ts';
import { change, useGuestState } from '../state/store.ts';
import { enter, go, startAt, swap } from '../state/nav.ts';
import {
  Alone,
  BackPill,
  Button,
  Card,
  CardTitle,
  GuestSwitch,
  Heading,
  Item,
  Page,
  Quiet,
  Rule,
  sheetBody,
  TopBar,
  Words,
} from '../look/Parts.tsx';
import { useOpenSaved } from './useBackToInvitation.ts';
import { useWayBack } from './useWayBack.ts';

function LockCard({ onPress }: { onPress?: () => void }) {
  const inside = (
    <>
      <View style={styles.appIcon}>
        <SoirelyMark size={28} />
      </View>
      <View style={styles.fill}>
        <View style={styles.row}>
          <View style={styles.fill}>
            <Words size={15} weight="semibold">
              Soirely Guest
            </Words>
          </View>
          <Quiet size={13}>now</Quiet>
        </View>
        <Words size={15}>There’s an update to one of your invitations.</Words>
      </View>
    </>
  );

  return onPress == null ? (
    <View style={styles.lockCard}>{inside}</View>
  ) : (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={styles.lockCard}
      testID="guest.lock-card"
    >
      {inside}
    </Pressable>
  );
}

/** Stands in for the phone's own question, which a demo cannot raise. */
function AlertsAsk({
  open,
  opener,
  onClose,
}: {
  open: boolean;
  opener: RefObject<ViewInstance | null>;
  onClose: () => void;
}) {
  const openSaved = useOpenSaved('ireti');

  return (
    <Sheet open={open} opener={opener} onClose={onClose} scrimLabel="Close">
      <View style={[sheetBody, styles.ask]}>
        <SoirelyMark size={44} />
        <Words size={20} weight="bold" line={1.25} centred heading>
          “Soirely Guest” would like to send you notifications
        </Words>
        <Quiet centred>You can change this in your phone’s settings.</Quiet>
        <View style={styles.askButtons}>
          <Button
            label="Allow"
            onPress={() => {
              onClose();
              change((held) => ({ ...held, alerts: 'on' }));
              swap('alerts-on');
            }}
            testID="guest.alerts-allow"
          />
          <Button
            label="Don’t allow"
            kind="text"
            onPress={() => {
              onClose();
              change((held) => ({ ...held, alerts: 'blocked' }));
              openSaved();
            }}
            testID="guest.alerts-refuse"
          />
        </View>
      </View>
    </Sheet>
  );
}

export function AlertsOfferScreen() {
  const openSaved = useOpenSaved('ireti');
  const [asking, setAsking] = useState(false);
  const opener = useRef<ViewInstance>(null);

  return (
    <>
      <Page
        bar={<TopBar right={<BackPill label="Not now" icon={null} onPress={openSaved} />} />}
        gap={16}
      >
        <View style={styles.offerArt}>
          <Violet />
          <LockCard />
        </View>
        <Heading title="Hear when something changes">
          We’ll tell you when a host sends you a message or changes the time or place.
        </Heading>
        <Quiet size={15}>
          The notification never names the event or the host. You see that after you open it.
        </Quiet>
        <Button
          ref={opener}
          label="Turn on notifications"
          icon="bell"
          onPress={() => setAsking(true)}
        />
      </Page>
      <AlertsAsk open={asking} opener={opener} onClose={() => setAsking(false)} />
    </>
  );
}

export function AlertsOnScreen() {
  const openSaved = useOpenSaved('ireti');

  return (
    <Page
      foot={
        <>
          <Button label="Done" onPress={openSaved} />
          <Button
            label="Notification settings"
            kind="text"
            onPress={() => {
              startAt('list');
              go('profile');
              go('notifications');
            }}
          />
        </>
      }
    >
      <Alone icon="bell" title="Notifications are on">
        You’ll hear about changes and messages for Ireti at 40 on this phone.
      </Alone>
    </Page>
  );
}

export function NotificationsScreen() {
  const state = useGuestState();
  const [opened, setOpened] = useState(false);
  const way = useWayBack('profile');
  const events = eventsListed(state);
  const on = state.alerts === 'on';
  const blocked = state.alerts === 'blocked';

  return (
    <Page
      bar={<TopBar left={<BackPill {...way} />} />}
      foot={
        blocked && <Button label="Open phone settings" icon="out" onPress={() => setOpened(true)} />
      }
    >
      <Words size={30} weight="bold" line={1.12} heading>
        Notifications
      </Words>
      {blocked ? (
        <>
          <Quiet>
            Everything else works the same. Your invitations update when you open the app.
          </Quiet>
          <Quiet>
            Your choices for each event are kept, and apply once your phone allows notifications.
          </Quiet>
          <Card>
            <Item
              icon="bellOff"
              quiet
              title="Off in your phone’s settings"
              sub="Your phone is blocking notifications from Soirely Guest."
            />
          </Card>
          {opened && (
            <DemoOnly title="Demo only: what the phone’s settings would do">
              <Button
                label="Allow notifications"
                kind="text"
                onPress={() => change((held) => ({ ...held, alerts: 'on' }))}
              />
            </DemoOnly>
          )}
        </>
      ) : (
        <Card gap={10}>
          <View style={styles.row}>
            <View style={styles.fill}>
              <Words size={17} weight="semibold">
                On this phone
              </Words>
              <Quiet size={14}>
                {on ? 'Changes and messages from hosts' : 'Off for every event'}
              </Quiet>
            </View>
            <GuestSwitch
              on={on}
              label="Notifications on this phone"
              onChange={(to) => change((held) => ({ ...held, alerts: to ? 'on' : 'off' }))}
            />
          </View>
        </Card>
      )}
      {!blocked && (
        <Quiet size={15}>
          This only changes notifications from the app. Hosts can still email or text you as they do
          now.
        </Quiet>
      )}
      {!blocked && events.length > 0 && (
        <>
          <CardTitle>Your events</CardTitle>
          {!on && (
            <Quiet size={15}>
              Your choices are kept, and apply when you turn this phone back on.
            </Quiet>
          )}
          <Card gap={12}>
            {events.map((event, index) => {
              const heard = !state.muted.includes(event);
              const holder = upcoming(state).find((id) => INVITATIONS[id].event === event);
              const word = heard ? 'On' : 'Muted';
              const shared = bothInvitations(state, event)
                ? 'Both invitations'
                : partyLeft(state, event);
              const party = holder == null ? '' : INVITATIONS[holder].party;

              return (
                <View key={event} style={styles.event}>
                  {index > 0 && <Rule />}
                  <View style={styles.row}>
                    <Thumb event={event} width={40} height={54} />
                    <View style={styles.fill}>
                      <Words weight="semibold">{EVENTS[event].name}</Words>
                      <Quiet size={14}>{shared ?? (on ? word : party)}</Quiet>
                    </View>
                    {on ? (
                      <GuestSwitch
                        on={heard}
                        label={`Notify me about ${EVENTS[event].name}`}
                        onChange={() => change((held) => toggleEvent(held, event))}
                      />
                    ) : (
                      <Words size={15} weight="semibold" colour={LOOK.second}>
                        {word}
                      </Words>
                    )}
                  </View>
                </View>
              );
            })}
          </Card>
        </>
      )}
    </Page>
  );
}

export function LockScreen({ signedOut }: { signedOut: boolean }) {
  return (
    <View style={styles.lock}>
      <Dusk />
      <Page clear>
        <View style={styles.clock}>
          <Words size={19} weight="medium" colour={LOOK.white} centred>
            Friday 30 October
          </Words>
          <Words size={84} weight="semibold" colour={LOOK.white} line={1.1} centred most={1}>
            09:14
          </Words>
        </View>
        <View style={styles.fill} />
        <LockCard onPress={() => (signedOut ? go('signed-out') : enter(false, 'changed'))} />
      </Page>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  event: { gap: 12 },

  offerArt: {
    minHeight: 175,
    justifyContent: 'center',
    padding: 16,
    borderRadius: 28,
    overflow: 'hidden',
  },
  lockCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.95)',
    boxShadow: '0 8px 28px rgba(20,22,28,0.16)',
  },
  appIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: LOOK.line,
    backgroundColor: LOOK.card,
  },
  ask: { alignItems: 'center' },
  askButtons: { alignSelf: 'stretch', gap: 6 },
  lock: { flex: 1, backgroundColor: LOOK.dusk },
  clock: { alignItems: 'center', paddingTop: 50, paddingBottom: 60 },
});
