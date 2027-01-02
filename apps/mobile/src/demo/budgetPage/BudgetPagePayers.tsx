import { StyleSheet, View, type ViewInstance } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { tokens } from '../../theme/tokens.ts';
import { PAYERS, type Payer, type PayerKey } from '../budget/BudgetSample.ts';
import { Hairline, Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import type { Layout } from '../guestList/guestListRules.ts';
import { WideButton } from '../writeToGuests/WriteParts.tsx';
import { Card, Heading, MoneyRow, Note, Standing } from './BudgetPageParts.tsx';
import { type Row, payerOf, payersTotal } from './budgetPageLines.ts';
import { type Book, isCurrent } from './budgetPageRules.ts';
import { useSpeech } from './BudgetPageSpeech.tsx';

const INK2 = tokens.colorInkSecondary;

interface PayersProps {
  book: Book;
  onPayer: (payer: PayerKey) => void;
  onRow: (payer: PayerKey, row: ViewInstance | null) => void;
  onSend: (payer: PayerKey) => void;
}

export const payerNamed = (key: PayerKey): Payer =>
  PAYERS.find((payer) => payer.key === key) ?? (PAYERS[0] as Payer);

export function BudgetPagePayers({
  book,
  layout,
  onPayer,
  onRow,
  onSend,
}: PayersProps & { layout: Layout }) {
  const speech = useSpeech();
  const { t } = speech;
  const stacked = useStacked();
  if (!book.hasPayers)
    return (
      <Standing
        glyph="people"
        line={t('eventBudget.payers.noPayers')}
        testID="demo.budget.noPayers"
      />
    );
  if (book.lines.length === 0)
    return (
      <>
        <Note
          words={t('eventBudget.payers.noCosts', {
            noCosts: t('eventBudget.noCosts'),
            onComputer: t('eventBudget.costsOnComputer'),
          })}
          testID="demo.budget.payersNoCosts"
        />
        <Card flush style={layout === 'phone' ? undefined : styles.named}>
          {PAYERS.map(({ key, name, note }, at) => (
            <MoneyRow
              key={key}
              row={{ key, title: name, value: '', line: note }}
              first={at === 0}
              said={`${name}, ${note}`}
            />
          ))}
        </Card>
      </>
    );

  return (
    <>
      <TotalCard book={book} />
      {layout === 'phone' ? (
        <Card flush testID="demo.budget.payerList">
          {PAYERS.map((payer, at) => {
            const { share, link } = payerOf(speech, book, payer);

            return (
              <MoneyRow
                key={payer.key}
                row={{
                  key: payer.key,
                  title: payer.name,
                  value: share,
                  line: `${payer.note} · ${link}`,
                }}
                strong
                first={at === 0}
                ref={(row) => onRow(payer.key, row)}
                onPress={() => onPayer(payer.key)}
                testID={`demo.budget.payer.${payer.key}`}
              />
            );
          })}
        </Card>
      ) : (
        (stacked ? PAYERS.map((payer) => [payer]) : inTwos(PAYERS)).map((pair) => (
          <View key={pair[0]?.key} style={styles.pair}>
            {pair.map((payer) => (
              <WholePayer key={payer.key} book={book} payer={payer} onSend={onSend} />
            ))}
          </View>
        ))
      )}
      <Note words={t('eventBudget.payers.chosenOnComputer')} testID="demo.budget.chosen" />
    </>
  );
}

function inTwos<T>(all: readonly T[]): T[][] {
  return all.flatMap((_, at) => (at % 2 === 0 ? [all.slice(at, at + 2)] : []));
}

function TotalCard({ book }: { book: Book }) {
  const speech = useSpeech();
  const { figure, line, none } = payersTotal(speech, book);
  const label = speech.t('eventBudget.payers.hasAPayer');

  return (
    <Card testID="demo.budget.payersTotal">
      <Figure label={label} figure={figure} line={line} />
      <MoneyRow row={none} />
    </Card>
  );
}

function Figure({ label, figure, line }: { label: string; figure: string; line: string }) {
  return (
    <View style={styles.figure} accessible accessibilityLabel={`${label}, ${figure}. ${line}`}>
      <Words size={15} line={1.35} weight="semibold" ink={INK2}>
        {label}
      </Words>
      <Words size={28} line={1.2} weight="bold" tracking={-0.02} figures>
        {figure}
      </Words>
      <Words size={15} line={1.4} ink={INK2}>
        {line}
      </Words>
    </View>
  );
}

function Rows({ rows, first = false }: { rows: readonly Row[]; first?: boolean }) {
  return rows.map((row, at) => <MoneyRow key={row.key} row={row} first={first && at === 0} />);
}

/** The link's state and the way to send it. The button names its payer, as a tablet has all of them at once. */
function SendLink({
  book,
  payer,
  onSend,
}: {
  book: Book;
  payer: Payer;
  onSend: PayersProps['onSend'];
}) {
  const speech = useSpeech();
  const { t } = speech;
  const { link } = payerOf(speech, book, payer);
  useReadOut(link, { quietAtMount: true });
  const sent = book.links[payer.key] !== 'notSent';
  const sending = book.sending === payer.key;
  const label = t(`eventBudget.payers.${sent ? 'sendAgainTo' : 'sendTo'}`, { name: payer.name });
  const needs = book.link === 'offline' || book.link === 'reconnecting';

  return (
    <View style={styles.send}>
      <Words
        size={15}
        line={1.4}
        ink={INK2}
        figures
        accessible
        testID={`demo.budget.link.${payer.key}`}
      >
        {link}
      </Words>
      {isCurrent(book) ? (
        <WideButton
          label={sending ? t('eventBudget.payers.sending') : label}
          kind={sent ? 'tint' : 'main'}
          hugs={sent}
          {...(sent && { glyph: 'plane' as const })}
          busy={sending}
          spoken={sending ? t('eventBudget.payers.sending') : label}
          onPress={() => onSend(payer.key)}
          testID={`demo.budget.send.${payer.key}`}
        />
      ) : (
        <Note
          words={t(`eventBudget.payers.${needs ? 'needsConnection' : 'whenCurrent'}`)}
          testID={`demo.budget.sendWaits.${payer.key}`}
        />
      )}
    </View>
  );
}

function WholePayer({
  book,
  payer,
  onSend,
}: {
  book: Book;
  payer: Payer;
  onSend: PayersProps['onSend'];
}) {
  const speech = useSpeech();
  const { t } = speech;
  const { share, shareLine, rows, covers } = payerOf(speech, book, payer);

  return (
    <Card style={styles.half} testID={`demo.budget.payer.${payer.key}`}>
      <View style={styles.cardHead}>
        <Heading>{payer.name}</Heading>
        <Words size={15} line={1.4} ink={INK2} accessible>
          {payer.note}
        </Words>
      </View>
      <MoneyRow
        row={{
          key: 'share',
          title: t('eventBudget.payers.theirShare'),
          value: share,
          line: shareLine,
        }}
        strong
      />
      <Rows rows={rows} />
      <View style={styles.side}>
        <Hairline />
        <Words
          size={15}
          line={1.35}
          weight="bold"
          accessible
          accessibilityRole="header"
          style={styles.covers}
        >
          {t('eventBudget.payers.covers')}
        </Words>
      </View>
      <Rows rows={covers} first />
      <View style={styles.side}>
        <Hairline />
      </View>
      <SendLink book={book} payer={payer} onSend={onSend} />
    </Card>
  );
}

export function BudgetPagePayer({
  book,
  payer,
  onSend,
}: {
  book: Book;
  payer: PayerKey;
  onSend: PayersProps['onSend'];
}) {
  const speech = useSpeech();
  const one = payerNamed(payer);
  const { shareWhole, shareLine, rows, covers } = payerOf(speech, book, one);

  return (
    <>
      <Card testID="demo.budget.share">
        <Figure
          label={speech.t('eventBudget.payers.theirShare')}
          figure={shareWhole}
          line={shareLine}
        />
        <Rows rows={rows} />
      </Card>
      <Card flush foot={4}>
        <SendLink book={book} payer={one} onSend={onSend} />
      </Card>
      <Card testID="demo.budget.covers">
        <View style={styles.cardHead}>
          <Heading>{speech.t('eventBudget.payers.covers')}</Heading>
        </View>
        <Rows rows={covers} first />
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  side: { paddingHorizontal: 16 },
  figure: { gap: 2, paddingHorizontal: 16, paddingBottom: 10 },
  pair: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space3xl },
  half: { flex: 1, minWidth: 0 },
  named: { maxWidth: 600, width: '100%' },
  cardHead: { paddingHorizontal: 16, paddingBottom: 8 },
  covers: { paddingTop: 12, paddingBottom: 2 },
  send: { gap: BOARD.gapTop - 2, paddingHorizontal: 16, paddingVertical: 12 },
});
