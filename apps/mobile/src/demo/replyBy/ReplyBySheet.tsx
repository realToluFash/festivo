import { replyByCheck } from '@soirely/domain';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { sayThenMove } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { CLOSES_AT } from '../../kit/replyBy.ts';
import { tokens } from '../../theme/tokens.ts';
import { LOOK, Notice } from '../coverEditor/CoverEditorKit.tsx';
import { useLinkedPress } from '../datePicker/linkOpens.ts';
import { type Picking, PickerLayer, pick, rememberOpener } from '../datePicker/MomentPick.tsx';
import { Words } from '../overviewStages/StageMarks.tsx';
import type { BodyHandle } from '../writeToGuests/WriteLayer.tsx';
import { Card, ErrorLine, HelpLine, LinkButton } from '../writeToGuests/WriteParts.tsx';
import { PickBox } from './PickBox.tsx';
import { ReplyByFrame } from './ReplyByFrame.tsx';
import {
  type ReplyByEvent,
  closeQuestion,
  fieldDay,
  haventOf,
  hintLine,
  quoteLine,
  startDayOf,
  todayOf,
} from './replyByLines.ts';
import { ReplyByQuestion } from './ReplyByQuestion.tsx';
import { type Language, speechIn, story } from './replyByWords.ts';

const ID = 'demo.replyBy';

/** Where the sheet's owner has its save: the sheet stays open until it closes it. */
export type Saving = 'none' | 'onItsWay' | 'failed';

/** Part-way through already, for a state that opens there. */
export interface Opens {
  day: string;
  shows?: 'refused' | 'close' | 'discard';
}

/** A save the event itself refused. Its owner says why over the card, and answers what that offers. */
export interface Refused {
  notice: ReactNode;
  /** The card reads as it stands, and opens nothing. */
  locks: boolean;
  /** The latest version is being read. */
  waits: boolean;
  /** The sheet is asked to leave while the latest version is being read. */
  onLeave: () => void;
  question: {
    title: string;
    line: string;
    keep: string;
    confirm: string;
    onKeep: () => void;
    onConfirm: () => void;
  } | null;
}

/** An event's Reply by: the last day a guest can answer, in the event's own zone. */
export function ReplyBySheet({
  event,
  language,
  saving,
  opens,
  refused = null,
  inMenu,
  onSave,
  onClose,
}: {
  event: ReplyByEvent;
  language: Language;
  saving: Saving;
  opens?: Opens | undefined;
  refused?: Refused | null;
  /** As ReplyByFrame has it. */
  inMenu?: boolean;
  /** The day that is saved, or null where replies stay open until the event starts. */
  onSave: (day: string | null) => void;
  onClose: () => void;
}) {
  const speech = speechIn(language);
  const { t, locale, i18n } = speech;
  const { saved, zone, noReply } = event;
  const [day, setDay] = useState(opens?.day ?? saved);
  const [tried, setTried] = useState(opens?.shows === 'refused');
  const [question, setQuestion] = useState(() =>
    opens?.shows === 'refused' ? null : (opens?.shows ?? null),
  );
  const [picking, setPicking] = useState<Picking | null>(null);
  const body = useRef<BodyHandle>(null);
  const box = useRef<ViewInstance>(null);
  const notice = useRef<ViewInstance>(null);
  const hush = useRef(() => {});
  const sent = useRef(false);
  const [removed, setRemoved] = useState(0);
  const waits = saving === 'onItsWay' || refused?.waits === true;
  const locked = refused?.locks === true;
  const told = saving === 'failed' || refused != null;
  const today = todayOf(event);
  const check = replyByCheck({
    next: day,
    saved,
    startDay: startDayOf(event),
    today,
    havent: haventOf(noReply),
  });
  const changed = day !== saved;
  const chosen = day == null ? null : fieldDay(speech, day);
  const error = tried && check === 'tooLate' ? t('replyBy.notBefore') : null;
  const previews = day != null && day >= today && check !== 'tooLate';
  const closes =
    question === 'close' && day != null && (check === 'now' || check === 'sooner')
      ? closeQuestion(speech, check, day, event)
      : null;
  const asked =
    question === 'discard'
      ? {
          title: t('eventEdit.discardTitle'),
          line: t('eventEdit.discardLine'),
          keep: t('eventEdit.keepEditing'),
          confirm: t('eventEdit.discard'),
        }
      : closes;

  useEffect(() => () => hush.current(), []);
  useEffect(() => {
    if (removed > 0) moveScreenReaderFocus(box.current);
  }, [removed]);
  useEffect(() => {
    sent.current = saving === 'onItsWay';
    if (!told) return undefined;
    const shown = setTimeout(() => body.current?.show(notice.current), 80);

    return () => clearTimeout(shown);
  }, [saving, told]);

  const take = (next: string | null) => {
    hush.current();
    setDay(next);
    setTried(false);
  };
  const send = () => {
    setQuestion(null);
    if (sent.current) return;
    sent.current = true;
    onSave(day);
  };
  const save = () => {
    if (check === 'save') send();
    else if (check !== 'tooLate') setQuestion('close');
    else {
      setTried(true);
      body.current?.show(box.current);
      hush.current();
      hush.current = sayThenMove(t('replyBy.notBefore'), () => moveScreenReaderFocus(box.current));
    }
  };
  const back = () => {
    if (refused?.question != null) refused.question.onKeep();
    else if (question != null) setQuestion(null);
    else if (saving !== 'onItsWay') {
      if (refused?.waits === true) refused.onLeave();
      if (changed) setQuestion('discard');
      else onClose();
    }
  };
  const choose = () => {
    rememberOpener(box);
    pick(
      {
        title: t('replyBy.label'),
        mode: 'date',
        field: { date: day ?? '', time: CLOSES_AT },
        opensOn: { date: today, time: CLOSES_AT },
        take: ({ date }) => take(date),
      },
      setPicking,
    );
  };
  useLinkedPress(choose);
  useSystemBack(true, back);

  return (
    <I18nextProvider i18n={i18n}>
      <ReplyByFrame
        title={t('replyBy.label')}
        event={event.named}
        {...(inMenu != null && { inMenu })}
        cancel={t('eventEdit.cancel')}
        verb={{
          label: t('eventEdit.savePart'),
          busyLabel: saving === 'onItsWay' ? t('eventEdit.saving') : undefined,
          saving: t('eventEdit.saving'),
          off: !changed || refused != null,
          onPress: save,
        }}
        onCancel={back}
        over={
          asked != null || refused?.question != null
            ? 'question'
            : picking != null
              ? 'picker'
              : null
        }
        body={body}
        testID={ID}
      >
        {saving === 'failed' && (
          <View ref={notice} collapsable={false}>
            <Notice kind="fail" whole words={t('eventEdit.notSaved')} testID={`${ID}.failed`} />
          </View>
        )}
        {refused != null && (
          <View ref={notice} collapsable={false}>
            {refused.notice}
          </View>
        )}
        <Card style={styles.card}>
          <Words size={15} line={1.3} weight="semibold" accessible>
            {t('replyBy.label')}
          </Words>
          <PickBox
            ref={box}
            says={`${t('replyBy.label')}, ${chosen ?? t('eventForm.notChosen')}`}
            shown={chosen}
            hint={t('eventForm.date')}
            glyph="calendar"
            error={error}
            off={waits || locked}
            greys={waits}
            onPress={choose}
            testID={`${ID}.date`}
          />
          {error == null ? (
            <HelpLine words={hintLine(speech, zone)} testID={`${ID}.hint`} />
          ) : (
            <ErrorLine words={error} testID={`${ID}.error`} />
          )}
          {day != null && (
            <LinkButton
              label={t('replyBy.remove')}
              off={waits || locked}
              onPress={() => {
                take(null);
                setRemoved((count) => count + 1);
              }}
              style={styles.remove}
              testID={`${ID}.remove`}
            />
          )}
          {previews && (
            <View style={styles.preview} testID={`${ID}.preview`}>
              <Words
                size={13}
                line={1.3}
                weight="semibold"
                ink={tokens.colorInkSecondary}
                accessible
              >
                {story(speech, 'onGuestsPage')}
              </Words>
              <View style={styles.quote}>
                <Words size={15} line={1.4} figures accessible>
                  {quoteLine(speech, day)}
                </Words>
              </View>
            </View>
          )}
        </Card>
      </ReplyByFrame>
      {picking != null && (
        <PickerLayer picking={picking} locale={locale} onClose={() => setPicking(null)} />
      )}
      {refused?.question != null && (
        <ReplyByQuestion {...refused.question} testID={`${ID}.latest`} />
      )}
      {asked != null && (
        <ReplyByQuestion
          key={question}
          {...asked}
          onKeep={back}
          onConfirm={question === 'discard' ? onClose : send}
          testID={`${ID}.${question}`}
        />
      )}
    </I18nextProvider>
  );
}

const styles = StyleSheet.create({
  card: { gap: 6, paddingTop: 15, paddingHorizontal: 15, paddingBottom: 17 },
  remove: { marginTop: 6 },
  preview: { gap: 7, marginTop: 1 },
  quote: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: LOOK.soft,
  },
});
