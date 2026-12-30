import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { moveThenSay, useReadOut } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { addedLine, formSays } from '../addGuest/guestFormWords.ts';
import type { Dismissing } from '../guestList/GuestListScreen.tsx';
import type { Lands, Reveals } from '../guestList/useLanding.ts';
import { useStacked } from '../overviewStages/StageMarks.tsx';
import { FilledNotice } from './AddingGuestsFilled.tsx';
import type { Rest } from './addingGuestsRest.ts';
import { useSpeech } from './AddingGuestsSpeech.tsx';
import { type Unsure, type UnsureBatch, keyOf } from './addingGuestsUnsure.ts';
import { calledAs, restWords, unsureWords } from './addingGuestsWords.ts';

/** Long enough for Checking to be seen, and longer where the link opens on it. */
const ANSWERS_MS = 1600;
const CHECKING_SHOWS_MS = 12000;

export interface Added {
  guest: string;
  name: string;
  companions: number;
}

export type OpensOn = 'added' | 'rest' | 'left';

/** What a save left on Guests: the guest it added, who is still to review, and every save nobody could confirm. */
export function OnList({
  added,
  rest,
  lands,
  opensOn,
  unsure,
  empty,
  onLanded,
  onShow,
  onNext,
  ...ways
}: {
  added: Added | null;
  rest: Rest | null;
  lands: Lands;
  /** Null once the list has opened on it: an ordinary visit stays where it is. */
  opensOn: OpensOn | null;
  unsure: readonly Unsure[];
  /** Nobody is on the list yet: its title is over the notices, and its card under them. */
  empty: boolean;
  onLanded: () => void;
  onShow: (added: Added) => void;
  onNext: () => void;
} & UnsureWays) {
  const phone = useShellLayout() === 'phone';
  const { t, language } = useSpeech();
  const called = calledAs(t, language, unsure);
  const landsOn = (one: OpensOn) => ({ lands: opensOn === one ? lands : null, onLanded });

  return (
    <View style={[styles.notices, styles[`${phone ? 'phone' : 'pad'}${empty ? 'Alone' : ''}`]]}>
      {added != null && (
        <JustAdded
          key={added.guest}
          added={added}
          {...landsOn('added')}
          onShow={() => onShow(added)}
        />
      )}
      {rest != null && <StillToReview rest={rest} {...landsOn('rest')} onNext={onNext} />}
      {unsure.map((one, at) => (
        <NotConfirmed
          key={keyOf(one)}
          one={one}
          said={called[at] ?? ''}
          {...landsOn('left')}
          {...ways}
        />
      ))}
    </View>
  );
}

interface Landed {
  lands: Lands | null;
  onLanded: () => void;
}

function useOpensHere(lands: Lands | null, then: () => void) {
  const notice = useRef<ViewInstance>(null);
  const through = useRef<ViewInstance>(null);
  const landed = useRef(then);
  useEffect(() => {
    landed.current = then;
  });
  useEffect(() => lands?.({ notice, through }, () => landed.current()), [lands]);

  return { notice, through };
}

/** Said over the rows and never over one of them, with no time on it, until its guest is shown. */
function JustAdded({
  added: { name, companions },
  lands,
  onLanded,
  onShow,
}: { added: Added; onShow: () => void } & Landed) {
  const { t } = useSpeech();
  const phone = useShellLayout() === 'phone';
  const { notice, through } = useOpensHere(lands, onLanded);

  return (
    <FilledNotice
      kind="done"
      title={addedLine(t, name, companions)}
      lines={[]}
      action={{
        label: formSays(t, 'show'),
        said: formSays(t, 'showSaid', { name }),
        onPress: onShow,
        testID: 'demo.addingGuests.added.show',
      }}
      actionRef={through}
      place={phone ? 'ends' : 'beside'}
      ref={notice}
      testID="demo.addingGuests.added"
    />
  );
}

function StillToReview({
  rest,
  lands,
  onLanded,
  onNext,
}: { rest: Rest; onNext: () => void } & Landed) {
  const { t } = useSpeech();
  const count = useRef<TextHandle>(null);
  const { title, line, action } = restWords(t, rest);
  const { notice, through } = useOpensHere(lands, () => {
    onLanded();
    moveScreenReaderFocus(count.current);
  });

  return (
    <FilledNotice
      kind="done"
      title={title}
      titleRef={count}
      lines={[{ words: line }]}
      action={{
        label: action,
        onPress: onNext,
        testID: 'demo.addingGuests.rest.next',
      }}
      actionRef={through}
      place="leads"
      ref={notice}
      testID="demo.addingGuests.rest"
    />
  );
}

interface UnsureWays {
  /** The save just left, which is read out as it comes. */
  left: string | null;
  /** It has come, and is not new when the list draws it again. */
  onLeftRead: () => void;
  dismissing: Dismissing;
  /** Whose notice is left where one was dismissed, new with each dismissal. */
  next: { save: string } | null;
  onDismiss: (one: Unsure) => void;
  onCheck: (one: Unsure) => void;
  onAnswer: (one: Unsure) => void;
  onAgain: (one: UnsureBatch) => void;
  onAdd: (one: Unsure) => void;
}

/** A dot goes to the next line with what it introduces, whole while there is room for that. A name may have a dot in it. */
function dotsKept(line: string, named: boolean, whole: boolean): string {
  const parts = line.split(' · ');
  const from = named ? Math.max(1, parts.length - 1) : 1;

  return parts
    .map((part, at) => {
      if (at < from) return at === 0 ? part : `· ${part}`;

      return `·\u00a0${whole ? part.replaceAll(' ', '\u00a0') : part}`;
    })
    .join(' ');
}

/** An hour stays with the words that bring it in, rather than stand on a line alone. */
function hourKept(line: string): string {
  return line.replace(/(?<= )(at|a las|à|às) (?=\d)/gu, (words) => words.replaceAll(' ', '\u00a0'));
}

function NotConfirmed({
  one,
  said,
  left,
  lands,
  onLanded,
  onLeftRead,
  dismissing,
  next,
  onDismiss,
  onCheck,
  onAnswer,
  onAgain,
  onAdd,
}: { one: Unsure; said: string } & Landed & UnsureWays) {
  const { t, language } = useSpeech();
  const stacked = useStacked();
  const words = unsureWords(t, language, one);
  const [isNew] = useState(left === keyOf(one));
  useEffect(() => {
    if (isNew) onLeftRead();
  }, [isNew, onLeftRead]);

  return (
    <UnsureNotice
      words={{
        ...words,
        said,
        lines:
          'sent' in one
            ? words.lines.map((line) => dotsKept(line, one.named, !stacked))
            : stacked
              ? words.lines
              : words.lines.map(hourKept),
      }}
      stands={one.stands}
      asked={one.checkedAt != null}
      isNew={isNew}
      lands={isNew ? lands : null}
      onLanded={onLanded}
      reveals={dismissing.reveals}
      takesFocus={next?.save === keyOf(one) ? next : null}
      onPress={() => {
        if (dismissing.tapGoesOn()) return;
        if (one.stands === 'expired') onDismiss(one);
        else if (one.stands !== 'notSaved') onCheck(one);
        else if ('sent' in one || one.draft == null) onAdd(one);
        else onAgain(one);
      }}
      onAnswer={() => onAnswer(one)}
      testID="demo.addingGuests.unsure"
    />
  );
}

/** A save whose answer never came, whatever was in it: asked about here until something is known. */
export function UnsureNotice({
  words: { title, lines, action, said: name },
  stands,
  asked,
  isNew,
  lands,
  onLanded,
  reveals,
  takesFocus,
  onPress,
  onAnswer,
  testID,
}: {
  words: ReturnType<typeof unsureWords>;
  stands: Unsure['stands'];
  /** Asked about before, and still not known. */
  asked: boolean;
  isNew: boolean;
  reveals: Reveals;
  /** New each time the focus comes to its action, with its words read out: a list drawn again brings it nowhere. */
  takesFocus: object | null;
  onPress: () => void;
  onAnswer: () => void;
  testID: string;
} & Landed) {
  const layout = useShellLayout();
  const { notice, through } = useOpensHere(lands, onLanded);
  const past = stands === 'expired';
  const checking = stands === 'checking';
  const failed = stands === 'notSaved';
  const [opensOn] = useState(checking);
  const [taken] = useState(takesFocus);
  const answer = useRef(onAnswer);
  const status = [title, ...lines].join(' ');
  const now = useRef({ status, reveals });
  useReadOut(checking ? action : status, {
    quietAtMount: !isNew,
    interrupts: failed,
  });
  useEffect(() => {
    answer.current = onAnswer;
    now.current = { status, reveals };
  });
  useEffect(() => {
    if (takesFocus == null || takesFocus === taken) return undefined;
    const still = now.current.reveals({ notice, through });
    const unsaid = moveThenSay(now.current.status, () => moveScreenReaderFocus(through.current));

    return () => {
      still();
      unsaid();
    };
  }, [takesFocus, taken, notice, through]);
  // Every page of the event still open behind this one draws the notice too, and only the first answer is news.
  useFocusEffect(
    useCallback(() => {
      if (!checking) return undefined;
      const back = setTimeout(
        () => answer.current(),
        opensOn && !asked ? CHECKING_SHOWS_MS : ANSWERS_MS,
      );

      return () => clearTimeout(back);
    }, [checking, opensOn, asked]),
  );

  return (
    <FilledNotice
      kind={failed ? 'fail' : 'heed'}
      title={title}
      lines={lines.map((words) => ({ words }))}
      action={{
        label: action,
        said: name,
        busy: checking,
        onPress,
        onFocus: () => {
          reveals({ notice, through });
        },
        testID: `${testID}.action`,
      }}
      actionRef={through}
      place={layout === 'phone' || (past && layout === 'portrait') ? 'ends' : 'beside'}
      ref={notice}
      testID={testID}
    />
  );
}

const styles = StyleSheet.create({
  notices: { gap: 12 },
  phone: { marginTop: 8, marginBottom: 8 },
  phoneAlone: { marginTop: 12, marginBottom: 12 },
  pad: { marginTop: 16, marginBottom: -4 },
  padAlone: { marginTop: 10, marginBottom: 16 },
});
