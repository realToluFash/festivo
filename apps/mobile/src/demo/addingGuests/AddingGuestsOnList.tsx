import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { addedLine, formSays } from '../addGuest/guestFormWords.ts';
import type { Lands } from '../guestList/useLanding.ts';
import { useStacked } from '../overviewStages/StageMarks.tsx';
import { FilledNotice } from './AddingGuestsFilled.tsx';
import type { Rest } from './addingGuestsRest.ts';
import { useSpeech } from './AddingGuestsSpeech.tsx';
import { type Unsure, type UnsureBatch, keyOf } from './addingGuestsUnsure.ts';
import { restWords, unsureWords } from './addingGuestsWords.ts';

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
  onLanded: () => void;
  onShow: (added: Added) => void;
  onNext: () => void;
} & UnsureWays) {
  const phone = useShellLayout() === 'phone';
  const landsOn = (one: OpensOn) => ({ lands: opensOn === one ? lands : null, onLanded });

  return (
    <View style={[styles.notices, phone ? styles.phone : styles.pad]}>
      {added != null && (
        <JustAdded
          key={added.guest}
          added={added}
          {...landsOn('added')}
          onShow={() => onShow(added)}
        />
      )}
      {rest != null && <StillToReview rest={rest} {...landsOn('rest')} onNext={onNext} />}
      {unsure.map((one) => (
        <NotConfirmed key={keyOf(one)} one={one} {...landsOn('left')} {...ways} />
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
  onCheck: (one: Unsure) => void;
  onAnswer: (one: Unsure) => void;
  onAgain: (one: UnsureBatch) => void;
  onAdd: (one: Unsure) => void;
}

/** The dot and the time go to the next line as one. */
function timeWhole(line: string): string {
  const at = line.lastIndexOf(' · ');

  return at < 0 ? line : `${line.slice(0, at)} ${line.slice(at + 1).replaceAll(' ', '\u00a0')}`;
}

function NotConfirmed({
  one,
  left,
  lands,
  onLanded,
  onLeftRead,
  onCheck,
  onAnswer,
  onAgain,
  onAdd,
}: { one: Unsure } & Landed & UnsureWays) {
  const { t, language } = useSpeech();
  const stacked = useStacked();
  const words = unsureWords(t, language, one);
  const [isNew] = useState(left === keyOf(one));
  useEffect(() => {
    if (isNew) onLeftRead();
  }, [isNew, onLeftRead]);

  return (
    <UnsureNotice
      words={'sent' in one && !stacked ? { ...words, lines: words.lines.map(timeWhole) } : words}
      stands={one.stands}
      asked={one.checkedAt != null}
      isNew={isNew}
      lands={isNew ? lands : null}
      onLanded={onLanded}
      onPress={() => {
        if (one.stands !== 'notSaved') onCheck(one);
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
  words: { title, lines, action, said },
  stands,
  asked,
  isNew,
  lands,
  onLanded,
  onPress,
  onAnswer,
  testID,
}: {
  words: ReturnType<typeof unsureWords>;
  stands: Unsure['stands'];
  /** Asked about before, and still not known. */
  asked: boolean;
  isNew: boolean;
  onPress: () => void;
  onAnswer: () => void;
  testID: string;
} & Landed) {
  const phone = useShellLayout() === 'phone';
  const { notice, through } = useOpensHere(lands, onLanded);
  const checking = stands === 'checking';
  const failed = stands === 'notSaved';
  const [opensOn] = useState(checking);
  const answer = useRef(onAnswer);
  useReadOut(checking ? action : [title, ...lines].join(' '), {
    quietAtMount: !isNew,
    interrupts: failed,
  });
  useEffect(() => {
    answer.current = onAnswer;
  });
  useEffect(() => {
    if (!checking) return undefined;
    const back = setTimeout(
      () => answer.current(),
      opensOn && !asked ? CHECKING_SHOWS_MS : ANSWERS_MS,
    );

    return () => clearTimeout(back);
  }, [checking, opensOn, asked]);

  return (
    <FilledNotice
      kind={failed ? 'fail' : 'heed'}
      title={title}
      lines={lines.map((words) => ({ words }))}
      action={{ label: action, said, busy: checking, onPress, testID: `${testID}.action` }}
      actionRef={through}
      place={phone ? 'ends' : 'beside'}
      ref={notice}
      testID={testID}
    />
  );
}

const styles = StyleSheet.create({
  notices: { gap: 12 },
  phone: { marginTop: 8, marginBottom: 8 },
  pad: { marginTop: 16, marginBottom: -4 },
});
