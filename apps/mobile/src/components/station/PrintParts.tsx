import type { Ref } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import {
  type Choices,
  type PrintRecord,
  type PrintSettings,
  type Roll,
  type Which,
  failedAt,
  printedAt,
} from '../../kit/passPrinting.ts';
import { tokens } from '../../theme/tokens.ts';
import { PrimaryButton, QuietButton, SecondaryButton } from '../Buttons.tsx';
import { Glyph } from '../NightCards.tsx';
import { OnOffSwitch } from '../OnOffSwitch.tsx';
import { RadioMark } from '../RadioMark.tsx';
import { SheetActions, SheetScrollView } from '../Sheet.tsx';
import { Text } from '../Text.tsx';
import { GLYPH } from './StationParts.tsx';

const PRINTER = [
  'M6 9V2h12v7',
  'M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2',
  'M6 14h12v8H6z',
];
const WARN = [
  'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  'M12 9v4',
  'M12 17h.01',
];
const SLIDERS = [
  'M4 6h9',
  'M17 6h3',
  'M4 12h3',
  'M11 12h9',
  'M4 18h11',
  'M19 18h1',
  'M17 6a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
  'M11 12a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
  'M19 18a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
];
const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

function Pill({
  label,
  paths,
  side,
  off = false,
  accessibilityLabel,
  ref,
  onPress,
  testID,
}: {
  label: string;
  paths: readonly string[];
  side: number;
  off?: boolean;
  accessibilityLabel?: string;
  ref?: Ref<ViewInstance>;
  onPress: () => void;
  testID: string;
}) {
  const ink = off ? tokens.colorInkSecondary : tokens.colorInk;
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: off }}
      style={({ pressed }) => [
        styles.pill,
        { minHeight: side, borderRadius: side / 2 },
        off && styles.pillOff,
        pressed && styles.pressed,
      ]}
      testID={testID}
    >
      <Glyph paths={paths} ink={ink} side={18} />
      <Text size={16} weight="semibold" style={{ color: ink }} accessible={false}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The Pass's header, under its strip: Print tickets, Printing, and the line saying Print new trays is on. */
export function PrintControls({
  side,
  off,
  autoOn,
  ticketsRef,
  printingRef,
  onTickets,
  onPrinting,
}: {
  side: number;
  off: boolean;
  autoOn: boolean;
  ticketsRef: Ref<ViewInstance>;
  printingRef: Ref<ViewInstance>;
  onTickets: () => void;
  onPrinting: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.controls}>
      <Pill
        ref={ticketsRef}
        label={t('station.print.printTickets')}
        paths={PRINTER}
        side={side}
        off={off}
        onPress={onTickets}
        testID="station.print.tickets"
      />
      <Pill
        ref={printingRef}
        label={t('station.print.printing')}
        paths={SLIDERS}
        side={side}
        onPress={onPrinting}
        testID="station.print.printing"
      />
      {autoOn && (
        <View style={styles.autoChip} testID="station.print.autoOn">
          <Glyph paths={PRINTER} ink={tokens.colorAccentText} side={16} />
          <Text size={14} weight="semibold" style={styles.accent}>
            {t('station.print.autoOn')}
          </Text>
        </View>
      )}
    </View>
  );
}

/** What a tray says of its ticket, read as part of the tray. */
export function printNote(
  t: (key: string, options: { time: string }) => string,
  record: PrintRecord,
  trayId: string,
  time: (at: string) => string,
): string {
  const printed = printedAt(record, trayId);
  if (printed != null) return t('station.print.printed', { time: time(printed) });
  const failed = failedAt(record, trayId);
  return failed == null ? '' : t('station.print.failed', { time: time(failed) });
}

/** A tray's foot at the Pass: Printed or Print failed, which the tray reads out, and Print named for the tray. */
export function PrintFoot({
  record,
  trayId,
  table,
  side,
  line,
  time,
  onPrint,
}: {
  record: PrintRecord;
  trayId: string;
  table: string;
  side: number;
  line: number;
  time: (at: string) => string;
  onPrint: () => void;
}) {
  const { t } = useTranslation();
  const printed = printedAt(record, trayId);
  const failed = failedAt(record, trayId);
  return (
    <View style={styles.foot}>
      <View style={styles.status} {...hidden}>
        {printed != null && (
          <View style={styles.printed} testID={`station.printed.${trayId}`}>
            <Glyph paths={PRINTER} ink={tokens.colorInkSecondary} side={18} />
            <Text size={line} weight="semibold" style={styles.secondary} accessible={false}>
              {t('station.print.printed', { time: time(printed) })}
            </Text>
          </View>
        )}
        {failed != null && (
          <View style={styles.failed} testID={`station.failed.${trayId}`}>
            <Glyph paths={WARN} ink={tokens.colorBroken} side={20} />
            <Text size={line} weight="bold" style={styles.shrink} accessible={false}>
              {t('station.print.failed', { time: time(failed) })}
            </Text>
          </View>
        )}
      </View>
      <Pill
        label={t('station.print.print')}
        paths={PRINTER}
        side={side}
        accessibilityLabel={t('station.print.printSaid', { table })}
        onPress={onPrint}
        testID={`station.print.${trayId}`}
      />
    </View>
  );
}

function Option({
  on,
  off,
  title,
  sub,
  onPress,
  testID,
}: {
  on: boolean;
  off: boolean;
  title: string;
  sub: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="radio"
      accessibilityState={{ checked: on, disabled: off }}
      accessibilityLabel={sub === '' ? title : `${title} ${sub}`}
      style={[styles.option, on && styles.optionOn, off && styles.optionOff]}
      testID={testID}
    >
      <RadioMark on={on} />
      <View style={styles.grow}>
        <Text
          size={17}
          weight="semibold"
          style={off ? styles.secondary : undefined}
          accessible={false}
        >
          {title}
        </Text>
        {sub !== '' && (
          <Text size={15} style={styles.secondary} accessible={false}>
            {sub}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

/** Print tickets: Not printed yet, chosen unless none is left, or every tray here again. */
export function TicketsPanel({
  c,
  here,
  roll,
  staleAt,
  phone,
  onWhich,
  onPrint,
  onCancel,
}: {
  c: Choices<{ id: string }>;
  here: number;
  roll: Roll;
  staleAt: string | null;
  phone: boolean;
  onWhich: (which: Which) => void;
  onPrint: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const unprintedSub = c.noneLeft
    ? t('station.print.noneLeft')
    : c.failed > 0
      ? t('station.print.includesFailed', { count: c.failed })
      : '';
  const go = (
    <PrimaryButton
      label={t('station.print.printN', { count: c.chosen.length })}
      onPress={onPrint}
      testID="station.tickets.print"
    />
  );
  const keep = (
    <QuietButton
      label={t('station.print.cancel')}
      onPress={onCancel}
      testID="station.tickets.cancel"
    />
  );
  return (
    <SheetScrollView
      style={styles.sheetScroll}
      contentContainerStyle={[styles.sheet, phone && styles.sheetPhone]}
    >
      <Text size={22} weight="bold" accessibilityRole="header">
        {t('station.print.printTickets')}
      </Text>
      <Text size={15} weight="semibold" style={styles.secondary}>
        {t('station.print.which')}
      </Text>
      <View accessibilityRole="radiogroup" style={styles.options}>
        <Option
          on={c.which === 'unprinted'}
          off={c.noneLeft}
          title={
            c.noneLeft
              ? t('station.print.notPrintedNone')
              : t('station.print.notPrintedYet', { count: c.unprinted.length })
          }
          sub={unprintedSub}
          onPress={() => onWhich('unprinted')}
          testID="station.tickets.unprinted"
        />
        <Option
          on={c.which === 'all'}
          off={false}
          title={t('station.print.all', { count: here })}
          sub={t('station.print.allAgain')}
          onPress={() => onWhich('all')}
          testID="station.tickets.all"
        />
      </View>
      {staleAt != null && (
        <View style={styles.stale} testID="station.tickets.stale">
          <View style={styles.ring} />
          <Text size={15} style={styles.grow}>
            {t('station.print.stale', { time: staleAt })}
          </Text>
        </View>
      )}
      <Text size={14} style={styles.secondary}>
        {t('station.print.opens', { roll })}
      </Text>
      <SheetActions>
        {phone ? go : keep}
        {phone ? keep : go}
      </SheetActions>
    </SheetScrollView>
  );
}

/** Printing for this device: the paper roll, and on iOS Print new trays with its printer; on Android one line in its place. */
export function PrintingPanel({
  settings,
  ios,
  pickerClosed,
  networkRefused,
  phone,
  side,
  onRoll,
  onSwitch,
  onChange,
  onSettings,
  onClose,
}: {
  settings: PrintSettings;
  ios: boolean;
  pickerClosed: boolean;
  networkRefused: boolean;
  phone: boolean;
  side: number;
  onRoll: (roll: Roll) => void;
  onSwitch: () => void;
  onChange: () => void;
  onSettings: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const title = t('station.print.autoTitle');
  return (
    <SheetScrollView
      style={styles.sheetScroll}
      contentContainerStyle={[styles.sheet, phone && styles.sheetPhone]}
    >
      <Text size={22} weight="bold" accessibilityRole="header">
        {t('station.print.printing')}
      </Text>
      <Text size={15} style={styles.secondary}>
        {t('station.print.thisDevice')}
      </Text>
      <Text size={17} weight="bold">
        {t('station.print.paperRoll')}
      </Text>
      <View accessibilityRole="radiogroup" style={styles.rolls}>
        {(['80', '58'] as const).map((roll) => (
          <Pressable
            key={roll}
            onPress={() => onRoll(roll)}
            accessibilityRole="radio"
            accessibilityState={{ checked: settings.roll === roll }}
            accessibilityLabel={t('station.print.roll', { roll })}
            style={[
              styles.roll,
              { minHeight: side, borderRadius: side / 2 },
              settings.roll === roll && styles.optionOn,
            ]}
            testID={`station.roll.${roll}`}
          >
            <RadioMark on={settings.roll === roll} />
            <Text size={16} weight="semibold" accessible={false}>
              {t('station.print.roll', { roll })}
            </Text>
          </Pressable>
        ))}
      </View>
      {ios ? (
        <View style={styles.part}>
          <View style={styles.switchRow}>
            <View style={styles.switchWords}>
              <Text size={17} weight="bold">
                {title}
              </Text>
              <Text size={15} style={styles.secondary}>
                {t('station.print.autoHint')}
              </Text>
            </View>
            <OnOffSwitch
              on={settings.auto}
              words={{ on: t('station.print.on'), off: t('station.print.off') }}
              label={title}
              onChange={onSwitch}
              testID="station.print.auto"
            />
          </View>
          {networkRefused && (
            <View style={styles.refused} testID="station.print.networkRefused">
              <Text size={15} weight="bold" style={styles.refusedWords}>
                {t('station.print.networkRefused')}
              </Text>
              <SecondaryButton
                label={t('station.print.openSettings')}
                onPress={onSettings}
                tall={phone}
                testID="station.print.openSettings"
              />
            </View>
          )}
          {settings.printer == null ? (
            <Text
              size={15}
              weight={pickerClosed ? 'bold' : 'regular'}
              style={pickerClosed ? undefined : styles.secondary}
              testID="station.print.noPrinter"
            >
              {t(pickerClosed ? 'station.print.pickerClosed' : 'station.print.asksForPrinter')}
            </Text>
          ) : (
            <View style={styles.printer}>
              <Glyph paths={PRINTER} ink={tokens.colorInkSecondary} side={20} />
              <View style={styles.printerName}>
                <Text size={13} weight="semibold" style={styles.secondary}>
                  {t('station.print.printer')}
                </Text>
                <Text size={17} weight="semibold" testID="station.print.printerName">
                  {settings.printer.name}
                </Text>
              </View>
              <SecondaryButton
                label={t('station.print.changePrinter')}
                onPress={onChange}
                tall={phone}
                testID="station.print.change"
              />
            </View>
          )}
        </View>
      ) : (
        <View style={[styles.part, styles.androidLine]} testID="station.print.needsIos">
          <Glyph paths={GLYPH.info} ink={tokens.colorInkSecondary} side={22} circle />
          <View style={styles.grow}>
            <Text size={17} weight="bold">
              {title}
            </Text>
            <Text size={16}>{t('station.print.needsIos')}</Text>
          </View>
        </View>
      )}
      <QuietButton
        label={t('station.print.close')}
        onPress={onClose}
        testID="station.printing.close"
      />
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  pressed: { opacity: tokens.opacityPressed },
  controls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceMd,
    marginTop: tokens.spaceSm,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  pillOff: { backgroundColor: tokens.colorInset, borderColor: tokens.colorInsetBorder },
  autoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    minHeight: 32,
    paddingHorizontal: tokens.spaceMd,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorAccentTint,
  },
  foot: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingTop: tokens.spaceMd,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  status: { flexGrow: 1, flexBasis: 150, minWidth: 0 },
  printed: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm, minHeight: 36 },
  failed: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    minHeight: 40,
    paddingHorizontal: tokens.spaceMd,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: tokens.colorBroken,
    borderRadius: tokens.radiusRow,
  },
  sheetScroll: { flexShrink: 1 },
  sheet: { gap: tokens.spaceLg, padding: tokens.space3xl },
  sheetPhone: { padding: tokens.spaceXl },
  options: { gap: tokens.spaceMd },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceLg,
    minHeight: 64,
    padding: tokens.spacePillEnd,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    borderRadius: tokens.radiusInset,
  },
  optionOn: { borderWidth: 2, borderColor: tokens.colorAccent },
  optionOff: {
    borderStyle: 'dashed',
    borderColor: tokens.colorMarkEmpty,
    backgroundColor: tokens.colorInset,
  },
  stale: {
    flexDirection: 'row',
    gap: tokens.spaceMd,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAttentionTint,
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
  },
  ring: {
    width: 12,
    height: 12,
    marginTop: 4,
    borderRadius: 6,
    borderWidth: 3,
    borderColor: tokens.colorAttention,
  },
  rolls: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  roll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
  },
  part: {
    gap: tokens.spaceLg,
    paddingTop: tokens.spaceXl,
    borderTopWidth: 1,
    borderTopColor: tokens.colorInsetBorder,
  },
  switchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: tokens.spaceLg,
  },
  switchWords: { flexGrow: 1, flexBasis: 200, minWidth: 0, gap: tokens.spaceXs },
  printer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceLg,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
  },
  printerName: { flexGrow: 1, flexBasis: 140, minWidth: 0 },
  refused: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceLg },
  refusedWords: { flexGrow: 1, flexBasis: 200, minWidth: 0 },
  androidLine: { flexDirection: 'row', alignItems: 'flex-start' },
});
