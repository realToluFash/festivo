import type {
  AudienceBook,
  GuestCondition,
  PickableGuest,
  SavedAudience,
} from '@soirely/api-client';
import {
  ADDABLE,
  type Addable,
  CONDITION_WORDS,
  type Groups,
  QUICKS,
  type Quick,
  type Who,
  asCondition,
  audienceNameProblem,
  changedFrom,
  conditionKey,
  deletedGroups,
  nameProblemOf,
  neverReached,
  numberFormat,
  savedOf,
} from '@soirely/domain';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { api } from '../../api.ts';
import { currentLocale } from '../../i18n/index.ts';
import { useFieldRefusal } from '../../kit/fieldRefusal.ts';
import { type Counts, type Unloaded, quickWho } from '../../kit/guestMessages.ts';
import {
  conditionWords,
  conditionsWords,
  countWords,
  nameLine,
  savedInOrder,
} from '../../kit/whoWords.ts';
import type { Stale } from '../../offline.ts';
import { tokens } from '../../theme/tokens.ts';
import { AlertLine } from '../AlertLine.tsx';
import { Glyph } from '../Glyph.tsx';
import { DeliveryMark } from '../MessageMarks.tsx';
import { RadioMark } from '../RadioMark.tsx';
import { readOut } from '../ReadOut.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { Sheet, SheetScrollView } from '../Sheet.tsx';
import { type Anchor, AnchoredMenu, TextAction, anchorUnder } from '../Summary.tsx';
import { Text } from '../Text.tsx';
import { useOfflineAsOf } from '../useOfflineAsOf.ts';
import {
  BinMark,
  ChooseBody,
  ChooseFoot,
  ChooseFrame,
  CloseTo,
  DeleteAsk,
  InlineToast,
  NameBody,
  NotLoaded,
  OfflineLine,
  PanelHead,
} from './ToPanels.tsx';
import type { Counted } from './useAudienceMatch.ts';

const SAID_MS = 6000;
const FOCUS_MS = 600;

type Panel =
  | { kind: 'list' }
  | { kind: 'choose'; typed: string }
  | { kind: 'save'; name: string; wrong: string | null }
  | { kind: 'rename'; id: string; name: string; wrong: string | null };

interface ToView {
  panel: Panel;
  adding: 'top' | 'group' | null;
  seeing: boolean;
  saveRefused: string | null;
  menu: string | null;
  deleting: string | null;
  said: string | null;
  /** What takes VoiceOver focus once the view settles: a row, a panel's field, or the control a panel was opened from. */
  first: string | null;
}

const LIST_VIEW: ToView = {
  panel: { kind: 'list' },
  adding: null,
  seeing: false,
  saveRefused: null,
  menu: null,
  deleting: null,
  said: null,
  first: null,
};

const EMPTY_BOOK: AudienceBook = { audiences: [], groups: [] };

type Pick = Quick | 'all' | 'chosen' | 'who' | `saved:${string}`;

function pickOf(to: Who, saved: readonly SavedAudience[]): Pick {
  if (to.kind === 'all') return 'all';
  if (to.kind === 'chosen') return 'chosen';
  if (to.pick === 'notInvited') return 'who';
  if (to.pick.startsWith('saved:') && savedOf(saved, to.pick) == null) return 'who';

  return to.pick;
}

function chosenOf(to: Who): readonly string[] {
  return to.kind === 'chosen' ? to.ids : [];
}

/** To, as the web's Who gets it (sc-31556): a sheet on the phone, a 360 popover under the chip on the iPad, with Choose guests, Save this audience and Rename as panels inside it. */
export function ToAudience({
  open,
  eventId,
  to,
  counts,
  book,
  groups,
  guests,
  counted,
  offline,
  unloaded,
  trying,
  addresses,
  phone,
  opener,
  onTo,
  onBook,
  onChooseNone,
  onRetry,
  onClose,
}: {
  open: boolean;
  eventId: string;
  to: Who;
  counts: Counts;
  book: AudienceBook | null;
  groups: Groups;
  guests: readonly PickableGuest[] | null;
  counted: Counted;
  offline: Stale | null;
  unloaded: readonly Unloaded[];
  trying: Unloaded | null;
  /** guests.manage: addresses show in Choose guests and Find a guest matches them. */
  addresses: boolean;
  phone: boolean;
  opener: RefObject<ViewInstance | null>;
  onTo: (to: Who) => void;
  onBook: (book: AudienceBook) => void;
  /** Done or closing with nobody chosen: the overlay closes, and the refusal is said beside To. */
  onChooseNone: () => void;
  onRetry: (list: Unloaded) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const saved = book?.audiences ?? [];
  const [view, setView] = useState<ToView>(LIST_VIEW);
  const [wasOpen, setWasOpen] = useState(open);
  const [memory, setMemory] = useState<readonly string[]>(chosenOf(to));
  const [deleteRefused, setDeleteRefused] = useState<string | null>(null);
  const [at, setAt] = useState<Anchor | null>(null);
  // The rows and actions focus may return to, by key; filled as each mounts.
  const [refs] = useState(() => new Map<string, ScreenReaderTarget | null>());
  const findRef = useRef<TextInputInstance>(null);
  const nameRef = useRef<TextInputInstance>(null);
  const { height } = useWindowDimensions();
  const asOf = useOfflineAsOf(offline?.at ?? null);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setView(LIST_VIEW);
  }

  const refFor = (key: string) => (node: ScreenReaderTarget | null) => {
    refs.set(key, node);
  };
  const pick = pickOf(to, saved);
  const panel = view.panel;
  const savedLoaded = !unloaded.includes('saved');
  const guestsLoaded = !unloaded.includes('guests');
  const first =
    view.first ?? (panel.kind === 'list' ? (savedLoaded ? `row:${pick}` : 'retry') : null);

  useEffect(() => {
    if (!open || phone) return undefined;
    // The chip may only just have mounted, so it is measured once it has laid out.
    const measure = setTimeout(() => anchorUnder(opener, setAt), 300);

    return () => clearTimeout(measure);
  }, [open, phone, opener]);

  useEffect(() => {
    if (!open || first == null) return undefined;
    const later = setTimeout(() => {
      const target =
        first === 'find' ? findRef.current : first === 'name' ? nameRef.current : refs.get(first);
      moveScreenReaderFocus(target ?? null);
    }, FOCUS_MS);

    return () => clearTimeout(later);
  }, [open, first, panel.kind, refs]);

  const guestsWere = useRef(guestsLoaded);

  useEffect(() => {
    const arrived = !guestsWere.current && guestsLoaded;
    guestsWere.current = guestsLoaded;
    if (!arrived || !open || panel.kind !== 'choose') return;
    onTo({ kind: 'chosen', ids: memory });
    setView((now) => ({ ...now, first: 'find' }));
  }, [guestsLoaded, open, panel.kind, memory, onTo]);

  useEffect(() => {
    if (view.said == null) return undefined;
    const gone = setTimeout(() => setView((now) => ({ ...now, said: null })), SAID_MS);

    return () => clearTimeout(gone);
  }, [view.said]);

  const change = (next: Partial<ToView>) => setView((now) => ({ ...now, first: null, ...next }));
  const conditions = to.kind === 'conditions' ? to.conditions : [];
  const toConditions = (list: readonly GuestCondition[]) => {
    setView((now) => ({ ...now, seeing: false, saveRefused: null, first: null }));
    onTo({
      kind: 'conditions',
      conditions: list,
      pick: to.kind === 'conditions' ? to.pick : 'who',
    });
  };
  const pickSaved = (one: SavedAudience) =>
    onTo({
      kind: 'conditions',
      conditions: one.conditions.map(asCondition),
      pick: `saved:${one.id}`,
    });
  const pickWho = () => onTo({ kind: 'conditions', conditions, pick: 'who' });
  const openChoose = () => {
    if (guestsLoaded) onTo({ kind: 'chosen', ids: memory });
    change({
      panel: { kind: 'choose', typed: '' },
      first: guestsLoaded ? 'find' : 'retry',
      menu: null,
      deleting: null,
    });
  };
  const toggle = (id: string) => {
    const now = chosenOf(to);
    const next = now.includes(id) ? now.filter((one) => one !== id) : [...now, id];
    setMemory(next);
    onTo({ kind: 'chosen', ids: next });
  };
  const done = () => {
    if (chosenOf(to).length === 0) {
      onChooseNone();

      return;
    }
    change({ panel: { kind: 'list' }, first: 'row:chosen' });
  };
  const backToList = (focus: string) => change({ panel: { kind: 'list' }, first: focus });
  const namedFrom = panel.kind === 'rename' ? `more:${panel.id}` : 'save';
  const notSaved = (error: unknown, name: string) => {
    const problem = nameProblemOf(error);

    if (problem != null) return nameLine(problem, name, saved, t);

    return neverReached(error)
      ? t('eventMessages.notSavedOffline')
      : t('eventMessages.failRefused');
  };
  const [, reportNameRefusal, nameAttempt] = useFieldRefusal<void>(undefined);
  const refuseName = (wrong: string) => {
    reportNameRefusal();
    setView((now) =>
      now.panel.kind === 'save' || now.panel.kind === 'rename'
        ? { ...now, panel: { ...now.panel, wrong }, first: 'name' }
        : now,
    );
  };

  const askSave = () => {
    if (conditions.length === 0) {
      change({ saveRefused: t('eventMessages.noCondition'), first: 'save' });

      return;
    }
    change({ panel: { kind: 'save', name: '', wrong: null }, first: 'name', saveRefused: null });
  };
  const save = () => {
    if (panel.kind !== 'save') return;
    const name = panel.name;
    const problem = audienceNameProblem(saved, name);

    if (offline != null || book == null || problem != null) {
      refuseName(
        problem == null ? t('eventMessages.notSavedOffline') : nameLine(problem, name, saved, t),
      );

      return;
    }
    const kept = [...conditions];

    api.saveAudience(eventId, name.trim(), kept).then(
      (made) => {
        onBook({ ...book, audiences: [...book.audiences, made] });
        onTo({ kind: 'conditions', conditions: kept, pick: `saved:${made.id}` });
        change({
          panel: { kind: 'list' },
          said: t('eventMessages.savedSaid', { name: made.name }),
          first: `row:saved:${made.id}`,
        });
      },
      (error: unknown) => refuseName(notSaved(error, name)),
    );
  };
  const rename = () => {
    if (panel.kind !== 'rename') return;
    const { id, name } = panel;
    const problem = audienceNameProblem(saved, name, id);

    if (offline != null || book == null || problem != null) {
      refuseName(
        problem == null ? t('eventMessages.notSavedOffline') : nameLine(problem, name, saved, t),
      );

      return;
    }
    api.renameAudience(eventId, id, name.trim()).then(
      (renamed) => {
        onBook({
          ...book,
          audiences: book.audiences.map((one) => (one.id === id ? renamed : one)),
        });
        change({
          panel: { kind: 'list' },
          said: t('eventMessages.renamedSaid', { name: renamed.name }),
          first: `row:saved:${id}`,
        });
      },
      (error: unknown) => refuseName(notSaved(error, name)),
    );
  };
  const remove = (one: SavedAudience) => {
    const notDeleted = () => setDeleteRefused(t('eventMessages.notDeletedOffline'));

    if (offline != null || book == null) {
      notDeleted();

      return;
    }
    const wasPicked = pick === `saved:${one.id}`;

    api.deleteAudience(eventId, one.id).then(
      () => {
        onBook({ ...book, audiences: book.audiences.filter((each) => each.id !== one.id) });
        // The web's rule: deleting the picked audience keeps its conditions under Guests who….
        if (wasPicked) onTo({ kind: 'conditions', conditions, pick: 'who' });
        setDeleteRefused(null);
        change({
          deleting: null,
          menu: null,
          said: t('eventMessages.deletedSaid', { name: one.name }),
          first: wasPicked ? 'row:who' : `row:${pick}`,
        });
      },
      (error: unknown) =>
        neverReached(error) ? notDeleted() : setDeleteRefused(t('eventMessages.failRefused')),
    );
  };

  const close = () => {
    if (panel.kind === 'choose' && to.kind === 'chosen' && chosenOf(to).length === 0) {
      onChooseNone();

      return;
    }
    onClose();
  };

  const popHeight = Math.max(320, Math.min(640, height - (at?.y ?? 0) - 120));

  const content =
    panel.kind === 'choose' ? (
      <ChooseFrame
        phone={phone}
        height={phone ? null : popHeight}
        head={
          <>
            <PanelHead
              title={t('eventMessages.chooseGuests')}
              onBack={() => backToList('row:chosen')}
              onClose={close}
            />
            {offline != null && asOf != null && <OfflineLine words={asOf} />}
          </>
        }
        body={
          guestsLoaded ? (
            <ChooseBody
              guests={guests}
              typed={panel.typed}
              chosen={chosenOf(to)}
              addresses={addresses}
              phone={phone}
              findRef={findRef}
              onTyped={(typed) => change({ panel: { kind: 'choose', typed } })}
              onToggle={toggle}
            />
          ) : (
            <NotLoaded
              title={t('eventMessages.guestsNotLoaded')}
              trying={trying === 'guests'}
              retryRef={refFor('retry')}
              onRetry={() => onRetry('guests')}
              testID="messages.choose.notLoaded"
            />
          )
        }
        foot={guestsLoaded ? <ChooseFoot count={chosenOf(to).length} onDone={done} /> : null}
      />
    ) : panel.kind === 'save' || panel.kind === 'rename' ? (
      <View style={styles.panel}>
        <PanelHead
          title={
            panel.kind === 'save' ? t('eventMessages.saveThisAudience') : t('eventMessages.rename')
          }
          onBack={() => backToList(namedFrom)}
          onClose={close}
        />
        <NameBody
          label={
            panel.kind === 'save'
              ? t('eventMessages.nameAudience')
              : t('eventMessages.renameField', {
                  name: saved.find((one) => one.id === panel.id)?.name ?? '',
                })
          }
          name={panel.name}
          wrong={panel.wrong}
          errorAttempt={nameAttempt}
          about={
            panel.kind === 'save'
              ? [
                  `${t('eventMessages.guestsWho')} ${conditionsWords(conditions, groups, t)}`,
                  countWords(counted.match?.count ?? null, t),
                ]
                  .filter(Boolean)
                  .join(' · ')
              : null
          }
          hint={panel.kind === 'save'}
          act={panel.kind === 'save' ? t('eventMessages.saveAudience') : t('eventMessages.save')}
          fieldRef={nameRef}
          onName={(name) =>
            setView((now) =>
              now.panel.kind === 'save' || now.panel.kind === 'rename'
                ? { ...now, panel: { ...now.panel, name }, first: null }
                : now,
            )
          }
          onSave={panel.kind === 'save' ? save : rename}
          onCancel={() => backToList(namedFrom)}
        />
      </View>
    ) : (
      <View style={styles.list}>
        <View style={styles.head}>
          <View style={styles.grow} accessible accessibilityRole="header">
            <Text size={22} weight="bold" style={styles.title}>
              {t('eventMessages.to')}
            </Text>
          </View>
          <CloseTo onPress={close} />
        </View>
        {offline != null && asOf != null && <OfflineLine words={asOf} />}
        {view.said != null && <InlineToast words={view.said} />}
        {!savedLoaded && (
          <NotLoaded
            title={t('eventMessages.savedNotLoaded')}
            trying={trying === 'saved'}
            retryRef={refFor('retry')}
            onRetry={() => onRetry('saved')}
            testID="messages.to.notLoaded"
          />
        )}
        <View accessibilityRole="radiogroup">
          {savedInOrder(saved, currentLocale()).map((one) => (
            <View key={one.id}>
              <PickRow
                rowRef={refFor(`row:saved:${one.id}`)}
                on={pick === `saved:${one.id}`}
                title={one.name}
                line={conditionsWords(one.conditions.map(asCondition), groups, t)}
                onPress={() => pickSaved(one)}
                testID={`messages.to.saved.${one.id}`}
                more={
                  <MoreButton
                    moreRef={refFor(`more:${one.id}`)}
                    name={one.name}
                    open={view.menu === one.id}
                    onPress={() =>
                      change({
                        menu: view.menu === one.id ? null : one.id,
                        deleting: null,
                        first: `more:${one.id}`,
                      })
                    }
                    testID={`messages.to.more.${one.id}`}
                  />
                }
              />
              {view.menu === one.id && (
                <MoreMenu
                  renameRef={refFor('menu')}
                  onRename={() =>
                    change({
                      menu: null,
                      panel: { kind: 'rename', id: one.id, name: one.name, wrong: null },
                      first: 'name',
                    })
                  }
                  onDelete={() => {
                    setDeleteRefused(null);
                    change({ menu: null, deleting: one.id, first: 'keep' });
                  }}
                />
              )}
              {view.deleting === one.id && (
                <DeleteAsk
                  name={one.name}
                  refused={deleteRefused}
                  keepRef={refFor('keep')}
                  onKeep={() => change({ deleting: null, first: `more:${one.id}` })}
                  onDelete={() => remove(one)}
                />
              )}
            </View>
          ))}
          {saved.length > 0 && <View style={styles.hairline} />}
          <PickRow
            rowRef={refFor('row:all')}
            on={pick === 'all'}
            title={t('eventMessages.allGuests')}
            value={figure(counts.all)}
            onPress={() => onTo(quickWho('all'))}
            testID="messages.to.all"
          />
          {QUICKS.map((quick) => (
            <PickRow
              key={quick}
              rowRef={refFor(`row:${quick}`)}
              on={pick === quick}
              title={t(quick === 'coming' ? 'eventMessages.coming' : 'eventMessages.hasntReplied')}
              value={figure(counts[quick])}
              onPress={() => onTo(quickWho(quick))}
              testID={`messages.to.${quick}`}
            />
          ))}
          <PickRow
            rowRef={refFor('row:chosen')}
            on={pick === 'chosen'}
            title={t('eventMessages.chooseGuests')}
            value={
              pick === 'chosen' && chosenOf(to).length > 0 ? figure(chosenOf(to).length) : undefined
            }
            onPress={openChoose}
            testID="messages.to.choose"
          />
          {pick === 'chosen' && (
            <View style={styles.under}>
              <TextAction
                label={
                  chosenOf(to).length === 0
                    ? t('eventMessages.chooseGuests')
                    : `${t('eventMessages.chosen', { count: chosenOf(to).length })} · ${t('eventMessages.change')}`
                }
                onPress={openChoose}
                testID="messages.to.change"
              />
            </View>
          )}
          <PickRow
            rowRef={refFor('row:who')}
            on={pick === 'who'}
            title={t('eventMessages.guestsWho')}
            onPress={pickWho}
            testID="messages.to.who"
          />
        </View>
        {to.kind === 'conditions' && (
          <WhoBlock
            to={to}
            saved={saved}
            groups={groups}
            book={book ?? EMPTY_BOOK}
            counted={counted}
            view={view}
            refFor={refFor}
            onConditions={toConditions}
            onAdding={(adding) => change({ adding, first: adding == null ? 'add' : null })}
            onSee={() => change({ seeing: !view.seeing })}
            onSave={askSave}
          />
        )}
      </View>
    );

  if (phone)
    return (
      <Sheet
        open={open}
        onClose={close}
        scrimLabel={t('eventMessages.closeTo')}
        opener={opener}
        testID="messages.toSheet"
      >
        {panel.kind === 'choose' ? (
          <View style={styles.sheetFrame}>{content}</View>
        ) : (
          <SheetScrollView style={styles.shrink} contentContainerStyle={styles.sheetBody}>
            {content}
          </SheetScrollView>
        )}
      </Sheet>
    );

  return (
    <AnchoredMenu
      at={open ? at : null}
      onClose={close}
      opener={opener}
      width={360}
      align="start"
      testID="messages.toPopover"
    >
      <View style={styles.menuBody}>{content}</View>
    </AnchoredMenu>
  );
}

function figure(count: number | null | undefined): string | undefined {
  return count == null ? undefined : numberFormat(currentLocale()).format(count);
}

function PickRow({
  rowRef,
  on,
  title,
  line,
  value,
  more,
  onPress,
  testID,
}: {
  rowRef: (node: ViewInstance | null) => void;
  on: boolean;
  title: string;
  line?: string;
  value?: string | undefined;
  more?: ReactNode;
  onPress: () => void;
  testID: string;
}) {
  return (
    <View style={styles.pickRow}>
      <Pressable
        ref={rowRef}
        onPress={onPress}
        style={({ pressed }) => [styles.pickPress, pressed && styles.pressed]}
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        accessibilityLabel={[title, line, value].filter(Boolean).join(', ')}
        testID={testID}
      >
        <RadioMark on={on} />
        <View style={styles.grow}>
          <Text size={16} weight="semibold" style={on ? styles.accent : null}>
            {title}
          </Text>
          {line != null && (
            <Text size={13.5} weight="medium" style={styles.secondary}>
              {line}
            </Text>
          )}
        </View>
        {value != null && (
          <Text size={15} weight="semibold" style={[styles.secondary, styles.figures]}>
            {value}
          </Text>
        )}
      </Pressable>
      {more}
    </View>
  );
}

function MoreButton({
  moreRef,
  name,
  open,
  onPress,
  testID,
}: {
  moreRef: (node: ViewInstance | null) => void;
  name: string;
  open: boolean;
  onPress: () => void;
  testID: string;
}) {
  const { t } = useTranslation();

  return (
    <Pressable
      ref={moreRef}
      onPress={onPress}
      style={({ pressed }) => [styles.more, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={t('eventMessages.moreActions', { name })}
      accessibilityState={{ expanded: open }}
      testID={testID}
    >
      <Glyph name="dots" size={18} ink={tokens.colorInk} weight={2.4} />
    </Pressable>
  );
}

function MoreMenu({
  renameRef,
  onRename,
  onDelete,
}: {
  renameRef: (node: ViewInstance | null) => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.menuCard} accessibilityRole="menu" testID="messages.to.menu">
      <Pressable
        ref={renameRef}
        onPress={onRename}
        style={({ pressed }) => [styles.menuItem, pressed && styles.pressed]}
        accessibilityRole="menuitem"
        testID="messages.to.rename"
      >
        <Glyph name="edit" size={17} ink={tokens.colorInk} weight={2.2} />
        <Text size={16} weight="semibold">
          {t('eventMessages.rename')}
        </Text>
      </Pressable>
      <Pressable
        onPress={onDelete}
        style={({ pressed }) => [styles.menuItem, pressed && styles.pressed]}
        accessibilityRole="menuitem"
        testID="messages.to.deleteMenu"
      >
        <BinMark ink={tokens.colorBroken} />
        <Text size={16} weight="semibold" style={styles.broken}>
          {t('eventMessages.deleteEllipsis')}
        </Text>
      </Pressable>
    </View>
  );
}

function WhoBlock({
  to,
  saved,
  groups,
  book,
  counted,
  view,
  refFor,
  onConditions,
  onAdding,
  onSee,
  onSave,
}: {
  to: Extract<Who, { kind: 'conditions' }>;
  saved: readonly SavedAudience[];
  groups: Groups;
  book: AudienceBook;
  counted: Counted;
  view: ToView;
  refFor: (key: string) => (node: ScreenReaderTarget | null) => void;
  onConditions: (conditions: readonly GuestCondition[]) => void;
  onAdding: (adding: ToView['adding']) => void;
  onSee: () => void;
  onSave: () => void;
}) {
  const { t } = useTranslation();
  const conditions = to.conditions;
  const from = changedFrom(to, saved) ? null : savedOf(saved, to.pick);
  const gone = deletedGroups(to, groups);
  const count = counted.match?.count ?? null;
  const showsCount = !counted.lost && !counted.counting && count != null;
  const readCount = useRef<number | null>(null);

  useEffect(() => {
    if (count == null || counted.counting || readCount.current === count) return;
    readCount.current = count;
    readOut(countWords(count, t));
  }, [count, counted.counting, t]);

  return (
    <View style={styles.who} testID="messages.to.conditions">
      {from != null && (
        <Text size={14} weight="semibold" style={styles.secondary}>
          {t('eventMessages.fromSaved', { name: from.name })}
        </Text>
      )}
      {conditions.length > 0 && (
        <View style={styles.chips}>
          {conditions.map((condition) => {
            const group =
              condition.type === 'inGroup' && condition.groupId != null
                ? groups.get(condition.groupId)
                : null;

            return (
              <ConditionChip
                key={conditionKey(condition)}
                words={conditionWords(condition, groups, t)}
                gone={group?.deleted === true}
                onRemove={() =>
                  onConditions(
                    conditions.filter((one) => conditionKey(one) !== conditionKey(condition)),
                  )
                }
              />
            );
          })}
        </View>
      )}
      {gone.map((name) => (
        <View key={name} style={styles.note}>
          <Glyph name="info" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
          <Text size={14} weight="medium" style={[styles.grow, styles.secondary]}>
            {t('eventMessages.deletedNote', { group: name })}
          </Text>
        </View>
      ))}
      <TextAction
        ref={refFor('add')}
        label={t('eventMessages.addCondition')}
        glyph="plus"
        onPress={() => onAdding(view.adding == null ? 'top' : null)}
        testID="messages.to.add"
      />
      {view.adding != null && (
        <AddList
          adding={view.adding}
          conditions={conditions}
          book={book}
          onAdd={(condition) => {
            onAdding(null);
            onConditions([...conditions, condition]);
          }}
          onGroup={() => onAdding('group')}
        />
      )}
      <Text size={14} weight="medium" style={styles.secondary}>
        {t('eventMessages.matchEvery')}
      </Text>
      {changedFrom(to, saved) && (
        <Text size={14} weight="medium" style={styles.secondary}>
          {t('eventMessages.thisMessageOnly')}
        </Text>
      )}
      <View accessibilityRole="summary" testID="messages.to.count">
        {conditions.length === 0 ? null : counted.lost ? (
          <Text size={15} weight="semibold" style={styles.secondary}>
            {t('eventMessages.countOffline')}
          </Text>
        ) : counted.counting ? (
          <Text size={22} weight="bold" style={styles.secondary}>
            {t('eventMessages.counting')}
          </Text>
        ) : count != null ? (
          <Text size={22} weight="bold" style={styles.figures}>
            {countWords(count, t)}
          </Text>
        ) : null}
      </View>
      {showsCount && count > 0 && (
        <TextAction
          ref={refFor('see')}
          label={t('eventMessages.seeWho')}
          onPress={onSee}
          testID="messages.to.seeWho"
        />
      )}
      {showsCount && view.seeing && counted.match != null && (
        <SeeWho guests={counted.match.guests} />
      )}
      <TextAction
        ref={refFor('save')}
        label={t('eventMessages.saveThisAudience')}
        onPress={onSave}
        testID="messages.to.save"
      />
      {view.saveRefused != null && <AlertLine text={view.saveRefused} />}
    </View>
  );
}

function ConditionChip({
  words,
  gone,
  onRemove,
}: {
  words: string;
  gone: boolean;
  onRemove: () => void;
}) {
  const { t } = useTranslation();

  return (
    <View style={[styles.chip, gone && styles.chipGone]}>
      <Text size={14.5} weight="semibold" style={[styles.chipWords, gone && styles.broken]}>
        {words}
      </Text>
      <Pressable
        onPress={onRemove}
        hitSlop={tokens.spaceXs}
        style={({ pressed }) => [styles.chipX, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={t('eventMessages.removeCondition', { condition: words })}
        testID="messages.to.remove"
      >
        <Glyph
          name="x"
          size={14}
          ink={gone ? tokens.colorBroken : tokens.colorAccent}
          weight={2.6}
        />
      </Pressable>
    </View>
  );
}

/** Is in group's choices: the event's groups A to Z, then No group, less any already a condition. */
function groupChoices(
  conditions: readonly GuestCondition[],
  book: AudienceBook,
  locale: string,
): { condition: GuestCondition; name: string | null }[] {
  const byName = new Intl.Collator(locale, { sensitivity: 'base' });
  const taken = new Set(conditions.map(conditionKey));

  return [
    ...[...book.groups]
      .sort((a, b) => byName.compare(a.name, b.name))
      .map((group) => ({
        condition: { type: 'inGroup', groupId: group.id } as GuestCondition,
        name: group.name as string | null,
      })),
    { condition: { type: 'inGroup', groupId: null } as GuestCondition, name: null },
  ].filter((choice) => !taken.has(conditionKey(choice.condition)));
}

function AddList({
  adding,
  conditions,
  book,
  onAdd,
  onGroup,
}: {
  adding: 'top' | 'group';
  conditions: readonly GuestCondition[];
  book: AudienceBook;
  onAdd: (condition: GuestCondition) => void;
  onGroup: () => void;
}) {
  const { t } = useTranslation();
  const groups = groupChoices(conditions, book, currentLocale());

  if (adding === 'group')
    return (
      <View style={styles.addCard} testID="messages.to.groups">
        <Text size={15} weight="bold" accessibilityRole="header">
          {t('eventMessages.whichGroup')}
        </Text>
        {groups.map((choice) => (
          <Pressable
            key={conditionKey(choice.condition)}
            onPress={() => onAdd(choice.condition)}
            style={({ pressed }) => [styles.addItem, pressed && styles.pressed]}
            accessibilityRole="button"
            testID={`messages.to.group.${conditionKey(choice.condition)}`}
          >
            <Text size={16} weight="semibold">
              {choice.name ?? t('eventMessages.noGroup')}
            </Text>
          </Pressable>
        ))}
      </View>
    );

  const taken = new Set(conditions.map((one) => one.type));
  const left = ADDABLE.filter((kind) =>
    kind === 'inGroup' ? groups.length > 0 : !taken.has(kind),
  );

  return (
    <View style={styles.addCard} testID="messages.to.adds">
      {left.map((kind: Addable) => {
        const word = t(
          `eventMessages.${kind === 'inGroup' ? 'isInGroup' : CONDITION_WORDS[kind].word}`,
        );
        const line = t(
          `eventMessages.${kind === 'inGroup' ? 'isInGroupLine' : CONDITION_WORDS[kind].line}`,
        );

        return (
          <Pressable
            key={kind}
            onPress={() => (kind === 'inGroup' ? onGroup() : onAdd({ type: kind }))}
            style={({ pressed }) => [styles.addItem, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`${word}, ${line}`}
            testID={`messages.to.addKind.${kind}`}
          >
            <Text size={16} weight="semibold">
              {word}
            </Text>
            <Text size={13.5} weight="medium" style={styles.secondary}>
              {line}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function SeeWho({
  guests,
}: {
  guests: readonly { id: string; name: string; email: boolean; mobile: boolean }[];
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.seeList} testID="messages.to.seeList">
      {guests.map((guest) => {
        const ways = [
          ...(guest.email ? [t('eventMessages.emailAddress')] : []),
          ...(guest.mobile ? [t('eventMessages.mobileNumber')] : []),
        ];

        return (
          <View
            key={guest.id}
            style={styles.seeRow}
            accessible
            accessibilityLabel={`${guest.name}, ${ways.length === 0 ? t('eventMessages.noChannels') : ways.join(' · ')}`}
          >
            <Text size={15} weight="semibold">
              {guest.name}
            </Text>
            <View style={styles.ways}>
              {guest.email && (
                <View style={styles.way}>
                  <Glyph name="mail" size={14} ink={tokens.colorInkSecondary} weight={2} />
                  <Text size={13.5} weight="medium" style={styles.secondary}>
                    {t('eventMessages.emailAddress')}
                  </Text>
                </View>
              )}
              {guest.mobile && (
                <View style={styles.way}>
                  <Glyph name="phone" size={14} ink={tokens.colorInkSecondary} weight={2} />
                  <Text size={13.5} weight="medium" style={styles.secondary}>
                    {t('eventMessages.mobileNumber')}
                  </Text>
                </View>
              )}
              {!guest.email && !guest.mobile && (
                <View style={styles.way}>
                  <DeliveryMark mark="none" side={14} />
                  <Text size={13.5} weight="medium" style={styles.secondary}>
                    {t('eventMessages.noChannels')}
                  </Text>
                </View>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  pressed: { opacity: tokens.opacityPressed },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccent },
  broken: { color: tokens.colorBroken },
  figures: { fontVariant: ['tabular-nums'] },
  title: { letterSpacing: 22 * -0.015, lineHeight: 22 * 1.2 },
  sheetBody: {
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.spaceXl,
  },
  sheetFrame: {
    flexShrink: 1,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.spaceLg,
  },
  menuBody: {
    paddingTop: tokens.spaceMd,
    paddingHorizontal: tokens.spaceXl,
    paddingBottom: tokens.spaceMd,
  },
  panel: { gap: tokens.spaceLg },
  list: { gap: tokens.spaceMd },
  head: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  hairline: { height: StyleSheet.hairlineWidth, backgroundColor: tokens.colorBorder },
  pickRow: { flexDirection: 'row', alignItems: 'center' },
  pickPress: {
    flex: 1,
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceSm,
  },
  under: { paddingLeft: 22 + tokens.spaceMd },
  more: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuCard: {
    alignSelf: 'flex-end',
    minWidth: 200,
    paddingVertical: tokens.spaceXs,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
    shadowColor: tokens.colorInk,
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  menuItem: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingHorizontal: tokens.spaceLg,
  },
  who: {
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceMd,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tokens.colorBorder,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  chip: {
    maxWidth: '100%',
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXxs,
    paddingLeft: tokens.spaceMd,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: tokens.colorAccentTint,
    backgroundColor: tokens.colorAccentTint,
  },
  chipGone: { borderColor: tokens.colorBroken },
  chipWords: { flexShrink: 1, color: tokens.colorAccent },
  chipX: {
    width: 36,
    height: tokens.sizeHit,
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  addCard: {
    paddingVertical: tokens.spaceXs,
    paddingHorizontal: tokens.spaceMd,
    borderRadius: 14,
    backgroundColor: tokens.colorInset,
  },
  addItem: { minHeight: tokens.sizeHit, justifyContent: 'center', paddingVertical: tokens.spaceXs },
  seeList: { gap: tokens.spaceSm },
  seeRow: { gap: 2 },
  ways: { flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.spaceMd, rowGap: 2 },
  way: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
