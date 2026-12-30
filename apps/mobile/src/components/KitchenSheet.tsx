import type { KitchenCopy, OrganisationEvent } from '@soirely/api-client';
import { type RefObject, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { useWindowDimensions } from '../layout/useWindowDimensions.ts';
import { dateLocale } from '../i18n/index.ts';
import {
  attemptWords,
  canGive,
  copyLine,
  dueDay,
  isUnresolved,
  verbOf,
} from '../kit/kitchenSheet.ts';
import { sendingName } from '../kit/readOut.ts';
import type { LayoutKind } from '../layout/classify.ts';
import { atAccessibilitySizes } from '../layout/textSize.ts';
import { tokens } from '../theme/tokens.ts';
import { BellRow } from './BellButton.tsx';
import { bodyEdges } from './bodyEdges.ts';
import { PrimaryButton, SecondaryButton } from './Buttons.tsx';
import { Glyph } from './Glyph.tsx';
import { DownloadMark } from './MenuPicksParts.tsx';
import { useReadOut, useSendingWords } from './ReadOut.tsx';
import { SETTLED_MS, Screen } from './Screen.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { Back } from './SettingsParts.tsx';
import { Ask } from './Summary.tsx';
import { TextAction, TurningMark } from './SummaryRows.tsx';
import { Text, type TextHandle } from './Text.tsx';
import { BodyTitle } from './Title.tsx';
import type { KitchenSheet } from './useKitchenSheet.ts';

interface Here {
  sheet: KitchenSheet;
  event: OrganisationEvent;
  kind: LayoutKind;
}

/** The event's Kitchen sheet (sc-209019), opened from Menu or a kitchen date in Needs you: the PDF, the day final numbers are due and the copies given. The figures stay in the PDF and on Menu. */
export function KitchenSheetPage({
  sheet,
  event,
  kind,
  titleRef,
  back,
}: Here & {
  titleRef: RefObject<TextHandle | null>;
  back: { label: string; onPress: () => void };
}) {
  const { t } = useTranslation();
  const { s } = sheet;
  const phone = kind === 'phone';
  const ready = s.load === 'ready';
  const give = useRef<ViewInstance>(null);
  const asking = useRef(s.asking);
  const sendingSaid = useSendingWords(
    s.download === 'busy' ? t('menuPicks.downloading') : undefined,
  );

  useEffect(() => {
    // The question, still open over a press being made, keeps the focus it takes itself.
    if (asking.current) return undefined;
    const timer = setTimeout(() => moveScreenReaderFocus(titleRef.current), SETTLED_MS);

    return () => clearTimeout(timer);
  }, [titleRef]);

  return (
    <>
      <Screen edges={bodyEdges(kind)} contentStyle={phone ? styles.phone : styles.tablet}>
        {kind === 'tabletLandscape' && (
          <BellRow>
            <Back label={back.label} onPress={back.onPress} testID="kitchen.back" />
          </BellRow>
        )}
        <View>
          <Text size={15} style={styles.secondary}>
            {event.name}
          </Text>
          <View style={styles.titleRow}>
            <View style={styles.titleWords}>
              <BodyTitle
                ref={titleRef}
                size={phone ? 26 : 30}
                accessibilityRole="header"
                testID="kitchen.title"
              >
                {t('menuPicks.kitchenSheet')}
              </BodyTitle>
            </View>
            {ready && (
              <DownloadPill
                busy={s.download === 'busy'}
                onPress={() => sheet.onDownload(sendingSaid)}
              />
            )}
          </View>
        </View>
        {s.load === 'loading' && <LoadingSheet />}
        {s.load === 'failed' && (
          <Failed
            words={t('kitchenSheet.loadFailed')}
            onAgain={sheet.onReload}
            testID="kitchen.loadFailed"
          />
        )}
        {ready && s.download === 'busy' && (
          <Text size={15} style={styles.secondary} testID="kitchen.downloading">
            {t('menuPicks.downloadingLine')}
          </Text>
        )}
        {ready && s.download === 'failed' && (
          <Failed
            words={t('menuPicks.downloadFailed')}
            onAgain={() => sheet.onDownload(sendingSaid)}
            testID="kitchen.downloadFailed"
          />
        )}
        {ready && <FinalNumbers {...{ sheet, event, kind, give }} />}
      </Screen>
      <GiveQuestion {...{ sheet, event, give }} />
    </>
  );
}

function FinalNumbers({
  sheet,
  event,
  kind,
  give,
}: Here & { give: RefObject<ViewInstance | null> }) {
  const { t } = useTranslation();
  const { s } = sheet;
  const large = atAccessibilitySizes(useWindowDimensions().fontScale);
  const beside = kind === 'tabletLandscape' && !large;
  const unknown = s.attempt === 'unknown' && !s.asking;
  const status = s.asking ? null : attemptWords(t, s, event.timeZone, dateLocale());
  const due = s.final?.due ?? null;
  const copies = s.final?.copies ?? [];
  // Read out here, as the status is drawn only once the question closes, which a recording does by itself.
  useReadOut(status, { quietAtMount: true });

  return (
    <View style={[styles.card, kind !== 'phone' && styles.cardWide]} testID="kitchen.numbers">
      <Text size={19} weight="bold" accessibilityRole="header">
        {t('kitchenSheet.finalNumbers')}
      </Text>
      <View style={beside ? styles.beside : styles.stack}>
        <View style={beside ? styles.side : styles.stack}>
          {due != null && (
            <View style={styles.due} accessible testID="kitchen.due">
              <View style={styles.dueMark}>
                <Glyph name="calendar" size={18} ink={tokens.colorAccentText} weight={2.2} />
              </View>
              <View style={styles.grow}>
                <Text size={17} weight="semibold" style={styles.figures}>
                  {dueDay(due, dateLocale())}
                </Text>
                <Text size={14} style={styles.secondary}>
                  {t('kitchenSheet.due')}
                </Text>
              </View>
            </View>
          )}
          {status != null && <Status sheet={sheet} words={status} />}
          {sheet.manages && (
            <View style={styles.give}>
              <View style={kind === 'tabletPortrait' && !large ? styles.giveFit : null}>
                <PrimaryButton
                  ref={give}
                  label={t('kitchenSheet.give')}
                  off={!canGive(s) && s.attempt !== 'making'}
                  onPress={sheet.onAsk}
                  accessibilityHint={unknown ? t('kitchenSheet.whyOff') : undefined}
                  testID="kitchen.give"
                />
              </View>
              {unknown && (
                <Text size={14} style={styles.secondary} testID="kitchen.why">
                  {t('kitchenSheet.whyOff')}
                </Text>
              )}
            </View>
          )}
        </View>
        {copies.length > 0 && (
          <View style={beside ? styles.grow : null} testID="kitchen.copies">
            {copies.map((copy) => (
              <CopyRow key={copy.id} {...{ copy, sheet, event }} />
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

/** What the last press came to, once its question is closed. */
function Status({ sheet: { s, onCheck }, words }: Pick<Here, 'sheet'> & { words: string }) {
  const { t } = useTranslation();

  if (s.attempt === 'given')
    return (
      <View style={styles.line} testID="kitchen.status">
        <View style={styles.lineMark}>
          <Glyph name="tick" size={18} ink={tokens.colorAccentText} weight={2.6} />
        </View>
        <Text size={15} weight="semibold" style={[styles.grow, styles.accent]}>
          {words}
        </Text>
      </View>
    );

  return (
    <View style={styles.status}>
      <Line words={words} turns={s.attempt === 'checking'} testID="kitchen.status" />
      {s.attempt === 'unknown' && (
        <View style={styles.start}>
          <SecondaryButton
            label={t('kitchenSheet.checkAgain')}
            onPress={onCheck}
            testID="kitchen.checkAgain"
          />
        </View>
      )}
    </View>
  );
}

function Line({ words, turns, testID }: { words: string; turns: boolean; testID?: string }) {
  return (
    <View style={styles.line} testID={testID}>
      <View style={styles.lineMark}>
        {turns ? (
          <TurningMark side={18} />
        ) : (
          <Glyph name="alert" size={18} ink={tokens.colorAttentionText} weight={2.2} />
        )}
      </View>
      <Text size={15} weight="medium" style={styles.grow}>
        {words}
      </Text>
    </View>
  );
}

function CopyRow({ copy, sheet, event }: Omit<Here, 'kind'> & { copy: KitchenCopy }) {
  const { t } = useTranslation();
  const line = copyLine(t, copy, event.timeZone, dateLocale());
  const { copyDownload } = sheet.s;
  const stage = copyDownload?.id === copy.id ? copyDownload.stage : null;
  const failed = stage === 'failed';
  const downloading = t('menuPicks.downloading');
  const name = `${t('kitchenSheet.copyDownload')}, ${line}`;
  const sendingSaid = useSendingWords(stage === 'busy' ? downloading : undefined);
  useReadOut(failed ? t('kitchenSheet.copyFailed') : null, { quietAtMount: true });

  return (
    <View style={styles.copy} testID={`kitchen.copy.${copy.id}`}>
      <Text size={16} weight="medium" style={styles.figures}>
        {line}
      </Text>
      {stage === 'busy' ? (
        <View
          style={styles.copyBusy}
          accessible
          accessibilityRole="button"
          accessibilityState={{ busy: true, disabled: true }}
          accessibilityLabel={sendingName(Platform.OS, name, downloading)}
        >
          <TurningMark side={16} />
          <Text size={15} weight="semibold" style={styles.secondary}>
            {downloading}
          </Text>
        </View>
      ) : (
        <View style={styles.start}>
          <TextAction
            label={t('kitchenSheet.copyDownload')}
            accessibilityLabel={name}
            renderMark={(ink) => <DownloadMark ink={ink} />}
            onPress={() => sheet.onDownloadCopy(copy.id, sendingSaid)}
            testID={`kitchen.copy.${copy.id}.download`}
          />
        </View>
      )}
      {failed && (
        <Line words={t('kitchenSheet.copyFailed')} turns={false} testID="kitchen.copyFailed" />
      )}
    </View>
  );
}

function DownloadPill({ busy, onPress }: { busy: boolean; onPress: () => void }) {
  const { t } = useTranslation();
  const label = t('kitchenSheet.download');
  const sending = busy ? t('menuPicks.downloading') : undefined;
  const ink = busy ? tokens.colorInkSecondary : tokens.colorInk;

  return (
    <Pressable
      onPress={busy ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={sendingName(Platform.OS, label, sending)}
      accessibilityState={{ busy, disabled: busy }}
      style={({ pressed }) => [styles.pill, busy && styles.pillBusy, pressed && styles.pressed]}
      testID="kitchen.download"
    >
      {busy ? <TurningMark side={16} /> : <DownloadMark ink={ink} />}
      <Text size={15} weight="semibold" style={[styles.shrink, { color: ink }]}>
        {sending ?? label}
      </Text>
    </Pressable>
  );
}

function Failed({
  words,
  onAgain,
  testID,
}: {
  words: string;
  onAgain: () => void;
  testID: string;
}) {
  const { t } = useTranslation();
  useReadOut(words);

  return (
    <View style={styles.failed} testID={testID}>
      <View style={styles.line}>
        <View style={styles.lineMark}>
          <Glyph name="alert" size={18} ink={tokens.colorBrokenText} weight={2.2} />
        </View>
        <Text size={15} weight="medium" style={styles.grow}>
          {words}
        </Text>
      </View>
      <View style={styles.start}>
        <SecondaryButton
          label={t('menuPicks.tryAgain')}
          onPress={onAgain}
          testID={`${testID}.again`}
        />
      </View>
    </View>
  );
}

const BARS = ['38%', '56%', '92%', '74%'] as const;

function LoadingSheet() {
  const { t } = useTranslation();
  const words = t('kitchenSheet.loading');
  useReadOut(words);

  return (
    <View style={styles.loading} testID="kitchen.loading">
      <Text size={15} style={styles.secondary}>
        {words}
      </Text>
      <View
        style={styles.card}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {BARS.map((width) => (
          <View key={width} style={[styles.bar, { width }]} />
        ))}
      </View>
    </View>
  );
}

const VERB = {
  download: 'kitchenSheet.download',
  tryAgain: 'menuPicks.tryAgain',
  checkAgain: 'kitchenSheet.checkAgain',
} as const;

/** sc-30812's question, in the app's own dialog. */
function GiveQuestion({
  sheet: { s, onKeep, onPress, onCheck },
  event,
  give,
}: Omit<Here, 'kind'> & { give: RefObject<ViewInstance | null> }) {
  const { t } = useTranslation();
  const making = s.attempt === 'making';
  const checking = s.attempt === 'checking';
  const verb = verbOf(s);

  return (
    <Ask
      open={s.asking}
      opener={give}
      title={t('kitchenSheet.giveTitle')}
      line={t('kitchenSheet.giveBody')}
      body={checking ? <Checking /> : undefined}
      failed={checking ? null : attemptWords(t, s, event.timeZone, dateLocale())}
      keep={{
        label: t(isUnresolved(s) ? 'menuPicks.close' : 'menuPicks.cancel'),
        off: making,
        testID: 'kitchen.ask.keep',
      }}
      confirm={
        verb == null
          ? null
          : {
              label: t(VERB[verb]),
              busy: making ? t('kitchenSheet.making') : undefined,
              busyWords: t('kitchenSheet.making'),
              testID: 'kitchen.ask.confirm',
            }
      }
      onKeep={onKeep}
      onConfirm={verb === 'checkAgain' ? onCheck : onPress}
      testID="kitchen.ask"
    />
  );
}

function Checking() {
  const { t } = useTranslation();
  const words = t('kitchenSheet.checking');
  useReadOut(words);

  return <Line words={words} turns testID="kitchen.ask.checking" />;
}

const styles = StyleSheet.create({
  phone: { gap: tokens.spaceLg, paddingHorizontal: tokens.spaceLg, paddingTop: tokens.spaceSm },
  tablet: { gap: tokens.spaceLg, paddingHorizontal: tokens.spaceXxl, paddingTop: tokens.spaceXl },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  start: { alignItems: 'flex-start' },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spaceSm,
  },
  titleWords: { flexShrink: 1 },
  pill: {
    minHeight: tokens.sizeHit,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingLeft: tokens.spaceMd,
    paddingRight: tokens.spaceLg,
    paddingVertical: tokens.spaceXs,
    borderRadius: tokens.radiusPill,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  pillBusy: { borderColor: tokens.colorBorder, backgroundColor: tokens.colorInset },
  card: {
    gap: tokens.spaceLg,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  cardWide: { padding: tokens.spaceXxl },
  stack: { gap: tokens.spaceLg },
  beside: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space4xl },
  side: { width: 330, gap: tokens.spaceLg },
  due: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  dueMark: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccentTint,
  },
  status: { gap: tokens.spaceSm },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  lineMark: { marginTop: tokens.spaceHair },
  give: { gap: tokens.spaceXs },
  giveFit: { alignSelf: 'flex-start', minWidth: 280 },
  copy: {
    paddingTop: tokens.spaceLg,
    paddingBottom: tokens.spaceXs,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  copyBusy: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
  },
  failed: {
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusCardPhone,
    borderWidth: 1,
    borderColor: tokens.colorBroken,
    backgroundColor: tokens.colorCard,
  },
  loading: { gap: tokens.spaceMd },
  bar: { height: 14, borderRadius: 7, backgroundColor: tokens.colorInset },
});
