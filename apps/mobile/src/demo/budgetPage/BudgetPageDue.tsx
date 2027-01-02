import { useEffect, useRef } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { JewelDisc, Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { LinkButton } from '../writeToGuests/WriteParts.tsx';
import { eventsOf } from '../budget/BudgetModel.ts';
import { EVENT_NAME } from '../budget/BudgetSample.ts';
import { BudgetPagePanel } from './BudgetPagePanel.tsx';
import {
  Blocks,
  Card,
  LateTag,
  MarkedRow,
  MoneyRow,
  Note,
  SavedBand,
  SmallPill,
  Standing,
} from './BudgetPageParts.tsx';
import { bandWords, dueLine, dueNowLine, exact, sublineOf, waitWords } from './budgetPageLines.ts';
import { type Book, type Due, isOwedNow, isSettled, mayMark } from './budgetPageRules.ts';
import { dueItemOf, isLate } from './budgetPageSums.ts';
import { useSpeech } from './BudgetPageSpeech.tsx';
import { story } from './budgetPageWords.ts';
import { focusOn } from './focusOn.ts';

export interface DueActs {
  onPaid: (id: string) => void;
  onUndo: (id: string) => void;
  onDifferent: (id: string) => void;
  onRetryDue: () => void;
  onRetry: () => void;
  onClose: () => void;
  onEvents: () => void;
  /** Everything due on an event the reminder named, once nothing of it is left. */
  onEverythingOn: (event: string) => void;
}

export function BudgetPageDue({ book, due, acts }: { book: Book; due: Due; acts: DueActs }) {
  const speech = useSpeech();
  const { t } = speech;
  const listed = due.load === 'shown';

  return (
    <BudgetPagePanel
      title={t('eventBudget.dueNow.title')}
      about={
        due.load === 'loading'
          ? t('eventBudget.reminder.loading')
          : listed && due.reminder != null
            ? sublineOf(speech, due.reminder)
            : undefined
      }
      back={t('eventBudget.mark.close')}
      onClose={acts.onClose}
      testID="demo.budget.dueNow"
    >
      {due.load === 'loading' && <Blocks rows={4} />}
      {due.load === 'failed' && (
        <Standing
          glyph="warn"
          wrong
          line={t('eventBudget.reminder.notLoaded')}
          action={{ label: t('frame.tryAgain'), onPress: acts.onRetryDue }}
          spoken
          testID="demo.budget.dueNow.failed"
        />
      )}
      {due.load === 'notFound' && (
        <Standing
          glyph="wallet"
          title={t('eventBudget.reminder.notFound')}
          action={{ label: t('eventBudget.reminder.goToEvents'), onPress: acts.onEvents }}
          spoken
          testID="demo.budget.dueNow.notFound"
        />
      )}
      {listed && <DueList book={book} due={due} acts={acts} />}
    </BudgetPagePanel>
  );
}

function DueList({ book, due, acts }: { book: Book; due: Due; acts: DueActs }) {
  const speech = useSpeech();
  const { t } = speech;
  const settled = isSettled(book, due);
  const band = bandWords(speech, book.link, 'payments');
  const wait = waitWords(speech, book.link, 'payments');
  const failed = book.link === 'notUpdated' || book.link === 'retrying';
  const refreshes = book.link === 'reconnecting' || book.link === 'retrying';
  const marks = mayMark(book);
  const { hold, went } = useFocusAfter();
  const marked = (id: string) => due.marked.includes(id) && !isOwedNow(book, id);

  return (
    <>
      {settled && (
        <Settled
          words={t(
            due.reminder == null
              ? 'eventBudget.dueNow.nothingLeft'
              : 'eventBudget.reminder.settled',
          )}
        />
      )}
      {band != null && (
        <SavedBand
          words={band}
          failed={failed}
          retry={t('frame.tryAgain')}
          onRetry={book.link === 'notUpdated' ? acts.onRetry : null}
          testID="demo.budget.dueNow.band"
        />
      )}
      {refreshes && <Note words={t('eventBudget.dueNow.reconnecting')} glyph="refresh" spoken />}
      {wait != null && <Note words={wait} testID="demo.budget.dueNow.wait" />}
      <Card flush foot={0} testID="demo.budget.dueNow.list">
        {due.ids.map((id, at) => {
          const item = dueItemOf(id);
          const amount = exact(speech, item.amount, item.currency);
          const before = due.ids[at - 1];
          if (marked(id))
            return (
              <MarkedRow
                key={id}
                vendor={item.vendor}
                lines={[
                  dueLine(speech, id),
                  t('eventBudget.dueNow.marked', {
                    amount: exact(speech, book.ledger.paid[id]?.amount ?? 0, item.currency),
                  }),
                ]}
                undo={t('eventBudget.mark.undo')}
                undoSaid={story(speech, 'undoSaid', { vendor: item.vendor, what: item.what })}
                onUndo={
                  marks
                    ? () => {
                        went(`paid.${id}`);
                        acts.onUndo(id);
                      }
                    : null
                }
                undoRef={hold(`undo.${id}`)}
                parted={before != null && marked(before)}
                ends={{ top: at === 0, bottom: at === due.ids.length - 1 }}
                testID={`demo.budget.dueNow.marked.${id}`}
              />
            );
          const owes = isOwedNow(book, id);
          const line = dueNowLine(speech, book, id);
          const last = due.reminder != null;
          const late =
            owes && isLate(item)
              ? t(last ? 'eventBudget.reminder.overdueLast' : 'eventBudget.overdue')
              : null;

          return (
            <MoneyRow
              key={id}
              row={{ key: id, title: item.vendor, value: amount, line }}
              strong
              first={before == null || marked(before)}
              said={[item.vendor, amount, line, late].filter((part) => part != null).join(', ')}
              tag={late == null ? undefined : <LateTag word={late} />}
              testID={`demo.budget.dueNow.row.${id}`}
            >
              {owes && marks && (
                <RowButtons
                  paid={t('eventBudget.dueNow.paid')}
                  paidSaid={t('eventBudget.dueNow.paidFor', { vendor: item.vendor, amount })}
                  different={t('eventBudget.dueNow.different')}
                  differentSaid={t('eventBudget.dueNow.differentFor', { vendor: item.vendor })}
                  paidRef={hold(`paid.${id}`)}
                  onPaid={() => {
                    went(`undo.${id}`);
                    acts.onPaid(id);
                  }}
                  onDifferent={() => acts.onDifferent(id)}
                  testID={`demo.budget.dueNow.${id}`}
                />
              )}
            </MoneyRow>
          );
        })}
      </Card>
      {settled && due.reminder != null && (
        <View>
          {eventsOf(due.ids).map((event) => (
            <LinkButton
              key={event}
              label={t('eventBudget.reminder.everythingDue', { event })}
              chevron
              onPress={() => acts.onEverythingOn(event)}
              style={styles.link}
              testID={`demo.budget.dueNow.everything.${event === EVENT_NAME ? 'wedding' : 'gala'}`}
            />
          ))}
        </View>
      )}
    </>
  );
}

/** Paid, its Undo and the row's buttons take each other's place, and the focus goes with them. */
function useFocusAfter() {
  const views = useRef(new Map<string, ViewInstance>());
  const to = useRef<string | null>(null);
  useEffect(() => {
    if (to.current == null) return;
    const view = views.current.get(to.current);
    if (view == null) return;
    to.current = null;
    focusOn(view);
  });

  return {
    hold: (key: string) => (view: ViewInstance | null) => {
      if (view == null) views.current.delete(key);
      else views.current.set(key, view);
    },
    went: (key: string) => {
      to.current = key;
    },
  };
}

function Settled({ words }: { words: string }) {
  useReadOut(words);

  return (
    <View style={styles.settled}>
      <JewelDisc jewel="violet" glyph="tick" />
      <Words
        size={17}
        line={1.3}
        weight="semibold"
        accessible
        accessibilityRole="header"
        style={styles.grow}
        testID="demo.budget.dueNow.settled"
      >
        {words}
      </Words>
    </View>
  );
}

function RowButtons({
  paid,
  paidSaid,
  different,
  differentSaid,
  paidRef,
  onPaid,
  onDifferent,
  testID,
}: {
  paid: string;
  paidSaid: string;
  different: string;
  differentSaid: string;
  paidRef: (view: ViewInstance | null) => void;
  onPaid: () => void;
  onDifferent: () => void;
  testID: string;
}) {
  const stacked = useStacked();

  return (
    <View style={[styles.buttons, stacked && styles.buttonsStacked]}>
      <SmallPill
        ref={paidRef}
        label={paid}
        spoken={paidSaid}
        kind="tint"
        onPress={onPaid}
        testID={`${testID}.paid`}
      />
      <SmallPill
        label={different}
        spoken={differentSaid}
        kind="plain"
        onPress={onDifferent}
        testID={`${testID}.different`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  settled: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 },
  link: { paddingHorizontal: 4 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 12 },
  buttonsStacked: { flexDirection: 'column', alignItems: 'flex-start' },
});
