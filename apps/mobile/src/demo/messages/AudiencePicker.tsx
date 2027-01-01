import { type RefObject, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';

import { AlertLine } from '../../components/AlertLine.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { RadioMark } from '../../components/RadioMark.tsx';
import { readOut } from '../../components/ReadOut.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { Sheet, SheetScrollView } from '../../components/Sheet.tsx';
import { type Anchor, AnchoredMenu, TextAction } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { DeliveryMark } from './MessageMarks.tsx';
import { type Draft, countOf as quickCount } from './MessagesModel.ts';
import {
  type Addable,
  type Audience,
  type Book,
  COUNTING_MS,
  type Condition,
  LIST_VIEW,
  type Quick,
  QUICKS,
  type Refusal,
  type Saved,
  type ToView,
  type Unloaded,
  addLine,
  addWord,
  audienceWords,
  changedFrom,
  channelsOf,
  chooseOpening,
  chosenAudience,
  chosenOf,
  conditionWord,
  conditionsLine,
  countIn,
  countWords,
  deletedIn,
  groupOptions,
  isGroup,
  leftToAdd,
  mealLost,
  mealRefusal,
  nameRefusal,
  pickOf,
  quickWord,
  refusalOf,
  saveRefusal,
  savedInOrder,
  savedOf,
  usableSaved,
  whoMatches,
  withName,
  withSaved,
  without,
} from './ToAudience.ts';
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
import { CHW, TW, filled } from './ToWords.ts';

const SAID_MS = 6000;
const FOCUS_MS = 600;
const OFFLINE_AT = '09:40';

export function audienceOf(draft: Draft | null): Audience {
  if (draft?.audience != null) return draft.audience;
  const to = draft?.to ?? 'all';

  return to === 'all' ? { kind: 'all' } : { kind: 'who', conditions: [to], pick: to };
}

/** To, as the web's Who gets it (sc-31556): a sheet on the phone, a 360 popover under the chip on the iPad, with Choose guests and Save this audience as panels inside it. */
export function AudiencePicker({
  open,
  picking,
  draft,
  book,
  start,
  offline,
  unloaded,
  addresses,
  phone,
  at,
  opener,
  onAudience,
  onBook,
  onRefuse,
  onClose,
}: {
  open: boolean;
  picking: boolean;
  draft: Draft | null;
  book: Book;
  start: ToView;
  offline: boolean;
  unloaded: readonly Unloaded[];
  addresses: boolean;
  phone: boolean;
  at: Anchor | null;
  opener: RefObject<ScreenReaderTarget | null>;
  onAudience: (audience: Audience) => void;
  onBook: (book: Book) => void;
  onRefuse: (refusal: Refusal) => void;
  onClose: () => void;
}) {
  const audience = audienceOf(draft);
  const [view, setView] = useState<ToView>(start);
  const [wasPicking, setWasPicking] = useState(picking);
  const [memory, setMemory] = useState<readonly string[]>(chosenOf(audience));
  const refs = useRef<Partial<Record<string, ScreenReaderTarget | null>>>({});
  const findRef = useRef<TextInputInstance>(null);
  const nameRef = useRef<TextInputInstance>(null);
  const counted = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [trying, setTrying] = useState<readonly Unloaded[]>([]);
  const retried = useRef<Partial<Record<Unloaded, ReturnType<typeof setTimeout>>>>({});
  const { height } = useWindowDimensions();

  if (picking !== wasPicking) {
    setWasPicking(picking);
    if (picking) setView(LIST_VIEW);
  }

  const refFor = (key: string) => (node: ScreenReaderTarget | null) => {
    refs.current[key] = node;
  };
  const pick = pickOf(audience, book);
  const panel = view.panel;
  const first = view.first ?? (panel.kind === 'list' ? `row:${pick}` : null);

  useEffect(() => {
    if (!open || first == null) return;
    const later = setTimeout(() => {
      const target =
        first === 'find'
          ? findRef.current
          : first === 'name'
            ? nameRef.current
            : refs.current[first];
      moveScreenReaderFocus(target ?? null);
    }, FOCUS_MS);

    return () => clearTimeout(later);
  }, [open, first, panel.kind]);

  useEffect(() => {
    if (view.said == null || view.said === start.said) return;
    const gone = setTimeout(() => setView((now) => ({ ...now, said: null })), SAID_MS);

    return () => clearTimeout(gone);
  }, [view.said, start.said]);

  useEffect(
    () => () => {
      if (counted.current != null) clearTimeout(counted.current);
      Object.values(retried.current).forEach(clearTimeout);
    },
    [],
  );
  const retry = (list: Unloaded) => {
    if (trying.includes(list)) return;
    setTrying((now) => [...now, list]);
    retried.current[list] = setTimeout(() => {
      delete retried.current[list];
      setTrying((now) => now.filter((one) => one !== list));
    }, COUNTING_MS);
  };
  const guestsLoaded = !unloaded.includes('guests');

  const change = (next: Partial<ToView>) => setView((now) => ({ ...now, first: null, ...next }));
  const recount = (next: Audience) => {
    onAudience(next);
    if (next.kind !== 'who' || next.pick === 'chosen' || offline) return;
    if (counted.current != null) clearTimeout(counted.current);
    if (mealLost(next, book)) {
      change({ counting: false, seeing: false, saveRefused: null });
      readOut(mealRefusal(book));
      return;
    }
    setView((now) => ({ ...now, counting: true, seeing: false, saveRefused: null, first: null }));
    counted.current = setTimeout(() => {
      setView((now) => ({ ...now, counting: false }));
      readOut(countWords(countIn(next.conditions, book.groups)));
    }, COUNTING_MS);
  };
  const conditions = audience.kind === 'who' ? audience.conditions : [];
  const withConditions = (list: readonly Condition[]) =>
    recount({
      kind: 'who',
      conditions: list,
      pick: audience.kind === 'who' ? audience.pick : 'who',
    });

  const pickSaved = (saved: Saved) =>
    recount({ kind: 'who', conditions: saved.conditions, pick: `saved:${saved.id}` });
  const pickQuick = (quick: Quick) => recount({ kind: 'who', conditions: [quick], pick: quick });
  const pickAll = () => onAudience({ kind: 'all' });
  const pickWho = () => recount({ kind: 'who', conditions, pick: 'who' });
  const openChoose = () => {
    const opening = chooseOpening(audience, memory, guestsLoaded);
    if (opening.audience !== audience) onAudience(opening.audience);
    change({
      panel: { kind: 'choose', typed: '' },
      first: opening.first,
      menu: null,
      deleting: null,
    });
  };
  const toggle = (id: string) => {
    const now = chosenOf(audience);
    const next = now.includes(id) ? now.filter((one) => one !== id) : [...now, id];
    setMemory(next);
    onAudience(chosenAudience(next));
  };
  const done = () => {
    const refused = refusalOf(audience, book);
    if (refused?.at === 'to') {
      onRefuse(refused);
      return;
    }
    change({ panel: { kind: 'list' }, first: 'row:chosen' });
  };
  const backToList = (focus: string) => change({ panel: { kind: 'list' }, first: focus });
  const namedFrom = panel.kind === 'rename' ? `more:${panel.id}` : 'save';

  const askSave = () => {
    if (mealLost(audience, book)) {
      readOut(mealRefusal(book));
      return;
    }
    if (conditions.length === 0) {
      change({ saveRefused: TW.noCondition, first: 'save' });
      return;
    }
    change({ panel: { kind: 'save', name: '', wrong: null }, first: 'name', saveRefused: null });
  };
  const save = () => {
    if (panel.kind !== 'save') return;
    const wrong = offline ? TW.notSavedOffline : saveRefusal(panel.name, book);
    if (wrong != null) {
      change({ panel: { ...panel, wrong }, first: 'name' });
      return;
    }
    const made = withSaved(book, panel.name, conditions);
    onBook(made.book);
    onAudience({ kind: 'who', conditions, pick: `saved:${made.id}` });
    change({
      panel: { kind: 'list' },
      said: filled(TW.savedSaid, { name: panel.name.trim() }),
      first: `row:saved:${made.id}`,
    });
  };
  const rename = () => {
    if (panel.kind !== 'rename') return;
    const wrong = offline ? TW.notSavedOffline : nameRefusal(panel.name, book.saved, panel.id);
    if (wrong != null) {
      change({ panel: { ...panel, wrong }, first: 'name' });
      return;
    }
    onBook(withName(book, panel.id, panel.name));
    change({
      panel: { kind: 'list' },
      said: filled(TW.renamedSaid, { name: panel.name.trim() }),
      first: `row:saved:${panel.id}`,
    });
  };
  const [deleteRefused, setDeleteRefused] = useState<string | null>(null);
  const remove = (saved: Saved) => {
    if (offline) {
      setDeleteRefused(TW.notDeletedOffline);
      return;
    }
    onBook(without(book, saved.id));
    if (pick === `saved:${saved.id}`) onAudience({ kind: 'who', conditions, pick: 'who' });
    setDeleteRefused(null);
    change({
      deleting: null,
      menu: null,
      said: filled(TW.deletedSaid, { name: saved.name }),
      first: pick === `saved:${saved.id}` ? 'row:who' : `row:${pick}`,
    });
  };

  const close = () => {
    if (panel.kind === 'choose' && chosenOf(audience).length === 0 && pick === 'chosen') {
      onRefuse({ words: TW.chooseOne, at: 'to' });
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
              title={TW.chooseGuests}
              onBack={() => backToList('row:chosen')}
              onClose={close}
            />
            {offline && <OfflineLine words={filled(TW.offline, { time: OFFLINE_AT })} />}
          </>
        }
        body={
          guestsLoaded ? (
            <ChooseBody
              typed={panel.typed}
              chosen={chosenOf(audience)}
              addresses={addresses}
              phone={phone}
              findRef={findRef}
              refFor={refFor}
              onTyped={(typed) => change({ panel: { kind: 'choose', typed } })}
              onToggle={toggle}
            />
          ) : (
            <NotLoaded
              title={CHW.notLoaded}
              trying={trying.includes('guests')}
              refFor={refFor}
              onRetry={() => retry('guests')}
              testID="messages.choose.notLoaded"
            />
          )
        }
        foot={guestsLoaded ? <ChooseFoot count={chosenOf(audience).length} onDone={done} /> : null}
      />
    ) : panel.kind === 'save' || panel.kind === 'rename' ? (
      <View style={styles.panel}>
        <PanelHead
          title={panel.kind === 'save' ? TW.saveThisAudience : TW.rename}
          onBack={() => backToList(namedFrom)}
          onClose={close}
        />
        <NameBody
          label={
            panel.kind === 'save'
              ? TW.nameAudience
              : filled(TW.renameField, {
                  name: book.saved.find((one) => one.id === panel.id)?.name ?? '',
                })
          }
          name={panel.name}
          wrong={panel.wrong}
          about={
            panel.kind === 'save'
              ? `${audienceWords(audience, book.groups)} · ${countWords(countIn(conditions, book.groups))}`
              : null
          }
          hint={panel.kind === 'save'}
          act={panel.kind === 'save' ? TW.saveAudience : TW.save}
          fieldRef={nameRef}
          onName={(name) => change({ panel: { ...panel, name } })}
          onSave={panel.kind === 'save' ? save : rename}
          onCancel={() => backToList(namedFrom)}
        />
      </View>
    ) : (
      <ToList
        {...{ audience, book, view, offline, refFor, onClose: close }}
        savedLoaded={!unloaded.includes('saved')}
        trying={trying.includes('saved')}
        onRetry={() => retry('saved')}
        onSaved={pickSaved}
        onAll={pickAll}
        onQuick={pickQuick}
        onChoose={openChoose}
        onWho={pickWho}
        onMenu={(id) =>
          change({ menu: view.menu === id ? null : id, deleting: null, first: `more:${id}` })
        }
        onRename={(saved) =>
          change({
            menu: null,
            panel: { kind: 'rename', id: saved.id, name: saved.name, wrong: null },
            first: 'name',
          })
        }
        onAskDelete={(saved) => {
          setDeleteRefused(null);
          change({ menu: null, deleting: saved.id, first: 'keep' });
        }}
        onKeep={(saved) => change({ deleting: null, first: `more:${saved.id}` })}
        onDelete={remove}
        deleteRefused={deleteRefused}
        onConditions={withConditions}
        onAdding={(adding) => change({ adding, first: adding == null ? 'add' : null })}
        onSee={() => change({ seeing: !view.seeing })}
        onSave={askSave}
      />
    );

  if (phone)
    return (
      <Sheet
        open={open}
        onClose={close}
        scrimLabel={TW.closeTo}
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

function ToList({
  audience,
  book,
  view,
  offline,
  refFor,
  onClose,
  savedLoaded,
  trying,
  onRetry,
  onSaved,
  onAll,
  onQuick,
  onChoose,
  onWho,
  onMenu,
  onRename,
  onAskDelete,
  onKeep,
  onDelete,
  deleteRefused,
  onConditions,
  onAdding,
  onSee,
  onSave,
}: {
  audience: Audience;
  book: Book;
  view: ToView;
  offline: boolean;
  refFor: (key: string) => (node: ScreenReaderTarget | null) => void;
  onClose: () => void;
  savedLoaded: boolean;
  trying: boolean;
  onRetry: () => void;
  onSaved: (saved: Saved) => void;
  onAll: () => void;
  onQuick: (quick: Quick) => void;
  onChoose: () => void;
  onWho: () => void;
  onMenu: (id: string) => void;
  onRename: (saved: Saved) => void;
  onAskDelete: (saved: Saved) => void;
  onKeep: (saved: Saved) => void;
  onDelete: (saved: Saved) => void;
  deleteRefused: string | null;
  onConditions: (conditions: readonly Condition[]) => void;
  onAdding: (adding: ToView['adding']) => void;
  onSee: () => void;
  onSave: () => void;
}) {
  const pick = pickOf(audience, book);
  const chosen = chosenOf(audience).length;
  const number = new Intl.NumberFormat('en-US');

  return (
    <View style={styles.list}>
      <View style={styles.head}>
        <View style={styles.grow} accessible accessibilityRole="header">
          <Text size={22} weight="bold" style={styles.title}>
            {TW.to}
          </Text>
        </View>
        <CloseTo onPress={onClose} />
      </View>
      {offline && <OfflineLine words={filled(TW.offline, { time: OFFLINE_AT })} />}
      {view.said != null && <InlineToast words={view.said} />}
      {!savedLoaded && (
        <NotLoaded
          title={TW.savedNotLoaded}
          trying={trying}
          refFor={refFor}
          onRetry={onRetry}
          testID="messages.to.notLoaded"
        />
      )}
      <View accessibilityRole="radiogroup">
        {(savedLoaded ? savedInOrder(usableSaved(book)) : []).map((saved) => (
          <View key={saved.id}>
            <PickRow
              rowRef={refFor(`row:saved:${saved.id}`)}
              on={pick === `saved:${saved.id}`}
              title={saved.name}
              line={conditionsLine(saved.conditions, book.groups, book.mealLanguage)}
              onPress={() => onSaved(saved)}
              testID={`messages.to.saved.${saved.id}`}
              more={
                <MoreButton
                  moreRef={refFor(`more:${saved.id}`)}
                  name={saved.name}
                  open={view.menu === saved.id}
                  onPress={() => onMenu(saved.id)}
                  testID={`messages.to.more.${saved.id}`}
                />
              }
            />
            {view.menu === saved.id && (
              <MoreMenu
                renameRef={refFor('menu')}
                onRename={() => onRename(saved)}
                onDelete={() => onAskDelete(saved)}
              />
            )}
            {view.deleting === saved.id && (
              <DeleteAsk
                name={saved.name}
                refused={deleteRefused}
                keepRef={refFor('keep')}
                onKeep={() => onKeep(saved)}
                onDelete={() => onDelete(saved)}
              />
            )}
          </View>
        ))}
        <PickRow
          rowRef={refFor('row:all')}
          on={pick === 'all'}
          title={TW.allGuests}
          value={number.format(quickCount('all'))}
          onPress={onAll}
          testID="messages.to.all"
        />
        {QUICKS.map((quick) => (
          <PickRow
            key={quick}
            rowRef={refFor(`row:${quick}`)}
            on={pick === quick}
            title={quickWord(quick)}
            value={number.format(quickCount(quick))}
            onPress={() => onQuick(quick)}
            testID={`messages.to.${quick}`}
          />
        ))}
        <PickRow
          rowRef={refFor('row:chosen')}
          on={pick === 'chosen'}
          title={TW.chooseGuests}
          {...(pick === 'chosen' && chosen > 0 ? { value: number.format(chosen) } : {})}
          onPress={onChoose}
          testID="messages.to.choose"
        />
        {pick === 'chosen' && (
          <View style={styles.under}>
            <TextAction
              label={
                chosen === 0
                  ? TW.chooseGuests
                  : `${filled(CHW.chosen, { count: chosen })} · ${CHW.change}`
              }
              onPress={onChoose}
              testID="messages.to.change"
            />
          </View>
        )}
        <PickRow
          rowRef={refFor('row:who')}
          on={pick === 'who'}
          title={TW.guestsWho}
          onPress={onWho}
          testID="messages.to.who"
        />
      </View>
      {audience.kind === 'who' && audience.pick !== 'chosen' && (
        <WhoBlock
          {...{ audience, book, view, offline, refFor, onConditions, onAdding, onSee, onSave }}
        />
      )}
    </View>
  );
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
  value?: string;
  more?: React.ReactNode;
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
  return (
    <Pressable
      ref={moreRef}
      onPress={onPress}
      style={({ pressed }) => [styles.more, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={filled(TW.moreActions, { name })}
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
          {TW.rename}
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
          {TW.deleteEllipsis}
        </Text>
      </Pressable>
    </View>
  );
}

function WhoBlock({
  audience,
  book,
  view,
  offline,
  refFor,
  onConditions,
  onAdding,
  onSee,
  onSave,
}: {
  audience: Extract<Audience, { kind: 'who' }>;
  book: Book;
  view: ToView;
  offline: boolean;
  refFor: (key: string) => (node: ScreenReaderTarget | null) => void;
  onConditions: (conditions: readonly Condition[]) => void;
  onAdding: (adding: ToView['adding']) => void;
  onSee: () => void;
  onSave: () => void;
}) {
  const conditions = audience.conditions;
  const from = savedOf(book, pickOf(audience, book));
  const gone = deletedIn(conditions, book.groups);
  const lost = mealLost(audience, book);
  const count = lost ? null : countIn(conditions, book.groups);
  const showsCount = !offline && !view.counting && count != null;

  return (
    <View style={styles.who} testID="messages.to.conditions">
      {from != null && (
        <Text size={14} weight="semibold" style={styles.secondary}>
          {filled(TW.fromSaved, { name: from.name })}
        </Text>
      )}
      {conditions.length > 0 && (
        <View style={styles.chips}>
          {conditions.map((condition) => (
            <ConditionChip
              key={condition}
              words={conditionWord(condition, book.groups, book.mealLanguage)}
              language={condition === 'mealPending' ? book.mealLanguage : undefined}
              gone={
                isGroup(condition)
                  ? gone.some((group) => condition === `group:${group.id}`)
                  : lost && condition === 'mealPending'
              }
              onRemove={() => onConditions(conditions.filter((one) => one !== condition))}
            />
          ))}
        </View>
      )}
      {gone.map((group) => (
        <View key={group.id} style={styles.note}>
          <Glyph name="info" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
          <Text size={14} weight="medium" style={[styles.grow, styles.secondary]}>
            {filled(TW.deletedNote, { group: group.name })}
          </Text>
        </View>
      ))}
      <TextAction
        ref={refFor('add')}
        label={TW.addCondition}
        glyph="plus"
        onPress={() => onAdding(view.adding == null ? 'top' : null)}
        testID="messages.to.add"
      />
      {view.adding != null && (
        <AddList
          adding={view.adding}
          conditions={conditions}
          book={book}
          refFor={refFor}
          onAdd={(condition) => {
            onAdding(null);
            onConditions([...conditions, condition]);
          }}
          onGroup={() => onAdding('group')}
        />
      )}
      <Text size={14} weight="medium" style={styles.secondary}>
        {TW.matchEvery}
      </Text>
      {changedFrom(audience, book) && (
        <Text size={14} weight="medium" style={styles.secondary}>
          {TW.thisMessageOnly}
        </Text>
      )}
      <View accessibilityRole="summary" testID="messages.to.count">
        {lost ? (
          <View accessibilityLanguage={book.mealLanguage ?? 'en'} testID="messages.to.mealLost">
            <AlertLine text={mealRefusal(book)} />
          </View>
        ) : offline ? (
          <Text size={15} weight="semibold" style={styles.secondary}>
            {TW.countOffline}
          </Text>
        ) : view.counting ? (
          <Text size={22} weight="bold" style={styles.secondary}>
            {TW.counting}
          </Text>
        ) : count != null ? (
          <Text size={22} weight="bold" style={styles.figures}>
            {countWords(count)}
          </Text>
        ) : null}
      </View>
      {showsCount && count > 0 && (
        <TextAction
          ref={refFor('see')}
          label={TW.seeWho}
          onPress={onSee}
          testID="messages.to.seeWho"
        />
      )}
      {showsCount && view.seeing && <SeeWho conditions={conditions} book={book} />}
      <TextAction
        ref={refFor('save')}
        label={TW.saveThisAudience}
        onPress={onSave}
        testID="messages.to.save"
      />
      {view.saveRefused != null && <AlertLine text={view.saveRefused} />}
    </View>
  );
}

function ConditionChip({
  words,
  language,
  gone,
  onRemove,
}: {
  words: string;
  language: string | undefined;
  gone: boolean;
  onRemove: () => void;
}) {
  return (
    <View style={[styles.chip, gone && styles.chipGone]}>
      <Text
        size={14.5}
        weight="semibold"
        style={[styles.chipWords, gone && styles.broken]}
        {...(language == null ? {} : { accessibilityLanguage: language })}
      >
        {words}
      </Text>
      <Pressable
        onPress={onRemove}
        style={({ pressed }) => [styles.chipX, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={filled(TW.removeCondition, { condition: words })}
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

function AddList({
  adding,
  conditions,
  book,
  refFor,
  onAdd,
  onGroup,
}: {
  adding: 'top' | 'group';
  conditions: readonly Condition[];
  book: Book;
  refFor: (key: string) => (node: ScreenReaderTarget | null) => void;
  onAdd: (condition: Condition) => void;
  onGroup: () => void;
}) {
  if (adding === 'group')
    return (
      <View style={styles.addCard} testID="messages.to.groups">
        <Text size={15} weight="bold" accessibilityRole="header">
          {TW.whichGroup}
        </Text>
        {groupOptions(conditions, book.groups).map((option) => (
          <Pressable
            key={option.condition}
            onPress={() => onAdd(option.condition)}
            style={({ pressed }) => [styles.addItem, pressed && styles.pressed]}
            accessibilityRole="button"
            testID={`messages.to.group.${option.condition.slice('group:'.length)}`}
          >
            <Text size={16} weight="semibold">
              {option.word}
            </Text>
          </Pressable>
        ))}
      </View>
    );

  return (
    <View style={styles.addCard} testID="messages.to.adds">
      {leftToAdd(conditions, book).map((kind: Addable) => (
        <Pressable
          key={kind}
          ref={refFor(`add:${kind}`)}
          onPress={() => (kind === 'group' ? onGroup() : onAdd(kind))}
          style={({ pressed }) => [styles.addItem, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={[addWord(kind, book.mealLanguage), addLine(kind)]
            .filter(Boolean)
            .join(', ')}
          {...(kind === 'mealPending' && book.mealLanguage != null
            ? { accessibilityLanguage: book.mealLanguage }
            : {})}
          testID={`messages.to.addKind.${kind}`}
        >
          <Text size={16} weight="semibold">
            {addWord(kind, book.mealLanguage)}
          </Text>
          {addLine(kind) != null && (
            <Text size={13.5} weight="medium" style={styles.secondary}>
              {addLine(kind)}
            </Text>
          )}
        </Pressable>
      ))}
    </View>
  );
}

function SeeWho({ conditions, book }: { conditions: readonly Condition[]; book: Book }) {
  return (
    <View style={styles.seeList} testID="messages.to.seeList">
      {whoMatches(conditions, book.groups).map((guest) => (
        <View
          key={guest.name}
          style={styles.seeRow}
          accessible
          accessibilityLabel={`${guest.name}, ${channelsOf(guest)}`}
        >
          <Text size={15} weight="semibold">
            {guest.name}
          </Text>
          <View style={styles.ways}>
            {guest.email && (
              <View style={styles.way}>
                <Glyph name="mail" size={14} ink={tokens.colorInkSecondary} weight={2} />
                <Text size={13.5} weight="medium" style={styles.secondary}>
                  {TW.emailAddress}
                </Text>
              </View>
            )}
            {guest.mobile && (
              <View style={styles.way}>
                <Glyph name="phone" size={14} ink={tokens.colorInkSecondary} weight={2} />
                <Text size={13.5} weight="medium" style={styles.secondary}>
                  {TW.mobileNumber}
                </Text>
              </View>
            )}
            {!guest.email && !guest.mobile && (
              <View style={styles.way}>
                <DeliveryMark mark="none" side={14} />
                <Text size={13.5} weight="medium" style={styles.secondary}>
                  {TW.noChannels}
                </Text>
              </View>
            )}
          </View>
        </View>
      ))}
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
  chipWords: { flexShrink: 1, paddingVertical: tokens.spaceSm, color: tokens.colorAccent },
  chipX: {
    flexShrink: 0,
    width: tokens.sizeHit,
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
