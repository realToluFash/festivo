import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import type { HoursRow } from '@soirely/api-client';
import { useEffect, useRef, useState } from 'react';
import {
  Platform,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { putKeysAway } from '../../components/keyboardWatch.ts';
import { SETTLED_MS } from '../../components/intoView.ts';
import { type Picking, PickerLayer, pick, rememberOpener } from '../../components/MomentPick.tsx';
import { readOut, sayThenMove } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { tokens } from '../../theme/tokens.ts';
import { ReplyByQuestion } from '../replyBy/ReplyByQuestion.tsx';
import type { Speech } from '../replyBy/replyByWords.ts';
import { Wording } from '../WholeLine.tsx';
import type { BodyHandle } from '../writeToGuests/WriteLayer.tsx';
import { type Hold, TimeGroup } from './CorrectFields.tsx';
import { CorrectFrame, SHEET } from './CorrectFrame.tsx';
import { HoursNotice } from './HoursNotice.tsx';
import { type Sheet, outWaits, problemOf, saveIsOn } from './hoursFlow.ts';
import { type Side, dateAt, shiftLine, timeAt, wordsIn } from './hoursWords.ts';
import type { Hours } from './useHours.ts';

const SHOWN_MS = 80;

export function CorrectTimes({
  state,
  sheet,
  row,
  speech,
}: {
  state: Hours;
  sheet: Sheet;
  row: HoursRow;
  speech: Speech;
}) {
  const { t, language, locale } = speech;
  const { question, failures } = state;
  const { draft, save } = sheet;
  const words = wordsIn(language);
  const [picking, setPicking] = useState<Picking | null>(null);
  const body = useRef<BodyHandle>(null);
  const notice = useRef<ViewInstance>(null);
  const title = useRef<TextHandle>(null);
  const outHeading = useRef<TextHandle>(null);
  const inDate = useRef<ViewInstance>(null);
  const outDate = useRef<ViewInstance>(null);
  const inTime = useRef<TextInputInstance>(null);
  const outTime = useRef<TextInputInstance>(null);
  const hush = useRef(() => {});
  const waits = save === 'onItsWay';
  const found = sheet.tried ? problemOf(sheet, row) : null;
  const refusalAt = (side: Side) => (found?.field === side ? found.problem : null);
  const busy: Hold = waits ? 'held' : 'none';
  const { loadFailed } = words;
  const asks = question != null;
  const [landings, setLandings] = useState(0);
  const landed = useRef(false);

  useSystemBack(true, state.leave);
  useEffect(() => () => hush.current(), []);
  useEffect(() => {
    if (save === 'none' || save === 'onItsWay') return undefined;
    const shown = setTimeout(() => body.current?.show(notice.current), SHOWN_MS);

    return () => clearTimeout(shown);
  }, [save]);
  useEffect(
    () => (failures === 0 ? undefined : readOut(loadFailed, { interrupts: true })),
    [failures, loadFailed],
  );
  useEffect(() => {
    if (asks) return undefined;
    const move = setTimeout(() => {
      if (landed.current) body.current?.show(outHeading.current as unknown as ViewInstance | null);
      moveScreenReaderFocus((landed.current ? outHeading : title).current);
      landed.current = false;
    }, SETTLED_MS);

    return () => clearTimeout(move);
  }, [asks, landings]);

  /** Nothing is left open over the clock-out just read, and a picker's button does not take the screen reader back from it. */
  const landing = () => {
    putKeysAway();
    rememberOpener({ current: null });
    setPicking(null);
    if (Platform.OS === 'android') void DateTimePickerAndroid.dismiss('date');
    landed.current = true;
    setLandings((count) => count + 1);
  };

  const press = () => {
    const refusal = saveIsOn(sheet, row) ? problemOf(sheet, row) : null;
    state.save();
    if (refusal == null) return;
    const { field, problem } = refusal;
    const line = t(`staffHours.${problem}`);
    hush.current();
    if (problem === 'long') {
      const box = field === 'in' ? inDate : outDate;
      body.current?.show(box.current);
      hush.current = sayThenMove(line, () => moveScreenReaderFocus(box.current));
      return;
    }
    (field === 'in' ? inTime : outTime).current?.focus();
    hush.current = readOut(line, { interrupts: true });
  };
  const choose = (side: Side) => {
    rememberOpener(side === 'in' ? inDate : outDate);
    pick(
      {
        title: t('staffHours.dateLabel', {
          field: t(side === 'in' ? 'staffHours.clockIn' : 'staffHours.clockOut'),
        }),
        mode: 'date',
        field: { date: dateAt(draft, side), time: timeAt(draft, side) },
        take: ({ date }) => state.type(side === 'in' ? { inDate: date } : { outDate: date }),
      },
      setPicking,
    );
  };
  const asked =
    question === 'leave'
      ? {
          title: words.leaveTitle,
          line: words.leaveLine,
          keep: words.stay,
          confirm: words.leave,
        }
      : {
          title: t('eventEdit.discardTitle'),
          line: t('eventEdit.discardLine'),
          keep: t('eventEdit.keepEditing'),
          confirm: t('eventEdit.discard'),
        };

  return (
    <>
      <CorrectFrame
        title={t('staffHours.correct')}
        cancel={t('eventEdit.cancel')}
        verb={{
          label: t('eventEdit.savePart'),
          busyLabel: waits ? t('eventEdit.saving') : undefined,
          saving: t('eventEdit.saving'),
          off: !saveIsOn(sheet, row),
          onPress: press,
        }}
        onClose={state.leave}
        over={asks ? 'question' : picking != null ? 'picker' : null}
        heading={title}
        body={body}
      >
        {save !== 'none' && save !== 'onItsWay' && (
          <View ref={notice} collapsable={false}>
            <SaveNotice state={state} sheet={sheet} speech={speech} onLanding={landing} />
          </View>
        )}
        <View style={styles.who}>
          <Wording size={17} weight="semibold" accessible heading>
            {row.name}
          </Wording>
          <Wording size={15} line={1.35} ink={tokens.colorInkSecondary} accessible>
            {shiftLine(speech, row)}
          </Wording>
        </View>
        <TimeGroup
          side="in"
          row={row}
          draft={draft}
          problem={refusalAt('in')}
          hold={busy}
          speech={speech}
          dateBox={inDate}
          timeBox={inTime}
          onDate={() => choose('in')}
          onTime={(time) => state.type({ inTime: time })}
          onReturn={() => outTime.current?.focus()}
          testID={`${SHEET}.in`}
        />
        <TimeGroup
          side="out"
          row={row}
          draft={draft}
          problem={refusalAt('out')}
          hold={outWaits(sheet) ? 'waits' : busy}
          unavailable={outWaits(sheet)}
          speech={speech}
          heading={outHeading}
          dateBox={outDate}
          timeBox={outTime}
          onDate={() => choose('out')}
          onTime={(time) => state.type({ outTime: time })}
          onReturn={press}
          testID={`${SHEET}.out`}
        />
      </CorrectFrame>
      {picking != null && (
        <PickerLayer picking={picking} locale={locale} onClose={() => setPicking(null)} />
      )}
      {question != null && (
        <ReplyByQuestion
          key={question}
          {...asked}
          onKeep={state.leave}
          onConfirm={state.close}
          testID={`${SHEET}.${question}`}
        />
      )}
    </>
  );
}

function SaveNotice({
  state,
  sheet,
  speech,
  onLanding,
}: {
  state: Hours;
  sheet: Sheet;
  speech: Speech;
  onLanding: () => void;
}) {
  const { t, language } = speech;
  const words = wordsIn(language);
  const testID = `${SHEET}.notice`;

  if (sheet.save === 'unconfirmed')
    return <HoursNotice look="topaz" title={words.unconfirmed} testID={testID} />;
  if (sheet.save === 'ownShift')
    return <HoursNotice look="slate" title={words.ownShift} testID={testID} />;
  if (sheet.save === 'notSaved')
    return <HoursNotice look="ruby" urgent title={t('eventEdit.notSaved')} testID={testID} />;

  return (
    <HoursNotice
      look="ruby"
      urgent
      title={words.clockedOut}
      line={sheet.latest === 'notRead' ? words.loadFailed : undefined}
      alike
      fix={{
        label: t('eventEdit.showLatest'),
        onPress: () => {
          putKeysAway();
          state.showLatest(onLanding);
        },
        off: sheet.reading,
        testID: `${testID}.latest`,
      }}
      testID={testID}
    />
  );
}

const styles = StyleSheet.create({ who: { gap: 2, paddingHorizontal: 4 } });
