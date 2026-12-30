import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { moveThenSay, readOut, useReadOut } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus, screenReaderHolds } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { addedLine, formSays } from '../addGuest/guestFormWords.ts';
import type { Dismissing } from '../guestList/GuestListScreen.tsx';
import type { Lands } from '../guestList/useLanding.ts';
import { useStacked } from '../overviewStages/StageMarks.tsx';
import { FilledNotice } from './AddingGuestsFilled.tsx';
import type { Rest } from './addingGuestsRest.ts';
import { useSpeech } from './AddingGuestsSpeech.tsx';
import { type ReadAt, type Unsure, type UnsureBatch, keyOf, sentOn } from './addingGuestsUnsure.ts';
import { type ToldAs, restWords, toldAs } from './addingGuestsWords.ts';
import { syllabled } from './syllables.ts';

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
  readAt,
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
  readAt: ReadAt;
  /** Nobody is on the list yet: its title is over the notices, and its card under them. */
  empty: boolean;
  onLanded: () => void;
  onShow: (added: Added) => void;
  onNext: () => void;
} & UnsureWays) {
  const phone = useShellLayout() === 'phone';
  const { t, language } = useSpeech();
  const told = toldAs(t, language, unsure, readAt);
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
      {told.map((words, at) => {
        const one = unsure[at];

        return (
          one != null && (
            <NotConfirmed
              key={keyOf(one)}
              one={one}
              words={words}
              sameDay={sentOn(one, readAt) === 'today'}
              {...landsOn('left')}
              {...ways}
            />
          )
        );
      })}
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

const glued = (words: string) => words.replaceAll(' ', '\u00a0');

/** An hour stays with the word that brings it in, and a date is not parted while there is room for all of it. */
function timesKept(line: string, stacked: boolean): string {
  if (stacked) return line.replace(/ (?=\d{1,2}:\d{2})/gu, '\u00a0');

  return line
    .replace(/(?<= )(at|a las|à|às) (?=\d)/gu, glued)
    .replace(/\d{1,2} \p{L}+\.? \d{4}/gu, glued);
}

/** A dot goes to the next line with what it introduces: whole while there is room for that, but for a send that names its day. A name may have a dot in it. */
function dotsKept(
  line: string,
  { named, sameDay, stacked }: Record<'named' | 'sameDay' | 'stacked', boolean>,
): string {
  const parts = line.split(' · ');
  const last = parts.length - 1;
  const from = named ? Math.max(1, last) : 1;

  return parts
    .map((part, at) => {
      if (at < from) return at === 0 ? part : `· ${part}`;

      return `·\u00a0${stacked || (at === last && !sameDay) ? part : glued(part)}`;
    })
    .join(' ');
}

function NotConfirmed({
  one,
  words,
  sameDay,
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
}: { one: Unsure; words: ToldAs; sameDay: boolean } & Landed & UnsureWays) {
  const stacked = useStacked();
  const [isNew] = useState(left === keyOf(one));
  useEffect(() => {
    if (isNew) onLeftRead();
  }, [isNew, onLeftRead]);

  return (
    <UnsureNotice
      words={{
        ...words,
        lines: words.lines.map((line) => {
          const kept = timesKept(line, stacked);

          return 'sent' in one ? dotsKept(kept, { named: one.named, sameDay, stacked }) : kept;
        }),
      }}
      stands={one.stands}
      checkedAt={one.checkedAt}
      isNew={isNew}
      lands={isNew ? lands : null}
      onLanded={onLanded}
      dismissing={dismissing}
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

/** A save whose answer never came, whatever was in it: asked about here until something is known, or its day is up. */
export function UnsureNotice({
  words: { title, lines, action, called, checked, whole },
  stands,
  checkedAt,
  isNew,
  lands,
  onLanded,
  dismissing,
  takesFocus,
  onPress,
  onAnswer,
  testID,
}: {
  words: ToldAs;
  stands: Unsure['stands'];
  checkedAt: string | null;
  isNew: boolean;
  dismissing: Dismissing;
  /** New each time the focus comes to its action, with its words read out: a list drawn again brings it nowhere. */
  takesFocus: object | null;
  onPress: () => void;
  onAnswer: () => void;
  testID: string;
} & Landed) {
  const layout = useShellLayout();
  const { language } = useSpeech();
  const { notice, through } = useOpensHere(lands, onLanded);
  const heard = useRef<ViewInstance>(null);
  const inFront = useRef(true);
  const past = stands === 'expired';
  const checking = stands === 'checking';
  const failed = stands === 'notSaved';
  const [opened] = useState({ checking, checkedAt, past });
  const [taken] = useState(takesFocus);
  const answer = useRef(onAnswer);
  const waits = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pressedPast = useRef<boolean | null>(null);
  const now = useRef({ whole, dismissing });
  // What is said is settled as the save comes to stand otherwise: another day in its words, or another notice gone, is not news.
  const comesTo = `${stands} ${checkedAt}`;
  const news = checking ? action : stands === 'unsure' && checkedAt != null ? checked : whole;
  const [told, setTold] = useState({ comesTo, news });
  if (told.comesTo !== comesTo) setTold({ comesTo, news });
  useReadOut(past ? null : told.news, {
    quietAtMount: !isNew,
    interrupts: failed,
    answer: told,
  });
  useEffect(() => {
    answer.current = onAnswer;
    now.current = { whole, dismissing };
  });
  useEffect(() => {
    if (!past || opened.past || !inFront.current) return undefined;
    now.current.dismissing.onMoved();
    let unsaid: (() => void) | null = () => undefined;
    void screenReaderHolds(through.current).then((held) => {
      if (unsaid == null) return;
      if (held) moveScreenReaderFocus(heard.current);
      else unsaid = readOut(now.current.whole);
    });

    return () => {
      unsaid?.();
      unsaid = null;
    };
  }, [past, opened, through]);
  useEffect(() => {
    if (takesFocus == null || takesFocus === taken) return undefined;
    const still = now.current.dismissing.reveals({ notice, through });
    const unsaid = moveThenSay(now.current.whole, () => moveScreenReaderFocus(through.current));

    return () => {
      still();
      unsaid();
    };
  }, [takesFocus, taken, notice, through]);
  // Every page of the event still open behind this one draws the notice too, and only the first answer is news.
  useFocusEffect(
    useCallback(() => {
      if (!checking) return;
      waits.current = setTimeout(
        () => answer.current(),
        opened.checking && opened.checkedAt === checkedAt ? CHECKING_SHOWS_MS : ANSWERS_MS,
      );
    }, [checking, checkedAt, opened]),
  );
  // An answer still out as the day ends comes all the same, and changes nothing.
  useFocusEffect(
    useCallback(() => {
      inFront.current = true;

      return () => {
        inFront.current = false;
        clearTimeout(waits.current);
      };
    }, []),
  );

  return (
    <FilledNotice
      kind={failed ? 'fail' : 'heed'}
      title={title}
      lines={lines.map((line) => ({ words: line }))}
      action={{
        label: action,
        said: called,
        busy: checking,
        onPressIn: () => {
          pressedPast.current = past;
        },
        // A press held as the day ended was not on Dismiss.
        onPress: () => {
          const began = pressedPast.current ?? past;
          pressedPast.current = null;
          if (began === past) onPress();
        },
        onFocus: () => {
          dismissing.reveals({ notice, through });
        },
        testID: `${testID}.action`,
      }}
      actionRef={through}
      place={layout === 'phone' || (past && layout === 'portrait') ? 'ends' : 'beside'}
      breaks={(word) => syllabled(language, word)}
      whole={whole}
      wholeRef={heard}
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
