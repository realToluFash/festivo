import { ADDABLE, type Addable, CONDITION_WORDS, audienceNameProblem } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DeleteAsk, NameBody } from '../../components/messages/ToPanels.tsx';
import { readOut, useReadOut } from '../../components/ReadOut.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { longestWordAt } from '../../kit/longestWord.ts';
import { nameLine, savedInOrder } from '../../kit/whoWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { FieldBox, KitMark } from '../coverEditor/CoverEditorKit.tsx';
import { ReplyMark } from '../guestList/GuestListParts.tsx';
import {
  Chevron,
  Dots,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { useArrival } from '../layerHooks.ts';
import { ChooseGuests } from './WriteChoose.tsx';
import { useOneColumn } from './useOneColumn.ts';
import { type BodyHandle, LayerBody, Over, type Spot, useKeysAtFoot } from './WriteLayer.tsx';
import {
  BarPill,
  Between,
  Card,
  ErrorLine,
  HelpLine,
  LinkButton,
  SheetBar,
  WideButton,
} from './WriteParts.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import {
  type Act,
  type Flow,
  mealsLost,
  nameAlone,
  nextSavedId,
  usableSaved,
} from './writeFlow.ts';
import { conditionLine, conditionsOfSaved, guestCount, presetWord } from './writeLines.ts';
import {
  type Condition,
  type Person,
  type Saved,
  type To,
  MEAL_PENDING,
  STANDINGS,
  audienceOf,
  conditionsOf,
  hasNoConditionYet,
  keyOf,
  namesOf,
  presetCounts,
  sameTo,
  withCondition,
  withoutCondition,
} from './writeRules.ts';
import { GROUPS } from './writeSample.ts';
import { story } from './writeWords.ts';

const INK2 = tokens.colorInkSecondary;
const WORDS_AT = 42;
const CHOOSE_DROP = 26;
const CHOOSE_TALL = 566;
/** The names behind See who, where the foot stays in place. */
const WHO_MOST = 180;
const FOOT_GAP = 9;

type Kind = Addable | 'mealPending';
/** What asks about a party's meals comes before Is in group. */
const KINDS: readonly Kind[] = ADDABLE.flatMap((kind): Kind[] =>
  kind === 'inGroup' ? ['mealPending', kind] : [kind],
);

/** What a filter opens with: the conditions to add, or who matches. */
export type OpensAt = 'adding' | 'seeing';

/** What the foot of a filter has open. */
interface FootOpen {
  seeing: boolean;
  /** Null until Save this audience asks for one. */
  name: string | null;
  problem: string | null;
}
const SHUT: FootOpen = { seeing: false, name: null, problem: null };

/** Who a message is to. On a phone Done keeps the pick; on an iPad each press is the pick, seen in the box beside it. */
export function ToPicker({
  flow,
  act,
  at,
  choosing: startsChoosing,
  opensAt = null,
}: {
  flow: Flow;
  act: (one: Act) => void;
  at: Spot | null;
  choosing: string | null;
  opensAt?: OpensAt | null;
}) {
  const { t } = useSpeech();
  const { layout } = useShell();
  const phone = layout === 'phone';
  const stacked = useStacked();
  const { bottom } = useSafeAreaInsets();
  const { people } = flow;
  const saved = usableSaved(flow);
  const [picked, setPicked] = useState(flow.written.to);
  const [choosing, setChoosing] = useState(startsChoosing != null || nameAlone(flow) != null);
  const [ticked, setTicked] = useState<readonly string[]>(
    flow.written.to.kind === 'chosen' ? flow.written.to.ids : [],
  );
  const [typed, setTyped] = useState(startsChoosing ?? '');
  const [wrong, setWrong] = useState(false);
  const [filtered, setFiltered] = useState<readonly Condition[]>(
    flow.written.to.kind === 'filter' ? flow.written.to.conditions : [],
  );
  const [startsAtEnd] = useState(flow.written.to.kind === 'filter');
  const [open, setOpen] = useState<FootOpen>({ ...SHUT, seeing: opensAt === 'seeing' });
  const [filters, setFilters] = useState(false);
  const title = useArrival(false);
  const body = useRef<BodyHandle>(null);
  const conditionsEnd = useRef<ViewInstance>(null);
  const keys = useKeysAtFoot();
  const to = phone ? picked : flow.written.to;
  const footed = to.kind === 'filter' && !hasNoConditionYet(to);
  const typing = keys > 0 || open.name != null;
  const fit = useOneColumn(WHO_MOST + FOOT_GAP, typing);
  const who = useRef<ViewInstance>(null);
  const sized = (room: number, content: number) => {
    if (who.current == null) fit.onSized(room, content, 0);
    else
      who.current.measureInWindow((_x, _y, _wide, high) =>
        fit.onSized(room, content, high + FOOT_GAP),
      );
  };
  const column = footed && fit.column;
  const footScrolls = column || (footed && stacked && open.name != null);
  const counts = presetCounts(people);
  const close = () => act({ do: 'sheet', sheet: null });
  const openFoot = (next: FootOpen) => {
    if (open.name == null && next.name != null) body.current?.keepPlace();
    if (open.name != null && next.name == null) body.current?.backToPlace();
    setOpen(next);
  };
  const keep = (next: To) => {
    if (next.kind !== 'filter') setOpen(SHUT);
    setPicked(next);
    if (!phone) act({ do: 'write', part: { to: next } });
  };
  const pickOne = (next: To) => {
    keep(next);
    if (!phone) close();
  };
  const filter = (conditions: readonly Condition[]) => {
    setFiltered(conditions);
    setFilters(true);
    keep({ kind: 'filter', conditions });
  };
  const doneChoosing = () => {
    if (ticked.length === 0) {
      setWrong(true);
      return;
    }
    act({ do: 'write', part: { to: { kind: 'chosen', ids: ticked } } });
    close();
  };
  const columnNow = useRef(column);
  useEffect(() => {
    columnNow.current = column;
  }, [column]);
  const showConditions = () =>
    setTimeout(() => {
      if (columnNow.current) body.current?.endAt(conditionsEnd.current, true);
      else body.current?.toEnd();
    }, 80);
  useEffect(() => {
    if (!column || !startsAtEnd) return undefined;
    const settled = setTimeout(() => body.current?.endAt(conditionsEnd.current, false), 80);

    return () => clearTimeout(settled);
  }, [column, startsAtEnd]);
  const lost = mealsLost(flow, to);
  const matches = lost ? [] : audienceOf(people, to, flow.saved);
  const count = lost
    ? story(t, 'mealRefused')
    : matches.length === 0
      ? t('eventMessages.nobodyMatches')
      : guestCount(t, matches.length);
  const foot = to.kind === 'filter' && footed && (
    <FilterFoot
      flow={flow}
      act={act}
      conditions={to.conditions}
      matches={matches}
      count={count}
      lost={lost}
      onSaved={keep}
      open={open}
      setOpen={openFoot}
      whoRef={who}
      onRefused={(field, form) => body.current?.showRefused(field, form)}
      column={footScrolls}
      bottom={phone ? bottom : 0}
    />
  );
  // In one column the count is out of sight as a condition changes it.
  useReadOut(column && filters ? count : null);
  const testID = choosing ? 'demo.write.choose' : 'demo.write.audience';

  return (
    <Over
      form="popover"
      at={at}
      drop={choosing ? CHOOSE_DROP : 0}
      most={choosing ? CHOOSE_TALL : Infinity}
      tall={choosing}
      white={!phone}
      onClose={choosing && phone ? () => setChoosing(false) : close}
      head={
        choosing ? (
          <View style={stacked && !phone && styles.clearTop}>
            <SheetBar
              title={t('eventMessages.chooseGuests')}
              titleRef={title}
              back={t('frame.back')}
              onBack={() => {
                setWrong(false);
                setChoosing(false);
              }}
              end={
                <BarPill
                  label={t('eventMessages.done')}
                  onPress={doneChoosing}
                  testID={`${testID}.done`}
                />
              }
              stacked={stacked}
              gutter={phone ? 20 : 14}
              testID={testID}
            />
          </View>
        ) : (
          phone && (
            <SheetBar
              title={t('eventMessages.to')}
              titleRef={title}
              titled={!column}
              back={t('eventMessages.cancel')}
              onBack={close}
              end={
                <BarPill
                  label={t('eventMessages.done')}
                  onPress={() => {
                    act({ do: 'write', part: { to: picked } });
                    close();
                  }}
                  testID={`${testID}.done`}
                />
              }
              stacked={stacked}
              gutter={20}
              testID={testID}
            />
          )
        )
      }
      testID={testID}
    >
      {choosing ? (
        <ChooseGuests
          people={people}
          chosen={ticked}
          typed={typed}
          wrong={wrong}
          onTyped={setTyped}
          onChosen={(ids) => {
            setWrong(false);
            setTicked(ids);
          }}
        />
      ) : (
        <>
          <LayerBody
            handle={body}
            hugs
            foot={footScrolls ? 0 : footed ? 16 : phone ? bottom + 10 : 12}
            startsAtEnd={startsAtEnd}
            onSized={sized}
            testID="demo.write.audience.body"
          >
            <View style={[styles.cards, phone ? styles.cardsPhone : styles.cardsPad]}>
              {column && phone && (
                <Words ref={title} size={17} weight="bold" accessible accessibilityRole="header">
                  {t('eventMessages.to')}
                </Words>
              )}
              {saved.length > 0 && (
                <SavedCard flow={flow} act={act} to={to} onPick={pickOne} onGone={filter} />
              )}
              <Card style={styles.clipped}>
                {(['all', ...STANDINGS] as const).map((preset, index) => (
                  <PickRow
                    key={preset}
                    first={index === 0}
                    on={sameTo(to, { kind: 'preset', preset })}
                    mark={preset === 'all' ? null : <ReplyMark standing={preset} size={20} />}
                    word={presetWord(t, preset)}
                    end={guestCount(t, counts[preset])}
                    onPress={() => pickOne({ kind: 'preset', preset })}
                    testID={`demo.write.audience.${preset}`}
                  />
                ))}
              </Card>
              <Card style={styles.clipped}>
                <PickRow
                  first
                  tall
                  on={to.kind === 'chosen'}
                  word={t('eventMessages.chooseGuests')}
                  chevron
                  onPress={() => setChoosing(true)}
                  testID="demo.write.audience.choose"
                />
                <PickRow
                  tall
                  on={to.kind === 'filter'}
                  word={story(t, 'filter')}
                  line={to.kind === 'filter' ? null : story(t, 'filterLine')}
                  lineAcross
                  chevron={to.kind !== 'filter'}
                  onPress={() => {
                    filter(filtered);
                    showConditions();
                  }}
                  testID="demo.write.audience.filter"
                />
                {to.kind === 'filter' && (
                  <Conditions
                    conditions={to.conditions}
                    readsMeals={flow.readsMeals}
                    startsAdding={opensAt === 'adding'}
                    onChange={filter}
                    onOpened={showConditions}
                  />
                )}
              </Card>
              <View ref={conditionsEnd} collapsable={false} />
            </View>
            {footScrolls && foot}
          </LayerBody>
          {!footScrolls && foot}
        </>
      )}
    </Over>
  );
}

function PickRow({
  first = false,
  tall = false,
  on,
  mark,
  word,
  line,
  lineAcross = false,
  end,
  chevron = false,
  onPress,
  testID,
}: {
  first?: boolean;
  tall?: boolean;
  on: boolean;
  mark?: ReactNode;
  word: string;
  line?: string | null;
  /** The line has the card's whole width, under the tick and the chevron too: in Spanish it needs all of it on a small phone. */
  lineAcross?: boolean;
  end?: string;
  chevron?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const stacked = useStacked();
  const scale = useTextScale();
  const tick = useMarkSize(19);
  const ownLine = lineAcross && line != null;
  const under = line != null && (
    <Words size={13} line={1.4} ink={INK2}>
      {line}
    </Words>
  );

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={[word, line, end].filter((part) => part != null).join(', ')}
      testID={testID}
    >
      {!first && <Between inset={WORDS_AT} />}
      <View style={[styles.pick, tall && styles.pickTall, ownLine && styles.pickOverLine]}>
        <View style={styles.tick}>
          {on && <KitMark name="tick" size={tick} ink={tokens.colorAccent} weight={2.6} />}
        </View>
        {mark}
        <View style={[styles.grow, stacked ? null : styles.pickWords]}>
          <View
            style={
              end == null || stacked
                ? styles.shrink
                : [styles.grow, { minWidth: longestWordAt(17 * scale, word) }]
            }
          >
            <Words size={17} line={1.3} weight={on ? 'semibold' : 'medium'}>
              {word}
            </Words>
            {!lineAcross && under}
          </View>
          {end != null && (
            <Words size={17} line={1.3} ink={INK2} figures style={!stacked && styles.atEnd}>
              {end}
            </Words>
          )}
        </View>
        {chevron && <Chevron />}
      </View>
      {ownLine && <View style={styles.lineAcross}>{under}</View>}
    </Pressable>
  );
}

function SavedCard({
  flow,
  act,
  to,
  onPick,
  onGone,
}: {
  flow: Flow;
  act: (one: Act) => void;
  to: To;
  onPick: (to: To) => void;
  /** The message was to an audience just deleted: it keeps that audience's conditions. */
  onGone: (conditions: readonly Condition[]) => void;
}) {
  const { t, locale } = useSpeech();
  const { tell } = useShell();
  const [open, setOpen] = useState<{ id: string; what: 'menu' | 'rename' | 'delete' } | null>(null);
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const field = useRef<TextInputInstance>(null);
  const keepRef = useRef<ViewInstance>(null);
  const rename = (one: Saved) => {
    const wrong = audienceNameProblem(namesOf(flow.saved), name, one.id);
    if (wrong != null) {
      setProblem(nameLine(wrong, name, namesOf(flow.saved), t as unknown as TFunction));
      return;
    }
    act({ do: 'rename', id: one.id, name: name.trim() });
    setOpen(null);
    tell(t('eventMessages.renamedSaid', { name: name.trim() }));
  };
  const usable = usableSaved(flow);
  const inOrder = savedInOrder(namesOf(usable), locale).flatMap(({ id }) =>
    usable.filter((one) => one.id === id),
  );
  const forget = (one: Saved) => {
    setOpen(null);
    if (sameTo(to, { kind: 'saved', id: one.id })) onGone(conditionsOf(to, flow.saved));
    act({ do: 'forget', id: one.id });
    tell(t('eventMessages.deletedSaid', { name: one.name }));
  };

  return (
    <Card style={styles.clipped}>
      {inOrder.map((one, index) => {
        const on = sameTo(to, { kind: 'saved', id: one.id });
        const here = open?.id === one.id ? open.what : null;
        const more = t('eventMessages.moreActions', { name: one.name });

        return (
          <View key={one.id}>
            <View style={styles.savedRow}>
              <View style={styles.grow}>
                <PickRow
                  first={index === 0}
                  on={on}
                  word={one.name}
                  line={conditionsOfSaved(one)
                    .map((condition) => conditionLine(t, condition))
                    .join(' · ')}
                  onPress={() => onPick({ kind: 'saved', id: one.id })}
                  testID={`demo.write.audience.saved.${one.id}`}
                />
              </View>
              <Pressable
                onPress={() => setOpen(here == null ? { id: one.id, what: 'menu' } : null)}
                style={({ pressed }) => [styles.more, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={more}
                accessibilityState={{ expanded: here != null }}
                testID={`demo.write.audience.more.${one.id}`}
              >
                <Dots size={20} ink={INK2} />
              </Pressable>
            </View>
            {here === 'menu' && (
              <View style={styles.menu}>
                <LinkButton
                  label={t('eventMessages.rename')}
                  size={16}
                  onPress={() => {
                    setName(one.name);
                    setProblem(null);
                    setOpen({ id: one.id, what: 'rename' });
                  }}
                  testID="demo.write.audience.rename"
                />
                <LinkButton
                  label={t('eventMessages.deleteEllipsis')}
                  size={16}
                  onPress={() => setOpen({ id: one.id, what: 'delete' })}
                  testID="demo.write.audience.delete"
                />
              </View>
            )}
            {here === 'rename' && (
              <View style={styles.inRow}>
                <FieldBox>
                  <NameBody
                    label={t('eventMessages.renameField', { name: one.name })}
                    name={name}
                    wrong={problem}
                    about={null}
                    hint={false}
                    act={t('eventMessages.save')}
                    fieldRef={field}
                    onName={(next) => {
                      setName(next);
                      setProblem(null);
                    }}
                    onSave={() => rename(one)}
                    onCancel={() => setOpen(null)}
                  />
                </FieldBox>
              </View>
            )}
            {here === 'delete' && (
              <View style={styles.inRow}>
                <DeleteAsk
                  name={one.name}
                  refused={null}
                  keepRef={keepRef}
                  onKeep={() => setOpen(null)}
                  onDelete={() => forget(one)}
                />
              </View>
            )}
          </View>
        );
      })}
    </Card>
  );
}

function Conditions({
  conditions,
  readsMeals,
  startsAdding,
  onChange,
  onOpened,
}: {
  conditions: readonly Condition[];
  readsMeals: boolean;
  startsAdding: boolean;
  onChange: (conditions: readonly Condition[]) => void;
  onOpened: () => void;
}) {
  const { t } = useSpeech();
  const [adding, setAdding] = useState<'top' | 'group' | null>(startsAdding ? 'top' : null);
  const plus = useMarkSize(18);
  const add = (condition: Condition) => {
    onChange(withCondition(conditions, condition));
    setAdding(null);
    onOpened();
  };

  return (
    <View style={styles.conditions}>
      {conditions.map((condition) => {
        const word = conditionLine(t, condition);
        const lost = condition.type === 'mealPending' && !readsMeals;

        return (
          <Pressable
            key={keyOf(condition)}
            onPress={() => onChange(withoutCondition(conditions, condition))}
            hitSlop={{ top: 4, bottom: 4 }}
            style={({ pressed }) => [
              styles.condition,
              lost && styles.conditionLost,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={t('eventMessages.removeCondition', { condition: word })}
            testID={`demo.write.condition.${keyOf(condition)}`}
          >
            <Words size={14} line={1.3} weight="semibold" style={styles.shrink}>
              {word}
            </Words>
            <KitMark name="x" size={14} ink={INK2} weight={2.6} />
          </Pressable>
        );
      })}
      {conditions.length > 0 && <HelpLine words={t('eventMessages.matchEvery')} />}
      {adding == null ? (
        <Pressable
          onPress={() => {
            setAdding('top');
            onOpened();
          }}
          style={({ pressed }) => [styles.add, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t('eventMessages.addCondition')}
          testID="demo.write.condition.add"
        >
          <KitMark name="plus" size={plus} ink={tokens.colorAccent} weight={2.4} />
          <Words size={15} line={1.3} weight="semibold" ink={tokens.colorAccent}>
            {t('eventMessages.addCondition')}
          </Words>
        </Pressable>
      ) : (
        <AddList
          adding={adding}
          conditions={conditions}
          readsMeals={readsMeals}
          onAdd={add}
          onGroup={() => {
            setAdding('group');
            onOpened();
          }}
        />
      )}
    </View>
  );
}

function AddList({
  adding,
  conditions,
  readsMeals,
  onAdd,
  onGroup,
}: {
  adding: 'top' | 'group';
  conditions: readonly Condition[];
  readsMeals: boolean;
  onAdd: (condition: Condition) => void;
  onGroup: () => void;
}) {
  const { t, locale, event } = useSpeech();
  const taken = new Set(conditions.map(keyOf));
  const sorted = new Intl.Collator(locale, { sensitivity: 'base' });
  const groups = [
    ...Object.entries(GROUPS)
      .filter(([groupId]) => event.groups.includes(groupId))
      .sort(([, a], [, b]) => sorted.compare(a, b))
      .map(([groupId, name]) => ({ groupId, name })),
    { groupId: null, name: t('eventMessages.noGroup') },
  ].filter(({ groupId }) => !taken.has(keyOf({ type: 'inGroup', groupId })));

  if (adding === 'group')
    return (
      <View style={styles.adds} testID="demo.write.condition.groups">
        <Words size={15} line={1.35} weight="bold" accessible accessibilityRole="header">
          {t('eventMessages.whichGroup')}
        </Words>
        {groups.map(({ groupId, name }) => (
          <Choice
            key={name}
            word={name}
            onPress={() => onAdd({ type: 'inGroup', groupId })}
            testID={`demo.write.condition.group.${groupId ?? 'none'}`}
          />
        ))}
      </View>
    );
  const types = new Set(conditions.map((one) => one.type));

  return (
    <View style={styles.adds} testID="demo.write.condition.kinds">
      {KINDS.filter((kind) =>
        kind === 'inGroup'
          ? groups.length > 0
          : !types.has(kind) && (kind !== 'mealPending' || readsMeals),
      ).map((kind) =>
        kind === 'mealPending' ? (
          <Choice
            key={kind}
            word={conditionLine(t, MEAL_PENDING)}
            onPress={() => onAdd(MEAL_PENDING)}
            testID={`demo.write.condition.kind.${kind}`}
          />
        ) : (
          <Choice
            key={kind}
            word={t(
              `eventMessages.${kind === 'inGroup' ? 'isInGroup' : CONDITION_WORDS[kind].word}`,
            )}
            line={t(
              `eventMessages.${kind === 'inGroup' ? 'isInGroupLine' : CONDITION_WORDS[kind].line}`,
            )}
            onPress={() => (kind === 'inGroup' ? onGroup() : onAdd({ type: kind }))}
            testID={`demo.write.condition.kind.${kind}`}
          />
        ),
      )}
    </View>
  );
}

function Choice({
  word,
  line,
  onPress,
  testID,
}: {
  word: string;
  line?: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={line == null ? word : `${word}, ${line}`}
      testID={testID}
    >
      <Words size={16} line={1.3} weight="semibold">
        {word}
      </Words>
      {line != null && (
        <Words size={13} line={1.4} ink={INK2}>
          {line}
        </Words>
      )}
    </Pressable>
  );
}

/** How many match, who they are, and a name to keep them under. */
function FilterFoot({
  flow,
  act,
  conditions,
  matches,
  count,
  lost,
  onSaved,
  open,
  setOpen,
  whoRef,
  onRefused,
  column,
  bottom,
}: {
  flow: Flow;
  act: (one: Act) => void;
  conditions: readonly Condition[];
  matches: readonly Person[];
  count: string;
  /** The count is a refusal: the host may no longer read guests' meal choices. */
  lost: boolean;
  onSaved: (to: To) => void;
  open: FootOpen;
  setOpen: (open: FootOpen) => void;
  whoRef: RefObject<ViewInstance | null>;
  onRefused: (field: ViewInstance | null, form: ViewInstance | null) => void;
  /** It ends what scrolls, and does not stand under it. The name's hint goes over its field there: under it, both are too tall to stay over the keys. */
  column: boolean;
  bottom: number;
}) {
  const { t } = useSpeech();
  const { tell } = useShell();
  const stacked = useStacked();
  const { seeing, name, problem } = open;
  const place = [styles.foot, column && styles.footInColumn, { paddingBottom: bottom + 12 }];
  const field = useRef<TextInputInstance>(null);
  const form = useRef<ViewInstance>(null);
  const [refusals, setRefusals] = useState(0);
  const refused = useRef<typeof onRefused | null>(null);
  useEffect(() => {
    refused.current = column ? onRefused : null;
  });
  useEffect(() => {
    if (refusals > 0)
      refused.current?.(field.current as unknown as ViewInstance | null, form.current);
  }, [refusals]);
  const save = () => {
    const wrong = audienceNameProblem(namesOf(flow.saved), name ?? '');
    if (wrong != null) {
      setRefusals(refusals + 1);
      setOpen({
        ...open,
        problem: nameLine(wrong, name ?? '', namesOf(flow.saved), t as unknown as TFunction),
      });
      return;
    }
    const id = nextSavedId(flow);
    const kept = (name ?? '').trim();
    act({
      do: 'save',
      id,
      name: kept,
      conditions: conditions.map((one) =>
        one.type === 'inGroup'
          ? {
              ...one,
              group:
                one.groupId == null
                  ? null
                  : { name: GROUPS[one.groupId as keyof typeof GROUPS], deleted: false },
            }
          : one,
      ),
    });
    onSaved({ kind: 'saved', id });
    tell(t('eventMessages.savedSaid', { name: kept }));
  };

  if (name != null)
    return (
      <View ref={form} style={place} collapsable={false}>
        <FieldBox>
          <NameBody
            label={t('eventMessages.nameAudience')}
            name={name}
            wrong={problem}
            errorAttempt={refusals}
            about={column ? t('eventMessages.nameHint') : null}
            hint={!column}
            act={t('eventMessages.saveAudience')}
            fieldRef={field}
            onName={(next) => setOpen({ ...open, name: next, problem: null })}
            onSave={save}
            onCancel={() => setOpen({ ...open, name: null, problem: null })}
          />
        </FieldBox>
      </View>
    );

  const names = matches.map((person) => (
    <Words key={person.id} size={15} line={1.5} accessible>
      {person.name}
    </Words>
  ));

  return (
    <View style={place}>
      {seeing && !column && (
        <View ref={whoRef} style={styles.who} collapsable={false}>
          <LayerBody hugs foot={4} testID="demo.write.audience.who">
            {names}
          </LayerBody>
        </View>
      )}
      <View style={[styles.footLine, stacked && styles.footStacked]}>
        {lost ? (
          <ErrorLine words={count} testID="demo.write.matches.refused" />
        ) : (
          <Words size={17} line={1.3} weight="bold" figures accessible testID="demo.write.matches">
            {count}
          </Words>
        )}
        {matches.length > 0 && (
          <WideButton
            label={t(seeing ? 'eventMessages.done' : 'eventMessages.seeWho')}
            kind="tint"
            hugs
            onPress={() => setOpen({ ...open, seeing: !seeing })}
            testID="demo.write.audience.seeWho"
          />
        )}
      </View>
      {seeing && column && <View testID="demo.write.audience.who">{names}</View>}
      <WideButton
        label={t('eventMessages.saveThisAudience')}
        kind="tint"
        low
        onPress={() => {
          if (lost) readOut(count);
          else setOpen({ ...open, name: '', problem: null });
        }}
        testID="demo.write.audience.save"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  clipped: { overflow: 'hidden' },
  clearTop: { paddingTop: 6 },
  cards: { gap: 13 },
  cardsPhone: { paddingHorizontal: 20, paddingTop: 10 },
  cardsPad: { padding: 12, paddingBottom: 0 },
  pick: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingRight: 16,
    paddingLeft: 12,
  },
  pickTall: { minHeight: 53 },
  pickOverLine: { minHeight: 0, paddingBottom: 0 },
  lineAcross: { paddingHorizontal: 12, paddingBottom: 8 },
  tick: { width: 20, marginRight: 0, alignItems: 'center' },
  atEnd: { flexShrink: 0, marginLeft: 'auto' },
  pickWords: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 10,
  },
  savedRow: { flexDirection: 'row', alignItems: 'center' },
  more: {
    width: 44,
    minHeight: 44,
    marginRight: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menu: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 24,
    paddingLeft: WORDS_AT,
    paddingBottom: 6,
  },
  inRow: { paddingHorizontal: 16, paddingBottom: 14 },
  conditions: {
    alignItems: 'flex-start',
    gap: 9,
    paddingTop: 4,
    paddingLeft: WORDS_AT,
    paddingRight: 16,
    paddingBottom: 10,
  },
  condition: {
    maxWidth: '100%',
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 7,
    paddingLeft: 12,
    paddingRight: 13,
    borderRadius: 18,
    backgroundColor: '#EDEDF2',
  },
  conditionLost: { borderWidth: 1, borderColor: tokens.colorBroken },
  add: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  adds: { alignSelf: 'stretch', paddingTop: 4 },
  choice: { minHeight: 48, justifyContent: 'center', paddingVertical: 7 },
  foot: {
    gap: FOOT_GAP,
    paddingTop: 12,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderTopColor: '#EFEFF4',
    backgroundColor: tokens.colorCard,
  },
  footInColumn: { borderTopWidth: 0, backgroundColor: 'transparent' },
  footLine: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  footStacked: { flexDirection: 'column', alignItems: 'flex-start' },
  who: { maxHeight: WHO_MOST },
});
