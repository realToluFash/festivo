import {
  type FloorRead,
  type Freshness,
  type HowItsGoingRead,
  type RunOutGuest,
  type RunOutPanelRead,
  runOutReads,
  runOutTargets,
  tapNow,
} from '@soirely/domain';
import { randomUUID } from 'expo-crypto';
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '../api.ts';
import {
  type BulkRow,
  type ChangedGuest,
  askCountLine,
  bulkRows,
  confirmNote,
  confirmTitle,
  guestFlags,
  guestOptions,
  guestSaid,
  nowLine,
  refusalOf,
  runOutItem,
  whereLine,
} from '../kit/runOutWords.ts';
import { useLayout } from '../layout/useLayout.ts';
import { glide } from '../motion.ts';
import { useReducedMotion } from '../reducedMotion.ts';
import { tokens } from '../theme/tokens.ts';
import { useModalOpen } from '../updateRequired.ts';
import { useOpenSheet } from '../openSheets.ts';
import { PrimaryButton, SecondaryButton } from './Buttons.tsx';
import { EscapeAsBack } from './EscapeAsBack.tsx';
import { Strip, clock } from './FloorScreen.tsx';
import { Glyph } from './Glyph.tsx';
import { SETTLED_MS } from './Screen.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from './screenReaderFocus.ts';
import { useFocusBack, useWindowTurn } from './Sheet.tsx';
import { Text, type TextHandle } from './Text.tsx';

const DOCK = 520;

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

interface Shown {
  eventId: string;
  courseId: string;
  item: string;
  name: string;
  waiting: number;
  read: RunOutPanelRead | null;
  asOf: Date | null;
}

export function useRunOutChoice({
  eventId,
  freshness,
  source,
  onRefused,
  onSaid,
  onChanged,
}: {
  eventId: string;
  freshness: Freshness;
  source: FloorRead | HowItsGoingRead | null;
  onRefused: (line: string, offline: boolean) => void;
  onSaid: (words: string) => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const [opened, setShown] = useState<Shown | null>(null);
  const shown = opened?.eventId === eventId ? opened : null;
  const opener = useRef<ViewInstance | null>(null);
  const latestRead = useRef(0);
  const online = freshness.state !== 'noConnection';
  const reads = useMemo(
    () => runOutReads(({ courseId, item }) => api.runOutChoices(eventId, courseId, item)),
    [eventId],
  );

  useEffect(() => {
    reads.warm(runOutTargets(source), online);
  }, [reads, source, online]);

  useEffect(
    () => () => {
      latestRead.current++;
    },
    [reads],
  );

  async function open(
    courseId: string,
    item: { key: string; name: string; waiting: number },
    from: ViewInstance | null,
  ): Promise<void> {
    const request = ++latestRead.current;
    try {
      const snapshot = await reads.open({ courseId, item: item.key }, online);
      if (request !== latestRead.current) return;
      opener.current = from;
      setShown({
        eventId,
        courseId,
        item: item.key,
        name: item.name,
        waiting: item.waiting,
        read: snapshot?.read ?? null,
        asOf: snapshot?.asOf ?? null,
      });
    } catch (error) {
      if (request === latestRead.current)
        onRefused(refusalOf(t, error, { item: item.name, guest: null }).line, !online);
    }
  }

  const reread = useCallback(
    async (fresh = false): Promise<'shown' | 'gone'> => {
      const was = shown;
      if (was == null) return 'gone';
      if (!online) return 'shown';
      const request = ++latestRead.current;
      try {
        const snapshot = await reads.read(was, fresh);
        if (request === latestRead.current) setShown({ ...was, ...snapshot });

        return 'shown';
      } catch (error) {
        if (request !== latestRead.current) return 'shown';
        if (!refusalOf(t, error, { item: '', guest: null }).gone) return 'shown';
        reads.forget(was);
        setShown(null);
        onSaid(
          t('service.going.runOut.saidAvailable', {
            item: was.read == null ? was.name : runOutItem(t, was.read),
          }),
        );

        return 'gone';
      }
    },
    [online, onSaid, reads, shown, t],
  );

  return {
    open,
    panel: {
      eventId,
      shown,
      freshness,
      opener,
      reread,
      onAvailable: () => {
        if (shown != null) reads.forget(shown);
      },
      onClose: () => {
        latestRead.current++;
        setShown(null);
      },
      onSaid,
      onChanged,
    },
  };
}

type Step = { kind: 'confirm'; row: BulkRow } | { kind: 'choose'; guest: string } | null;

/** The choice panel: docked at 520 on a tablet, a full-height sheet on a phone; its confirmation and Choose for… sit in the same window, as iOS holds one at a time. */
export function RunOutPanel({
  eventId,
  shown: panel,
  freshness,
  opener,
  stamp,
  reread,
  onClose,
  onAvailable,
  onSaid,
  onChanged,
}: {
  eventId: string;
  shown: Shown | null;
  freshness: Freshness;
  opener: RefObject<ViewInstance | null>;
  /** The page's read: each new one reads the panel again, so it stays as live as the page. */
  stamp: unknown;
  reread: (fresh?: boolean) => Promise<'shown' | 'gone'>;
  onClose: () => void;
  onAvailable: () => void;
  onSaid: (words: string) => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const open = panel != null;
  const phone = useLayout().kind === 'phone';
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { shown, gone } = useWindowTurn(useModalOpen(open));
  useOpenSheet(open, onClose);
  const heading = useRef<TextHandle | null>(null);
  const inner = useRef<ViewInstance | null>(null);
  const [away] = useState(() => new Animated.Value(1));
  const [step, setStep] = useState<Step>(null);
  const [refused, setRefused] = useState('');
  const [busy, setBusy] = useState(false);
  const rereadNow = useRef(reread);
  const lastStamp = useRef(stamp);
  const connected = freshness.state !== 'noConnection';
  const wasConnected = useRef(connected);
  useFocusBack(open, opener);

  useEffect(() => {
    rereadNow.current = reread;
  });

  useEffect(() => {
    const reconnected = connected && !wasConnected.current;
    wasConnected.current = connected;
    if (lastStamp.current === stamp && !reconnected) return;
    lastStamp.current = stamp;
    if (reconnected) setRefused('');
    if (open && connected) void rereadNow.current();
  }, [stamp, open, connected]);

  useEffect(() => {
    if (!shown) return;
    away.setValue(reduced ? 0 : 1);
    if (!reduced) glide(away, 0, tokens.motionSlow).start();
  }, [shown, reduced, away]);

  const remember = (ref: ViewInstance | null) => {
    inner.current = ref;
  };
  const backTo = useCallback((): ScreenReaderTarget | null => inner.current ?? heading.current, []);

  const close = () => {
    setStep(null);
    setRefused('');
    onClose();
  };

  function refuse(line: string): void {
    setRefused(line);
    onSaid(line);
  }

  function offline(kind: 'replace' | 'markAvailable' | 'ask', item: string): boolean {
    const now = tapNow(kind, freshness);
    if (now === 'send') return false;
    setStep(null);
    refuse(
      now === 'keep'
        ? t('service.going.failed')
        : t(now.refused ?? 'service.going.failed', { item }),
    );

    return true;
  }

  async function ask(read: RunOutPanelRead, guest: RunOutGuest | null): Promise<void> {
    if (panel == null || busy) return;
    const item = runOutItem(t, read);
    if (offline('ask', item)) return;
    setBusy(true);
    try {
      await api.askRunOut(
        eventId,
        panel.courseId,
        { item: panel.item, guest: guest?.guestId ?? null },
        randomUUID(),
      );
      setStep(null);
      setRefused('');
      onSaid(
        guest == null
          ? t('service.going.runOut.stands')
          : t('service.going.runOut.saidAsking', { name: guest.name }),
      );
    } catch (error) {
      setStep(null);
      const said = refusalOf(t, error, { item, guest: guest?.name ?? null });
      if (said.gone) {
        close();
        onSaid(said.line);
        onChanged();
        return;
      }
      refuse(said.line);
    } finally {
      setBusy(false);
    }
    onChanged();
    await reread(true);
  }

  async function replace(
    read: RunOutPanelRead,
    choice: { with: string | null; guest: RunOutGuest | null },
  ): Promise<void> {
    if (panel == null || busy) return;
    const item = runOutItem(t, read);
    if (offline('replace', item)) return;
    setBusy(true);
    try {
      await api.replaceRunOut(
        eventId,
        panel.courseId,
        { item: panel.item, with: choice.with, guest: choice.guest?.guestId ?? null },
        randomUUID(),
      );
      setStep(null);
      setRefused('');
      const guest = choice.guest;
      const substitute = read.choices.find((one) => one.key === choice.with);
      onSaid(
        guest == null
          ? t('service.going.runOut.stands')
          : substitute == null
            ? t('service.going.runOut.saidWithout', { name: guest.name, item })
            : t('service.going.runOut.saidNow', {
                name: guest.name,
                item: substitute.name ?? t('service.floor.chefsChoice'),
              }),
      );
    } catch (error) {
      setStep(null);
      const said = refusalOf(t, error, { item, guest: choice.guest?.name ?? null });
      if (said.gone) {
        close();
        onSaid(said.line);
        onChanged();
        return;
      }
      refuse(said.line);
    } finally {
      setBusy(false);
    }
    onChanged();
    await reread(true);
  }

  async function markAvailable(): Promise<void> {
    if (panel == null || busy) return;
    if (offline('markAvailable', item)) return;
    setBusy(true);
    try {
      await api.markItemAvailable(eventId, panel.courseId, panel.item, randomUUID());
      onAvailable();
      close();
      onSaid(t('service.going.runOut.saidAvailable', { item }));
    } catch (error) {
      const said = refusalOf(t, error, { item, guest: null });
      if (said.gone) {
        onAvailable();
        close();
        onSaid(said.line);
      } else refuse(said.line);
    } finally {
      setBusy(false);
    }
    onChanged();
  }

  const panelFreshness =
    freshness.state === 'noConnection' && panel?.asOf != null
      ? { ...freshness, asOf: panel.asOf }
      : freshness;
  const read = panel?.read ?? null;
  const item = read == null ? (panel?.name ?? '') : runOutItem(t, read);
  const overlay = read != null && step != null;
  const hit = phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit;
  const station = read?.item.station?.name ?? t('service.going.noStation');

  return (
    <Modal
      visible={shown}
      transparent
      animationType="none"
      supportedOrientations={['portrait', 'landscape']}
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={step == null ? close : () => setStep(null)}
      onShow={() => {
        setTimeout(() => moveScreenReaderFocus(heading.current), SETTLED_MS);
      }}
      onDismiss={gone}
    >
      <EscapeAsBack />
      <View style={[styles.fill, phone ? styles.endPhone : styles.endDock]}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: tokens.scrimDialog }]}
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel={t('service.going.runOut.closePanel')}
          importantForAccessibility={overlay ? 'no-hide-descendants' : 'auto'}
          accessibilityElementsHidden={overlay}
        />
        <Animated.View
          style={[
            styles.panel,
            phone
              ? [styles.panelPhone, { marginTop: insets.top + tokens.spaceSm }]
              : [styles.panelDock, { paddingTop: insets.top, paddingRight: insets.right }],
            {
              transform: [
                phone
                  ? { translateY: Animated.multiply(away, 600) }
                  : { translateX: Animated.multiply(away, DOCK) },
              ],
            },
          ]}
          accessibilityViewIsModal={!overlay}
          accessibilityElementsHidden={overlay}
          importantForAccessibility={overlay ? 'no-hide-descendants' : 'auto'}
          onAccessibilityEscape={close}
          testID="runOut.panel"
        >
          {panel != null && (
            <>
              <View style={styles.head}>
                <View style={[styles.grow, styles.tight]}>
                  <View style={styles.titleRow}>
                    <View {...hidden}>
                      <Glyph name="slash" ink={tokens.colorInk} size={22} />
                    </View>
                    <Text
                      ref={heading}
                      size={phone ? 22 : 24}
                      weight="bold"
                      accessibilityRole="header"
                      style={styles.grow}
                    >
                      {t('service.going.runOut.title', { item })}
                    </Text>
                  </View>
                  {read?.runOut.by != null && (
                    <Text size={14} weight="medium" style={styles.secondary}>
                      {t('service.going.runOut.marked', {
                        name: read.runOut.by.name,
                        station,
                        time: clock(new Date(read.runOut.at)),
                      })}
                    </Text>
                  )}
                </View>
                <Pressable
                  onPress={close}
                  accessibilityRole="button"
                  accessibilityLabel={t('service.going.runOut.close')}
                  style={({ pressed }) => [
                    styles.close,
                    { width: hit, height: hit, borderRadius: hit / 2 },
                    pressed && styles.pressed,
                  ]}
                  testID="runOut.close"
                >
                  <Glyph name="x" ink={tokens.colorInk} size={20} />
                </Pressable>
              </View>
              <ScrollView
                contentContainerStyle={[
                  styles.body,
                  { paddingBottom: insets.bottom + tokens.spaceXl },
                ]}
              >
                <Strip freshness={panelFreshness} />
                <Refusal words={refused} offline={freshness.state === 'noConnection'} />
                {read == null ? (
                  <View style={styles.part} testID="runOut.unloaded">
                    <View style={styles.now}>
                      <View {...hidden}>
                        <Glyph name="slash" ink={tokens.colorInk} size={16} />
                      </View>
                      <Text size={17} weight="bold" accessibilityRole="header" style={styles.grow}>
                        {t('service.going.runOut.waiting', { count: panel.waiting })}
                      </Text>
                    </View>
                    <Text size={15} style={styles.secondary}>
                      {t('service.going.runOut.unloaded')}
                    </Text>
                  </View>
                ) : (
                  <Body
                    read={read}
                    phone={phone}
                    busy={busy}
                    onBulk={(row, ref) => {
                      remember(ref);
                      if (offline(row.ask ? 'ask' : 'replace', runOutItem(t, read))) return;
                      setRefused('');
                      setStep({ kind: 'confirm', row });
                    }}
                    onChoose={(guest, ref) => {
                      remember(ref);
                      if (offline('replace', runOutItem(t, read))) return;
                      setRefused('');
                      setStep({ kind: 'choose', guest });
                    }}
                    onAsk={(guest, ref) => {
                      remember(ref);
                      void ask(read, guest);
                    }}
                  />
                )}
                <View style={[styles.part, styles.sep, styles.foot]}>
                  <SecondaryButton
                    label={t('service.going.runOut.available')}
                    accessibilityLabel={t('service.going.runOut.availableLabel', { item })}
                    stacked={phone}
                    off={busy}
                    onPress={() => void markAvailable()}
                    testID="runOut.available"
                  />
                </View>
              </ScrollView>
            </>
          )}
        </Animated.View>
        {read != null && step != null && (
          <Overlay
            read={read}
            step={step}
            phone={phone}
            busy={busy}
            backTo={backTo}
            onCancel={() => setStep(null)}
            onConfirm={(row) =>
              void (row.ask ? ask(read, null) : replace(read, { with: row.with, guest: null }))
            }
            onPick={(guest, choice) => void replace(read, { with: choice, guest })}
          />
        )}
      </View>
    </Modal>
  );
}

function Body({
  read,
  phone,
  busy,
  onBulk,
  onChoose,
  onAsk,
}: {
  read: RunOutPanelRead;
  phone: boolean;
  busy: boolean;
  onBulk: (row: BulkRow, ref: ViewInstance | null) => void;
  onChoose: (guest: string, ref: ViewInstance | null) => void;
  onAsk: (guest: RunOutGuest, ref: ViewInstance | null) => void;
}) {
  const { t } = useTranslation();
  const count = askCountLine(t, read.asking);
  const hit = phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit;

  return (
    <>
      {count !== '' && (
        <View style={styles.count} accessible testID="runOut.count">
          <View {...hidden}>
            <Glyph name="request" ink={tokens.colorInk} size={18} />
          </View>
          <Text size={15} weight="semibold" style={styles.grow}>
            {count}
          </Text>
        </View>
      )}
      <View style={styles.part}>
        <Text size={17} weight="bold" accessibilityRole="header">
          {t('service.going.runOut.everyone')}
        </Text>
        {bulkRows(t, read).map((row) =>
          row.stands ? (
            <View
              key={row.label}
              style={styles.stands}
              accessible
              testID={`runOut.stands.${row.ask ? 'ask' : (row.with ?? 'without')}`}
            >
              <View {...hidden}>
                <Glyph name="arrow" ink={tokens.colorInk} size={18} />
              </View>
              <View style={[styles.grow, styles.tight]}>
                <Text size={15} weight="bold">
                  {row.label}
                </Text>
                <Text size={14} weight="semibold">
                  {t('service.going.runOut.stands')}
                </Text>
              </View>
            </View>
          ) : (
            <RowButton
              key={row.label}
              label={row.label}
              phone={phone}
              disabled={busy}
              onPress={(ref) => onBulk(row, ref)}
              testID={`runOut.bulk.${row.ask ? 'ask' : (row.with ?? 'without')}`}
            />
          ),
        )}
      </View>
      <View style={styles.part}>
        <Text size={17} weight="bold" accessibilityRole="header">
          {t('service.going.runOut.waitingTitle', { count: read.waiting.length })}
        </Text>
        {read.waiting.length === 0 && (
          <Text size={15} style={styles.secondary}>
            {t('service.going.runOut.nobodyWaiting')}
          </Text>
        )}
        {read.waiting.map((guest) => (
          <GuestRow key={guest.guestId} guest={guest}>
            <View style={phone ? styles.actionsPhone : styles.rowActions}>
              <ChooseFor guest={guest} phone={phone} onPress={onChoose} />
              {guest.askedAt != null ? (
                <View
                  style={[styles.asking, { minHeight: hit }]}
                  accessible
                  testID={`runOut.asking.${guest.guestId}`}
                >
                  <View {...hidden}>
                    <Glyph name="request" ink={tokens.colorInk} size={16} />
                  </View>
                  <Text size={15} weight="semibold">
                    {t('service.going.runOut.asking')}
                  </Text>
                </View>
              ) : (
                <AskOne guest={guest} phone={phone} disabled={busy} onPress={onAsk} />
              )}
            </View>
          </GuestRow>
        ))}
      </View>
      {read.changed.length > 0 && (
        <View style={styles.part}>
          <Text size={17} weight="bold" accessibilityRole="header">
            {t('service.going.runOut.changed')}
          </Text>
          {read.changed.map((guest) => (
            <GuestRow key={guest.guestId} guest={guest}>
              <View style={styles.now}>
                <View {...hidden}>
                  <Glyph name="arrow" ink={tokens.colorAccentText} size={16} />
                </View>
                <Text size={15} weight="semibold" testID={`runOut.now.${guest.guestId}`}>
                  {nowLine(t, read, guest)}
                </Text>
              </View>
              {guest.canChoose && <ChooseFor guest={guest} phone={phone} onPress={onChoose} />}
            </GuestRow>
          ))}
        </View>
      )}
    </>
  );
}

function ChooseFor({
  guest,
  phone,
  onPress,
}: {
  guest: RunOutGuest;
  phone: boolean;
  onPress: (guest: string, ref: ViewInstance | null) => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<ViewInstance | null>(null);

  return (
    <SecondaryButton
      ref={ref}
      label={t('service.going.runOut.chooseFor', { name: guest.name })}
      stacked={phone}
      onPress={() => onPress(guest.guestId, ref.current)}
      testID={`runOut.choose.${guest.guestId}`}
    />
  );
}

function AskOne({
  guest,
  phone,
  disabled,
  onPress,
}: {
  guest: RunOutGuest;
  phone: boolean;
  disabled: boolean;
  onPress: (guest: RunOutGuest, ref: ViewInstance | null) => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<ViewInstance | null>(null);

  return (
    <SecondaryButton
      ref={ref}
      label={t('service.going.runOut.askOne', { name: guest.name })}
      stacked={phone}
      off={disabled}
      onPress={() => onPress(guest, ref.current)}
      testID={`runOut.ask.${guest.guestId}`}
    />
  );
}

function RowButton({
  label,
  phone,
  disabled = false,
  onPress,
  testID,
}: {
  label: string;
  phone: boolean;
  disabled?: boolean;
  onPress: (ref: ViewInstance | null) => void;
  testID: string;
}) {
  const ref = useRef<ViewInstance | null>(null);

  return (
    <Pressable
      ref={ref}
      onPress={() => onPress(ref.current)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.row,
        { minHeight: phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit },
        pressed && styles.pressed,
      ]}
      testID={testID}
    >
      <Text size={15} weight="semibold">
        {label}
      </Text>
    </Pressable>
  );
}

function GuestRow({ guest, children }: { guest: RunOutGuest; children: ReactNode }) {
  const { t } = useTranslation();

  return (
    <View style={[styles.guest, styles.sep]} testID={`runOut.guest.${guest.guestId}`}>
      <View style={styles.tight} accessible accessibilityLabel={guestSaid(t, guest)}>
        <Text size={16} weight="semibold">
          {guest.name}
        </Text>
        <Text size={14} weight="medium" style={styles.secondary}>
          {whereLine(t, guest)}
        </Text>
        <FlagLines guest={guest} />
      </View>
      {children}
    </View>
  );
}

function FlagLines({ guest }: { guest: RunOutGuest }) {
  const { t } = useTranslation();
  const { allergy, diet } = guestFlags(t, guest.flags);

  return (
    <>
      {allergy.map((word) => (
        <FlagWord key={word} word={word} ink={tokens.colorBrokenText} />
      ))}
      {diet.map((word) => (
        <FlagWord key={word} word={word} ink={tokens.colorInk} />
      ))}
    </>
  );
}

function FlagWord({ word, ink }: { word: string; ink: string }) {
  return (
    <View style={styles.flag}>
      <Glyph name="flag" ink={ink} size={14} />
      <Text size={14} weight="semibold" style={{ color: ink }}>
        {word}
      </Text>
    </View>
  );
}

export function Refusal({ words, offline }: { words: string; offline: boolean }) {
  if (words === '') return null;

  return (
    <View accessibilityRole="alert" style={styles.refused} testID="runOut.refused">
      <Glyph name={offline ? 'wifiOff' : 'slash'} ink={tokens.colorInk} size={18} />
      <Text size={15} weight="semibold" style={styles.grow}>
        {words}
      </Text>
    </View>
  );
}

function Overlay({
  read,
  step,
  phone,
  busy,
  backTo,
  onCancel,
  onConfirm,
  onPick,
}: {
  read: RunOutPanelRead;
  step: NonNullable<Step>;
  phone: boolean;
  busy: boolean;
  backTo: () => ScreenReaderTarget | null;
  onCancel: () => void;
  onConfirm: (row: BulkRow) => void;
  onPick: (guest: RunOutGuest, choice: string | null) => void;
}) {
  const { t } = useTranslation();
  const title = useRef<TextHandle | null>(null);
  const insets = useSafeAreaInsets();
  const key = step.kind === 'confirm' ? 'confirm' : step.guest;

  useEffect(() => {
    const focus = setTimeout(() => moveScreenReaderFocus(title.current), SETTLED_MS);
    return () => {
      clearTimeout(focus);
      // The control that opened it can be gone once a choice is made: its guest has moved to Already changed.
      setTimeout(() => moveScreenReaderFocus(backTo()), SETTLED_MS);
    };
  }, [key, backTo]);

  const guest: RunOutGuest | ChangedGuest | undefined =
    step.kind === 'choose'
      ? (read.waiting.find((one) => one.guestId === step.guest) ??
        read.changed.find((one) => one.guestId === step.guest))
      : undefined;

  return (
    <View style={[StyleSheet.absoluteFill, phone ? styles.endPhone : styles.centre]}>
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: tokens.scrimDialog }]}
        onPress={onCancel}
        accessibilityRole="button"
        accessibilityLabel={t('service.going.runOut.cancel')}
      />
      <View
        style={[
          styles.card,
          phone
            ? [styles.cardPhone, { paddingBottom: insets.bottom + tokens.spaceLg }]
            : styles.cardTablet,
        ]}
        accessibilityViewIsModal
        onAccessibilityEscape={onCancel}
        testID={step.kind === 'confirm' ? 'runOut.confirm' : 'runOut.chooseFor'}
      >
        {step.kind === 'confirm' ? (
          <Confirm
            title={title}
            words={confirmTitle(t, read, step.row)}
            note={confirmNote(t, read, step.row)}
            go={step.row.label}
            phone={phone}
            busy={busy}
            onCancel={onCancel}
            onGo={() => onConfirm(step.row)}
          />
        ) : guest != null ? (
          <ScrollView contentContainerStyle={styles.chooseBody}>
            <Text ref={title} size={20} weight="bold" accessibilityRole="header">
              {t('service.going.runOut.chooseFor', { name: guest.name })}
            </Text>
            <Text size={14} weight="medium" style={styles.secondary}>
              {whereLine(t, guest)}
            </Text>
            <FlagLines guest={guest} />
            {guestOptions(t, read, guest).map((option) =>
              option.refused == null ? (
                <RowButton
                  key={option.label}
                  label={option.label}
                  phone={phone}
                  disabled={busy}
                  onPress={() => onPick(guest, option.with)}
                  testID={`runOut.pick.${option.with ?? 'without'}`}
                />
              ) : (
                <View
                  key={option.label}
                  style={styles.refusedRow}
                  accessible
                  accessibilityLabel={[option.label, option.refused.line, option.refused.note]
                    .filter((one) => one !== '')
                    .join('. ')}
                  accessibilityState={{ disabled: true }}
                  testID={`runOut.refusedPick.${option.with ?? 'without'}`}
                >
                  <Glyph name="slash" ink={tokens.colorBrokenText} size={18} />
                  <View style={[styles.grow, styles.tight]}>
                    <Text size={15} weight="semibold" style={styles.secondary}>
                      {option.label}
                    </Text>
                    <Text size={14} weight="bold" style={styles.broken}>
                      {option.refused.line}
                    </Text>
                    {option.refused.note !== '' && (
                      <Text size={14} style={styles.secondary}>
                        {option.refused.note}
                      </Text>
                    )}
                  </View>
                </View>
              ),
            )}
            <SecondaryButton
              label={t('service.going.runOut.cancel')}
              stacked={phone}
              onPress={onCancel}
              testID="runOut.chooseFor.cancel"
            />
          </ScrollView>
        ) : null}
      </View>
    </View>
  );
}

function Confirm({
  title,
  words,
  note,
  go,
  phone,
  busy,
  onCancel,
  onGo,
}: {
  title: RefObject<TextHandle | null>;
  words: string;
  note: string;
  go: string;
  phone: boolean;
  busy: boolean;
  onCancel: () => void;
  onGo: () => void;
}) {
  const { t } = useTranslation();
  const cancel = (
    <SecondaryButton
      label={t('service.going.runOut.cancel')}
      stacked={phone}
      paired={!phone}
      onPress={onCancel}
      testID="runOut.confirm.cancel"
    />
  );
  const confirm = (
    <PrimaryButton
      label={go}
      paired={!phone}
      busy={busy}
      onPress={onGo}
      testID="runOut.confirm.go"
    />
  );

  return (
    <>
      <Text ref={title} size={20} weight="bold" accessibilityRole="header">
        {words}
      </Text>
      {note !== '' && (
        <Text size={15} testID="runOut.confirm.note">
          {note}
        </Text>
      )}
      {phone ? (
        <View style={styles.actionsPhone}>
          {confirm}
          {cancel}
        </View>
      ) : (
        <View style={styles.actions}>
          {cancel}
          {confirm}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  tight: { gap: 3 },
  secondary: { color: tokens.colorInkSecondary },
  sep: { borderTopWidth: 1, borderTopColor: tokens.colorBorder },
  endDock: { flexDirection: 'row', justifyContent: 'flex-end' },
  endPhone: { justifyContent: 'flex-end' },
  centre: { justifyContent: 'center', alignItems: 'center', padding: tokens.spaceXxl },
  panel: { backgroundColor: tokens.colorPage, overflow: 'hidden' },
  panelDock: { width: DOCK, maxWidth: '100%', height: '100%' },
  panelPhone: {
    flex: 1,
    borderTopLeftRadius: tokens.radiusSheet,
    borderTopRightRadius: tokens.radiusSheet,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXl,
    paddingTop: tokens.spaceXl,
    paddingBottom: tokens.spaceLg,
    backgroundColor: tokens.colorCard,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  close: { alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.colorInset },
  body: { padding: tokens.spaceXl, gap: tokens.spaceXl },
  part: { gap: tokens.spaceSm },
  foot: { paddingTop: tokens.spaceLg },
  row: {
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceXl,
    paddingVertical: tokens.spaceSm,
    borderRadius: tokens.sizeHit / 2,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  stands: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    minHeight: tokens.sizeHit,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
  },
  guest: { gap: tokens.spaceSm, paddingVertical: tokens.spaceLg },
  flag: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  now: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  refused: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
  },
  card: { backgroundColor: tokens.colorCard, gap: tokens.spaceLg, padding: tokens.spaceXl },
  cardTablet: { width: 440, maxWidth: '100%', maxHeight: '90%', borderRadius: tokens.radiusSheet },
  cardPhone: {
    maxHeight: '90%',
    borderTopLeftRadius: tokens.radiusSheet,
    borderTopRightRadius: tokens.radiusSheet,
  },
  chooseBody: { gap: tokens.spaceMd },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: tokens.spaceSm },
  actionsPhone: { gap: tokens.spaceSm },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceSm },
  asking: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceLg,
  },
  count: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  refusedRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceSm,
  },
  broken: { color: tokens.colorBrokenText },
  pressed: { opacity: tokens.opacityPressed },
});
