import { type Ref, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { PrimaryButton, QuietButton, SecondaryButton } from '../../components/Buttons.tsx';
import { OnOffSwitch } from '../../components/OnOffSwitch.tsx';
import { RadioMark } from '../../components/RadioMark.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { SheetActions, SheetScrollView } from '../../components/Sheet.tsx';
import { Text } from '../../components/Text.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { tokens } from '../../theme/tokens.ts';
import { NewWords } from '../pass/PassParts.tsx';
import { Glyph } from '../queue/QueueParts.tsx';
import {
  PRINTERS,
  PRINT_WORDS as W,
  type PassWorld,
  type PrintState,
  type Roll,
  STAND_IN,
  type Which,
  choices,
  dialogueTrays,
  failedAt,
  printedAt,
  ticketOf,
  ticketsOff,
} from './printModel.ts';
import { GLYPH } from './StationParts.tsx';
import type { Tray } from './stationModel.ts';
import { TrayTicket } from './TrayTicket.tsx';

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
      accessibilityLabel={accessibilityLabel}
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
  w,
  side,
  ticketsRef,
  printingRef,
  onTickets,
  onPrinting,
}: {
  w: PassWorld;
  side: number;
  ticketsRef: Ref<ViewInstance>;
  printingRef: Ref<ViewInstance>;
  onTickets: () => void;
  onPrinting: () => void;
}) {
  const p = w.print;
  return (
    <View style={styles.controls}>
      <Pill
        ref={ticketsRef}
        label={W.printTickets}
        paths={PRINTER}
        side={side}
        off={ticketsOff(w)}
        onPress={onTickets}
        testID="station.print.tickets"
      />
      <Pill
        ref={printingRef}
        label={W.printing}
        paths={SLIDERS}
        side={side}
        onPress={onPrinting}
        testID="station.print.printing"
      />
      {p.platform === 'ios' && p.auto && (
        <View style={styles.autoChip} testID="station.print.autoOn">
          <Glyph paths={PRINTER} ink={tokens.colorAccentText} side={16} />
          <Text size={14} weight="semibold" style={styles.accent}>
            {W.autoOn}
          </Text>
        </View>
      )}
    </View>
  );
}

/** What a tray says of its ticket, read as part of the tray. */
export function printNote(p: PrintState, id: string): string {
  const printed = printedAt(p, id);
  const failed = failedAt(p, id);
  if (printed != null) return `. ${W.printed(printed)}`;
  return failed == null ? '' : `. ${W.failed(failed)}`;
}

/** A tray's foot at the Pass: Printed or Print failed, which the tray reads out, and Print named for the tray. */
export function PrintFoot({
  p,
  tray,
  side,
  line,
  onPrint,
}: {
  p: PrintState;
  tray: Tray;
  side: number;
  line: number;
  onPrint: (from: ViewInstance | null) => void;
}) {
  const own = useRef<ViewInstance | null>(null);
  const printed = printedAt(p, tray.id);
  const failed = failedAt(p, tray.id);
  return (
    <View style={styles.foot}>
      <View style={styles.status} {...hidden}>
        {printed != null && (
          <View style={styles.printed} testID={`station.printed.${tray.id}`}>
            <Glyph paths={PRINTER} ink={tokens.colorInkSecondary} side={18} />
            <Text size={line} weight="semibold" style={styles.secondary} accessible={false}>
              {W.printed(printed)}
            </Text>
          </View>
        )}
        {failed != null && (
          <View style={styles.failed} testID={`station.failed.${tray.id}`}>
            <Glyph paths={WARN} ink={tokens.colorBroken} side={20} />
            <Text size={line} weight="bold" style={styles.shrink} accessible={false}>
              {W.failed(failed)}
            </Text>
          </View>
        )}
      </View>
      <Pill
        ref={own}
        label={W.print}
        paths={PRINTER}
        side={side}
        accessibilityLabel={W.printAria(tray.label)}
        onPress={() => onPrint(own.current)}
        testID={`station.print.${tray.id}`}
      />
    </View>
  );
}

function Heading({ words }: { words: string }) {
  return (
    <Text size={22} weight="bold" accessibilityRole="header">
      {words}
    </Text>
  );
}

function Said({ words, size = 15 }: { words: string; size?: number }) {
  return (
    <View style={styles.said}>
      <Text size={size} style={styles.secondary}>
        {words}
      </Text>
      <NewWords />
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
  w,
  phone,
  onWhich,
  onPrint,
  onCancel,
}: {
  w: PassWorld;
  phone: boolean;
  onWhich: (which: Which) => void;
  onPrint: () => void;
  onCancel: () => void;
}) {
  const c = choices(w);
  const unprintedSub = c.noneLeft ? W.noneLeft : c.failed > 0 ? W.includesFailed(c.failed) : '';
  const go = (
    <PrimaryButton
      label={W.printN(c.chosen.length)}
      onPress={onPrint}
      testID="station.tickets.print"
    />
  );
  const keep = <QuietButton label={W.cancel} onPress={onCancel} testID="station.tickets.cancel" />;
  return (
    <SheetScrollView
      style={styles.sheetScroll}
      contentContainerStyle={[styles.sheet, phone && styles.sheetPhone]}
    >
      <Heading words={W.printTickets} />
      <View style={styles.said}>
        <Text size={15} weight="semibold" style={styles.secondary}>
          {W.which}
        </Text>
        <NewWords />
      </View>
      <View accessibilityRole="radiogroup" style={styles.options}>
        <Option
          on={c.which === 'unprinted'}
          off={c.noneLeft}
          title={c.noneLeft ? W.notPrintedNone : W.notPrintedYet(c.unprinted.length)}
          sub={unprintedSub}
          onPress={() => onWhich('unprinted')}
          testID="station.tickets.unprinted"
        />
        <Option
          on={c.which === 'all'}
          off={false}
          title={W.all(c.here.length)}
          sub={W.allAgain}
          onPress={() => onWhich('all')}
          testID="station.tickets.all"
        />
      </View>
      {!w.s.online && (
        <View style={styles.stale}>
          <View style={styles.ring} />
          <View style={styles.grow}>
            <Text size={15}>{W.stale(w.s.asOf)}</Text>
            <NewWords />
          </View>
        </View>
      )}
      <Said words={W.opens(w.print.roll)} size={14} />
      <SheetActions>
        {phone ? go : keep}
        {phone ? keep : go}
      </SheetActions>
    </SheetScrollView>
  );
}

/** Printing for this device: the paper roll, and on iOS Print new trays with its printer; on Android one line in its place. */
export function PrintingPanel({
  w,
  phone,
  side,
  onRoll,
  onSwitch,
  onChange,
  onPick,
  onPickerCancel,
  onAllow,
  onDontAllow,
  onSettings,
  onClose,
}: {
  w: PassWorld;
  phone: boolean;
  side: number;
  onRoll: (roll: Roll) => void;
  onSwitch: () => void;
  onChange: () => void;
  onPick: (name: string) => void;
  onPickerCancel: () => void;
  onAllow: () => void;
  onDontAllow: () => void;
  onSettings: () => void;
  onClose: () => void;
}) {
  const p = w.print;
  if (p.picker != null) {
    return <Picker current={p.printer} phone={phone} onPick={onPick} onCancel={onPickerCancel} />;
  }
  if (p.networkPrompt) {
    return <NetworkPrompt phone={phone} onAllow={onAllow} onDontAllow={onDontAllow} />;
  }
  return (
    <SheetScrollView
      style={styles.sheetScroll}
      contentContainerStyle={[styles.sheet, phone && styles.sheetPhone]}
    >
      <Heading words={W.printing} />
      <Said words={W.thisDevice} />
      <Text size={17} weight="bold">
        {W.paperRoll}
      </Text>
      <View accessibilityRole="radiogroup" style={styles.rolls}>
        {(['80', '58'] as const).map((roll) => (
          <Pressable
            key={roll}
            onPress={() => onRoll(roll)}
            accessibilityRole="radio"
            accessibilityState={{ checked: p.roll === roll }}
            style={[
              styles.roll,
              { minHeight: side, borderRadius: side / 2 },
              p.roll === roll && styles.optionOn,
            ]}
            testID={`station.roll.${roll}`}
          >
            <RadioMark on={p.roll === roll} />
            <Text size={16} weight="semibold" accessible={false}>
              {W.roll(roll)}
            </Text>
          </Pressable>
        ))}
      </View>
      {p.platform === 'ios' ? (
        <View style={styles.part}>
          <View style={styles.switchRow}>
            <View style={styles.switchWords}>
              <Text size={17} weight="bold">
                {W.autoTitle}
              </Text>
              <Text size={15} style={styles.secondary}>
                {W.autoHint}
              </Text>
              <NewWords />
            </View>
            <OnOffSwitch
              on={p.auto}
              words={{ on: W.on, off: W.off }}
              label={W.autoTitle}
              onChange={onSwitch}
              testID="station.print.auto"
            />
          </View>
          {p.networkRefused && (
            <View style={styles.refused} testID="station.print.networkRefused">
              <View style={styles.refusedWords}>
                <Text size={15} weight="bold">
                  {W.networkRefused}
                </Text>
                <NewWords />
              </View>
              <SecondaryButton
                label={W.openSettings}
                onPress={onSettings}
                tall={phone}
                testID="station.print.openSettings"
              />
            </View>
          )}
          {p.printer == null ? (
            <View style={styles.said}>
              <Text
                size={15}
                weight={p.pickerClosed ? 'bold' : 'regular'}
                style={p.pickerClosed ? undefined : styles.secondary}
              >
                {p.pickerClosed ? W.pickerClosed : W.asksForPrinter}
              </Text>
              <NewWords />
            </View>
          ) : (
            <View style={styles.printer}>
              <Glyph paths={PRINTER} ink={tokens.colorInkSecondary} side={20} />
              <View style={styles.printerName}>
                <Text size={13} weight="semibold" style={styles.secondary}>
                  {W.printer}
                </Text>
                <Text size={17} weight="semibold">
                  {p.printer}
                </Text>
              </View>
              <SecondaryButton
                label={W.changePrinter}
                onPress={onChange}
                tall={phone}
                testID="station.print.change"
              />
            </View>
          )}
        </View>
      ) : (
        <View style={[styles.part, styles.androidLine]}>
          <Glyph paths={GLYPH.info} ink={tokens.colorInkSecondary} side={22} circle />
          <View style={styles.grow}>
            <Text size={17} weight="bold">
              {W.autoTitle}
            </Text>
            <Text size={16}>{W.needsIos}</Text>
            <NewWords />
          </View>
        </View>
      )}
      <QuietButton label={W.close} onPress={onClose} testID="station.printing.close" />
    </SheetScrollView>
  );
}

function StandIn({ caption, children }: { caption: string; children: React.ReactNode }) {
  return (
    <View style={styles.standIn} testID="station.standIn">
      <View style={styles.caption}>
        <Text size={12} weight="semibold" style={[styles.secondary, styles.caps]}>
          {caption}
        </Text>
      </View>
      {children}
    </View>
  );
}

/** iOS's AirPrint printer picker, as a plain stand-in: the demo cannot open the real one. */
function Picker({
  current,
  phone,
  onPick,
  onCancel,
}: {
  current: string | null;
  phone: boolean;
  onPick: (name: string) => void;
  onCancel: () => void;
}) {
  const heading = useRef<ViewInstance | null>(null);
  useEffect(() => {
    const t = setTimeout(() => moveScreenReaderFocus(heading.current), SETTLED_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <SheetScrollView
      style={styles.sheetScroll}
      contentContainerStyle={[styles.sheet, phone && styles.sheetPhone]}
    >
      <StandIn caption={STAND_IN.picker}>
        <View ref={heading} accessible accessibilityRole="header" style={styles.pickHead}>
          <Text size={17} weight="bold">
            {W.printer}
          </Text>
        </View>
        {PRINTERS.map((name) => (
          <Pressable
            key={name}
            onPress={() => onPick(name)}
            accessibilityRole="button"
            accessibilityLabel={current === name ? `${name}, ${W.chosen}` : name}
            style={styles.pickRow}
            testID={`station.pick.${name}`}
          >
            <Glyph paths={PRINTER} ink={tokens.colorInkSecondary} side={18} />
            <Text size={17} style={styles.grow} accessible={false}>
              {name}
            </Text>
            {current === name && (
              <Text size={14} style={styles.secondary} accessible={false}>
                {W.chosen}
              </Text>
            )}
          </Pressable>
        ))}
        <Pressable
          onPress={onCancel}
          accessibilityRole="button"
          style={styles.pickCancel}
          testID="station.pick.cancel"
        >
          <Text size={17} weight="semibold" accessible={false}>
            {W.cancel}
          </Text>
        </Pressable>
      </StandIn>
    </SheetScrollView>
  );
}

/** iOS's local network prompt, as a plain stand-in with the app's purpose string: the demo cannot raise the real one. */
function NetworkPrompt({
  phone,
  onAllow,
  onDontAllow,
}: {
  phone: boolean;
  onAllow: () => void;
  onDontAllow: () => void;
}) {
  const heading = useRef<ViewInstance | null>(null);
  useEffect(() => {
    const t = setTimeout(() => moveScreenReaderFocus(heading.current), SETTLED_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <SheetScrollView
      style={styles.sheetScroll}
      contentContainerStyle={[styles.sheet, phone && styles.sheetPhone]}
    >
      <StandIn caption={STAND_IN.network}>
        <View style={styles.dialogueHead}>
          <View ref={heading} accessible accessibilityRole="header">
            <Text size={17} weight="bold">
              {STAND_IN.networkAsk}
            </Text>
          </View>
          <Text size={15}>{STAND_IN.networkWhy}</Text>
        </View>
        <View style={styles.dialogueActions}>
          <SheetActions>
            <SecondaryButton
              label={STAND_IN.dontAllow}
              onPress={onDontAllow}
              stacked={phone}
              testID="station.network.dontAllow"
            />
            <SecondaryButton
              label={STAND_IN.allow}
              onPress={onAllow}
              stacked={phone}
              testID="station.network.allow"
            />
          </SheetActions>
        </View>
      </StandIn>
    </SheetScrollView>
  );
}

/** The device's print dialogue, as a plain stand-in with the tickets it prints: Print records Printed {time}, Cancel nothing. */
export function PrintDialogue({
  w,
  phone,
  onPrint,
  onCancel,
}: {
  w: PassWorld;
  phone: boolean;
  onPrint: () => void;
  onCancel: () => void;
}) {
  const trays = dialogueTrays(w);
  const go = (
    <SecondaryButton
      label={W.print}
      onPress={onPrint}
      stacked={phone}
      testID="station.dialogue.print"
    />
  );
  const keep = (
    <SecondaryButton
      label={W.cancel}
      onPress={onCancel}
      stacked={phone}
      testID="station.dialogue.cancel"
    />
  );
  return (
    <SheetScrollView
      style={styles.sheetScroll}
      contentContainerStyle={[styles.sheet, phone && styles.sheetPhone]}
    >
      <StandIn caption={STAND_IN.dialogue[w.print.platform]}>
        <View style={styles.dialogueHead}>
          <Text size={17} weight="bold" accessibilityRole="header">
            {STAND_IN.what(trays.map((t) => t.label))}
          </Text>
          <Text size={15} style={styles.secondary}>
            {STAND_IN.paper(w.print.roll)}
          </Text>
        </View>
        <View style={styles.tickets}>
          {trays.map((t) => (
            <TrayTicket key={t.id} ticket={ticketOf(w.s, t)} roll={w.print.roll} />
          ))}
        </View>
        <View style={styles.dialogueActions}>
          <SheetActions>
            {phone ? go : keep}
            {phone ? keep : go}
          </SheetActions>
        </View>
      </StandIn>
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  caps: { textTransform: 'uppercase', letterSpacing: 0.7 },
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
  said: { gap: tokens.spaceXs },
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
  refusedWords: { flexGrow: 1, flexBasis: 200, minWidth: 0, gap: tokens.spaceXs },
  refused: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceLg,
  },
  androidLine: { flexDirection: 'row', alignItems: 'flex-start' },
  standIn: {
    backgroundColor: tokens.colorCard,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: tokens.colorFieldBorder,
    borderRadius: tokens.radiusCardPhone,
    overflow: 'hidden',
  },
  caption: {
    paddingVertical: tokens.spaceMd,
    paddingHorizontal: tokens.spaceXl,
    backgroundColor: tokens.colorInset,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorInsetBorder,
  },
  pickHead: { alignItems: 'center', paddingTop: tokens.spaceXl, paddingBottom: tokens.spaceXs },
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    minHeight: 52,
    marginHorizontal: tokens.spaceLg,
    paddingHorizontal: tokens.spaceLg,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorInsetBorder,
  },
  pickCancel: {
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    margin: tokens.spaceLg,
  },
  dialogueHead: {
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceXl,
    paddingTop: tokens.spaceXl,
  },
  tickets: {
    gap: tokens.spaceXl,
    paddingVertical: tokens.spaceXl,
    paddingHorizontal: tokens.spaceLg,
    backgroundColor: tokens.colorInset,
    marginTop: tokens.spaceLg,
  },
  dialogueActions: { padding: tokens.spaceXl },
});
