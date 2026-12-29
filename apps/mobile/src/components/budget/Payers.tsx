import type { EventPayers, Payer } from '@soirely/api-client';
import { sendingLine } from '@soirely/domain';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import type { BudgetFigures } from '../../kit/budgetStore.ts';
import type { Shown } from '../../kit/eventsList.ts';
import { excludesStaffPay } from '../../kit/budgetView.ts';
import {
  coverLine,
  noCostsLine,
  outOfWords,
  pairWords,
  paidShown,
  payersRowLine,
  payersShow,
  payersWords,
  shareSentence,
  stillWords,
} from '../../kit/payersView.ts';
import type { LayoutKind } from '../../layout/classify.ts';
import { useAccessibilitySizes } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { CardBackdrop } from '../EventCard.tsx';
import { CardSays, GlassTag, Line, OnCard, RowList, Section, SummaryCard } from '../Summary.tsx';
import { Text } from '../Text.tsx';
import { InfoLine, MarkWord, MoneyRow, RingMark, Wash } from './BudgetParts.tsx';
import { type PayerSends, SendFoot, SendState } from './PayerSend.tsx';

/** What changed on the web since Who is paying opened: whose share moved washes for a moment. */
export interface PayersWash {
  seq: number;
  ids: ReadonlySet<string>;
}

const washOf = (wash: PayersWash | null, id: string) =>
  wash != null && wash.ids.has(id) ? wash.seq : null;

/** The Budget tab's Who is paying row (sc-30200), between Against plan and the costs, as the demo has it. */
export function PayersRow({
  figures,
  locale,
  onOpen,
}: {
  figures: BudgetFigures;
  locale: string;
  onOpen: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Section title={t('eventBudget.payers.title')}>
      <MoneyRow
        title={t('eventBudget.payers.title')}
        line={payersRowLine(t, figures, locale)}
        opens
        onPress={onOpen}
        testID="budget.whoIsPaying"
      />
    </Section>
  );
}

interface PayersProps {
  figures: BudgetFigures;
  shown: Shown | null;
  kind: LayoutKind;
  locale: string;
  /** sc-93's strip and lines, as the tab shows them. */
  notices: ReactNode;
  removed: string | null;
  wash: PayersWash | null;
  sends: PayerSends;
  onPayer: (payer: Payer) => void;
}

/** Who is paying, read only: on the phone a list that opens each payer, on a tablet a card per payer in two columns. */
export function WhoIsPaying(props: PayersProps) {
  const { t } = useTranslation();
  const { figures, kind, notices, removed } = props;
  const show = payersShow(figures);
  const gone =
    removed == null ? null : <InfoLine text={t('eventBudget.payers.removed', { name: removed })} />;

  if (show === 'noPayers' || show === 'neither')
    return (
      <>
        {notices}
        {gone}
        {show === 'neither' && <Line text={noCostsLine(t)} />}
        <Line text={t('eventBudget.payers.noPayers')} size={16} />
      </>
    );

  if (show === 'noCosts')
    return (
      <>
        {notices}
        {gone}
        <Line text={noCostsLine(t)} />
        <RowList
          items={figures.payers.payers.map((payer) => ({
            key: payer.id,
            row: (
              <MoneyRow
                title={payer.name}
                line={payer.note ?? undefined}
                testID={`budget.payer.${payer.id}`}
              />
            ),
          }))}
        />
      </>
    );

  return kind === 'phone' ? <PayersList {...props} /> : <PayersPad {...props} />;
}

function PayersList({
  figures,
  shown,
  locale,
  notices,
  removed,
  wash,
  sends,
  onPayer,
}: PayersProps) {
  const { t } = useTranslation();
  const { payers } = figures;
  const outOf = outOfWords(t, payers, locale);
  const excludes = excludesStaffPay(t, payers);
  const linkLine = (payer: Payer) => {
    const sending = sends.sendingOf(payer);

    return sending == null
      ? null
      : sendingLine(payersWords(t), sending, sends.timeZone, sends.locale);
  };

  return (
    <>
      {notices}
      {removed != null && <InfoLine text={t('eventBudget.payers.removed', { name: removed })} />}
      <SummaryCard
        size="page"
        height={200}
        backdrop={shown == null ? undefined : <CardBackdrop event={shown} />}
        testID="budget.payers.card"
      >
        <View style={styles.tags}>
          <GlassTag word={t('eventBudget.payers.count', { count: payers.payers.length })} />
        </View>
        <OnCard text={t('eventBudget.payers.hasAPayer')} />
        <CardSays
          text={pairWords(t, payers.hasPayer, payers.currency, locale, true)}
          size={28}
          heading
        />
        {outOf != null && <OnCard text={outOf} />}
        {excludes != null && <OnCard text={excludes} />}
      </SummaryCard>
      <RowList
        items={payers.payers.map((payer) => ({
          key: payer.id,
          row: (
            <Wash on={washOf(wash, payer.id)}>
              <MoneyRow
                title={payer.name}
                line={
                  [
                    payer.note,
                    payer.notPriced > 0
                      ? t('eventBudget.notPricedCount', { count: payer.notPriced })
                      : null,
                    linkLine(payer),
                  ]
                    .filter((one) => one != null)
                    .join(' · ') || undefined
                }
                more={excludesStaffPay(t, payer)}
                value={pairWords(t, payer.share, payers.currency, locale)}
                quiet
                opens
                onPress={() => onPayer(payer)}
                testID={`budget.payer.${payer.id}`}
              />
            </Wash>
          ),
        }))}
      />
      <InfoLine text={t('eventBudget.payers.chosenOnComputer')} />
    </>
  );
}

/** One payer on the phone: their share as the card, with its sentence, then Paid, Still to come and Covers. */
export function PayerDetail({
  figures,
  payer,
  shown,
  locale,
  notices,
  wash,
  sends,
}: {
  figures: BudgetFigures;
  payer: Payer;
  shown: Shown | null;
  locale: string;
  notices: ReactNode;
  wash: PayersWash | null;
  sends: PayerSends;
}) {
  const { t } = useTranslation();
  const { payers } = figures;
  const sentence = shareSentence(t, payer);
  const excludes = excludesStaffPay(t, payer);

  return (
    <>
      {notices}
      <Wash on={washOf(wash, payer.id)}>
        <SummaryCard
          size="page"
          height={180}
          backdrop={shown == null ? undefined : <CardBackdrop event={shown} />}
          testID="budget.payer.card"
        >
          {payer.note != null && (
            <View style={styles.tags}>
              <GlassTag word={payer.note} />
            </View>
          )}
          <OnCard text={t('eventBudget.payers.theirShare')} />
          <CardSays
            text={pairWords(t, payer.share, payers.currency, locale, true)}
            size={28}
            heading
          />
          {payer.notPriced > 0 && (
            <OnCard text={t('eventBudget.notPricedCount', { count: payer.notPriced })} strong />
          )}
          {sentence != null && <OnCard text={sentence} />}
          {excludes != null && <OnCard text={excludes} />}
        </SummaryCard>
      </Wash>
      {paidShown(payers, payer) && <PaidRows payers={payers} payer={payer} locale={locale} />}
      <CoversList payers={payers} payer={payer} locale={locale} />
      <SendState sends={sends} payer={payer} />
    </>
  );
}

function PaidRows({
  payers,
  payer,
  locale,
}: {
  payers: EventPayers;
  payer: Payer;
  locale: string;
}) {
  const { t } = useTranslation();

  return (
    <RowList
      items={[
        {
          key: 'paid',
          row: (
            <MoneyRow
              title={t('eventBudget.payers.paid')}
              value={pairWords(
                t,
                { confirmed: payer.paid ?? '0', potential: payer.paid ?? '0' },
                payers.currency,
                locale,
              )}
              quiet
              testID={`budget.payer.${payer.id}.paid`}
            />
          ),
        },
        {
          key: 'still',
          row: (
            <MoneyRow
              title={t('eventBudget.payers.stillToCome')}
              line={excludesStaffPay(t, payer)}
              value={stillWords(t, payers, payer, locale)}
              quiet
              testID={`budget.payer.${payer.id}.still`}
            />
          ),
        },
      ]}
    />
  );
}

function CoverRow({
  payers,
  cover,
  locale,
}: {
  payers: EventPayers;
  cover: Payer['covers'][number];
  locale: string;
}) {
  const { t } = useTranslation();
  const notPriced = t('eventBudget.notPriced');

  return (
    <MoneyRow
      title={cover.label}
      line={coverLine(t, payers, cover, locale)}
      value={cover.notPriced ? notPriced : pairWords(t, cover.part, payers.currency, locale)}
      trail={
        cover.notPriced ? (
          <MarkWord mark={<RingMark dashed ink={tokens.colorInkSecondary} />} word={notPriced} />
        ) : undefined
      }
      quiet
      testID={`budget.cover.${cover.lineId}`}
    />
  );
}

function CoversList({
  payers,
  payer,
  locale,
}: {
  payers: EventPayers;
  payer: Payer;
  locale: string;
}) {
  const { t } = useTranslation();
  if (payer.covers.length === 0) return null;

  return (
    <Section title={t('eventBudget.payers.covers')}>
      <RowList
        items={payer.covers.map((cover) => ({
          key: cover.lineId,
          row: <CoverRow payers={payers} cover={cover} locale={locale} />,
        }))}
      />
    </Section>
  );
}

/** A tablet: what has a payer and what has none, then a card per payer in two columns, one at the accessibility sizes. */
function PayersPad({ figures, kind, locale, notices, removed, wash, sends }: PayersProps) {
  const { t } = useTranslation();
  const big = useAccessibilitySizes();
  const { payers } = figures;
  const excludes = excludesStaffPay(t, payers);
  const gap = kind === 'tabletLandscape' ? tokens.space5xl : tokens.space3xl;

  return (
    <>
      {removed != null && <InfoLine text={t('eventBudget.payers.removed', { name: removed })} />}
      {notices}
      <RowList
        items={[
          {
            key: 'has',
            row: (
              <MoneyRow
                title={t('eventBudget.payers.hasAPayer')}
                line={
                  payers.total == null
                    ? excludes
                    : t(
                        excludes == null
                          ? 'eventBudget.payers.outOfRange'
                          : 'eventBudget.payers.outOfRangeExcluding',
                        { range: pairWords(t, payers.total, payers.currency, locale, true) },
                      )
                }
                value={pairWords(t, payers.hasPayer, payers.currency, locale)}
                quiet
                testID="budget.payers.has"
              />
            ),
          },
          {
            key: 'none',
            row: (
              <MoneyRow
                title={t('eventBudget.payers.noPayerYet')}
                line={t('eventBudget.payers.costCount', { count: payers.noPayer.costs })}
                value={pairWords(t, payers.noPayer, payers.currency, locale)}
                quiet
                testID="budget.payers.none"
              />
            ),
          },
        ]}
      />
      <View style={[styles.cards, { gap }]}>
        {payers.payers.map((payer) => (
          <View key={payer.id} style={big ? styles.cardWhole : styles.cardCell}>
            <PadCard
              payers={payers}
              payer={payer}
              locale={locale}
              wash={washOf(wash, payer.id)}
              sends={sends}
            />
          </View>
        ))}
      </View>
      <InfoLine text={t('eventBudget.payers.chosenOnComputer')} />
    </>
  );
}

function PadCard({
  payers,
  payer,
  locale,
  wash,
  sends,
}: {
  payers: EventPayers;
  payer: Payer;
  locale: string;
  wash: number | null;
  sends: PayerSends;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.card} testID={`budget.payerCard.${payer.id}`}>
      <Text size={18} weight="bold" accessibilityRole="header">
        {payer.name}
      </Text>
      {payer.note != null && (
        <Text size={14} weight="medium" style={styles.secondary}>
          {payer.note}
        </Text>
      )}
      <RowList
        items={[
          {
            key: 'share',
            row: (
              <Wash on={wash}>
                <MoneyRow
                  title={t('eventBudget.payers.theirShare')}
                  line={shareSentence(t, payer) ?? undefined}
                  more={
                    [
                      payer.notPriced > 0
                        ? t('eventBudget.notPricedCount', { count: payer.notPriced })
                        : null,
                      excludesStaffPay(t, payer),
                    ]
                      .filter((one) => one != null)
                      .join(' · ') || undefined
                  }
                  value={pairWords(t, payer.share, payers.currency, locale)}
                  quiet
                  testID={`budget.payer.${payer.id}.share`}
                />
              </Wash>
            ),
          },
          ...(paidShown(payers, payer)
            ? [
                {
                  key: 'paid',
                  row: (
                    <MoneyRow
                      title={t('eventBudget.payers.paid')}
                      value={pairWords(
                        t,
                        { confirmed: payer.paid ?? '0', potential: payer.paid ?? '0' },
                        payers.currency,
                        locale,
                      )}
                      quiet
                      testID={`budget.payer.${payer.id}.paid`}
                    />
                  ),
                },
                {
                  key: 'still',
                  row: (
                    <MoneyRow
                      title={t('eventBudget.payers.stillToCome')}
                      line={excludesStaffPay(t, payer)}
                      value={stillWords(t, payers, payer, locale)}
                      quiet
                      testID={`budget.payer.${payer.id}.still`}
                    />
                  ),
                },
              ]
            : []),
          ...payer.covers.map((cover) => ({
            key: cover.lineId,
            row: <CoverRow payers={payers} cover={cover} locale={locale} />,
          })),
        ]}
      />
      <SendFoot sends={sends} payer={payer} />
    </View>
  );
}

const styles = StyleSheet.create({
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  secondary: { color: tokens.colorInkSecondary },
  cards: { flexDirection: 'row', flexWrap: 'wrap' },
  cardCell: { flexBasis: '45%', flexGrow: 1, minWidth: 0 },
  cardWhole: { flexBasis: '100%', minWidth: 0 },
  card: {
    gap: tokens.spaceMd,
    padding: tokens.spaceXl,
    borderRadius: tokens.radiusCardLarge,
    borderWidth: 1.5,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
});
