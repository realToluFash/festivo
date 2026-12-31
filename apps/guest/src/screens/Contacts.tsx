import { useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { Sheet } from '../kit/Sheet.tsx';
import { Thumb } from '../look/Artwork.tsx';
import { CodeEntry, REFUSED_CODE } from '../look/CodeEntry.tsx';
import { LOOK } from '../look/look.ts';
import {
  type Contact,
  contactProblem,
  eventOf,
  heldBy,
  INVITATIONS,
  partyNow,
  removeContact,
  sameContact,
  upcoming,
  verifyContact,
} from '../state/model.ts';
import { change, guestState, useGuestState } from '../state/store.ts';
import { back, backTo, go } from '../state/nav.ts';
import {
  BackPill,
  Button,
  Card,
  CardTitle,
  FieldError,
  GuestField,
  Heading,
  IconTile,
  Notice,
  Page,
  Quiet,
  Rule,
  sheetBody,
  TopBar,
  Words,
  useLargeText,
} from '../look/Parts.tsx';
import { PasskeyAsk } from './PasskeyAsk.tsx';

function ContactRow({
  contact,
  fresh,
  onRemove,
}: {
  contact: Contact;
  fresh: boolean;
  onRemove: () => void;
}) {
  const { value, verified, kind } = contact;
  const large = useLargeText();

  return (
    <View style={styles.row}>
      {!large && (
        <IconTile
          name={kind === 'mail' ? 'mail' : 'phone'}
          {...(!verified && { fill: LOOK.waitTint, colour: LOOK.waitText })}
        />
      )}
      <View style={[styles.contact, large && styles.stacked]}>
        <View style={!large && styles.words}>
          <Words weight="semibold" line={1.3} most={1.6}>
            {value}
          </Words>
          <Quiet size={14}>
            {verified ? (fresh ? 'Verified just now' : 'Verified') : 'Waiting for a code'}
          </Quiet>
        </View>
        {verified ? (
          <Button label="Remove" named={`Remove ${value}`} kind="text" fits onPress={onRemove} />
        ) : (
          <Button
            label="Enter code"
            named={`Enter the code for ${value}`}
            kind="text"
            fits
            onPress={() => go('contact-code', { value })}
          />
        )}
      </View>
    </View>
  );
}

export function ContactsScreen({ done, removing }: { done: string; removing: string }) {
  const state = useGuestState();
  const [asked, setAsked] = useState<Contact | null>(
    () => state.contacts.find(({ id }) => id === removing) ?? null,
  );
  const [open, setOpen] = useState(asked != null);
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [removed, setRemoved] = useState<string | null>(null);
  const add = useRef<ViewInstance>(null);
  const goes = asked == null ? [] : heldBy(state, asked);
  const kept = upcoming(state);
  const staying = kept.filter((id) => !goes.includes(id)).length;
  const events = [...new Set(kept.map((id) => INVITATIONS[id].event))];

  return (
    <>
      <Page
        bar={<TopBar left={<BackPill label="Profile" onPress={() => back('profile')} />} />}
        foot={
          <Button
            ref={add}
            label="Add an email or number"
            icon="plus"
            onPress={() => go('contact-add')}
          />
        }
      >
        <Heading title="Emails and phone numbers" />
        {removed == null && done === '' && (
          <Quiet size={17}>
            Add every one that hosts use for you. Your invitations stay together.
          </Quiet>
        )}
        {failed && (
          <Notice kind="bad">We couldn’t check it’s you. Nothing has been removed.</Notice>
        )}
        {removed != null ? (
          <Notice kind="good">{`${removed} has been removed.`}</Notice>
        ) : (
          done !== '' && (
            <Notice kind="good">{`${done} is verified. It hasn’t added any invitations.`}</Notice>
          )
        )}
        {(['mail', 'phone'] as const).map((kind) => {
          const rows = state.contacts.filter((contact) => contact.kind === kind);

          return (
            rows.length > 0 && (
              <Card key={kind} gap={12}>
                <CardTitle>{kind === 'mail' ? 'Emails' : 'Phone numbers'}</CardTitle>
                {rows.map((contact, index) => (
                  <View key={contact.id} style={styles.rows}>
                    {index > 0 && <Rule />}
                    <ContactRow
                      contact={contact}
                      fresh={sameContact(contact.value, done)}
                      onRemove={() => {
                        setFailed(false);
                        setRemoved(null);
                        setAsked(contact);
                        setOpen(true);
                      }}
                    />
                  </View>
                ))}
              </Card>
            )
          );
        })}
        {removed != null && events.length > 0 && (
          <Card gap={8}>
            <CardTitle>Still in your invitations</CardTitle>
            {events.map((event) => {
              const ids = kept.filter((id) => INVITATIONS[id].event === event);
              const [first] = ids;

              return (
                first != null && (
                  <Words key={event} line={1.4}>
                    {`${eventOf(first).name}${ids.length > 1 ? `, ${ids.length} invitations` : ''}`}
                  </Words>
                )
              );
            })}
          </Card>
        )}
      </Page>
      <Sheet open={open} opener={add} onClose={() => setOpen(false)} scrimLabel="Close">
        <View style={sheetBody}>
          <Words size={22} weight="bold" line={1.25} heading>
            {`Remove ${asked?.value ?? ''}?`}
          </Words>
          {goes.length === 0 ? (
            <Quiet>No invitation was saved with it, so your list stays the same.</Quiet>
          ) : (
            <>
              <Quiet>
                {goes.length === 1
                  ? 'This invitation was saved with it, so it leaves your list too:'
                  : 'These invitations were saved with it, so they leave your list too:'}
              </Quiet>
              {goes.map((id) => (
                <View key={id} style={styles.row}>
                  <Thumb event={INVITATIONS[id].event} width={42} height={58} />
                  <View style={styles.name}>
                    <Words weight="semibold">{eventOf(id).name}</Words>
                    <Quiet size={14}>{partyNow(state, id)}</Quiet>
                  </View>
                </View>
              ))}
            </>
          )}
          <Quiet size={15}>
            {`${
              goes.length === 0
                ? ''
                : `Your ${goes.length === 1 ? 'answer stays' : 'answers stay'} with the host. ${staying === 0 ? '' : `Your other ${staying === 1 ? 'invitation stays' : `${staying} invitations stay`} here. `}`
            }We’ll check it’s you with your passkey.`}
          </Quiet>
          <Button label="Keep it" kind="text" onPress={() => setOpen(false)} />
          <Button
            label="Remove it"
            kind="plain"
            onPress={() => {
              setOpen(false);
              setChecking(true);
            }}
          />
        </View>
      </Sheet>
      <PasskeyAsk
        open={checking}
        opener={add}
        why={`To remove ${asked?.value ?? ''}.`}
        onClose={() => setChecking(false)}
        onFailed={() => setFailed(true)}
        onDone={() => {
          if (asked == null) return;
          setRemoved(asked.value);
          change((held) => removeContact(held, asked.id));
        }}
      />
    </>
  );
}

export function ContactAddScreen({ typed }: { typed: string }) {
  const state = useGuestState();
  const [value, setValue] = useState(typed);
  const [error, setError] = useState<string | null>(null);
  const held = state.contacts.find((contact) => sameContact(contact.value, value));
  const same = held?.verified === true ? held : null;
  const send = () => {
    const problem = contactProblem(value);
    setError(problem);
    if (problem == null) go('contact-code', { value: held?.value ?? value.trim() });
  };

  return (
    <Page
      bar={<TopBar left={<BackPill onPress={() => back('contacts')} />} />}
      gap={18}
      foot={
        same != null && <Button label="Back to my contacts" onPress={() => backTo('contacts')} />
      }
    >
      <Heading title="Add an email or number" />
      {same == null && (
        <Quiet size={17}>
          We’ll send it a code. Hosts aren’t told, and it doesn’t bring in any invitations by
          itself.
        </Quiet>
      )}
      <GuestField
        label="Email or phone number"
        value={value}
        onChangeText={(text) => {
          setValue(text);
          setError(null);
        }}
        error={error}
        {...(same == null && { hint: 'For a number, start with the country code, such as +44' })}
        autoCapitalize="none"
        autoFocus={typed === ''}
        onSubmitEditing={same == null ? send : undefined}
      />
      {same == null && <Button label="Send a code" onPress={send} />}
      {same != null && (
        <Notice kind="good">{`You’ve already added ${same.value}. It’s verified.`}</Notice>
      )}
    </Page>
  );
}

export function ContactCodeScreen({ value, refused }: { value: string; refused: boolean }) {
  const [code, setCode] = useState(refused ? REFUSED_CODE : '');
  const [wrong, setWrong] = useState(refused);
  const [fresh, setFresh] = useState(false);
  const known = guestState().contacts.some((contact) => sameContact(contact.value, value));

  return (
    <Page
      bar={<TopBar left={<BackPill onPress={() => back(known ? 'contacts' : 'contact-add')} />} />}
      gap={18}
    >
      <Heading title="Enter the code">
        {wrong
          ? `Sent to ${value}.`
          : `${fresh ? 'We’ve sent a new code to' : 'Sent to'} ${value}. It works for 10 minutes.`}
      </Heading>
      <CodeEntry
        value={code}
        wrong={wrong}
        onChange={(typed) => {
          setCode(typed);
          setWrong(false);
        }}
        onFull={(typed) => {
          if (typed === REFUSED_CODE) {
            setWrong(true);
            return;
          }
          change((held) => verifyContact(held, value));
          backTo('contacts', { done: value });
        }}
      />
      {wrong && <FieldError>That code didn’t work. Ask for a new one.</FieldError>}
      {fresh ? (
        <Quiet size={15}>The code before this one no longer works.</Quiet>
      ) : (
        <>
          <Quiet size={15}>
            Sharing a number or address with family is fine. Each of you keeps a separate, private
            profile.
          </Quiet>
          <Button
            label="Send a new code"
            kind={wrong ? 'primary' : 'text'}
            fits={!wrong}
            onPress={() => {
              setCode('');
              setWrong(false);
              setFresh(true);
            }}
          />
        </>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rows: { gap: 12 },
  stacked: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'flex-start' },
  contact: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 10,
  },
  words: { flexGrow: 1, flexShrink: 1, flexBasis: 150, gap: 2 },

  name: { flex: 1, minWidth: 0 },
});
