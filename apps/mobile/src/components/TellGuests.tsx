import type {
  ChangeNoticeCheck,
  ChangeNoticeScope,
  OrganisationEvent,
  UntoldChanges,
} from '@soirely/api-client';
import {
  type TellSendLine,
  hasLifecycleNotice,
  roleHolds,
  tellItemKey,
  tellLineAlerts,
  tellSendFailed,
  tellSheetParts,
  untoldKeys,
} from '@soirely/domain';
import { randomUUID } from 'expo-crypto';
import { getNetworkStateAsync } from 'expo-network';
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';

import { api } from '../api.ts';
import { currentLocale, dateLocale } from '../i18n/index.ts';
import { tellCreditLines } from '../kit/checkCredits.ts';
import { morningWait } from '../kit/channelLines.ts';
import { tokens } from '../theme/tokens.ts';
import { AlertLine } from './AlertLine.tsx';
import { EventField } from './EventEdits.tsx';
import { TextField } from './Field.tsx';
import { Glyph } from './Glyph.tsx';
import { DeliveryMark, MessageGlyph } from './MessageMarks.tsx';
import {
  MessagesStopNotice,
  StopRefusalLine,
  refusedByStop,
  useMessagesStop,
  useStopRefusal,
} from './MessagesStop.tsx';
import { ReadOut, readOut } from './ReadOut.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from './screenReaderFocus.ts';
import { Pill } from './SettingsParts.tsx';
import { Sheet } from './Sheet.tsx';
import { FocusedScreen, TextAction } from './Summary.tsx';
import { Text } from './Text.tsx';
import { MessageSheetHead } from './messages/MessageSheetHead.tsx';

type Figures = Extract<ChangeNoticeCheck, { allTold: false }>;

const NO_CHANGES: UntoldChanges = { items: [], guests: 0, name: null };

/** What guests have not been told (sc-4330), the banner it draws on Overview and at the head of Messages, and Tell guests? over either. Nothing loads for a member without messages.manage. */
export function useTellGuests({
  event,
  phone,
  say,
  heading,
}: {
  event: OrganisationEvent | null;
  phone: boolean;
  heading: RefObject<ScreenReaderTarget | null>;
  /** Where the page says what happened: Sending to…, the all-told line, Dismissed. */
  say: (words: string) => void;
}) {
  const { t } = useTranslation();
  const can = event != null && roleHolds(event, 'messages.manage');
  const [untold, setUntold] = useState<UntoldChanges | null>(null);
  const [telling, setTelling] = useState<{
    count: number;
    open: boolean;
    fromBanner: boolean;
    toTitle?: boolean;
  } | null>(null);
  const [sent, setSent] = useState(0);
  const opener = useRef<ViewInstance>(null);
  const [link, setLink] = useState<{
    scope: ChangeNoticeScope;
    opener: RefObject<ScreenReaderTarget | null>;
    afterSend: () => void;
  } | null>(null);
  const eventId = event?.id ?? '';

  const reload = useCallback(
    (): Promise<UntoldChanges | null> =>
      can
        ? api.untoldChanges(eventId).then(
            (next) => {
              setUntold(next);

              return next;
            },
            () => null,
          )
        : Promise.resolve(null),
    [eventId, can],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  const tell = (fromBanner = false) => {
    setLink(null);
    setTelling((was) => ({ count: (was?.count ?? 0) + 1, open: true, fromBanner }));
  };

  async function offerLink(
    guestId: string,
    from: RefObject<ScreenReaderTarget | null>,
    afterSend: () => void,
    stillOpen: () => boolean,
  ): Promise<void> {
    if (!can) return;
    const scope: ChangeNoticeScope = { kind: 'link', guestId };
    const pending = await api.untoldChanges(eventId, scope).catch(() => null);
    if (!stillOpen() || pending == null || pending.guests === 0) return;
    setLink({ scope, opener: from, afterSend });
    setTelling((was) => ({ count: (was?.count ?? 0) + 1, open: true, fromBanner: false }));
  }

  /** After a save guests rely on: the sheet opens only when something is left to tell. */
  const offer = useCallback(
    (status?: OrganisationEvent['status']) =>
      void reload().then((next) => {
        if (
          next != null &&
          (status == null ? next.items.length > 0 : hasLifecycleNotice(status, next.items))
        )
          tell();
      }),
    [reload],
  );

  const shownId = event?.id ?? null;
  const status = event?.status ?? null;
  const statusWas = useRef({ id: shownId, status });

  // A pause, a resume, a call-off or End now (sc-4330); arriving on another event is not a change.
  useEffect(() => {
    const was = statusWas.current;
    statusWas.current = { id: shownId, status };
    if (
      shownId != null &&
      was.id === shownId &&
      was.status != null &&
      status != null &&
      was.status !== status
    )
      offer(status);
  }, [shownId, status, offer]);

  const toTitle = telling?.toTitle === true;
  const bannerReturn = useMemo(
    () => ({
      get current() {
        return toTitle ? heading.current : (opener.current ?? heading.current);
      },
    }),
    [heading, toTitle],
  );

  const banner = (
    <UntoldBanner
      untold={untold}
      tellRef={opener}
      onTell={() => tell(true)}
      onDismiss={() =>
        void api.dismissChanges(eventId).then(
          () => {
            setUntold(NO_CHANGES);
            say(t('tellGuests.dismissed'));
            moveScreenReaderFocus(heading.current);
          },
          () => undefined,
        )
      }
    />
  );

  const sheet = telling != null && event != null && (
    <TellSheet
      key={telling.count}
      open={telling.open}
      eventId={eventId}
      timeZone={event.timeZone}
      phone={phone}
      opener={link?.opener ?? (telling.fromBanner ? bannerReturn : opener)}
      scope={link?.scope}
      onClose={(said, submitted, sent) => {
        if (submitted) link?.afterSend();
        setTelling((was) => (was == null ? was : { ...was, open: false, toTitle: sent === true }));
        void reload();
        if (said != null) {
          setSent((n) => n + 1);
          say(said);
        }
      }}
    />
  );

  return { banner, sheet, offer, offerLink, sent };
}

/** Guests have not been told yet: each untold change on its own line, with Tell them and Dismiss (`untoldEvent`, `untoldMerged`). */
export function UntoldBanner({
  untold,
  tellRef,
  onTell,
  onDismiss,
}: {
  untold: UntoldChanges | null;
  tellRef: RefObject<ViewInstance | null>;
  onTell: () => void;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();

  if (untold == null || untold.items.length === 0) return null;

  return (
    <View style={styles.untold} testID="messages.untold">
      <View style={styles.untoldHead}>
        <Glyph name="alert" size={16} ink={tokens.colorAttention} weight={2.2} />
        <Text size={15.5} weight="bold" accessibilityRole="header" style={styles.grow}>
          {t('tellGuests.notTold')}
        </Text>
      </View>
      <View style={styles.untoldLines}>
        {untold.items.map((item) => (
          <Text key={item.kind} size={14} weight="medium" style={styles.secondary}>
            {t(tellItemKey(item.kind))}
          </Text>
        ))}
      </View>
      <View style={styles.untoldActions}>
        <TextAction
          ref={tellRef}
          label={t('tellGuests.tellThem')}
          onPress={onTell}
          testID="messages.untold.tell"
        />
        <TextAction
          label={t('tellGuests.dismiss')}
          plain
          onPress={onDismiss}
          testID="messages.untold.dismiss"
        />
      </View>
    </View>
  );
}

/** Tell {n} guests? (sc-4330): Soirely's prepared message by email and SMS, the hosts' note on each guest's page only. Nothing goes until Send; a Send that fails keeps the sheet and the note, and nothing retries by itself. While Soirely has stopped the organisation's messages (sc-156159), Send is refused here and nothing is asked of the API. */
function TellSheet({
  open,
  eventId,
  timeZone,
  phone,
  opener,
  scope,
  onClose,
}: {
  open: boolean;
  eventId: string;
  timeZone: string;
  phone: boolean;
  opener: RefObject<ScreenReaderTarget | null>;
  scope: ChangeNoticeScope | undefined;
  /** What to say once it closes: a Send's line, the all-told line, or null for Not now. */
  onClose: (said: string | null, submitted?: boolean, sent?: boolean) => void;
}) {
  const { t } = useTranslation();
  const [figures, setFigures] = useState<Figures | 'loading' | 'failed'>('loading');
  const [note, setNote] = useState('');
  const [line, setLine] = useState<{ line: TellSendLine; presses: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [seeing, setSeeing] = useState(false);
  const pressedEarly = useRef(false);
  const key = useRef(randomUUID());
  const stop = useMessagesStop();
  const stopRefusal = useStopRefusal(null);
  const [stopPress, setStopPress] = useState(0);
  const scroll = useRef<ScrollViewInstance>(null);
  const closing = useRef(onClose);

  useEffect(() => {
    closing.current = onClose;
  }, [onClose]);

  const say = (next: TellSendLine) =>
    setLine((was) => ({ line: next, presses: (was?.presses ?? 0) + 1 }));

  const fetchFigures = useCallback(
    () =>
      api.changeNoticeCheck(eventId, scope).then(
        (check) => {
          if (check.allTold) {
            closing.current(t('tellGuests.allTold'));
            return;
          }

          setFigures(check);
          if (pressedEarly.current) {
            pressedEarly.current = false;
            setLine((was) => ({ line: 'pressedEarly', presses: (was?.presses ?? 0) + 1 }));
          }
        },
        () => setFigures('failed'),
      ),
    [eventId, scope, t],
  );

  useEffect(() => {
    void fetchFigures();
  }, [fetchFigures]);

  useEffect(() => {
    if (open && line != null && tellLineAlerts(line.line))
      return readOut(t(`tellGuests.${line.line}`), { interrupts: true });

    return undefined;
  }, [open, line, t]);

  useEffect(() => {
    if (stopPress > 0) scroll.current?.scrollTo({ y: 0, animated: false });
  }, [stopPress]);

  const shown = typeof figures === 'object' ? figures : null;

  const send = async () => {
    if (busy) return;

    if (stop != null) {
      setLine(null);
      setStopPress((n) => n + 1);
      return;
    }

    if (figures === 'loading') {
      pressedEarly.current = true;
      return;
    }

    if (shown == null) {
      setLine(null);
      setFigures('loading');
      void fetchFigures();
      return;
    }

    setBusy(true);
    setLine(null);

    try {
      const online = await getNetworkStateAsync().then(
        (state) => state.isConnected !== false,
        () => true,
      );

      if (!online) {
        say('failOffline');
        return;
      }

      const sent = await api.sendChangeNotice(
        eventId,
        key.current,
        note,
        shown.rates ?? null,
        scope,
      );

      onClose(
        sent.allTold
          ? t('tellGuests.allTold')
          : shown.guests === 1 && shown.name != null
            ? t('tellGuests.sendingToName', { name: shown.name })
            : t('tellGuests.sendingTo', { count: shown.guests }),
        true,
        !sent.allTold,
      );
    } catch (error) {
      if (refusedByStop(error)) {
        setStopPress((n) => n + 1);
      } else say(tellSendFailed(error));
    } finally {
      setBusy(false);
    }
  };

  const title =
    shown == null
      ? t('tellGuests.tellGuests')
      : shown.guests === 1 && shown.name != null
        ? t('tellGuests.tellName', { name: shown.name })
        : t('tellGuests.tellTitle', { count: shown.guests });
  const sheet = shown == null ? null : tellSheetParts(shown);
  const order = new Intl.Collator(currentLocale());
  const unreachable =
    shown == null ? [] : [...shown.cantBeTold].sort((a, b) => order.compare(a.name, b.name));

  const parts = (
    <>
      <MessagesStopNotice timeZone={timeZone} testID="messages.tell.stopNotice" />
      <StopRefusalLine refusal={stopRefusal} press={stopPress} testID="messages.tell.stopRefused" />
      {sheet?.who != null && (
        <Text size={15} weight="medium" style={[styles.secondary, styles.line15]}>
          {t(sheet.who)}
        </Text>
      )}
      <View
        style={styles.block}
        accessibilityState={shown == null ? { busy: true } : undefined}
        testID="messages.tell.figures"
      >
        <Text size={14} weight="semibold">
          {t('tellGuests.sentBy')}
        </Text>
        {shown == null ? (
          <View
            style={styles.pills}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <View style={styles.shapeChip} />
            <View style={styles.shapeChip} />
          </View>
        ) : (
          <View style={styles.pills}>
            {shown.toldByEmail > 0 && (
              <View style={styles.pill} accessible>
                <Glyph name="mail" size={15} ink={tokens.colorInk} weight={2.2} />
                <Text size={13.5} weight="semibold" style={styles.figures}>
                  {t('tellGuests.chipEmail', { count: shown.toldByEmail })}
                </Text>
              </View>
            )}
            {shown.toldByTexts > 0 && (
              <View style={styles.pill} accessible>
                <MessageGlyph name="sms" size={15} ink={tokens.colorInk} weight={2.2} />
                <Text size={13.5} weight="semibold" style={styles.figures}>
                  {t('tellGuests.chipSms', { count: shown.toldByTexts })}
                </Text>
              </View>
            )}
            {shown.toldByWhatsApp > 0 && (
              <View style={styles.pill} accessible>
                <MessageGlyph name="wa" size={15} ink={tokens.colorInk} weight={2.2} />
                <Text size={13.5} weight="semibold" style={styles.figures}>
                  {t('tellGuests.chipWhatsApp', { count: shown.toldByWhatsApp })}
                </Text>
              </View>
            )}
          </View>
        )}
      </View>
      {shown == null ? (
        <View
          style={styles.shapeLine}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      ) : (
        unreachable.length > 0 && (
          <View>
            <View style={styles.info}>
              <View style={styles.markTop}>
                <Glyph name="info" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
              </View>
              <Text
                size={14}
                weight="medium"
                style={[styles.grow, styles.secondary, styles.line14]}
              >
                {t('tellGuests.cannotBeReached', { count: unreachable.length })}
              </Text>
            </View>
            <Pressable
              onPress={() => setSeeing((now) => !now)}
              style={({ pressed }) => [styles.seeWho, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityState={{ expanded: seeing }}
              testID="messages.tell.seeWho"
            >
              <Text size={15} weight="semibold" style={styles.accent}>
                {t('tellGuests.seeWho')}
              </Text>
              <Glyph
                name={seeing ? 'up' : 'down'}
                size={14}
                ink={tokens.colorAccentText}
                weight={2.4}
              />
            </Pressable>
            {seeing && (
              <View style={styles.seeList} testID="messages.tell.seeWhoList">
                {unreachable.map((one) => (
                  <View key={one.guestId} style={styles.seeRow} accessible>
                    <Text size={15} weight="semibold">
                      {one.name}
                    </Text>
                    {quiet(
                      untoldKeys(one)
                        .map((why) => t(`eventMessages.${why}`))
                        .join(' · '),
                    )}
                  </View>
                ))}
              </View>
            )}
          </View>
        )
      )}
      <TellMessage figures={shown} />
      <EventField label={t('tellGuests.noteForGuests')} optional help={t('tellGuests.noteHint')}>
        <TextField
          value={note}
          onChangeText={setNote}
          multiline
          autoCorrect
          spellCheck
          autoCapitalize="sentences"
          style={styles.note}
          accessibilityLabel={t('tellGuests.noteForGuests')}
          testID="messages.tell.note"
        />
      </EventField>
      {shown == null ? (
        <View
          style={styles.shapeLines}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <View style={styles.shapeLine} />
          <View style={[styles.shapeLine, styles.shapeShort]} />
        </View>
      ) : (
        <TellCost figures={shown} />
      )}
      {figures === 'failed' && line == null && <AlertLine text={t('tellGuests.figuresFailed')} />}
      {line != null &&
        (tellLineAlerts(line.line) ? (
          <AlertLine key={line.presses} text={t(`tellGuests.${line.line}`)} />
        ) : (
          <ReadOut
            words={t(`tellGuests.${line.line}`)}
            answer={line.presses}
            style={[styles.info, styles.status]}
            accessible
            testID="messages.tell.status"
          >
            <View style={styles.markTop}>
              <Glyph name="info" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
            </View>
            <Text size={14} weight="medium" style={[styles.grow, styles.line14]}>
              {t(`tellGuests.${line.line}`)}
            </Text>
          </ReadOut>
        ))}
    </>
  );

  if (!phone)
    return (
      <FocusedScreen
        open={open}
        title={title}
        cancelLabel={t('tellGuests.notNow')}
        verb={{
          label: t('tellGuests.send'),
          on: true,
          busy,
          onPress: () => void send(),
          testID: 'messages.tell.send',
        }}
        onCancel={() => onClose(null)}
        cancelTestID="messages.tell.notNow"
        opener={opener}
        gap={14}
        toTop={stopPress}
        testID="messages.tell"
      >
        {parts}
      </FocusedScreen>
    );

  return (
    <Sheet
      open={open}
      onClose={() => onClose(null)}
      held={busy}
      opener={opener}
      headingTakesFocus
      testID="messages.tell"
    >
      <ScrollView
        ref={scroll}
        style={styles.scroll}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
      >
        <MessageSheetHead
          title={title}
          close={t('tellGuests.notNow')}
          onClose={() => onClose(null)}
          busy={busy}
          titleTestID="messages.tell.title"
        />
        {parts}
        <Pill
          label={t('tellGuests.send')}
          busy={busy}
          busyLabel={t('tellGuests.send')}
          onPress={() => void send()}
          testID="messages.tell.send"
        />
        <TextAction
          label={t('tellGuests.notNow')}
          onPress={() => {
            if (!busy) onClose(null);
          }}
          testID="messages.tell.notNow"
        />
      </ScrollView>
    </Sheet>
  );
}

export function TellMessage({
  figures,
}: {
  figures: Pick<UntoldChanges, 'items' | 'guests'> | null;
}) {
  const { t } = useTranslation();
  const sheet = figures == null ? null : tellSheetParts(figures);

  return (
    <View style={styles.block}>
      <Text size={14} weight="semibold">
        {t('tellGuests.message')}
      </Text>
      {sheet == null ? (
        <View
          style={[styles.prepared, styles.preparedShape]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      ) : (
        sheet.parts.map((part) =>
          sheet.mixed ? (
            <View key={part.item} style={styles.block}>
              <Text size={14} weight="semibold" accessibilityRole="header">
                {t(part.item)}
              </Text>
              {prepared(part.line)}
              {part.who != null && quiet(t(part.who, { name: part.name }))}
            </View>
          ) : (
            <View key={part.item}>{prepared(part.line)}</View>
          ),
        )
      )}
      {quiet(t('tellGuests.eachLanguage'))}
      {figures?.items.some(({ kind }) => kind === 'tables') === true &&
        quiet(t('tellGuests.ownTable'))}
    </View>
  );
}

function quiet(words: string) {
  return (
    <Text size={13.5} weight="medium" style={[styles.secondary, styles.line135]}>
      {words}
    </Text>
  );
}
function prepared(words: string) {
  return (
    <View style={styles.prepared}>
      <Text size={16} weight="medium" style={styles.line16}>
        {words}
      </Text>
    </View>
  );
}

function TellCost({ figures }: { figures: Figures }) {
  const { t } = useTranslation();
  const channels = [
    ...(figures.toldByEmail > 0 ? (['email'] as const) : []),
    ...(figures.toldByTexts > 0 ? (['sms'] as const) : []),
    ...(figures.toldByWhatsApp > 0 ? (['whatsapp'] as const) : []),
  ];
  const lines = tellCreditLines(figures, channels);
  const wait = morningWait(figures, channels, t, dateLocale());

  if (lines.length === 0 && wait == null) return null;

  return (
    <View style={styles.cost} testID="messages.tell.cost">
      {lines.map((one) =>
        one.kind === 'uses' ? (
          <View key={one.kind}>
            <Text size={14} weight="medium" style={[styles.line14, styles.figures]}>
              {t(`eventMessages.${one.key}`, { count: one.count })}
            </Text>
            {one.after != null && (
              <Text size={14} weight="medium" style={[styles.line14, styles.figures]}>
                {t('tellGuests.balanceAfter', { count: one.after })}
              </Text>
            )}
          </View>
        ) : one.kind === 'emailEitherWay' ? (
          <View key={one.kind} style={styles.info}>
            <View style={styles.markTop}>
              <Glyph name="mail" size={15} ink={tokens.colorInkSecondary} weight={2} />
            </View>
            <Text size={14} weight="medium" style={[styles.grow, styles.line14]}>
              {t('eventMessages.emailEitherWay')}
            </Text>
          </View>
        ) : one.kind === 'waits' || one.kind === 'tellWaits' ? (
          <View key={one.key} style={styles.info} testID="messages.tell.held">
            <View style={styles.markTop}>
              <DeliveryMark mark="sending" side={15} />
            </View>
            <Text size={14} weight="semibold" style={[styles.grow, styles.line14, styles.held]}>
              {t(one.kind === 'tellWaits' ? `tellGuests.${one.key}` : `eventMessages.${one.key}`, {
                count: one.count,
              })}
            </Text>
          </View>
        ) : null,
      )}
      {wait != null && (
        <View style={styles.info} testID="messages.tell.quiet">
          <View style={styles.markTop}>
            <Glyph name="clock" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
          </View>
          <Text size={14} weight="medium" style={[styles.grow, styles.line14, styles.secondary]}>
            {wait}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  held: { color: tokens.colorAttentionText },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  markTop: { paddingTop: tokens.spaceHair },
  scroll: { maxHeight: 700 },
  body: {
    gap: tokens.spaceLg,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.spaceXl,
  },
  block: { gap: 7 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  pill: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingLeft: 9,
    paddingRight: tokens.spaceLg,
    borderRadius: tokens.spaceXl,
    backgroundColor: tokens.colorInset,
  },
  info: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  prepared: {
    paddingVertical: 14,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 14,
    backgroundColor: tokens.colorInset,
  },
  preparedShape: { height: 52 },
  note: { minHeight: 52, maxHeight: 120 },
  cost: { gap: tokens.spaceXs },
  status: {
    paddingVertical: 10,
    paddingHorizontal: tokens.spaceMd,
    borderRadius: 14,
    backgroundColor: tokens.colorInset,
  },
  seeWho: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: tokens.spaceXs,
  },
  seeList: { gap: tokens.spaceMd, paddingLeft: 23, paddingBottom: tokens.spaceXs },
  seeRow: { gap: 2 },
  shapeChip: { width: 84, height: 30, borderRadius: 15, backgroundColor: tokens.colorNeutralFill },
  shapeLines: { gap: tokens.spaceSm },
  shapeLine: {
    height: 12,
    borderRadius: 6,
    width: '70%',
    backgroundColor: tokens.colorNeutralFill,
  },
  shapeShort: { width: '45%' },
  line14: { lineHeight: 14 * 1.45 },
  line135: { lineHeight: 13.5 * 1.45 },
  line15: { lineHeight: 15 * 1.45 },
  line16: { lineHeight: 16 * 1.5 },
  untold: {
    gap: tokens.spaceHair,
    paddingTop: tokens.spaceLg,
    paddingHorizontal: 14,
    paddingBottom: tokens.spaceHair,
    borderRadius: 18,
    backgroundColor: tokens.colorAttentionTint,
  },
  untoldHead: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  untoldLines: { paddingLeft: tokens.space3xl },
  untoldActions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 22 },
});
