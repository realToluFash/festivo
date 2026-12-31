import { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View, type ViewInstance } from 'react-native';

import { useFocusedFieldWatch } from '../../components/focusedField.ts';
import { fieldDefaults, fieldName } from '../../kit/fields.ts';
import { inputFaced } from '../../theme/fonts.ts';
import { LOOK, SHADOW } from './guestAppLook.ts';
import {
  eventOf,
  type GuestState,
  type InvitationId,
  partyNow,
  sendMessage,
  write,
} from './guestAppModel.ts';
import { change, useGuestState } from './guestAppStore.ts';
import { Alone, Button, Icon, Notice, Quiet, Words } from './Parts.tsx';

export function Conversation({ id, state }: { id: InvitationId; state: GuestState }) {
  const event = eventOf(id);
  const messages = state.messages[id];
  const quiet = state.quiet && id === 'ireti';

  return (
    <>
      <View style={styles.head}>
        <Words size={28} weight="bold" line={1.14} heading>
          Messages
        </Words>
        <Quiet size={15}>{`${event.name} · ${partyNow(state, id)}`}</Quiet>
      </View>
      {messages.length === 0 &&
        (event.past === 'over' ? (
          <Alone
            icon="message"
            title="This conversation has ended"
            fill={LOOK.segment}
            colour={LOOK.second}
          >
            Messages stay here for 30 days after an event.
          </Alone>
        ) : (
          <Alone icon="message" title="Nothing here yet">
            {`Messages from ${event.hostFirst} appear here. You can write first if you have a question.`}
          </Alone>
        ))}
      {messages.map(({ day, from, text, at }, index) => (
        <View key={`${day}${at}${text}`} style={styles.group}>
          {messages[index - 1]?.day !== day && (
            <Words size={13} weight="semibold" colour={LOOK.second} centred>
              {day}
            </Words>
          )}
          <View style={from == null ? styles.mine : styles.theirs}>
            {from != null && (
              <Words size={14} weight="semibold" colour={LOOK.second}>
                {from}
              </Words>
            )}
            <View style={[styles.bubble, from == null ? styles.bubbleMine : styles.bubbleTheirs]}>
              <Words colour={from == null ? LOOK.white : LOOK.ink} line={1.45}>
                {text}
              </Words>
            </View>
            <Words size={13} colour={LOOK.second}>
              {at}
            </Words>
          </View>
        </View>
      ))}
      {quiet && (
        <Notice>
          Ireti isn’t taking messages here at the moment. You can still read this conversation.
        </Notice>
      )}
      {!quiet && event.past !== 'over' && (
        <View style={state.notSent === id ? styles.roomFailed : styles.room} />
      )}
    </>
  );
}

export function Composer({ id }: { id: InvitationId }) {
  const state = useGuestState();
  const [focused, setFocused] = useState(false);
  const box = useRef<ViewInstance>(null);
  const watch = useFocusedFieldWatch(box);
  const text = state.writing[id] ?? '';
  const failed = state.notSent === id;
  const send = () => change((held) => sendMessage(held, id));

  return (
    <View ref={box} {...watch} style={styles.composer}>
      {failed && (
        <>
          <Notice kind="bad">Your message wasn’t sent. Your words are still here.</Notice>
          <Button label="Try sending again" onPress={send} />
        </>
      )}
      <View style={[styles.line, failed && styles.lineApart]}>
        <TextInput
          {...fieldDefaults(Platform.OS)}
          value={text}
          onChangeText={(words) => change((held) => write(held, id, words))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={`Write to ${eventOf(id).hostFirst}`}
          placeholderTextColor={LOOK.second}
          {...fieldName(Platform.OS, `Write to ${eventOf(id).hostFirst}`, {
            placeholder: `Write to ${eventOf(id).hostFirst}`,
          })}
          multiline
          style={inputFaced([styles.input, focused && styles.inputFocused])}
          testID="guest-app.message"
        />
        {!failed && (
          <Pressable
            onPress={send}
            disabled={text.trim() === ''}
            accessibilityRole="button"
            accessibilityLabel="Send"
            accessibilityState={{ disabled: text.trim() === '' }}
            style={[styles.send, text.trim() !== '' && styles.sendOn]}
            testID="guest-app.send"
          >
            <Icon
              name="send"
              size={22}
              colour={text.trim() === '' ? LOOK.second : LOOK.white}
              weight={2.4}
            />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { gap: 3 },
  group: { gap: 14 },
  theirs: { alignItems: 'flex-start', gap: 5 },
  mine: { alignItems: 'flex-end', gap: 5 },
  bubble: { maxWidth: '84%', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 20 },
  bubbleTheirs: { borderBottomLeftRadius: 6, backgroundColor: LOOK.card, boxShadow: SHADOW },
  bubbleMine: { borderBottomRightRadius: 6, backgroundColor: LOOK.accent },
  room: { height: 70 },
  roomFailed: { height: 230 },
  composer: { gap: 12, paddingBottom: 12 },
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  lineApart: { marginTop: 20 },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 132,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    borderWidth: 2,
    borderColor: LOOK.field,
    borderRadius: 24,
    backgroundColor: LOOK.card,
    color: LOOK.ink,
    fontSize: 16,
  },
  inputFocused: { borderColor: LOOK.accent },
  send: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: LOOK.line,
  },
  sendOn: { backgroundColor: LOOK.accent },
});
