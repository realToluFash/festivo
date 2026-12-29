import {
  DECLINE_REASON_MAX,
  type FloorRead,
  type FloorTable,
  type Freshness,
  type GuestRequestRead,
  REQUEST_KINDS,
  REQUEST_WORDS_MAX,
  type RequestField,
  type RequestAction,
  type RequestForm,
  type RequestKind,
  type SeatPlateOptions,
  changeableSeats,
  closedRequestsAt,
  missingRequestFields,
  openRequestsAt,
  panelRequests,
  takeAttempt,
  typedWithin,
  visibleLength,
} from '@soirely/domain';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';

import { dateLocale } from '../i18n/index.ts';
import { useFieldRefusal } from '../kit/fieldRefusal.ts';
import { flagWords } from '../kit/flagWords.ts';
import { type RequestPart, requestStop, requestStops } from '../kit/planFocus.ts';
import {
  cardActions,
  type RequestLine,
  closedWords,
  dishLines,
  otherAllergyWords,
  ownerWords,
  plateName,
  refusalWords,
  refusedWords,
  routeWords,
  seatWhyWords,
  shownOpenOn,
  closedFirstByOther,
} from '../kit/floorRequestWords.ts';
import {
  type PlateDishesState,
  type PlatesRead,
  afterReadAgain,
  dishesOnOpen,
  dishesUnread,
} from '../kit/plateDishes.ts';
import {
  type QuickWords,
  quickWordChosen,
  quickWordsShown,
  takeQuickWord,
} from '../kit/quickWords.ts';
import { type PressSettles, keysAfterPress, pressSettles } from '../kit/roomPanel.ts';
import type { RequestAdded, RequestClosing, RequestTaken } from '../kit/useFloor.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, QuietButton, SecondaryButton } from './Buttons.tsx';
import { Field, TextField, focusRefused } from './Field.tsx';
import { Glyph } from './Glyph.tsx';
import { readOut } from './ReadOut.tsx';
import { AboveKeyboardView } from './Screen.tsx';
import { moveScreenReaderFocus, moveTabletKeys } from './screenReaderFocus.ts';
import { type TextHandle, Text } from './Text.tsx';
import { GrownWords } from './Title.tsx';
import { focusKeysDown } from './keyboardWatch.ts';

const CHIP_PAD = 10;
const CHIP_GAP = 5;
const CHIP_GLYPH = 13;
const CHIP_SIDES = 2 * CHIP_PAD + CHIP_GLYPH + CHIP_GAP;

/** A table's requests at the top of its view, under its flagged guests (sc-4023), then Closed at this table (sc-105569). Service's panel (sc-4026) adds none, puts an alert's request first, offers no action without service.manage, and shows Closed at this table further down. */
export function RequestsPart({
  read,
  table,
  freshness,
  phone,
  lines,
  addRef,
  onAdd,
  room,
  onTake,
  onDone,
  onDecline,
  onRefused,
  stops,
}: {
  read: FloorRead;
  table: FloorTable;
  freshness: Freshness;
  phone: boolean;
  /** The refusal a card or the add button shows, by the request's id or "add". */
  lines: Readonly<Record<string, RequestLine>>;
  /** Add request, where focus goes back to once the form has gone; Service's panel has none. */
  addRef?: RefObject<ViewInstance | null>;
  onAdd?: () => void;
  /** `keysToClose` puts the keys on the panel's Close once no request is left to act on (sc-169348). */
  room?: { top: string | null; manage: boolean; keysToClose: () => void };
  onTake: (request: GuestRequestRead) => void | Promise<RequestTaken>;
  onDone: (request: GuestRequestRead) => void | Promise<RequestClosing>;
  onDecline: (request: GuestRequestRead, reason: string) => Promise<RequestClosing>;
  onRefused: (request: GuestRequestRead, line: RequestLine) => void;
  /** Service's docked panel names each button's view, and hears their order whenever it changes (sc-146603). */
  stops?:
    | {
        ref: (key: string) => (node: ViewInstance | TextInputInstance | null) => void;
        heard: (key: string) => { onFocus: () => void; onBlur: () => void };
        onRun: (run: readonly string[]) => void;
      }
    | undefined;
}) {
  const { t } = useTranslation();
  const open = openRequestsAt(read, table.key);
  const shownOpen = panelRequests(
    shownOpenOn(read, table.key, lines, room != null),
    room?.top ?? null,
  );
  const now = new Date();
  const locale = dateLocale();
  const [headRoom, setHeadRoom] = useState(0);
  const [declining, setDeclining] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [reasonWrong, setReasonWrong, reasonWrongAttempt] = useFieldRefusal(false);
  const reasonRef = useRef<TextInputInstance | null>(null);
  const declineRefs = useRef(new Map<string, ViewInstance | null>());
  const buttonRefs = useRef(new Map<string, ViewInstance | null>());
  const drawnButtons = useRef(new Set<string>());
  const pressed = useRef<{
    id: string;
    table: string;
    before: string[];
    settles: PressSettles | null;
    away: boolean;
  } | null>(null);
  const keptFrom = useRef<string | null>(null);
  const [, answered] = useState(0);
  const ordered =
    room?.manage === false
      ? []
      : shownOpen.filter((one) => cardActions(one, lines[one.id]).length > 0).map((one) => one.id);
  const withButtons = ordered.filter((id) => id !== declining);

  useEffect(() => {
    if (declining != null) {
      moveScreenReaderFocus(reasonRef.current);
      // A focused field raises the on-screen keys, which a tap on Decline never did.
      if (room != null && Platform.OS === 'android' && reasonRef.current != null)
        focusKeysDown(reasonRef.current);

      return;
    }
    const kept = keptFrom.current;
    keptFrom.current = null;
    if (kept == null) return;
    const decline = declineRefs.current.get(kept) ?? null;
    moveScreenReaderFocus(decline);
    if (room != null) moveTabletKeys(decline);
    // Only opening or keeping the form moves focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [declining]);

  const actionsOf = (request: GuestRequestRead) =>
    request.closed != null || room?.manage === false ? [] : cardActions(request, lines[request.id]);
  const runKey = requestStops(
    shownOpen.map((request) => ({ id: request.id, actions: actionsOf(request) })),
    declining,
  ).join(' ');
  const onRun = stops?.onRun;
  useEffect(() => {
    onRun?.(runKey === '' ? [] : runKey.split(' '));
  }, [runKey, onRun]);
  const stopRef = (id: string, part: RequestPart) => stops?.ref(requestStop(id, part));
  const stopHeard = (id: string, part: RequestPart) => stops?.heard(requestStop(id, part));

  // On Android a pressed button that goes hands the keys to the page's first view, so they are put on the next request in the panel (sc-169348).
  useEffect(() => {
    const press = pressed.current;
    if (press?.settles == null) return;
    if (press.table !== table.key) {
      pressed.current = null;

      return;
    }
    const card = shownOpen.find((one) => one.id === press.id);
    if (press.settles === 'leaves' && card != null) return;
    if (press.settles === 'stays' && card != null && !withButtons.includes(card.id)) return;
    if (
      press.settles === 'taken' &&
      card != null &&
      cardActions(card, lines[card.id]).includes('take')
    )
      return;
    pressed.current = null;
    if (press.away) return;
    // Somebody typing a reason for another request keeps the keys there.
    if (reasonRef.current?.isFocused() === true) return;
    const to = keysAfterPress(press.before, press.id, withButtons);
    if (to != null) moveTabletKeys(buttonRefs.current.get(to) ?? null);
    // The request being declined is still open, so its form keeps the keys rather than Close.
    else if (declining != null && reasonRef.current != null) {
      if (Platform.OS === 'android') focusKeysDown(reasonRef.current);
    } else room?.keysToClose();
  });

  // Keys taken off a control still drawn leave its press away until they come back to its card; a control that went took them with it.
  function drawn(control: string, request: GuestRequestRead, node: unknown): void {
    const key = `${control}.${request.id}`;
    if (node == null) drawnButtons.current.delete(key);
    else drawnButtons.current.add(key);
  }

  function left(request: GuestRequestRead, control: string): void {
    if (pressed.current?.id === request.id && drawnButtons.current.has(`${control}.${request.id}`))
      pressed.current.away = true;
  }

  function came(request: GuestRequestRead): void {
    if (pressed.current?.id === request.id) pressed.current.away = false;
  }

  function pressIn<T extends string>(
    request: GuestRequestRead,
    kind: 'take' | 'done' | 'decline',
    send: () => void | Promise<T>,
  ): Promise<T> | void {
    const answer = send();
    if (room == null || answer == null) return answer;
    const press = { id: request.id, table: table.key, before: ordered, settles: null, away: false };
    pressed.current = press;

    return answer.then((said) => {
      if (pressed.current === press) {
        pressed.current = { ...press, settles: pressSettles(kind, said) };
        if (pressed.current.settles == null) pressed.current = null;
        answered((n) => n + 1);
      }

      return said;
    });
  }

  const firstRefs = useRef(new Map<string, ViewInstance | null>());
  const firstHeard = useRef(new Set<string>());
  const firstKey = shownOpen
    .filter((one) => one.closed != null)
    .map((one) => one.id)
    .join(' ');
  useEffect(() => {
    const firstIds = firstKey === '' ? [] : firstKey.split(' ');
    const fresh = firstIds.find((id) => !firstHeard.current.has(id));
    firstHeard.current = new Set(firstIds);
    if (fresh != null) moveScreenReaderFocus(firstRefs.current.get(fresh) ?? null);
  }, [firstKey]);

  function openDecline(request: GuestRequestRead): void {
    pressed.current = null;
    if (takeAttempt(freshness) === 'offline') {
      onRefused(request, 'offline');

      return;
    }
    setDeclining(request.id);
    setReason('');
    setReasonWrong(false);
  }

  function keep(request: GuestRequestRead): void {
    pressed.current = null;
    keptFrom.current = request.id;
    setDeclining(null);
  }

  async function sendDecline(request: GuestRequestRead): Promise<void> {
    const answer = await pressIn(request, 'decline', () => onDecline(request, reason));
    if (answer === 'blank') {
      setReasonWrong(true);
      focusRefused(reasonRef);

      return;
    }
    if (answer !== 'offline' && answer !== 'failed') setDeclining(null);
  }

  return (
    <>
      <View style={styles.part} testID="floor.requests">
        {room == null ? (
          <View
            style={styles.head}
            onLayout={(event) => setHeadRoom(event.nativeEvent.layout.width)}
          >
            <GrownWords size={20} weight="bold" accessibilityRole="header" room={headRoom}>
              {t('service.floor.requests.title')}
            </GrownWords>
            <OpenChip count={open.length} room={headRoom} />
            <View style={styles.push} />
            {onAdd != null && (
              <SecondaryButton
                label={t('service.floor.requests.add')}
                tall={phone}
                room={headRoom}
                ref={addRef}
                onPress={onAdd}
                testID="floor.requests.add"
              />
            )}
          </View>
        ) : (
          <>
            <Text size={15} weight="bold" style={styles.secondary} accessibilityRole="header">
              {t('service.room.requests', { count: open.length })}
            </Text>
            {!room.manage && (
              <Text size={14} style={styles.secondary} testID="room.noManage">
                {t('service.room.noManage')}
              </Text>
            )}
          </>
        )}
        {lines.add != null && (
          <Text size={14} weight="semibold" accessibilityRole="alert" style={styles.refusal}>
            {t('service.floor.requests.offlineAdd')}
          </Text>
        )}
        {shownOpen.length === 0 && (
          <Text size={15} style={styles.secondary} testID="floor.requests.none">
            {t(room == null ? 'service.floor.requests.none' : 'service.room.noRequests')}
          </Text>
        )}
        {shownOpen.map((request) => {
          const refusal = refusalWords(t, request, lines[request.id], locale);
          if (request.closed != null)
            return (
              <View
                key={request.id}
                ref={(node) => {
                  firstRefs.current.set(request.id, node);
                }}
                accessible
                accessibilityRole="alert"
                style={styles.warn}
                testID={`floor.request.first.${request.id}`}
              >
                <Glyph name="warn" ink={tokens.colorAttentionText} />
                <View style={styles.grow}>
                  <Text size={16} weight="semibold">
                    {refusal}
                  </Text>
                  <Text size={14} style={styles.secondary}>
                    {request.words}
                  </Text>
                </View>
              </View>
            );

          return (
            <View key={request.id} style={styles.card} testID={`floor.request.${request.id}`}>
              <Text size={13} weight="semibold" style={styles.kicker}>
                {request.seat == null
                  ? t(`service.floor.requests.kinds.${request.kind}`)
                  : t('service.floor.requests.seatOf', {
                      kind: t(`service.floor.requests.kinds.${request.kind}`),
                      seat: request.seat,
                    })}
              </Text>
              <Text size={18} weight="bold">
                {request.words}
              </Text>
              {request.plate != null && (
                <View style={styles.plate} testID={`floor.request.plate.${request.id}`}>
                  <Text size={14}>
                    {t('service.floor.requests.plate.now', {
                      dish:
                        request.plate.now == null
                          ? t('service.floor.requests.plate.nothingChosen')
                          : plateName(t, request.plate.now),
                    })}
                  </Text>
                  <Text size={14} weight="semibold">
                    {t('service.floor.requests.plate.next', {
                      dish: plateName(t, request.plate.next),
                    })}
                  </Text>
                  <FlagLines words={flagWords(t, request.plate.flags, 'meal')} />
                </View>
              )}
              <Text size={14} weight="medium" style={styles.secondary}>
                {ownerWords(t, request, read, freshness, now, locale)}
              </Text>
              {refusal != null && (
                <View accessibilityRole="alert" style={styles.warn}>
                  <Glyph name="warn" ink={tokens.colorAttentionText} />
                  <Text size={15} weight="semibold" style={styles.grow}>
                    {refusal}
                  </Text>
                </View>
              )}
              {declining === request.id ? (
                <AboveKeyboardView style={styles.decline}>
                  <Field
                    label={t('service.floor.requests.reason')}
                    error={reasonWrong ? t('service.floor.requests.sayWhy') : null}
                    errorAttempt={reasonWrongAttempt}
                  >
                    <TextField
                      accessibilityLabel={t('service.floor.requests.reason')}
                      ref={(node) => {
                        reasonRef.current = node;
                        drawn('reason', request, node);
                        stopRef(request.id, 'reason')?.(node);
                      }}
                      onFocus={() => {
                        came(request);
                        stopHeard(request.id, 'reason')?.onFocus();
                      }}
                      onBlur={() => {
                        left(request, 'reason');
                        stopHeard(request.id, 'reason')?.onBlur();
                      }}
                      value={reason}
                      onChangeText={(typed) => {
                        const next = typedWithin(reason, typed, DECLINE_REASON_MAX);
                        setReason(next);
                        if (next.trim() !== '') setReasonWrong(false);
                      }}
                      wrong={reasonWrong}
                      testID={`floor.request.reason.${request.id}`}
                    />
                  </Field>
                  <View style={styles.buttons}>
                    <SecondaryButton
                      label={t('service.floor.requests.keep')}
                      tall={phone}
                      ref={(node) => {
                        drawn('keep', request, node);
                        stopRef(request.id, 'keep')?.(node);
                      }}
                      onPress={() => keep(request)}
                      onFocus={() => {
                        came(request);
                        stopHeard(request.id, 'keep')?.onFocus();
                      }}
                      onBlur={() => {
                        left(request, 'keep');
                        stopHeard(request.id, 'keep')?.onBlur();
                      }}
                      testID={`floor.request.keep.${request.id}`}
                    />
                    <PrimaryButton
                      label={t('service.floor.requests.declineSend')}
                      ref={(node) => {
                        drawn('declineSend', request, node);
                        stopRef(request.id, 'declineSend')?.(node);
                      }}
                      onPress={() => void sendDecline(request)}
                      onFocus={() => {
                        came(request);
                        stopHeard(request.id, 'declineSend')?.onFocus();
                      }}
                      onBlur={() => {
                        left(request, 'declineSend');
                        stopHeard(request.id, 'declineSend')?.onBlur();
                      }}
                      testID={`floor.request.declineSend.${request.id}`}
                    />
                  </View>
                </AboveKeyboardView>
              ) : (
                room?.manage !== false && (
                  <RequestButtons
                    request={request}
                    actions={actionsOf(request)}
                    phone={phone}
                    onTake={() => void pressIn(request, 'take', () => onTake(request))}
                    onDone={() => void pressIn(request, 'done', () => onDone(request))}
                    onDecline={() => openDecline(request)}
                    firstRef={(node) => buttonRefs.current.set(request.id, node)}
                    declineRef={(node) => declineRefs.current.set(request.id, node)}
                    drawn={(action, node) => {
                      drawn(action, request, node);
                      stopRef(request.id, action)?.(node);
                    }}
                    onCame={(action) => {
                      came(request);
                      stopHeard(request.id, action)?.onFocus();
                    }}
                    onLeft={(action) => {
                      left(request, action);
                      stopHeard(request.id, action)?.onBlur();
                    }}
                  />
                )
              )}
            </View>
          );
        })}
      </View>
      {room == null && <ClosedRequests read={read} table={table} />}
    </>
  );
}

/** Closed at this table (sc-105569): each closed request, with who closed it, when, and a decline's reason. On Service's panel (sc-4026), an I’ll do it, Done or Decline somebody else beat says so above the request it closed. */
export function ClosedRequests({
  read,
  table,
  lines,
}: {
  read: FloorRead;
  table: FloorTable;
  lines?: Readonly<Record<string, RequestLine>>;
}) {
  const { t } = useTranslation();
  const closed = closedRequestsAt(read, table.key);
  const locale = dateLocale();
  const noticeRefs = useRef(new Map<string, ViewInstance | null>());
  const heard = useRef(new Set<string>());
  const beaten = closed
    .filter((one) => closedFirstByOther(one, lines?.[one.id]))
    .map((one) => one.id)
    .join(' ');
  useEffect(() => {
    const ids = beaten === '' ? [] : beaten.split(' ');
    const fresh = ids.find((id) => !heard.current.has(id));
    heard.current = new Set(ids);
    if (fresh != null) moveScreenReaderFocus(noticeRefs.current.get(fresh) ?? null);
  }, [beaten]);

  return (
    <>
      {closed.length > 0 && (
        <View style={styles.part} testID="floor.requests.closed">
          <Text size={17} weight="bold" accessibilityRole="header">
            {t('service.floor.requests.closedTitle')}
          </Text>
          {closed.map((request, at) => (
            <View
              key={request.id}
              style={[styles.closedEntry, at > 0 && styles.sep]}
              testID={`floor.request.closed.${request.id}`}
            >
              {closedFirstByOther(request, lines?.[request.id]) && (
                <View
                  ref={(node) => {
                    noticeRefs.current.set(request.id, node);
                  }}
                  accessible
                  accessibilityRole="alert"
                  style={styles.warn}
                  testID={`floor.request.notClosed.${request.id}`}
                >
                  <Glyph name="warn" ink={tokens.colorAttentionText} />
                  <Text size={16} weight="semibold" style={styles.grow}>
                    {refusalWords(t, request, lines?.[request.id], locale)}
                  </Text>
                </View>
              )}
              <View style={styles.closed}>
                <Glyph
                  name={request.closed?.outcome === 'done' ? 'tick' : 'x'}
                  ink={tokens.colorInkSecondary}
                  size={16}
                />
                <View style={styles.grow}>
                  <Text size={15} weight="semibold">
                    {request.words}
                  </Text>
                  <Text size={14} style={styles.secondary}>
                    {closedWords(t, request, locale)}
                  </Text>
                  {request.closed?.reason != null && (
                    <Text size={14} style={styles.secondary}>
                      {t('service.floor.requests.reasonLine', { reason: request.closed.reason })}
                    </Text>
                  )}
                </View>
              </View>
            </View>
          ))}
        </View>
      )}
    </>
  );
}

/** "{n} open" as the demo's chip: a request bubble while any is open, a tick at none; it grows with its words, which wrap whole in `room` (sc-137720). */
function OpenChip({ count, room }: { count: number; room: number }) {
  const { t } = useTranslation();
  const ink = count > 0 ? tokens.colorAttentionText : tokens.colorAccentText;

  return (
    <View
      style={[
        styles.chip,
        { backgroundColor: count > 0 ? tokens.colorAttentionTint : tokens.colorAccentTint },
      ]}
      testID="floor.requests.count"
    >
      <Glyph name={count > 0 ? 'request' : 'tick'} size={CHIP_GLYPH} ink={ink} />
      <View style={styles.shrinks}>
        <GrownWords
          size={13}
          weight="semibold"
          style={{ color: ink }}
          room={Math.max(0, room - CHIP_SIDES)}
        >
          {t('service.floor.requests.open', { count })}
        </GrownWords>
      </View>
    </View>
  );
}

/** A card's buttons, as the API allows them: the first is the primary unless it is Decline. */
function RequestButtons({
  request,
  actions,
  phone,
  onTake,
  onDone,
  onDecline,
  firstRef,
  declineRef,
  drawn,
  onCame,
  onLeft,
}: {
  request: GuestRequestRead;
  actions: RequestAction[];
  phone: boolean;
  onTake: () => void;
  onDone: () => void;
  onDecline: () => void;
  firstRef: (node: ViewInstance | null) => void;
  declineRef: (node: ViewInstance | null) => void;
  drawn: (action: RequestAction, node: ViewInstance | null) => void;
  onCame: (action: RequestAction) => void;
  onLeft: (action: RequestAction) => void;
}) {
  const { t } = useTranslation();
  if (actions.length === 0) return null;
  const press: Record<RequestAction, () => void> = {
    take: onTake,
    done: onDone,
    decline: onDecline,
  };

  return (
    <View style={styles.buttons}>
      {actions.map((action, at) =>
        at === 0 && action !== 'decline' ? (
          <PrimaryButton
            key={action}
            label={t(`service.floor.requests.${action}`)}
            ref={(node) => {
              firstRef(node);
              drawn(action, node);
            }}
            onPress={press[action]}
            onFocus={() => onCame(action)}
            onBlur={() => onLeft(action)}
            testID={`floor.request.${action}.${request.id}`}
          />
        ) : (
          <SecondaryButton
            key={action}
            label={t(`service.floor.requests.${action}`)}
            tall={phone}
            ref={(node) => {
              if (at === 0) firstRef(node);
              if (action === 'decline') declineRef(node);
              drawn(action, node);
            }}
            onPress={press[action]}
            onFocus={() => onCame(action)}
            onBlur={() => onLeft(action)}
            testID={`floor.request.${action}.${request.id}`}
          />
        ),
      )}
    </View>
  );
}

/** Add request (sc-4023): who asked, a kind, the words, and the line saying where it goes; Change a plate adds whose plate and the new dish (sc-105404). Nothing is sent with a field missing. */
export function AddRequestForm({
  read,
  table,
  tableName,
  phone,
  onSend,
  onCancel,
  loadPlates,
  offline,
  docked,
  form,
  onForm,
  quick,
}: {
  read: FloorRead;
  table: FloorTable;
  tableName: string;
  phone: boolean;
  /** Beside the table on a tablet held sideways, where no sheet moves the screen reader in. */
  docked: boolean;
  onSend: (form: RequestForm) => Promise<RequestAdded>;
  onCancel: () => void;
  /** What Change a plate may give each seat. */
  loadPlates: () => Promise<PlatesRead>;
  /** Whether the add was refused for want of a connection. */
  offline: boolean;
  /** Held by the screen, so a turn between the docked panel and the sheet keeps what was typed. */
  form: RequestForm;
  onForm: (form: RequestForm) => void;
  /** As of when the form opened, held by the screen beside the draft. */
  quick: QuickWords;
}) {
  const { t, i18n } = useTranslation();
  const [, reportRefusal, errorAttempt] = useFieldRefusal<void>(undefined);
  const [wrong, setWrong] = useState<RequestField[]>([]);
  const [failed, setFailed] = useState(false);
  const [dishes, setDishes] = useState<PlateDishesState>(() => dishesOnOpen(form.kind));
  const [readOffline, setReadOffline] = useState(false);
  const wordsRef = useRef<TextInputInstance | null>(null);
  const kindRef = useRef<ViewInstance | null>(null);
  const seatRef = useRef<ViewInstance | null>(null);
  const dishRef = useRef<ViewInstance | null>(null);
  const plate = form.kind === 'plate';
  const plates = Array.isArray(dishes) ? dishes : null;
  const unread = plate && dishesUnread(dishes);
  const locale = dateLocale();
  const seatWhy = (seat: string | null) => {
    const options = plates?.find((one) => one.seat === seat);

    return options == null ? null : seatWhyWords(t, options, locale);
  };
  const chosen = plate ? plates?.find((one) => one.seat === form.seat) : undefined;
  const chosenOk = chosen != null && seatWhy(chosen.seat) == null;
  const quickShown = quickWordsShown(form.kind, quick);
  const head = useRef<TextHandle | null>(null);
  useEffect(() => {
    if (!docked) return;
    const timer = setTimeout(() => moveScreenReaderFocus(head.current), 300);

    return () => clearTimeout(timer);
  }, [docked]);
  const set = (next: Partial<RequestForm>) => {
    onForm({ ...form, ...next });
    const answered: RequestField[] = [
      ...('kind' in next ? (['kind'] as const) : []),
      ...(next.seat != null ? (['seat'] as const) : []),
      ...(next.dish != null ? (['dish'] as const) : []),
      ...(next.words?.trim() ? (['words'] as const) : []),
    ];
    setWrong((was) => was.filter((field) => !answered.includes(field)));
  };
  const hasError = (field: RequestField) => wrong.includes(field);

  const readOnOpen = useRef(dishes === 'reading');
  useEffect(() => {
    if (!readOnOpen.current) return;
    readOnOpen.current = false;
    void loadPlates().then(setDishes);
  }, [loadPlates]);

  function readDishes(): void {
    setDishes('reading');
    void loadPlates().then(setDishes);
  }

  function readAgain(): void {
    setReadOffline(false);
    void loadPlates().then((answer) => {
      const next = afterReadAgain(dishes, answer);
      setDishes(next.dishes);
      setReadOffline(next.offline);
      if (next.say === 'offline') readOut(t('service.floor.requests.offlineForm'));
      if (next.say === 'read') {
        readOut(t('service.floor.requests.plate.dishesRead', { table: tableName }));
      }
    });
  }

  function chooseKind(kind: RequestKind): void {
    if (kind === 'plate' && dishes === 'notAsked') readDishes();
    set({
      kind,
      seat:
        kind === 'plate'
          ? seatWhy(form.seat) == null && form.seat != null
            ? form.seat
            : null
          : form.seat,
      dish: kind === 'plate' ? form.dish : null,
    });
  }

  async function send(): Promise<void> {
    setFailed(false);
    const missing = missingRequestFields(form, {
      unread,
      seatRuledOut: plate && form.seat != null && seatWhy(form.seat) != null,
    });
    if (missing.length > 0) {
      setWrong(missing);
      reportRefusal();
      if (missing[0] === 'kind') moveScreenReaderFocus(kindRef.current);
      if (missing[0] === 'seat') moveScreenReaderFocus(seatRef.current);
      if (missing[0] === 'dish') moveScreenReaderFocus(dishRef.current ?? seatRef.current);
      if (missing[0] === 'words') focusRefused(wordsRef);

      return;
    }
    const answer = await onSend(form);
    if (answer.kind === 'failed') setFailed(true);
  }

  const seatChoices = [
    ...(plate ? [] : [{ seat: null, label: t('service.floor.requests.wholeTable'), id: 'table' }]),
    ...table.guests.map((guest) => ({
      seat: String(guest.seat),
      label: t('service.floor.seat', { seat: guest.seat }),
      id: String(guest.seat),
    })),
  ];
  const whys = plate && !unread ? seatChoices.flatMap((choice) => seatWhy(choice.seat) ?? []) : [];

  return (
    <View style={styles.form} testID="floor.requests.form">
      <Text ref={head} size={22} weight="bold" accessibilityRole="header">
        {t('service.floor.requests.formTitle', { table: tableName })}
      </Text>
      <Field
        label={t('service.floor.requests.kind')}
        error={hasError('kind') ? t('service.floor.requests.chooseKind') : null}
        errorAttempt={errorAttempt}
      >
        <View style={styles.choices} accessibilityRole="radiogroup">
          {REQUEST_KINDS.map((kind, at) => (
            <Choice
              key={kind}
              ref={at === 0 ? kindRef : undefined}
              word={t(`service.floor.requests.kinds.${kind}`)}
              on={form.kind === kind}
              phone={phone}
              onPress={() => chooseKind(kind)}
              testID={`floor.requests.kind.${kind}`}
            />
          ))}
        </View>
      </Field>
      {plate && plates != null && plates.length > 0 && changeableSeats(plates).length === 0 && (
        <Text
          size={14}
          weight="semibold"
          style={hasError('seat') ? styles.refusal : undefined}
          testID="floor.requests.noSeat"
        >
          {t('service.floor.requests.plate.noSeat')}
        </Text>
      )}
      <Field
        label={t(plate ? 'service.floor.requests.plate.whose' : 'service.floor.requests.who')}
        error={hasError('seat') ? t('service.floor.requests.plate.chooseSeat') : null}
        errorAttempt={errorAttempt}
        help={whys}
        ref={seatRef}
      >
        <View style={styles.choices} accessibilityRole="radiogroup">
          {seatChoices.map((choice) => (
            <Choice
              key={choice.id}
              word={choice.label}
              on={form.seat === choice.seat}
              off={plate && seatWhy(choice.seat) != null}
              phone={phone}
              onPress={() => set(plate ? { seat: choice.seat, dish: null } : { seat: choice.seat })}
              testID={`floor.requests.who.${choice.id}`}
            />
          ))}
        </View>
      </Field>
      {unread && (
        <Field
          label={t('service.floor.requests.plate.newDish')}
          error={hasError('dish') ? t('service.floor.requests.plate.unreadDish') : null}
          errorAttempt={errorAttempt}
          ref={dishRef}
        >
          <View style={styles.unread} testID="floor.requests.dish.unread">
            <Text size={15} weight="semibold">
              {t('service.floor.requests.plate.unread', { table: tableName })}
            </Text>
            <QuietButton
              label={t('service.floor.requests.plate.readAgain')}
              onPress={readAgain}
              testID="floor.requests.dish.readAgain"
            />
          </View>
        </Field>
      )}
      {plate && chosen != null && chosenOk && (
        <Field
          label={t('service.floor.requests.plate.newDish')}
          error={hasError('dish') ? t('service.floor.requests.plate.chooseDish') : null}
          errorAttempt={errorAttempt}
          ref={dishRef}
        >
          <DishChoices seat={chosen} on={form.dish} onPick={(dish) => set({ dish })} />
        </Field>
      )}
      <Field
        label={t('service.floor.requests.words')}
        error={hasError('words') ? t('service.floor.requests.sayWhat') : null}
        errorAttempt={errorAttempt}
        help={t('service.floor.requests.wordsCount', {
          count: visibleLength(form.words),
          max: REQUEST_WORDS_MAX,
        })}
      >
        <TextField
          accessibilityLabel={t('service.floor.requests.words')}
          ref={wordsRef}
          value={form.words}
          onChangeText={(words) => set({ words })}
          multiline
          wrong={hasError('words')}
          testID="floor.requests.words"
        />
      </Field>
      {quickShown.length > 0 && (
        <Field label={t('service.floor.requests.quick')}>
          <View style={styles.choices} testID="floor.requests.quick">
            {quickShown.map((words, at) => (
              <Choice
                key={words}
                word={words}
                name={t('service.floor.requests.useQuick', { words })}
                role="button"
                on={quickWordChosen(form, words)}
                phone={phone}
                onPress={() => set(takeQuickWord(form, words))}
                testID={`floor.requests.quick.${at}`}
              />
            ))}
          </View>
        </Field>
      )}
      <Text size={14} style={styles.secondary} testID="floor.requests.route">
        {routeWords(t, read, table, form, i18n.language)}
      </Text>
      {(offline || failed || (unread && readOffline)) && (
        <Text size={14} weight="semibold" accessibilityRole="alert" style={styles.refusal}>
          {offline
            ? t('service.floor.requests.offlineAdd')
            : failed
              ? t('service.floor.requests.failed')
              : t('service.floor.requests.offlineForm')}
        </Text>
      )}
      <View style={phone ? styles.stacked : styles.row}>
        {!phone && (
          <SecondaryButton
            label={t('service.floor.cancel')}
            paired
            onPress={onCancel}
            testID="floor.requests.cancel"
          />
        )}
        <PrimaryButton
          label={t('service.floor.requests.add')}
          paired={!phone}
          onPress={() => void send()}
          testID="floor.requests.send"
        />
        {phone && (
          <SecondaryButton
            label={t('service.floor.cancel')}
            stacked
            onPress={onCancel}
            testID="floor.requests.cancel"
          />
        )}
      </View>
    </View>
  );
}

/** Change a plate's New dish: the seat's flags, then each course that can still change, with what they have now and the dishes they may change to. */
function DishChoices({
  seat,
  on,
  onPick,
}: {
  seat: SeatPlateOptions;
  on: RequestForm['dish'];
  onPick: (dish: NonNullable<RequestForm['dish']>) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const other = otherAllergyWords(t, seat);

  return (
    <View style={styles.dishes}>
      <FlagLines words={flagWords(t, seat.flags, 'meal')} />
      {other != null && (
        <Text size={14} style={styles.secondary}>
          {other}
        </Text>
      )}
      {seat.courses
        .filter((course) => course.changeable)
        .map((course) => (
          <View key={course.id} style={styles.course}>
            <Text size={15} weight="bold" accessibilityRole="header">
              {course.name}
            </Text>
            <Text size={14} style={styles.secondary}>
              {t(
                course.fired
                  ? 'service.floor.requests.plate.nowToServe'
                  : 'service.floor.requests.plate.nowNotFired',
                {
                  dish:
                    course.now == null
                      ? t('service.floor.requests.plate.nothingChosen')
                      : plateName(t, course.now),
                },
              )}
            </Text>
            {course.dishes.map((dish) => {
              const refused = refusedWords(t, seat, dish);
              const checked = on?.dish === dish.dish && on.variant === dish.variant;
              const id = `${dish.dish}.${dish.variant ?? 'dish'}`;

              return (
                <Pressable
                  key={id}
                  onPress={
                    refused == null
                      ? () => onPick({ dish: dish.dish, variant: dish.variant })
                      : undefined
                  }
                  accessibilityRole="radio"
                  accessibilityState={{ checked, disabled: refused != null }}
                  accessibilityHint={refused ?? undefined}
                  style={[styles.dish, checked && styles.choiceOn, refused != null && styles.off]}
                  testID={`floor.requests.dish.${id}`}
                >
                  <Text size={16} weight="semibold">
                    {plateName(t, { name: dish.name, variant: dish.variantName })}
                  </Text>
                  {dishLines(t, dish, locale).map((line) => (
                    <Text key={line} size={13} style={styles.secondary}>
                      {line}
                    </Text>
                  ))}
                  {refused != null && (
                    <Text size={14} weight="semibold" style={styles.refusal}>
                      {refused}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
    </View>
  );
}

function FlagLines({ words }: { words: readonly string[] }) {
  return (
    <>
      {words.map((word) => (
        <View key={word} style={styles.flag}>
          <Glyph name="flag" size={13} ink={tokens.colorBrokenText} />
          <Text size={14} weight="semibold" style={styles.refusal}>
            {word}
          </Text>
        </View>
      ))}
    </>
  );
}

function Choice({
  word,
  name,
  role = 'radio',
  on,
  off = false,
  phone,
  onPress,
  testID,
  ref,
}: {
  ref?: RefObject<ViewInstance | null> | undefined;
  word: string;
  /** The screen reader's name, when it says more than the words. */
  name?: string;
  role?: 'radio' | 'button';
  on: boolean;
  off?: boolean;
  phone: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      ref={ref}
      onPress={off ? undefined : onPress}
      accessibilityRole={role}
      accessibilityLabel={name}
      accessibilityState={
        role === 'radio' ? { checked: on, disabled: off } : { selected: on, disabled: off }
      }
      style={[styles.choice, phone && styles.phoneHit, on && styles.choiceOn, off && styles.off]}
      testID={testID}
    >
      {on && <Glyph name="tick" size={14} ink={tokens.colorAccentText} />}
      <Text size={15} weight="semibold" style={[styles.word, off && styles.secondary]}>
        {word}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  part: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceSm },
  chip: {
    minHeight: 26,
    paddingHorizontal: CHIP_PAD,
    paddingVertical: 2,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: CHIP_GAP,
    flexShrink: 1,
  },
  shrinks: { flexShrink: 1 },
  kicker: { color: tokens.colorInkSecondary, letterSpacing: 0.4 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm, alignItems: 'center' },
  secondary: { color: tokens.colorInkSecondary },
  refusal: { color: tokens.colorBrokenText },
  grow: { flex: 1 },
  /** Its margin takes back the row's gap, so it never wraps onto Add request's line and pushes it right (sc-137720). */
  push: { flex: 1, marginLeft: -tokens.spaceSm },
  decline: { gap: tokens.spaceSm },
  warn: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAttentionTint,
  },
  closedEntry: { gap: tokens.spaceSm, paddingVertical: 8 },
  closed: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  sep: { borderTopWidth: 1, borderTopColor: tokens.colorBorder },
  card: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorInset,
  },
  form: { gap: tokens.spaceLg, paddingBottom: tokens.spaceLg },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  choice: {
    minHeight: tokens.sizeHit,
    maxWidth: '100%',
    paddingHorizontal: 16,
    paddingVertical: tokens.spaceSm,
    borderRadius: tokens.radiusPill,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  word: { flexShrink: 1 },
  choiceOn: {
    borderColor: tokens.colorAccent,
    borderWidth: 2,
    backgroundColor: tokens.colorAccentTint,
  },
  phoneHit: { minHeight: tokens.sizeHitPhonePrimary },
  off: { borderStyle: 'dashed', backgroundColor: tokens.colorInset },
  dishes: { gap: tokens.spaceSm },
  course: { gap: 6 },
  dish: {
    minHeight: tokens.sizeHitPhonePrimary,
    gap: 2,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    // Android keeps a dropped `dashed` on a reused view, so another seat's dish would still look refused.
    borderStyle: 'solid',
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  flag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  unread: {
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorInset,
  },
  plate: {
    gap: 4,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusSmall,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: tokens.spaceSm },
  stacked: { gap: tokens.spaceSm },
});
