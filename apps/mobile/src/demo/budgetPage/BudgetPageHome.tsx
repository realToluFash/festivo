import type { RefObject } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Hairline, Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { LinkButton, WideButton } from '../writeToGuests/WriteParts.tsx';
import type { Layout } from '../guestList/guestListRules.ts';
import {
  Card,
  CeilingTag,
  Heading,
  JewelNote,
  LateTag,
  MarkedRow,
  MoneyRow,
  Note,
  Standing,
} from './BudgetPageParts.tsx';
import {
  categoriesOf,
  dueLine,
  exact,
  headlineOf,
  markedLine,
  payersLine,
  planRowsOf,
  stateWord,
  waitWords,
} from './budgetPageLines.ts';
import {
  type Book,
  dueNext,
  isCurrent,
  isSaving,
  mayMark,
  nextToPay,
  owedIds,
} from './budgetPageRules.ts';
import { dueItemOf, isLate } from './budgetPageSums.ts';
import { useSpeech } from './BudgetPageSpeech.tsx';
import { story } from './budgetPageWords.ts';

const INK2 = tokens.colorInkSecondary;

export interface HomeActs {
  /** From the row, or from Mark paid itself where there is none. */
  onMark: (id: string, from: ViewInstance | null) => void;
  onUndo: (id: string) => void;
  onEverything: () => void;
  onPayers: () => void;
}

export interface HomeRefs {
  dueHeading: RefObject<ViewInstance | null>;
  markPaid: RefObject<ViewInstance | null>;
  undo: RefObject<ViewInstance | null>;
  everything: RefObject<ViewInstance | null>;
  payers: RefObject<ViewInstance | null>;
}

export function BudgetPageHome({
  book,
  layout,
  acts,
  refs,
  over,
}: {
  book: Book;
  layout: Layout;
  acts: HomeActs;
  refs: HomeRefs;
  /** Room over Due next that keeps its button clear of the phone's fade. */
  over: number;
}) {
  const { t } = useSpeech();
  const phone = layout === 'phone';
  const stacked = useStacked();
  const payers = <PayersCard book={book} row={refs.payers} onPress={acts.onPayers} />;
  if (book.lines.length === 0)
    return (
      <>
        <Card>
          <Standing
            glyph="wallet"
            title={t('eventBudget.noCosts')}
            line={t('eventBudget.costsOnComputer')}
            testID="demo.budget.noCosts"
          />
        </Card>
        {payers}
      </>
    );

  const first = (
    <>
      <HeadlineCard book={book} paired={phone && !stacked} />
      {!book.entitled && (
        <JewelNote
          jewel="slate"
          glyph="lock"
          words={t('eventBudget.readOnly')}
          testID="demo.budget.readOnly"
        />
      )}
      <View style={{ marginTop: over }}>
        <DueNextCard book={book} most={phone ? 3 : 2} acts={acts} refs={refs} />
      </View>
      {book.entitled && <PlanCard book={book} />}
    </>
  );
  const second = (
    <>
      {payers}
      <Costs book={book} />
    </>
  );
  if (phone || stacked)
    return (
      <>
        {first}
        {second}
      </>
    );

  return (
    <View style={styles.columns}>
      <View style={styles.column}>{first}</View>
      <View style={styles.column}>{second}</View>
    </View>
  );
}

function HeadlineCard({ book, paired }: { book: Book; paired: boolean }) {
  const speech = useSpeech();
  const { t } = speech;
  const { figure, line, perHead, ceiling } = headlineOf(speech, book);

  return (
    <Card testID="demo.budget.headline">
      <View style={styles.headline} accessible accessibilityLabel={`${figure}. ${line}`}>
        <Words size={28} line={1.2} weight="bold" tracking={-0.02} figures>
          {figure}
        </Words>
        <Words size={15} line={1.4} ink={INK2}>
          {line}
        </Words>
      </View>
      {paired ? (
        <View style={styles.side}>
          <Hairline />
          <View style={styles.perHead}>
            {perHead.map((one, at) => (
              <View
                key={one.key}
                style={[styles.half, at > 0 && styles.halfAfter]}
                accessible
                accessibilityLabel={`${one.title}, ${one.value}, ${one.line}`}
              >
                <Words size={15} line={1.35}>
                  {one.title}
                </Words>
                <Words size={17} line={1.35} weight="medium" figures>
                  {one.value}
                </Words>
                <Words size={13} line={1.4} ink={INK2} figures>
                  {one.line}
                </Words>
              </View>
            ))}
          </View>
        </View>
      ) : (
        perHead.map((one) => <MoneyRow key={one.key} row={one} />)
      )}
      {ceiling != null && (
        <View
          style={styles.side}
          accessible
          accessibilityLabel={[
            t('eventBudget.ceiling.title'),
            stateWord(speech, ceiling.state),
            ceiling.row,
            ceiling.sentence,
          ].join(', ')}
          testID="demo.budget.ceiling"
        >
          <Hairline />
          <View style={styles.ceiling}>
            <View style={styles.tagged}>
              <Words size={17} line={1.3}>
                {t('eventBudget.ceiling.title')}
              </Words>
              <CeilingTag state={ceiling.state} word={stateWord(speech, ceiling.state)} />
            </View>
            {[ceiling.row, ceiling.sentence].map((words) => (
              <Words key={words} size={13} line={1.4} ink={INK2} figures>
                {words}
              </Words>
            ))}
          </View>
        </View>
      )}
    </Card>
  );
}

function DueNextCard({
  book,
  most,
  acts,
  refs: { dueHeading, markPaid, undo, everything },
}: {
  book: Book;
  most: number;
  acts: HomeActs;
  refs: HomeRefs;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const owes = owedIds(book.ledger);
  const ids = dueNext(book, most);
  const next = nextToPay(book);
  const marks = mayMark(book);
  const saving = isSaving(book);
  const wait = book.entitled ? waitWords(speech, book.link, 'figures') : null;

  return (
    <Card testID="demo.budget.dueNext">
      <View style={styles.cardHead}>
        <Heading ref={dueHeading} testID="demo.budget.dueNext.title">
          {t('eventBudget.dueNext')}
        </Heading>
      </View>
      {wait != null && (
        <View style={styles.wait}>
          <Note words={wait} testID="demo.budget.wait" />
        </View>
      )}
      {ids.length === 0 && (
        <View style={styles.nothing}>
          <Words size={17} line={1.3} ink={INK2} accessible testID="demo.budget.nothingDue">
            {t('eventBudget.nothingDue')}
          </Words>
        </View>
      )}
      {ids.map((id, at) => {
        const item = dueItemOf(id);
        if (!owes.includes(id))
          return (
            <MarkedRow
              key={id}
              vendor={item.vendor}
              lines={[dueLine(speech, id), markedLine(speech, book, id)]}
              undo={t('eventBudget.mark.undo')}
              undoSaid={story(speech, 'undoSaid', { vendor: item.vendor, what: item.what })}
              onUndo={marks ? () => acts.onUndo(id) : null}
              undoRef={undo}
              parted={at > 0 && !owes.includes(ids[at - 1] ?? '')}
              ends={{ top: false, bottom: false }}
              testID={`demo.budget.marked.${id}`}
            />
          );
        const late = isLate(item);
        const before = ids[at - 1];
        const chased = !book.entitled && id === next ? t('eventBudget.noLongerChased') : undefined;
        const line = [dueLine(speech, id), chased].filter((part) => part != null).join(' · ');
        const row = {
          key: id,
          title: item.vendor,
          value: exact(speech, item.amount, item.currency),
          line,
        };

        return (
          <MoneyRow
            key={id}
            row={row}
            strong
            first={before == null || !owes.includes(before)}
            said={[row.title, row.value, line, late ? t('eventBudget.overdue') : null]
              .filter((part) => part != null)
              .join(', ')}
            tag={late ? <LateTag word={t('eventBudget.overdue')} /> : undefined}
            onPress={marks ? (from) => acts.onMark(id, from) : undefined}
            testID={`demo.budget.due.${id}`}
          >
            {id === next && book.entitled && isCurrent(book) && (
              <View style={styles.markPaid}>
                <WideButton
                  ref={markPaid}
                  label={t('eventBudget.markPaid')}
                  spoken={`${t('eventBudget.markPaid')}, ${item.vendor}, ${item.what}`}
                  kind={saving ? 'off' : 'main'}
                  onPress={() => acts.onMark(id, null)}
                  testID="demo.budget.markPaid"
                />
              </View>
            )}
          </MoneyRow>
        );
      })}
      {book.entitled && owes.length > 0 && (
        <View style={styles.side}>
          <Hairline />
          <LinkButton
            ref={everything}
            label={t('eventBudget.dueNow.everything', { count: owes.length })}
            chevron
            off={saving}
            onPress={acts.onEverything}
            testID="demo.budget.everything"
          />
        </View>
      )}
    </Card>
  );
}

function PlanCard({ book }: { book: Book }) {
  const speech = useSpeech();

  return (
    <Card testID="demo.budget.plan">
      <View style={styles.cardHead}>
        <Heading>{speech.t('eventBudget.plan.title')}</Heading>
      </View>
      {planRowsOf(speech, book).map((row, at) => (
        <MoneyRow key={row.key} row={row} first={at === 0} testID={`demo.budget.plan.${row.key}`} />
      ))}
    </Card>
  );
}

function PayersCard({
  book,
  row,
  onPress,
}: {
  book: Book;
  row: RefObject<ViewInstance | null>;
  onPress: () => void;
}) {
  const speech = useSpeech();
  const title = speech.t('eventBudget.payers.title');
  const line = payersLine(speech, book);

  return (
    <Card flush foot={0}>
      <MoneyRow
        row={{ key: 'payers', title, value: '', line }}
        strong
        first
        said={`${title}, ${line}`}
        onPress={isSaving(book) ? undefined : onPress}
        ref={row}
        testID="demo.budget.payers"
      />
    </Card>
  );
}

function Costs({ book }: { book: Book }) {
  const speech = useSpeech();

  return (
    <View style={styles.costs}>
      <View style={styles.costsHead}>
        <Heading size={20}>{speech.t('eventBudget.costs')}</Heading>
      </View>
      {categoriesOf(speech, book).map(({ key, title, state, costs }) => (
        <Card key={key} testID={`demo.budget.category.${key}`}>
          <View style={[styles.cardHead, styles.tagged]}>
            <Heading>{title}</Heading>
            {state != null && <CeilingTag state={state} word={stateWord(speech, state)} />}
          </View>
          {costs.map((cost, at) => (
            <MoneyRow key={cost.key} row={cost} first={at === 0} />
          ))}
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space3xl },
  column: { flex: 1, minWidth: 0, gap: BOARD.gapCards },
  side: { paddingHorizontal: 16 },
  headline: { gap: 4, paddingHorizontal: 16, paddingBottom: 10 },
  perHead: { flexDirection: 'row', paddingVertical: 10 },
  half: { flex: 1, minWidth: 0, gap: 1, paddingRight: 10 },
  halfAfter: {
    paddingLeft: 13,
    paddingRight: 0,
    borderLeftWidth: 1,
    borderLeftColor: BOARD.colorHairline,
  },
  ceiling: { gap: 2, paddingVertical: 10 },
  tagged: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spaceMd,
    rowGap: tokens.spaceXs,
  },
  cardHead: { minHeight: 24, paddingHorizontal: 16, paddingBottom: 4 },
  wait: { paddingHorizontal: 16, paddingVertical: 4 },
  nothing: { paddingHorizontal: 16, paddingVertical: 10 },
  markPaid: { paddingBottom: 12 },
  costs: { gap: BOARD.gapTop },
  costsHead: { paddingLeft: 4, paddingTop: 2 },
});
