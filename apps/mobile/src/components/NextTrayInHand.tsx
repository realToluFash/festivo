import {
  type NextItem,
  type NextPlate,
  type NextTray,
  type SentBackReason,
  SENT_BACK_REASONS,
  canBringAfter,
  servedByAll,
  unsettled,
} from '@soirely/domain';
import { type TFunction } from 'i18next';
import { type ReactNode, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { blockName } from '../kit/blockName.ts';
import { NAME_MIN } from '../layout/nameColumn.ts';
import { flagWords } from '../kit/flagWords.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, QuietButton, SecondaryButton } from './Buttons.tsx';
import { FlagWords, clock } from './FloorScreen.tsx';
import { Glyph } from './Glyph.tsx';
import { Initials } from './Initials.tsx';
import { useNameColumn } from './NameColumn.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { ReadOut } from './ReadOut.tsx';
import { KEPT_STEP_CHIP_LEAD, KeptStepChip } from './ServiceOffline.tsx';
import { Chip } from './station/StationParts.tsx';
import { Text } from './Text.tsx';

export type TrayStep =
  | { kind: 'mark'; plateId: string; key: string; item: string; mark: 'on' | 'notOn'; who: string }
  | { kind: 'bringAfter'; plateId: string; key: string; item: string; who: string; runOut: boolean }
  | { kind: 'takeOff'; plateId: string; who: string }
  | { kind: 'check'; left: number }
  | { kind: 'take' }
  | { kind: 'tick'; plate: NextPlate; who: string }
  | { kind: 'allServed'; ticked: NextPlate[] }
  | { kind: 'sendBack'; plate: NextPlate; reason: SentBackReason; who: string }
  | { kind: 'pause' }
  | { kind: 'carryOn' };

function itemName(t: TFunction, item: { name: string | null }): string {
  return item.name ?? t('service.floor.chefsChoice');
}

/** The plate's dish, each item left to follow or brought after said so. */
export function dishOf(t: TFunction, one: NextPlate, marks: readonly NextItem[] = []): string {
  const after = new Set([
    ...(one.plate.toFollow ?? []),
    ...marks.filter((item) => item.mark === 'bringAfter').map((item) => item.key),
  ]);

  return one.plate.items
    .map((item) =>
      after.has(item.key)
        ? t('service.next.toFollow', { item: itemName(t, item) })
        : itemName(t, item),
    )
    .join(', ');
}

export function seatOf(t: TFunction, one: NextPlate): string {
  return t('service.floor.seat', { seat: one.guest.seat });
}

/** The guest by seat and full name where the read gives it, else by seat alone. */
export function whoOf(t: TFunction, one: NextPlate): string {
  return one.guest.name == null
    ? seatOf(t, one)
    : t('service.next.seatName', { seat: seatOf(t, one), name: one.guest.name });
}

function owedLine(t: TFunction, one: NextPlate): string | null {
  const reason = one.plate.owedReason;
  if (!one.owed || reason == null) return null;
  const last = one.plate.sentBack.at(-1);
  const why =
    reason === 'sentBack' && last != null
      ? t('service.next.sentBackWhy', { reason: t(`service.sentBack.${last.reason}`) })
      : t(`service.owed.${reason}`);

  return one.course == null
    ? t('service.next.first', { why })
    : t('service.next.firstCourse', { why, course: one.course });
}

const WAITING_GLYPH = 14;

export function Waiting({ on }: { on: boolean }) {
  const { t } = useTranslation();
  if (!on) return null;

  return (
    <View style={styles.waiting}>
      <Glyph name="clock" size={WAITING_GLYPH} ink={tokens.colorAttentionText} />
      <Text size={13} weight="semibold" style={styles.attention}>
        {t('service.waitingToSend')}
      </Text>
    </View>
  );
}

export function Who({ plate, children }: { plate: NextPlate; children?: ReactNode }) {
  const { t } = useTranslation();
  const owed = owedLine(t, plate);

  return (
    <View style={styles.who}>
      <Text size={17} weight="semibold">
        {whoOf(t, plate)}
      </Text>
      <FlagWords guest={plate.guest} />
      {owed != null && (
        <View style={styles.first}>
          <Glyph name="undo" size={14} ink={tokens.colorInk} />
          <Text size={14} weight="semibold">
            {owed}
          </Text>
        </View>
      )}
      {children}
    </View>
  );
}

function plateWords(t: TFunction, one: NextPlate, extra: string): string {
  return [
    seatOf(t, one),
    one.guest.name ?? '',
    dishOf(t, one),
    ...flagWords(t, one.guest.flags, 'meal'),
    owedLine(t, one) ?? '',
    extra,
  ]
    .filter((x) => x !== '')
    .join(', ');
}

/** The tray in hand (sc-1361): its stops and marks until the check passes, then the table, one guest ticked by name at a time. */
export function NextTrayInHand({
  tray,
  phone,
  failedCheck,
  sendingBack,
  lead,
  keptOn,
  onSendingBack,
  onStep,
}: {
  tray: NextTray;
  phone: boolean;
  failedCheck: boolean;
  sendingBack: string | null;
  lead: string | null;
  keptOn: ReadonlySet<string | undefined>;
  onSendingBack: (plateId: string | null) => void;
  onStep: (step: TrayStep) => void;
}) {
  const { t } = useTranslation();
  const paused = tray.tray.paused ?? null;
  const given = tray.tray.given ?? null;
  const table = blockName(t, tray.table);

  return (
    <View style={[styles.card, styles.tray]} testID="next.inHand">
      <Text size={13} weight="bold" style={styles.kicker}>
        {t('service.next.trayInHand')}
      </Text>
      <Text size={24} weight="bold" accessibilityRole="header">
        {t('service.next.trayTitle', { table, count: tray.plates.length })}
      </Text>
      {given?.by != null && (
        <ReadOut words={t('service.next.givenLine', { table, lead: given.by.name })}>
          <Text size={15} weight="semibold" testID="next.givenLine">
            {t('service.next.givenLine', { table, lead: given.by.name })}
          </Text>
        </ReadOut>
      )}
      {paused != null && (
        <ReadOut
          words={t('service.next.pausedSince', {
            time: clock(new Date(paused.at)),
            name: paused.by?.name ?? t('service.unnamed'),
          })}
          style={styles.paused}
          testID="next.paused"
        >
          <Glyph name="pause" size={16} ink={tokens.colorPausedText} />
          <Text size={15} weight="semibold" style={styles.pausedText}>
            {t('service.next.pausedSince', {
              time: clock(new Date(paused.at)),
              name: paused.by?.name ?? t('service.unnamed'),
            })}
          </Text>
          <Waiting on={keptOn.has('pauseTray') || keptOn.has('carryOn')} />
        </ReadOut>
      )}
      {tray.stage === 'atTable' ? (
        <AtTable
          tray={tray}
          phone={phone}
          sendingBack={sendingBack}
          lead={lead}
          keptOn={keptOn}
          onSendingBack={onSendingBack}
          onStep={onStep}
        />
      ) : (
        <Route tray={tray} phone={phone} failed={failedCheck} keptOn={keptOn} onStep={onStep} />
      )}
      {paused != null ? (
        <PrimaryButton
          label={t('service.next.carryOn')}
          onPress={() => onStep({ kind: 'carryOn' })}
          testID="next.carryOn"
        />
      ) : (
        tray.stage !== 'atTable' && (
          <SecondaryButton
            label={t('service.next.pause')}
            onPress={() => onStep({ kind: 'pause' })}
            testID="next.pause"
          />
        )
      )}
    </View>
  );
}

function Route({
  tray,
  phone,
  failed,
  keptOn,
  onStep,
}: {
  tray: NextTray;
  phone: boolean;
  failed: boolean;
  keptOn: ReadonlySet<string | undefined>;
  onStep: (step: TrayStep) => void;
}) {
  const { t } = useTranslation();
  const firstLeft = useRef<ViewInstance | null>(null);
  const left = failed ? unsettled(tray) : [];
  const firstKey = left[0] == null ? '' : `${left[0].plateId}.${left[0].item}`;
  const passed = tray.stage === 'checked';
  const readOnly = tray.tray.paused != null || passed;

  useEffect(() => {
    if (failed) moveScreenReaderFocus(firstLeft.current);
  }, [failed, firstKey]);

  return (
    <>
      {tray.stops.map((stop, n) => (
        <View key={stop.id} style={styles.stop}>
          <View style={styles.stopHead}>
            <Text size={13} weight="bold" style={styles.kicker}>
              {t('service.next.stop', { n: n + 1 })}
            </Text>
            <Text size={19} weight="bold" accessibilityRole="header">
              {stop.name}
            </Text>
            {stop.cooks.map((cook) => (
              <View key={cook} style={styles.person}>
                <View
                  style={styles.initials}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                >
                  <Initials name={cook} size={12} weight="bold" />
                </View>
                <Text size={14} style={styles.secondary}>
                  {t('service.next.dishesHere', { cook })}
                </Text>
              </View>
            ))}
          </View>
          {stop.rows.length === 0 && (
            <Text size={14} style={styles.secondary}>
              {t('service.next.pickUp')}
            </Text>
          )}
          {stop.rows.map(({ plate, items }) => (
            <View key={plate.plate.id} style={styles.plate}>
              <Who plate={plate} />
              {items.map((item) => {
                const key = `${plate.plate.id}.${item.key}`;

                return (
                  <ItemRow
                    key={key}
                    tray={tray}
                    plate={plate}
                    item={item}
                    phone={phone}
                    readOnly={readOnly}
                    left={left.some((one) => `${one.plateId}.${one.item}` === key)}
                    waiting={keptOn.has(key)}
                    target={key === firstKey ? firstLeft : null}
                    onStep={onStep}
                  />
                );
              })}
            </View>
          ))}
        </View>
      ))}
      {left.length > 0 && (
        <View accessibilityRole="alert" style={styles.refused}>
          <Glyph name="slash" ink={tokens.colorBrokenText} />
          <Text size={15} weight="semibold" style={[styles.grow, styles.broken]}>
            {t('service.next.leftLine', { count: left.length })}
          </Text>
        </View>
      )}
      {passed ? (
        <>
          <View style={styles.checked}>
            <Glyph name="tick" ink={tokens.colorAccentText} />
            <Text size={16} weight="semibold" style={[styles.accent, styles.grow]}>
              {t('service.stage.checked')}
            </Text>
            <Waiting on={keptOn.has('check')} />
          </View>
          {tray.tray.paused == null && (
            <PrimaryButton
              label={t('service.next.take')}
              onPress={() => onStep({ kind: 'take' })}
              testID="next.take"
            />
          )}
        </>
      ) : (
        tray.tray.paused == null &&
        tray.plates.length > 0 && (
          <PrimaryButton
            label={t('service.next.check')}
            onPress={() => onStep({ kind: 'check', left: unsettled(tray).length })}
            testID="next.check"
          />
        )
      )}
    </>
  );
}

function ItemRow({
  tray,
  plate,
  item,
  phone,
  readOnly,
  left,
  waiting,
  target,
  onStep,
}: {
  tray: NextTray;
  plate: NextPlate;
  item: NextItem;
  phone: boolean;
  readOnly: boolean;
  left: boolean;
  waiting: boolean;
  target: { current: ViewInstance | null } | null;
  onStep: (step: TrayStep) => void;
}) {
  const { t } = useTranslation();
  const name = itemName(t, item);
  const who = whoOf(t, plate);
  const key = `${plate.plate.id}.${item.key}`;
  const side = phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit;
  const keptStep = waiting && item.runOut;
  const waitingWord = waiting ? t('service.waitingToSend') : '';
  const column = useNameColumn(
    item.toFollow
      ? [{ text: name, size: 16 }]
      : [
          { text: name, size: 16 },
          ...(left ? [{ text: t('service.next.stillToSettle'), size: 14 }] : []),
          ...(waiting
            ? [
                {
                  text: waitingWord,
                  size: 13,
                  lead: keptStep ? KEPT_STEP_CHIP_LEAD : WAITING_GLYPH + tokens.spaceXxs,
                },
              ]
            : []),
        ],
  );
  const nameColumn = [styles.name, { minWidth: column.minWidth }];

  if (item.toFollow) {
    return (
      <View style={styles.item} onLayout={column.onRow}>
        {column.measure}
        <Text size={16} weight="semibold" style={nameColumn}>
          {name}
        </Text>
        <Text size={14} weight="semibold" style={styles.secondary}>
          {t('service.owed.toFollow')}
        </Text>
      </View>
    );
  }

  const notOn = item.mark === 'notOn';
  const after = item.mark === 'bringAfter';
  const runOut = item.runOut && item.mark == null;
  const markNotOn = () =>
    onStep({
      kind: 'mark',
      plateId: plate.plate.id,
      key: item.key,
      item: name,
      mark: 'notOn',
      who,
    });

  if (runOut) {
    return (
      <View style={styles.itemBox}>
        <Pressable
          onPress={markNotOn}
          disabled={readOnly}
          accessibilityRole="button"
          accessibilityState={{ disabled: readOnly }}
          accessibilityLabel={t('service.runOut.markNotOnSaid', { item: name, who })}
          style={[styles.item, { minHeight: side }]}
          onLayout={column.onRow}
          testID={`next.runOut.${key}`}
        >
          {column.measure}
          <View style={nameColumn}>
            <Text size={16} weight="semibold">
              {name}
            </Text>
            {keptStep && <KeptStepChip word={waitingWord} />}
          </View>
          <Chip status="runOutOnPlate" />
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.itemBox, left && styles.itemLeft]}>
      <View style={styles.item} onLayout={column.onRow}>
        {column.measure}
        <View style={nameColumn}>
          <Text size={16} weight="semibold">
            {name}
          </Text>
          {left && (
            <View
              ref={target}
              accessible
              accessibilityLabel={t('service.next.itemLeft', { item: name, who })}
            >
              <Text size={14} weight="semibold" style={styles.broken}>
                {t('service.next.stillToSettle')}
              </Text>
            </View>
          )}
          {item.instead != null && item.mark == null && (
            <Chip status="instead" words={t('service.runOut.instead', { item: item.instead })} />
          )}
          {keptStep ? <KeptStepChip word={waitingWord} /> : <Waiting on={waiting} />}
        </View>
        {after ? (
          <Text size={14} weight="semibold">
            {t('service.mark.bringAfter')}
          </Text>
        ) : (
          <View style={styles.segments} accessibilityRole="radiogroup">
            {(['on', 'notOn'] as const).map((mark) => {
              const chosen = item.mark === mark;

              return (
                <Pressable
                  key={mark}
                  onPress={() =>
                    onStep({
                      kind: 'mark',
                      plateId: plate.plate.id,
                      key: item.key,
                      item: name,
                      mark,
                      who,
                    })
                  }
                  disabled={readOnly}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: chosen, disabled: readOnly }}
                  accessibilityLabel={t('service.next.markLabel', {
                    item: name,
                    who,
                    mark: t(`service.mark.${mark}`),
                  })}
                  style={[styles.segment, { minHeight: side }, chosen && styles.segmentOn]}
                  testID={`next.mark.${key}.${mark}`}
                >
                  {chosen && mark === 'on' && (
                    <Glyph name="tick" size={15} ink={tokens.colorAccentText} />
                  )}
                  {chosen && mark === 'notOn' && (
                    <Glyph name="x" size={15} ink={tokens.colorBrokenText} />
                  )}
                  <Text
                    size={15}
                    weight={chosen ? 'bold' : 'semibold'}
                    style={!chosen && styles.secondary}
                  >
                    {t(`service.mark.${mark}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
      {after && item.runOut && (
        <Text size={14} style={styles.secondary}>
          {t('service.runOut.owedChoice', { name: plate.guest.name ?? seatOf(t, plate) })}
        </Text>
      )}
      {notOn && !readOnly && (
        <View style={styles.resolve}>
          {canBringAfter(tray, plate.plate.id, item.key) ? (
            <SecondaryButton
              label={t('service.mark.bringAfter')}
              paired={phone}
              onPress={() =>
                onStep({
                  kind: 'bringAfter',
                  plateId: plate.plate.id,
                  key: item.key,
                  item: name,
                  who,
                  runOut: item.runOut,
                })
              }
              accessibilityLabel={t('service.next.bringAfterWho', { item: name, who })}
              testID={`next.bringAfter.${key}`}
            />
          ) : (
            <Text size={14} weight="semibold" style={styles.nothingElse}>
              {item.runOut
                ? t('service.runOut.plateEmpty', { seat: seatOf(t, plate), item: name })
                : t('service.next.nothingElse')}
            </Text>
          )}
          <SecondaryButton
            label={t('service.next.takeOff')}
            paired={phone}
            onPress={() => onStep({ kind: 'takeOff', plateId: plate.plate.id, who })}
            accessibilityLabel={t('service.next.takeOffWho', { who })}
            testID={`next.takeOff.${key}`}
          />
        </View>
      )}
    </View>
  );
}

function AtTable({
  tray,
  phone,
  sendingBack,
  lead,
  keptOn,
  onSendingBack,
  onStep,
}: {
  tray: NextTray;
  phone: boolean;
  sendingBack: string | null;
  lead: string | null;
  keptOn: ReadonlySet<string | undefined>;
  onSendingBack: (plateId: string | null) => void;
  onStep: (step: TrayStep) => void;
}) {
  const { t } = useTranslation();
  const side = phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit;
  const byAll = servedByAll(tray.plates);
  const served = tray.plates.filter((one) => one.plate.stage === 'served').length;
  const toTick = tray.plates.filter((one) => one.plate.stage === 'onItsWay').length;

  return (
    <>
      <Text size={19} weight="bold" accessibilityRole="header">
        {t('service.next.at', { table: blockName(t, tray.table) })}
      </Text>
      {tray.plates.map((one) => {
        const isServed = one.plate.stage === 'served';
        const who = one.guest.name ?? seatOf(t, one);
        const stage = t(`service.stage.${one.plate.stage}`);

        return (
          <View key={one.plate.id} style={styles.plate}>
            <Who plate={one}>
              <Text size={14} style={styles.secondary}>
                {dishOf(t, one)}
              </Text>
            </Who>
            <Pressable
              onPress={isServed ? undefined : () => onStep({ kind: 'tick', plate: one, who })}
              disabled={isServed}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isServed }}
              accessibilityLabel={plateWords(t, one, stage)}
              style={[styles.tick, { minHeight: side }]}
              testID={`next.tick.${one.plate.id}`}
            >
              <View style={[styles.box, isServed ? styles.boxOn : styles.boxOff]}>
                {isServed && <Glyph name="tick" ink={tokens.colorCard} />}
              </View>
              <GuestBeside name={who}>
                <Text
                  size={14}
                  weight="semibold"
                  style={isServed ? styles.accent : styles.secondary}
                >
                  {stage}
                </Text>
              </GuestBeside>
            </Pressable>
            <Waiting on={keptOn.has(one.plate.id)} />
            {one.plate.stage === 'onItsWay' &&
              (sendingBack === one.plate.id ? (
                <SendBack
                  plate={one}
                  lead={lead}
                  onCancel={() => onSendingBack(null)}
                  onPick={(reason) => onStep({ kind: 'sendBack', plate: one, reason, who })}
                />
              ) : (
                <Pressable
                  onPress={() => onSendingBack(one.plate.id)}
                  accessibilityRole="button"
                  accessibilityLabel={t('service.next.sendBackWho', { who })}
                  style={[styles.textAction, { minHeight: side }]}
                  testID={`next.sendBack.${one.plate.id}`}
                >
                  <Glyph name="undo" size={16} ink={tokens.colorAccentText} />
                  <Text size={15} weight="semibold" style={styles.accent} accessible={false}>
                    {t('service.floor.sendBack')}
                  </Text>
                </Pressable>
              ))}
          </View>
        );
      })}
      {served > 0 && toTick > 0 && (
        <Text size={16} weight="semibold" testID="next.servedLine">
          {t('service.next.servedLine', {
            served: t('service.next.served', { count: served }),
            toTick: t('service.next.toTick', { count: toTick }),
          })}
        </Text>
      )}
      {byAll.length > 0 && (
        <PrimaryButton
          label={t('service.next.allServed')}
          onPress={() => onStep({ kind: 'allServed', ticked: byAll })}
          testID="next.allServed"
        />
      )}
    </>
  );
}

/** A guest's name with its stage beside it, the stage going under the name where a word would break beside it (sc-125245). */
function GuestBeside({ name, children }: { name: string; children: ReactNode }) {
  const column = useNameColumn([{ text: name, size: 16 }]);

  return (
    <View style={styles.beside} onLayout={column.onRow}>
      {column.measure}
      <Text size={16} weight="semibold" style={[styles.name, { minWidth: column.minWidth }]}>
        {name}
      </Text>
      {children}
    </View>
  );
}

function SendBack({
  plate,
  lead,
  onCancel,
  onPick,
}: {
  plate: NextPlate;
  lead: string | null;
  onCancel: () => void;
  onPick: (reason: SentBackReason) => void;
}) {
  const { t } = useTranslation();
  const items = plate.plate.items.map((item) => itemName(t, item)).join(', ');

  return (
    <View
      style={styles.reasons}
      accessibilityRole="radiogroup"
      testID={`next.reasons.${plate.plate.id}`}
    >
      <Text size={15} weight="semibold">
        {t('service.floor.sendBackTitle', { items })}
      </Text>
      {SENT_BACK_REASONS.map((reason) => (
        <View key={reason} style={styles.reason}>
          <SecondaryButton
            label={t(`service.sentBack.${reason}`)}
            onPress={() => onPick(reason)}
            testID={`next.reason.${plate.plate.id}.${reason}`}
          />
          {reason === 'allergyConcern' && (
            <Text size={14} weight="medium" style={styles.secondary}>
              {lead == null
                ? t('service.floor.alertsTheLead')
                : t('service.floor.alertsLead', { lead })}
            </Text>
          )}
        </View>
      ))}
      <QuietButton
        label={t('service.floor.cancel')}
        onPress={onCancel}
        testID={`next.keep.${plate.plate.id}`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    gap: tokens.spaceSm,
  },
  tray: { borderWidth: 2, borderColor: tokens.colorAccent, gap: tokens.spaceLg },
  kicker: { color: tokens.colorInkSecondary },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  grow: { flex: 1, minWidth: 0 },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXxs },
  attention: { color: tokens.colorAttentionText },
  broken: { color: tokens.colorBrokenText },
  who: { gap: tokens.spaceXxs },
  first: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  paused: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorPausedTint,
  },
  pausedText: { color: tokens.colorPausedText, flexShrink: 1 },
  stop: { gap: tokens.spaceSm, paddingTop: tokens.spaceSm },
  stopHead: { gap: tokens.spaceXxs },
  person: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  initials: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: tokens.colorInset,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plate: {
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceSm,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  itemBox: { gap: tokens.spaceSm, borderRadius: tokens.radiusInset },
  itemLeft: {
    padding: tokens.spaceSm,
    borderWidth: 2,
    borderColor: tokens.colorBroken,
    backgroundColor: tokens.colorBrokenTint,
  },
  item: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: tokens.spaceSm },
  name: { flexGrow: 1, flexShrink: 1, flexBasis: NAME_MIN },
  beside: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: tokens.spaceSm,
    rowGap: tokens.spaceXxs,
  },
  segments: {
    flexDirection: 'row',
    padding: tokens.spaceHair,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
    gap: tokens.spaceHair,
  },
  segment: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spaceXxs,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.radiusInset - 2,
  },
  segmentOn: { backgroundColor: tokens.colorCard },
  resolve: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceSm },
  nothingElse: { color: tokens.colorInk, flexShrink: 1 },
  refused: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorBrokenTint,
  },
  checked: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: tokens.spaceSm },
  tick: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  box: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: tokens.colorAccent },
  boxOff: {
    backgroundColor: tokens.colorCard,
    borderWidth: 2,
    borderColor: tokens.colorControlBorder,
  },
  textAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    alignSelf: 'flex-start',
  },
  reasons: { gap: tokens.spaceSm },
  reason: { gap: tokens.spaceXxs },
});
