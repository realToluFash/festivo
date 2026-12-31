import {
  type QueueBoardRead,
  type QueueBoardSection,
  type QueueMove,
  type QueuePlaceRead,
  numberFormat,
  queueUpNext,
} from '@soirely/domain';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { api } from '../api.ts';
import { dateLocale } from '../i18n/index.ts';
import {
  type QueuePanel,
  QUEUE_PANEL,
  afterMove,
  afterSave,
  backOnline,
  buildWords,
  cancelBuild,
  chooseSection,
  flaggedLine,
  initialsOf,
  moveInQueue,
  movedSaid,
  noticeShown,
  noticeWords,
  onItWords,
  pickPlace,
  pickSaid,
  placeLine,
  placeName,
  queueControls,
  rowSaid,
  saveBuilt,
  savedSaid,
  sectionLine,
  shownSection,
  startBuild,
  tagWords,
  withQueue,
} from '../kit/queueBoard.ts';
import { useQueueBoard } from '../kit/useQueueBoard.ts';
import { useLayout } from '../layout/useLayout.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, QuietButton, SecondaryButton } from './Buttons.tsx';
import { Glyph } from './Glyph.tsx';
import { ControlButton, ControlGap, PlaceNumber, TagPill } from './QueueParts.tsx';
import { useReadOut } from './ReadOut.tsx';
import { SETTLED_MS } from './Screen.tsx';
import { SHEET_GRABBER_STRIP, Sheet, SheetScrollView } from './Sheet.tsx';
import { Text } from './Text.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';

export type QueueLayout = 'phone' | 'portrait' | 'landscape';

export interface QueueSheet {
  open: boolean;
  onClose: () => void;
  opener: RefObject<ViewInstance | null>;
}

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** Each section's Queue on Service (sc-36033), for service.manage: the sections beside it on a tablet on its side, in a row over it upright, and on a phone a row that opens the section as a sheet. */
export function ServiceQueue({
  eventId,
  manage,
  online,
  layout,
  section: picked,
  onSection,
  onShown,
  withList,
  sheet,
}: {
  eventId: string;
  manage: boolean;
  online: boolean;
  layout: QueueLayout;
  /** The section picked, here or on How it's going's Sections card; until one is, the first with a table. */
  section: string | null;
  onSection: (section: string, row: ViewInstance | null) => void;
  /** Told the section the queue is on, picked or not, for the Sections card to mark. */
  onShown?: (section: string | null) => void;
  /** Queue lists the sections itself while How it's going's Sections card is not drawn, as before service starts. One mount goes from one to the other, so an open queue and one being built stay as they are. */
  withList: boolean;
  /** On a phone, the sheet the section opens in. */
  sheet?: QueueSheet;
}) {
  const { t } = useTranslation();
  const { seen, keep, readAgain } = useQueueBoard(eventId, manage);
  const [panel, setPanel] = useState<QueuePanel>(QUEUE_PANEL);
  const phone = useLayout().kind === 'phone';
  const [saving, setSaving] = useState(false);
  const [say, setSay] = useState<{ words: string; n: number } | null>(null);
  const [wasOnline, setWasOnline] = useState(online);
  if (online !== wasOnline) {
    setWasOnline(online);
    if (online) setPanel(backOnline);
  }
  const [wasPicked, setWasPicked] = useState<string | null>(null);
  if (picked !== wasPicked) {
    setWasPicked(picked);
    if (picked != null) setPanel((was) => chooseSection(was, picked));
  }
  const controls = useRef(new Map<string, ViewInstance>());
  const rows = useRef(new Map<string, ViewInstance>());
  const focusTo = useRef<string | null>(null);
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useReadOut(say?.words ?? null, { answer: say?.n ?? 0 });

  useEffect(() => {
    const to = focusTo.current;
    if (to == null) return;
    focusTo.current = null;
    if (focusTimer.current != null) clearTimeout(focusTimer.current);
    focusTimer.current = setTimeout(
      () => moveScreenReaderFocus(controls.current.get(to) ?? null),
      SETTLED_MS,
    );
  });

  useEffect(
    () => () => {
      if (focusTimer.current != null) clearTimeout(focusTimer.current);
    },
    [],
  );

  const section = seen.kind === 'shown' ? shownSection(seen.board, panel) : null;
  const shownId = section?.id ?? null;
  useEffect(() => {
    onShown?.(shownId);
  }, [onShown, shownId]);

  if (seen.kind === 'loading' || seen.kind === 'refused') return null;
  if (seen.kind === 'failed')
    return (
      <View style={styles.failed} testID="queue.failed">
        <View accessibilityRole="alert" style={styles.notice}>
          <Text size={15} weight="semibold">
            {t('service.queue.loadFailed')}
          </Text>
        </View>
        <SecondaryButton
          label={t('service.queue.tryAgain')}
          onPress={() => void readAgain()}
          testID="queue.tryAgain"
        />
      </View>
    );

  const board = seen.board;
  if (section == null) return null;

  function announce(words: string): void {
    setSay((was) => ({ words, n: (was?.n ?? 0) + 1 }));
  }

  async function press(at: QueueBoardSection, place: QueuePlaceRead, move: QueueMove) {
    const answer = await moveInQueue(online, place.key, move, () =>
      api.moveQueueTable(eventId, at.id, place.key, move),
    );
    setPanel((was) => afterMove(was, answer));
    if (answer.kind === 'offline') announce(t('service.queue.offline'));
    else if (answer.kind === 'failed') announce(t('service.queue.moveFailed'));
    else {
      keep(answer.queue);
      announce(movedSaid(t, placeName(t, place), answer.at, answer.queue.places.length));
      if (answer.focus != null) focusTo.current = `${place.key}|${answer.focus}`;
    }
  }

  async function save(at: QueueBoardSection) {
    const build = panel.build;
    if (build == null || build.picked.length === 0 || saving) return;
    setSaving(true);
    const answer = await saveBuilt(
      online,
      build,
      at.places.map((place) => place.key),
      (places, version) => api.saveQueue(eventId, at.id, places, version),
    );
    setSaving(false);
    setPanel((was) => afterSave(was, answer));
    if (answer.kind === 'saved' || answer.kind === 'changed') keep(answer.queue);
    if (answer.kind === 'saved') {
      const now = withQueue(board, answer.queue).sections.find((one) => one.id === at.id);
      announce(now == null ? '' : savedSaid(t, now));
    } else if (answer.kind === 'changed')
      announce(noticeWords(t, { kind: 'conflict', section: at.id, by: answer.by }));
    else
      announce(t(answer.kind === 'offline' ? 'service.queue.offline' : 'service.queue.saveFailed'));
  }

  const body = (
    <Panel
      board={board}
      section={section}
      panel={panel}
      phone={layout === 'phone'}
      controls={controls}
      onMove={(place, move) => void press(section, place, move)}
      onBuild={() => {
        if (!online) announce(t('service.queue.offline'));
        setPanel((was) => startBuild(was, section, online));
        if (online && section.id !== picked)
          onSection(section.id, rows.current.get(section.id) ?? null);
      }}
      onPick={(key) => setPanel((was) => pickPlace(was, key))}
      onSave={() => void save(section)}
      onCancel={() => setPanel(cancelBuild)}
    />
  );

  const heading = (
    <>
      <Text size={22} weight="bold" accessibilityRole="header">
        {section.name}
      </Text>
      <Text size={15} weight="medium" style={styles.secondary}>
        {sectionLine(t, dateLocale(), section)}
      </Text>
    </>
  );
  const sections = withList && (
    <Sections
      board={board}
      chosen={sheet?.open === false ? null : section.id}
      row={layout === 'portrait'}
      rows={rows}
      onPick={(id) => onSection(id, rows.current.get(id) ?? null)}
    />
  );

  if (sheet != null)
    return (
      <View testID="queue">
        {sections}
        <Sheet
          open={sheet.open}
          onClose={sheet.onClose}
          scrimLabel={t('service.queue.closeSection')}
          opener={sheet.opener}
          testID="queue.sheet"
        >
          <SheetScrollView
            holdsHeading
            style={styles.sheetScroll}
            contentContainerStyle={[styles.sheet, phone && styles.sheetUnderGrabber]}
            bounces={false}
            keyboardShouldPersistTaps="handled"
            testID="queue.sheet.scroll"
          >
            {heading}
            {body}
          </SheetScrollView>
        </Sheet>
      </View>
    );

  const beside = withList && layout === 'landscape';

  return (
    <View style={beside ? styles.side : styles.stack} testID="queue">
      {withList && (
        <View style={beside && styles.sideList} collapsable={false}>
          {sections}
        </View>
      )}
      <View style={[styles.stack, beside && styles.sidePanel]} collapsable={false}>
        {heading}
        {body}
      </View>
    </View>
  );
}

function Sections({
  board,
  chosen,
  row,
  rows,
  onPick,
}: {
  board: QueueBoardRead;
  chosen: string | null;
  row: boolean;
  rows: RefObject<Map<string, ViewInstance>>;
  onPick: (id: string) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();

  return (
    <View style={row ? styles.sectionRow : styles.sectionColumn}>
      {board.sections.map((one) => {
        const on = one.id === chosen;

        return (
          <Pressable
            key={one.id}
            ref={(node) => {
              if (node != null) rows.current.set(one.id, node);
              else rows.current.delete(one.id);
            }}
            onPress={() => onPick(one.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={({ pressed }) => [
              styles.sectionButton,
              row && styles.sectionChip,
              on && styles.sectionOn,
              pressed && styles.pressed,
            ]}
            testID={`queue.section.${one.id}`}
          >
            <Text size={16} weight={on ? 'bold' : 'semibold'}>
              {one.name}
            </Text>
            <Text size={14} style={styles.secondary}>
              {sectionLine(t, locale, one)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Panel({
  board,
  section,
  panel,
  phone,
  controls,
  onMove,
  onBuild,
  onPick,
  onSave,
  onCancel,
}: {
  board: QueueBoardRead;
  section: QueueBoardSection;
  panel: QueuePanel;
  phone: boolean;
  controls: RefObject<Map<string, ViewInstance>>;
  onMove: (place: QueuePlaceRead, move: QueueMove) => void;
  onBuild: () => void;
  onPick: (key: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const places = section.places;
  const build = panel.build?.section === section.id ? panel.build : null;
  const side = phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit;
  const next = queueUpNext(section);
  const notice = noticeShown(panel, section.id);

  return (
    <View style={styles.panel} testID="queue.panel">
      <Text size={13} weight="semibold" style={styles.kicker}>
        {t('service.queue.onIt')}
      </Text>
      {section.people.length === 0 ? (
        <Person
          initials="–"
          name={t('service.queue.nobodyOn', { section: section.name })}
          line={t('service.queue.putSomeone')}
        />
      ) : (
        section.people.map((person) => (
          <Person
            key={person.id}
            initials={initialsOf(person.name)}
            name={person.name}
            line={onItWords(t, board, section, person)}
          />
        ))
      )}
      {places.length === 0 ? (
        <Text size={15} style={styles.secondary} testID="queue.noTables">
          {t('service.queue.noTables', { section: section.name })}
        </Text>
      ) : (
        <View style={styles.queue}>
          <View style={styles.queueHead}>
            <Text size={20} weight="bold" accessibilityRole="header" style={styles.grow}>
              {t('service.queue.title')}
            </Text>
            {build == null && places.length > 1 && (
              <QuietButton
                label={t('service.queue.build')}
                onPress={onBuild}
                testID="queue.build"
              />
            )}
          </View>
          <Text size={14} style={styles.secondary}>
            {t('service.queue.explain')}
          </Text>
          {notice != null && (
            <View accessibilityRole="alert" style={styles.notice} testID="queue.notice">
              <Text size={15} weight="semibold">
                {noticeWords(t, notice)}
              </Text>
            </View>
          )}
          {build == null ? (
            places.map((place, index) => {
              const tags = tagWords(t, section, place);
              const flagged = flaggedLine(t, place);
              const name = placeName(t, place);
              const line = placeLine(t, place);

              return (
                <View
                  key={place.key}
                  style={[styles.row, index > 0 && styles.rowSep]}
                  testID={`queue.row.${place.key}`}
                >
                  <PlaceNumber n={index + 1} next={place.key === next} />
                  <View
                    accessible
                    accessibilityLabel={rowSaid(t, section, index)}
                    style={styles.rowText}
                  >
                    <Text size={16} weight="semibold">
                      {name}
                    </Text>
                    {tags.length > 0 && (
                      <View style={styles.tags}>
                        {tags.map((tag) => (
                          <TagPill key={tag.kind} kind={tag.kind} label={tag.label} />
                        ))}
                      </View>
                    )}
                    {line !== '' && (
                      <Text size={14} style={styles.secondary}>
                        {line}
                      </Text>
                    )}
                    {flagged != null && (
                      <View style={styles.flag}>
                        <View {...hidden}>
                          <Glyph name="flag" size={13} ink={tokens.colorBrokenText} />
                        </View>
                        <Text size={14} weight="semibold" style={styles.flagText}>
                          {flagged}
                        </Text>
                      </View>
                    )}
                  </View>
                  {places.length > 1 && (
                    <View style={[styles.controls, phone && styles.controlsPhone]}>
                      {queueControls(index, places.length).map((move, slot) =>
                        move == null ? (
                          <ControlGap key={`gap${slot}`} side={side} />
                        ) : (
                          <ControlButton
                            key={move}
                            move={move}
                            label={t(`service.queue.move.${move}`, { table: name })}
                            side={side}
                            ref={(node) => {
                              const id = `${place.key}|${move}`;
                              if (node != null) controls.current.set(id, node);
                              else controls.current.delete(id);
                            }}
                            onPress={() => onMove(place, move)}
                            testID={`queue.${move}.${place.key}`}
                          />
                        ),
                      )}
                    </View>
                  )}
                </View>
              );
            })
          ) : (
            <Build
              section={section}
              picked={build.picked}
              phone={phone}
              onPick={onPick}
              onSave={onSave}
              onCancel={onCancel}
            />
          )}
        </View>
      )}
    </View>
  );
}

function Person({ initials, name, line }: { initials: string; name: string; line: string }) {
  return (
    <View style={styles.person}>
      <View style={styles.initials} {...hidden}>
        <Text size={13} weight="bold" accessible={false}>
          {initials}
        </Text>
      </View>
      <View style={styles.grow}>
        <Text size={15} weight="semibold">
          {name}
        </Text>
        {line !== '' && (
          <Text size={14} style={styles.secondary}>
            {line}
          </Text>
        )}
      </View>
    </View>
  );
}

function Build({
  section,
  picked,
  phone,
  onPick,
  onSave,
  onCancel,
}: {
  section: QueueBoardSection;
  picked: readonly string[];
  phone: boolean;
  onPick: (key: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const words = buildWords(t, dateLocale(), section, picked);
  useReadOut(words.line);
  const saveButton = (
    <PrimaryButton label={words.save} off={!words.canSave} onPress={onSave} testID="queue.save" />
  );
  const cancel = (
    <QuietButton label={t('service.queue.cancel')} onPress={onCancel} testID="queue.cancel" />
  );

  return (
    <View style={styles.build}>
      <Text size={15} weight="medium">
        {words.line}
      </Text>
      {section.places.map((place, index) => {
        const at = picked.indexOf(place.key);
        const name = placeName(t, place);
        const line = placeLine(t, place);

        return (
          <Pressable
            key={place.key}
            onPress={() => onPick(place.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: at >= 0 }}
            accessibilityLabel={pickSaid(t, name, picked, place.key)}
            style={({ pressed }) => [
              styles.row,
              index > 0 && styles.rowSep,
              pressed && styles.pressed,
            ]}
            testID={`queue.pick.${place.key}`}
          >
            <View style={[styles.pickDisc, at >= 0 ? styles.pickOn : styles.pickOff]} {...hidden}>
              {at >= 0 && (
                <Text size={16} weight="bold" accessible={false} style={styles.onAccent}>
                  {numberFormat(dateLocale()).format(at + 1)}
                </Text>
              )}
            </View>
            <View style={styles.rowText}>
              <Text size={16} weight="semibold">
                {name}
              </Text>
              {line !== '' && (
                <Text size={14} style={styles.secondary}>
                  {line}
                </Text>
              )}
            </View>
          </Pressable>
        );
      })}
      {phone ? (
        <View style={styles.stackButtons}>
          {saveButton}
          {cancel}
        </View>
      ) : (
        <View style={styles.pair}>
          {cancel}
          {saveButton}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  failed: { gap: 12 },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  onAccent: { color: tokens.colorInkOnDark },
  kicker: { color: tokens.colorInkSecondary, letterSpacing: 0.6, textTransform: 'uppercase' },
  pressed: { opacity: tokens.opacityPressed },
  stack: { gap: tokens.spaceMd },
  side: { flexDirection: 'row', gap: tokens.spaceLg, alignItems: 'flex-start' },
  sideList: { width: 320 },
  sidePanel: { flex: 1, minWidth: 0 },
  sectionColumn: { gap: tokens.spaceSm },
  sectionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  sectionButton: {
    minHeight: tokens.sizeHit,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    gap: 2,
  },
  sectionChip: { minWidth: 220 },
  sectionOn: {
    borderWidth: 2,
    borderColor: tokens.colorAccent,
    backgroundColor: tokens.colorAccentTint,
  },
  panel: {
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    gap: tokens.spaceSm,
  },
  person: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd, minHeight: 48 },
  initials: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: tokens.colorInset,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetScroll: { flexShrink: 1 },
  sheet: { gap: tokens.spaceSm, padding: tokens.spaceXxl },
  sheetUnderGrabber: { paddingTop: 27 - SHEET_GRABBER_STRIP },
  queue: { gap: tokens.spaceSm, marginTop: tokens.spaceMd },
  queueHead: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  notice: { padding: tokens.spaceMd, borderRadius: 12, backgroundColor: tokens.colorInset },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    minHeight: 64,
    paddingVertical: 10,
  },
  rowSep: { borderTopWidth: 1, borderTopColor: tokens.colorBorder },
  rowText: { flex: 1, minWidth: 0, gap: 3 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  flag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  flagText: { color: tokens.colorBrokenText },
  controls: { flexDirection: 'row', gap: 6 },
  controlsPhone: { flexDirection: 'column' },
  build: { gap: tokens.spaceSm },
  pickDisc: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickOn: { backgroundColor: tokens.colorAccent },
  pickOff: { borderWidth: 2, borderColor: tokens.colorControlBorder },
  stackButtons: { gap: tokens.spaceXs, marginTop: tokens.spaceMd },
  pair: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: tokens.spaceMd,
    marginTop: tokens.spaceMd,
  },
});
