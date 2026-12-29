import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import type { Lands } from '../guestList/useLanding.ts';
import { FilledNotice } from './AddingGuestsFilled.tsx';
import type { Rest } from './addingGuestsRest.ts';
import { useSpeech } from './AddingGuestsSpeech.tsx';
import type { Unsure } from './addingGuestsUnsure.ts';
import { restWords, unsureWords } from './addingGuestsWords.ts';

/** Long enough for Checking to be seen, and longer where the link opens on it. */
const ANSWERS_MS = 1600;
const CHECKING_SHOWS_MS = 12000;

/** What a save left on Guests: who is still to review, and every save nobody could confirm. */
export function OnList({
  rest,
  lands,
  unsure,
  onLanded,
  onNext,
  ...ways
}: {
  rest: Rest | null;
  /** Null once the list has opened on it: an ordinary visit stays where it is. */
  lands: Lands | null;
  unsure: readonly Unsure[];
  onLanded: () => void;
  onNext: () => void;
} & UnsureWays) {
  const phone = useShellLayout() === 'phone';

  return (
    <View style={[styles.notices, phone ? styles.phone : styles.pad]}>
      {rest != null && (
        <StillToReview rest={rest} lands={lands} onLanded={onLanded} onNext={onNext} />
      )}
      {unsure.map((one) => (
        <NotConfirmed key={one.batch.key} one={one} {...ways} />
      ))}
    </View>
  );
}

function StillToReview({
  rest,
  lands,
  onLanded,
  onNext,
}: {
  rest: Rest;
  lands: Lands | null;
  onLanded: () => void;
  onNext: () => void;
}) {
  const { t } = useSpeech();
  const notice = useRef<ViewInstance>(null);
  const count = useRef<TextHandle>(null);
  const next = useRef<ViewInstance>(null);
  const landed = useRef(onLanded);
  const { title, line, action } = restWords(t, rest);
  useEffect(() => {
    landed.current = onLanded;
  });
  useEffect(
    () =>
      lands?.({ notice, through: next }, () => {
        landed.current();
        moveScreenReaderFocus(count.current);
      }),
    [lands],
  );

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
      actionRef={next}
      place="leads"
      ref={notice}
      testID="demo.addingGuests.rest"
    />
  );
}

interface UnsureWays {
  /** The save the review was just left on, which is read out as it comes. */
  left: string | null;
  /** It has come, and is not new when the list draws it again. */
  onLeftRead: () => void;
  onCheck: (one: Unsure) => void;
  onAnswer: (one: Unsure) => void;
  onAgain: (one: Unsure) => void;
  onAdd: (one: Unsure) => void;
}

function NotConfirmed({
  one,
  left,
  onLeftRead,
  onCheck,
  onAnswer,
  onAgain,
  onAdd,
}: { one: Unsure } & UnsureWays) {
  const { t, language } = useSpeech();
  const gone = one.draft == null ? onAdd : onAgain;
  const isNew = left === one.batch.key;
  useEffect(() => {
    if (isNew) onLeftRead();
  }, [isNew, onLeftRead]);

  return (
    <UnsureNotice
      words={unsureWords(t, language, one)}
      stands={one.stands}
      asked={one.checkedAt != null}
      isNew={isNew}
      onPress={() => (one.stands === 'notSaved' ? gone : onCheck)(one)}
      onAnswer={() => onAnswer(one)}
      testID="demo.addingGuests.unsure"
    />
  );
}

/** A save whose answer never came, whatever was in it: asked about here until something is known. */
export function UnsureNotice({
  words: { title, lines, action },
  stands,
  asked,
  isNew,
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
}) {
  const phone = useShellLayout() === 'phone';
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
      action={{ label: action, busy: checking, onPress, testID: `${testID}.action` }}
      place={phone ? 'ends' : 'beside'}
      testID={testID}
    />
  );
}

const styles = StyleSheet.create({
  notices: { gap: 12 },
  phone: { marginTop: 8, marginBottom: 8 },
  pad: { marginTop: 16, marginBottom: -4 },
});
