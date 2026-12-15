import {
  askedAsWords,
  costRefusalWords,
  headlineWords,
  movedWords,
  stillWords,
} from '@soirely/api-client';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { dateLocale } from '../../i18n/index.ts';
import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { Pill } from '../SettingsParts.tsx';
import { Text } from '../Text.tsx';
import { COST_CHIPS, type CostTurn } from './costAnswer.ts';

function UsedRow({ name, meta, change }: { name: string; meta: string; change: ReactNode }) {
  return (
    <View style={styles.used}>
      <View style={styles.grow}>
        <Text size={15} weight="semibold" style={[styles.small, styles.ink]}>
          {name}
        </Text>
        <Text size={14} weight="medium" style={[styles.small, styles.secondary]}>
          {meta}
        </Text>
      </View>
      {change}
    </View>
  );
}

/** sc-86's answer as it came back (sc-108): the one sentence, then the card. No figure on it is the model's. */
export function CostAnswer({ cost }: { cost: CostTurn }) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const refused = costRefusalWords(t, cost.card);

  if (refused != null || cost.card.kind !== 'costed')
    return (
      <Text
        size={16}
        weight="medium"
        style={[styles.line, styles.ink]}
        testID="assistant.costRefused"
      >
        {refused}
      </Text>
    );
  const card = cost.card;
  const { whatIf } = card;
  const head = headlineWords(t, whatIf, locale);
  const still = head.up == null ? stillWords(t, card) : null;

  return (
    <>
      <Text size={16} weight="medium" style={[styles.line, styles.ink]}>
        {t('budgetAssist.figuresOurs')}
      </Text>
      <View style={styles.card} testID="assistant.costCard">
        <View style={styles.headline}>
          {head.up === true && <Glyph name="up" size={18} ink={tokens.colorInk} weight={2.4} />}
          <Text size={20} weight="bold" style={[styles.figure, styles.ink, styles.grow]}>
            {head.lands == null ? head.figure : `${head.figure} · ${head.lands}`}
          </Text>
        </View>
        <View>
          <Text size={14} weight="bold" style={[styles.small, styles.secondary]}>
            {t('budgetAssist.askedAs')}
          </Text>
          <Text size={14.5} weight="medium" style={[styles.small, styles.ink]}>
            {askedAsWords(t, card)}
          </Text>
        </View>
        {still != null && (
          <Text size={14} weight="medium" style={[styles.small, styles.secondary]}>
            {still}
          </Text>
        )}
        {whatIf.lines.length > 0 && (
          <>
            <Text size={14} weight="bold" style={[styles.small, styles.secondary]}>
              {t('budgetAssist.whatItUsed')}
            </Text>
            {whatIf.lines.map((one) => {
              const words = movedWords(t, one, cost.rates[one.id] ?? null, whatIf.currency, locale);

              return (
                <UsedRow
                  key={one.id}
                  name={one.label}
                  meta={one.known ? words.counts : t('budgetAssist.notPricedYet')}
                  change={
                    one.known && words.change != null ? (
                      <Text size={15} weight="bold" style={[styles.small, styles.ink]}>
                        {words.change}
                      </Text>
                    ) : (
                      <View style={styles.unknown}>
                        <View style={styles.ring} />
                        <Text
                          size={14.5}
                          weight="semibold"
                          style={[styles.small, styles.secondary]}
                        >
                          {t('budgetAssist.notKnown')}
                        </Text>
                      </View>
                    )
                  }
                />
              );
            })}
            <Text size={14} weight="medium" style={[styles.small, styles.secondary]}>
              {t('budgetAssist.unmovedAbsent')}
            </Text>
          </>
        )}
      </View>
    </>
  );
}

/** Budget's two cost questions over the input, 44 pt pills that wrap whole; no Draft chip, since budgets are drafted on the web (sc-93). */
export function CostChips({
  askable,
  onAsk,
}: {
  askable: boolean;
  onAsk: (question: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.chips} testID="assistant.costChips">
      {COST_CHIPS.map((chip, at) => (
        <Pill
          key={chip}
          label={t(`budgetAssist.costChip.${chip}`)}
          kind={askable ? 'secondary' : 'off'}
          full={false}
          grows
          height={tokens.sizeHit}
          onPress={() => onAsk(t(`budgetAssist.costChip.${chip}`))}
          testID={`assistant.costChip.${at}`}
        />
      ))}
    </View>
  );
}

const BODY = 16;

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  ink: { color: tokens.colorInk },
  secondary: { color: tokens.colorInkSecondary },
  line: { lineHeight: Math.ceil(BODY * 1.45) },
  small: { lineHeight: 14.5 * 1.4 },
  card: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  headline: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  figure: { lineHeight: 20 * 1.3 },
  used: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  unknown: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  ring: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: tokens.colorInkSecondary,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
});
