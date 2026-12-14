import type { CreditsWarning } from '@soirely/api-client';
import { askNotSentLine, formatEventClock, formatEventWeekday } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { type RefObject, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, StyleSheet, View, type ViewInstance } from 'react-native';

import { dateLocale } from '../../i18n/index.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { ReadOut } from '../ReadOut.tsx';
import { TextAction } from '../SummaryRows.tsx';
import { Text } from '../Text.tsx';
import { type Ask, type CreditsBannersState, wayOf } from './useCreditsBanners.ts';

/** The banner names the automatic message as its row in Automatic messages does. */
const MESSAGE_NAME = {
  reminders: 'eventMessages.automatic.reminders',
  beforeYouCome: 'eventMessages.automatic.before',
} as const satisfies Record<CreditsWarning['message'], string>;

export function sendsOn(warning: CreditsWarning, t: TFunction): string {
  const locale = dateLocale();

  return t('eventMessages.creditsWarning.when', {
    day: formatEventWeekday(warning.sendsAt, warning.timeZone, locale),
    time: formatEventClock(warning.sendsAt, warning.timeZone, locale),
  });
}

/** The banners under Messages' heading, one per warned send in send order (sc-163882). Credits cannot be added in the app, so a member who manages billing reads that instead of a link. */
export function CreditsBanners({
  state,
  billing,
}: {
  state: CreditsBannersState;
  billing: boolean;
}) {
  if (state.shown.length === 0) return null;

  return (
    <View style={styles.stack} testID="messages.credits">
      {state.shown.map(({ warning, leaving }) => (
        <Banner
          key={warning.id}
          warning={warning}
          arriving={state.first != null && !state.first.has(warning.id)}
          leaving={leaving}
          billing={billing}
          state={state}
        />
      ))}
    </View>
  );
}

/** Arrives over 200 ms and, once cleared, fades out over 120 ms; Reduce motion does both at once. */
function Banner({
  warning,
  arriving,
  leaving,
  billing,
  state,
}: {
  warning: CreditsWarning;
  arriving: boolean;
  leaving: boolean;
  billing: boolean;
  state: CreditsBannersState;
}) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const [shown] = useState(() => new Animated.Value(arriving ? 0 : 1));
  const { onLeft } = state;

  useEffect(() => {
    if (!arriving) return;
    if (reduced) shown.setValue(1);
    else Animated.timing(shown, { toValue: 1, duration: 200, useNativeDriver: true }).start();
  }, [arriving, reduced, shown]);

  useEffect(() => {
    if (!leaving) return;
    if (reduced) {
      onLeft(warning.id);
      return;
    }
    const run = Animated.timing(shown, { toValue: 0, duration: 120, useNativeDriver: true });
    run.start(() => onLeft(warning.id));
    return () => run.stop();
  }, [leaving, reduced, shown, onLeft, warning.id]);

  return (
    <Animated.View
      style={[styles.banner, { opacity: shown }]}
      pointerEvents={leaving ? 'none' : 'auto'}
      accessibilityElementsHidden={leaving}
      importantForAccessibility={leaving ? 'no-hide-descendants' : 'auto'}
      testID={
        leaving
          ? `messages.credits.${warning.message}.leaving`
          : `messages.credits.${warning.message}`
      }
    >
      <Glyph name="warn" size={20} ink={tokens.colorAttentionText} weight={2.2} />
      <View style={styles.words}>
        <Text size={15} weight="semibold" accessibilityRole="header" style={styles.title}>
          {t('eventMessages.creditsWarning.title', {
            message: t(MESSAGE_NAME[warning.message]),
          })}
        </Text>
        <Text size={14} weight="medium" style={styles.figures}>
          {t('eventMessages.creditsWarning.text', {
            date: sendsOn(warning, t),
            count: warning.credits,
          })}
        </Text>
        {wayOf(billing) === 'notInApp' ? (
          <Text size={14} weight="medium" style={styles.secondary}>
            {t('eventMessages.creditsNotInApp')}
          </Text>
        ) : (
          <AskPart warning={warning} ask={state.ask} onAsk={state.onAsk} sentRef={state.sentRef} />
        )}
      </View>
    </Animated.View>
  );
}

/** sc-114844's Ask an owner: only the pressed banner's confirmation is read out and takes focus, and Not sent shows under it alone. */
function AskPart({
  warning,
  ask,
  onAsk,
  sentRef,
}: {
  warning: CreditsWarning;
  ask: Ask;
  onAsk: (id: string) => void;
  sentRef: RefObject<ViewInstance | null>;
}) {
  const { t } = useTranslation();
  const mine = ask.pressed === warning.id;
  const k = warning.message;

  if (ask.now.now === 'sent') {
    const sent = t('eventMessages.ownersSent', { count: ask.now.owners });
    const line = (
      <View style={styles.row}>
        <Glyph name="tick" size={15} ink={tokens.colorAccentText} weight={2.8} />
        <Text size={14} weight="medium" accessible={false} style={styles.grow}>
          {sent}
        </Text>
      </View>
    );

    return mine ? (
      <View
        ref={sentRef}
        accessible
        accessibilityLabel={sent}
        testID={`messages.credits.${k}.asked`}
      >
        <ReadOut words={sent}>{line}</ReadOut>
      </View>
    ) : (
      <View accessible accessibilityLabel={sent} testID={`messages.credits.${k}.asked`}>
        {line}
      </View>
    );
  }

  const sending = ask.now.now === 'sending';

  return (
    <View style={styles.ask}>
      <TextAction
        label={t('eventMessages.askOwner')}
        onPress={() => onAsk(warning.id)}
        off={sending && !mine}
        checking={sending && mine ? t('eventMessages.sending') : null}
        testID={`messages.credits.${k}.ask`}
      />
      {ask.now.now === 'notSent' && mine && (
        <ReadOut
          words={askNotSentLine(ask.now, t, 'eventMessages', dateLocale())}
          interrupts
          accessibilityRole="alert"
          style={styles.row}
          testID={`messages.credits.${k}.failed`}
        >
          <Glyph name="alert" size={15} ink={tokens.colorBroken} weight={2.3} />
          <Text size={14} weight="semibold" style={[styles.grow, styles.broken, styles.figures]}>
            {askNotSentLine(ask.now, t, 'eventMessages', dateLocale())}
          </Text>
        </ReadOut>
      )}
    </View>
  );
}

/** The row's mark in Automatic messages: a triangle and words, with no link or button. */
export function CreditsRowMark({ warning }: { warning: CreditsWarning }) {
  const { t } = useTranslation();

  return (
    <View style={styles.row} testID={`auto.short.${warning.message}`}>
      <Glyph name="warn" size={16} ink={tokens.colorAttentionText} weight={2.2} />
      <Text size={14} weight="semibold" style={[styles.grow, styles.attention, styles.figures]}>
        {t('eventMessages.creditsWarning.rowMark', { date: sendsOn(warning, t) })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: tokens.spaceSm },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    paddingVertical: 14,
    paddingHorizontal: tokens.spaceLg,
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAttentionTint,
  },
  words: { flex: 1, minWidth: 0, alignItems: 'flex-start', gap: tokens.spaceXs },
  title: { color: tokens.colorAttentionText },
  attention: { color: tokens.colorAttentionText },
  secondary: { color: tokens.colorInkSecondary },
  broken: { color: tokens.colorBroken },
  figures: { fontVariant: ['tabular-nums'] },
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  ask: { alignItems: 'flex-start', gap: tokens.spaceXxs },
});
