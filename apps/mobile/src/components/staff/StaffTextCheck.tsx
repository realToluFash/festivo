import type { StaffTextCheck as Check } from '@soirely/api-client';
import type { ReactNode, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { type CheckLine, briefingCheckLines, checkLines, skipLines } from '../../kit/staffText.ts';
import { tokens } from '../../theme/tokens.ts';
import { PrimaryButton, QuietButton, SecondaryButton } from '../Buttons.tsx';
import { Glyph } from '../Glyph.tsx';
import { QuietLine } from '../messages/QuietLine.tsx';
import { AskOwner } from '../messages/WaysPast.tsx';
import { Sheet, SheetActions, SheetScrollView } from '../Sheet.tsx';
import { Text } from '../Text.tsx';

/** sc-3931's check before Text the link or Text links to {n}: the confirm keeps the opener's label, with Cancel beside it. */
export function StaffTextCheck({
  check,
  one,
  title,
  goLabel,
  open,
  opener,
  phone,
  sending,
  failed,
  failedLine,
  checkLine,
  countsStopped = true,
  perChannel = false,
  cost,
  billing,
  event,
  onGo,
  onCopy,
  onCancel,
  testID,
}: {
  check: Check | null;
  /** Text the link, to one person: no line on what each gets, and the balance after beside what it uses. */
  one: boolean;
  title: string;
  goLabel: string;
  open: boolean;
  opener: RefObject<ViewInstance | null>;
  phone: boolean;
  sending: boolean;
  failed: boolean;
  /** The briefing's own words (sc-95657), where the link's do not fit. */
  failedLine?: string;
  checkLine?: string;
  /** The briefing leaves the stopped numbers to its result (sc-95657). */
  countsStopped?: boolean;
  /** The briefing's check names its SMS line, In total and Credits after sending, as sc-3963's does (sc-95657). */
  perChannel?: boolean;
  /** The briefing's sheet opens as its check starts (sc-95657): the working line until the cost comes, and the failed line with Try again if it does not. */
  cost?: { failed: boolean; working: string; failedLine: string; onRetry: () => void };
  billing: boolean;
  event: { id: string; organisationId: string } | null;
  onGo: () => void;
  /** The briefing hands the link out by hand from its check too (sc-95657): Copy link, between Cancel and the confirm. */
  onCopy?: () => void;
  onCancel: () => void;
  testID: string;
}) {
  const { t } = useTranslation();
  const lines =
    check == null ? [] : perChannel ? briefingCheckLines(t, check) : checkLines(t, check, one);
  const skips = check == null || one ? [] : skipLines(t, check, countsStopped);
  const waits = check != null && check.waitForCredits > 0;

  const line = ({ kind, words }: CheckLine) =>
    kind === 'waits' ? (
      <View
        key={kind}
        style={[styles.note, !one && !perChannel && styles.listWaits]}
        testID={`${testID}.waits`}
      >
        <Glyph name="clock" size={one ? 18 : 16} ink={tokens.colorAttentionText} />
        <Text size={15} weight="semibold" style={[styles.attention, styles.shrink]}>
          {words}
        </Text>
      </View>
    ) : (
      <Text
        key={kind}
        size={one && kind === 'uses' ? tokens.typeBodyPhone.size : 15}
        weight={(!one && kind === 'uses') || kind === 'total' ? 'semibold' : 'regular'}
        style={kind === 'after' || kind === 'quiet' ? styles.secondary : null}
        testID={`${testID}.${kind}`}
      >
        {words}
      </Text>
    );
  const quiet = lines.find(({ kind }) => kind === 'quiet');
  const ways = !waits ? null : billing || event == null ? (
    <Text size={15} style={styles.secondary} testID={`${testID}.notInApp`}>
      {t('eventMessages.creditsNotInApp')}
    </Text>
  ) : (
    <AskOwner event={event} quiet testID={testID} />
  );

  const go = (
    <PrimaryButton
      label={goLabel}
      busy={sending}
      off={check == null}
      onPress={onGo}
      paired={!phone}
      testID={`${testID}.go`}
    />
  );
  const cancel = (
    <QuietButton
      label={t('staffText.cancel')}
      onPress={onCancel}
      off={sending}
      inset={!phone}
      testID={`${testID}.cancel`}
    />
  );

  const copy = onCopy != null && (
    <SecondaryButton
      label={t('staffLink.copy')}
      onPress={onCopy}
      off={sending}
      paired={!phone}
      stacked={phone}
      testID={`${testID}.copy`}
    />
  );

  return (
    <Sheet
      open={open && (check != null || cost != null)}
      onClose={onCancel}
      scrimLabel={t('staffText.cancel')}
      held={sending}
      opener={opener}
      docked
      testID={testID}
    >
      <Body phone={phone}>
        <Text size={tokens.typeTitleSection.size} weight="bold" accessibilityRole="header">
          {title}
        </Text>
        {check == null && cost != null ? (
          cost.failed ? (
            <View style={styles.skips} accessibilityRole="alert" testID={`${testID}.costFailed`}>
              <Text size={15} weight="semibold" style={styles.broken}>
                {cost.failedLine}
              </Text>
              <SecondaryButton
                label={t('briefing.tryAgain')}
                onPress={cost.onRetry}
                testID={`${testID}.retry`}
              />
            </View>
          ) : (
            <Text size={15} style={styles.secondary} testID={`${testID}.working`}>
              {cost.working}
            </Text>
          )
        ) : (
          <>
            {!one && (
              <Text
                size={
                  phone && perChannel ? tokens.typeTitleSection.size : tokens.typeBodyPhone.size
                }
                weight={perChannel ? 'semibold' : 'regular'}
              >
                {checkLine ?? t('staffText.checkLine')}
              </Text>
            )}
            {skips.length > 0 && (
              <View style={styles.skips} testID={`${testID}.skips`}>
                {skips.map((words) => (
                  <Text key={words} size={15} style={styles.secondary}>
                    {words}
                  </Text>
                ))}
              </View>
            )}
            <View style={one ? styles.cost : styles.credits} testID={`${testID}.credits`}>
              {lines.filter(({ kind }) => kind !== 'quiet').map(line)}
              {ways}
              {quiet != null && !perChannel && (
                <QuietLine line={quiet.words} testID={`${testID}.quiet`} />
              )}
            </View>
            {quiet != null && perChannel && line(quiet)}
          </>
        )}
        {failed && (
          <View style={styles.note} accessibilityRole="alert" testID={`${testID}.failed`}>
            {!perChannel && <Glyph name="alert" size={18} ink={tokens.colorBrokenText} />}
            <Text
              size={perChannel ? 15 : 16}
              weight="semibold"
              style={[styles.broken, styles.shrink]}
            >
              {failedLine ?? t('staffLink.notIssued')}
            </Text>
          </View>
        )}
        <SheetActions>
          {phone ? (
            <>
              {go}
              {copy}
              {cancel}
            </>
          ) : (
            <>
              {cancel}
              {copy}
              {go}
            </>
          )}
        </SheetActions>
      </Body>
    </Sheet>
  );
}

/** On a phone the check's whole content scrolls under the grabber, its heading with it (sc-138190). */
function Body({ phone, children }: { phone: boolean; children: ReactNode }) {
  if (!phone) return <View style={styles.check}>{children}</View>;

  return (
    <SheetScrollView
      holdsHeading
      style={styles.shrink}
      contentContainerStyle={[styles.check, styles.checkPhone]}
    >
      {children}
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  check: { flexShrink: 1, gap: tokens.spaceLg, padding: tokens.space3xl },
  checkPhone: { flexShrink: 0, paddingHorizontal: tokens.spaceXl },
  skips: { gap: tokens.spaceXs },
  cost: { gap: tokens.spaceSm },
  credits: {
    gap: tokens.spaceXs,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorInset,
  },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  listWaits: { paddingTop: tokens.spaceXs },
  secondary: { color: tokens.colorInkSecondary },
  attention: { color: tokens.colorAttentionText },
  broken: { color: tokens.colorBrokenText },
  shrink: { flexShrink: 1 },
});
