import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { HeardAsOne } from '../../components/HeardAsOne.tsx';
import { longestWordAt } from '../../kit/longestWord.ts';
import { Words, useStacked, useTextScale } from '../overviewStages/StageMarks.tsx';
import { Pressable, useWholeRow } from '../pressedRow.tsx';
import { useUnbroken } from '../writeToGuests/WriteList.tsx';
import { Card, WideButton } from '../writeToGuests/WriteParts.tsx';
import type { Act, Flow } from './automaticFlow.ts';
import {
  channelsSaid,
  closedWords,
  nameOf,
  nextWords,
  previewSaid,
  reachWords,
  savedWords,
  sentWords,
  summaryWords,
  switchSaid,
  troubleWords,
  unsavedWords,
  waitingWords,
} from './automaticLines.ts';
import { cardOf, shownOn, unsavedOf } from './automaticPaid.ts';
import {
  FactLine,
  type Hold,
  LinkRow,
  StateWord,
  SwitchPicture,
  useDayHeld,
} from './AutomaticParts.tsx';
import { type Message, controlOf, repliesClosedOn, stateOf } from './automaticRules.ts';
import { useWords } from './AutomaticSpeech.tsx';
import { story } from './automaticWords.ts';

const SUMMARY = { reminders: 'remindersLine', before: 'beforeLine' } as const;

/** One automatic message where it stands on the timeline: its switch, its two ways in, and what is true of it now. */
export function AutomaticCard({
  message,
  flow,
  act,
  hold,
  onElse,
}: {
  message: Message;
  flow: Flow;
  act: (one: Act) => void;
  hold: Hold;
  onElse: (what: string) => void;
}) {
  const speech = useWords();
  const { t } = speech;
  const stacked = useStacked();
  const scale = useTextScale();
  const atEnd = !stacked && styles.atEnd;
  const unbroken = useUnbroken();
  const dayHeld = useDayHeld();
  const { live, layer } = flow;
  const { setup } = live;
  const name = nameOf(t, message);
  const control = controlOf(setup, message);
  const trouble = live.troubles[message];
  const { waiting, short, next, saved, sent } = cardOf(setup, message);
  const closed = message === 'reminders' ? repliesClosedOn(setup) : null;
  const open = layer != null && 'message' in layer && layer.message === message;
  const who = t('eventMessages.whoItReached');
  const id = `demo.automatic.${message}`;

  return (
    <Card style={[styles.card, open && styles.open]} testID={id}>
      <View
        ref={useWholeRow()}
        collapsable={false}
        style={[styles.head, stacked && styles.headStacked]}
      >
        <Words
          ref={hold(`${message}.heading`)}
          size={17}
          weight="bold"
          tracking={-0.01}
          accessible
          accessibilityRole="header"
          style={!stacked && [styles.grow, { minWidth: longestWordAt(17 * scale, name) }]}
        >
          {name}
        </Words>
        {control === 'switch' && (
          <Pressable
            ref={hold(`${message}.switch`)}
            onPress={() => act({ do: 'press', key: message })}
            hitSlop={{ left: 12, right: 12 }}
            style={[styles.switch, atEnd]}
            accessibilityRole="switch"
            accessibilityLabel={switchSaid(t, message, trouble)}
            accessibilityHint={closed == null ? undefined : closedWords(speech, closed)}
            accessibilityState={{
              checked: shownOn(live, message),
              busy: live.saving[message] != null || live.waiting === message,
            }}
            testID={`${id}.switch`}
          >
            <SwitchPicture on={shownOn(live, message)} />
          </Pressable>
        )}
        {(control === 'readOnly' || control === 'plainOff') && (
          <HeardAsOne
            said={t(`eventMessages.automatic.${stateOf(setup, message) === 'on' ? 'on' : 'off'}`)}
            place={atEnd}
          >
            <StateWord state={stateOf(setup, message)} />
          </HeardAsOne>
        )}
      </View>
      <LinkRow
        ref={hold(`${message}.preview`)}
        words={story(t, SUMMARY[message])}
        link={story(t, 'previewHeading')}
        whole
        spoken={previewSaid(t, message)}
        onPress={() => act({ do: 'preview', message })}
        testID={`${id}.preview`}
      />
      {waiting != null && (
        <LinkRow
          ref={hold(`${message}.channels`)}
          words={waitingWords(t, waiting)}
          link={story(t, 'channels')}
          spoken={channelsSaid(t, message, waiting)}
          onPress={() => act({ do: 'channels', message })}
          testID={`${id}.channels`}
        />
      )}
      {closed != null && (
        <FactLine glyph="info" testID={`${id}.closed`}>
          {dayHeld(closedWords(speech, closed), closed)}
        </FactLine>
      )}
      {unsavedOf(live, message).map((paid) => (
        <FactLine
          key={paid}
          ref={hold(`${paid}.unsaved`)}
          glyph="warn"
          strong
          testID={`${id}.${paid}.unsaved`}
        >
          {unsavedWords(t, paid, setup.switches[paid], live.troubles[paid] ?? 'notSaved')}
        </FactLine>
      ))}
      {trouble != null && (
        <FactLine glyph="warn" strong heard={false}>
          {troubleWords(t, trouble)}
        </FactLine>
      )}
      {short != null && (
        <FactLine glyph="warn" strong>
          {dayHeld(summaryWords(speech, { kind: 'short', day: short }), short)}
        </FactLine>
      )}
      {next != null && (
        <FactLine glyph="clock">{dayHeld(nextWords(speech, next), next.day)}</FactLine>
      )}
      {saved.map((ask) => (
        <FactLine key={ask.day} glyph="clock">
          {dayHeld(savedWords(speech, ask), ask.day)}
        </FactLine>
      ))}
      {sent != null && (
        <>
          <FactLine glyph="tick" strong>
            {dayHeld(sentWords(speech, sent), sent.day)}
          </FactLine>
          <LinkRow
            words={reachWords(t, sent).replace(/\d.*\d/u, unbroken)}
            link={who}
            spoken={`${who}, ${name}`}
            {...(message === 'before' && { ref: hold('before.who') })}
            onPress={() =>
              message === 'before'
                ? act({ do: 'who', act: { do: 'open', receipt: message, from: 'timeline' } })
                : onElse(who)
            }
            testID={`${id}.who`}
          />
        </>
      )}
      {control === 'needsDate' && <FactLine glyph="info">{story(t, 'needsReplyBy')}</FactLine>}
      {control === 'setDate' && (
        <View style={styles.setDate}>
          <WideButton
            ref={hold('reminders.setDate')}
            label={story(t, 'setReplyBy')}
            kind="main"
            glyph="calendar"
            hugs
            onPress={() => act({ do: 'setDate' })}
            testID={`${id}.setDate`}
          />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  atEnd: { marginLeft: 'auto' },
  card: { paddingTop: 8, paddingHorizontal: 16, paddingBottom: 12 },
  open: {
    paddingTop: 7.5,
    paddingHorizontal: 15.5,
    paddingBottom: 11.5,
    borderWidth: 1.5,
    borderColor: tokens.colorAccent,
    backgroundColor: tokens.colorRowSelected,
  },
  head: {
    minHeight: 44,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    columnGap: 12,
  },
  headStacked: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'flex-start' },
  switch: { minHeight: 44, justifyContent: 'center' },
  setDate: { paddingTop: 6, paddingBottom: 2 },
});
