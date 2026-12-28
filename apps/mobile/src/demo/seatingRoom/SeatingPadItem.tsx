import { type SeatingPlan, TABLE_SHAPES, type TableShape } from '@soirely/api-client';
import { isRoundShape } from '@soirely/domain';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, type TextInputInstance, View } from 'react-native';

import { SeatIcon } from '../../components/seating/SeatingMarks.tsx';
import type { ListRow } from '../../kit/seatingList.ts';
import type { Size } from '../../kit/seatingRoom.ts';
import { placeName, sectionWords } from '../../kit/seatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark } from '../coverEditor/CoverEditorKit.tsx';
import { useArrival } from '../layerHooks.ts';
import { Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { ErrorLine } from '../writeToGuests/WriteParts.tsx';
import type { Beside } from './seatingPadBeside.ts';
import { ChairActs } from './SeatingPadChair.tsx';
import { type ItemPage, type Open, type Pad, type Step, busy, canChange } from './seatingPad.ts';
import {
  ActRow,
  Hair,
  PickRow,
  PopHead,
  Popover,
  Swatch,
  usePopoverWide,
} from './SeatingPadPopover.tsx';
import { BesideVerb, PadFacts } from './SeatingPadWords.tsx';
import { problemWords } from './seatingPadProblem.ts';
import { ROTATIONS, shapeDraftOf, shapeRead } from './seatingPadShape.ts';
import { chairsIn } from './seatingRoomChairs.ts';
import { heldChairs } from './seatingRoomItems.ts';
import { INK2, VerbPill, shared } from './SeatingRoomParts.tsx';
import { usableChairs } from './seatingRoomRules.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { Labelled, SizeField } from './SeatingRoomStart.tsx';
import type { StoryKey } from './seatingRoomLanguages.ts';
import { asideWords, story, tied } from './seatingRoomWords.ts';

const WIDE = 300;

const SHAPE_SHORT: Record<TableShape, StoryKey> = {
  round: 'shapeRound',
  rectangular: 'shapeRectangular',
  head: 'shapeHead',
  cocktail: 'shapeCocktail',
};

const DELETES = {
  table: 'seating.deleteTable',
  row: 'seating.deleteRow',
  seat: 'seating.deleteSeat',
} as const;

interface ItemProps {
  pad: Pad;
  plan: SeatingPlan;
  row: ListRow;
  open: Extract<Open, { kind: 'item' }>;
  place: (size: Size) => Beside | null;
  waits: boolean;
  act: (step: Step) => void;
  onElse: (what: string) => void;
}

/** A place's own popover: what it is, and for somebody who manages seating what can be done to it. */
export function ItemPopover(props: ItemProps) {
  const { t } = useSpeech();
  const { row, open, place, waits, act } = props;
  const name = placeName(t, row);

  return (
    <Popover
      key={row.id}
      wide={usePopoverWide(WIDE)}
      place={place}
      waits={waits}
      page={open.page}
      onShut={() => act({ pad: 'shut' })}
      testID="demo.seatingPad.item"
    >
      <Page {...props} name={name} />
    </Popover>
  );
}

function Page({ open, ...props }: ItemProps & { name: string }) {
  const { problem } = open;

  switch (open.page) {
    case 'actions':
      return <Actions {...props} />;
    case 'rename':
      return <Rename {...props} problem={problem} />;
    case 'shape':
      return <ShapeAndSeats {...props} problem={problem} />;
    case 'section':
      return <SectionPage {...props} problem={problem} />;
    case 'rotate':
      return <Rotate {...props} problem={problem} />;
  }
}

type PageProps = Omit<ItemProps, 'open'> & { name: string };
type FormProps = PageProps & { problem: Extract<Open, { kind: 'item' }>['problem'] };

function Actions({ pad, plan, row, name, act, onElse }: PageProps) {
  const { t } = useSpeech();
  const heading = useArrival(false);
  const { item, taken, free } = row;
  const section = plan.sections.find((one) => one.id === item.one.sectionId);
  const chairs = chairsIn(plan, item);
  const [chair] = chairs;
  const held = heldChairs(plan).get(row.id) ?? 0;
  const line = [
    sectionWords(t, plan, row),
    t('seating.summarySeated', { seated: taken, count: chairs.length }),
    asideWords(t, held, chairs.length - usableChairs(item).length),
  ]
    .filter((part) => part != null)
    .join(' · ');
  const off = !canChange(pad);
  const page = (to: ItemPage) => () => act({ pad: 'page', page: to });
  const turns = item.kind !== 'seat' && !(item.kind === 'table' && item.one.shape === 'round');

  return (
    <>
      <PopHead
        titleRef={heading}
        title={name}
        line={line}
        colour={section?.colour ?? null}
        chairs={chairs}
      />
      {pad.floor.may.manageSeating && (
        <View accessibilityRole="menu">
          <Hair />
          <ActRow
            label={t('eventMessages.rename')}
            glyph="edit"
            off={off}
            onPress={page('rename')}
            testID="demo.seatingPad.item.rename"
          />
          {item.kind !== 'seat' && (
            <ActRow
              label={item.kind === 'table' ? story(t, 'shapeAndSeats') : t('seating.seats')}
              lead={<Shape shape={item.kind === 'table' ? item.one.shape : 'row'} />}
              value={
                item.kind === 'table'
                  ? `${story(t, SHAPE_SHORT[item.one.shape])} · ${t('seating.trayCount', { n: chairs.length })}`
                  : t('seating.trayCount', { n: chairs.length })
              }
              off={off}
              onPress={page('shape')}
              testID="demo.seatingPad.item.shape"
            />
          )}
          <ActRow
            label={t('seating.section')}
            lead={<Swatch colour={section?.colour ?? null} />}
            value={sectionWords(t, plan, row)}
            off={off}
            onPress={page('section')}
            testID="demo.seatingPad.item.section"
          />
          <Hair />
          {turns && (
            <ActRow
              label={story(t, 'rotate')}
              glyph="refresh"
              value={t('seating.degrees', { n: item.one.rotation })}
              off={off}
              onPress={page('rotate')}
              testID="demo.seatingPad.item.rotate"
            />
          )}
          {item.kind !== 'seat' && (
            <>
              <ActRow
                label={t('seating.duplicate')}
                glyph="copy"
                sub={item.kind === 'table' ? story(t, 'copyEmpty') : null}
                off={off}
                onPress={() => act({ pad: 'save', change: { kind: 'duplicate', id: row.id } })}
                testID="demo.seatingPad.item.duplicate"
              />
              <Hair />
            </>
          )}
          {item.kind === 'seat' && chair != null ? (
            <ChairActs
              pad={pad}
              chair={{ kind: 'seat', id: row.id, seat: chair.seat }}
              here={chair}
              act={act}
              onElse={onElse}
            />
          ) : (
            <>
              <ActRow
                label={story(t, 'seatGuests')}
                glyph="users"
                sub={free > 0 ? t('seating.summaryFree', { count: free }) : t('seating.listFull')}
                off={off || free === 0}
                onPress={() => act({ pad: 'seatGuests' })}
                testID="demo.seatingPad.item.seat"
              />
              <ActRow
                label={story(t, 'clearSeats')}
                glyph="userX"
                sub={taken > 0 ? story(t, 'goBack', { count: taken }) : t('seating.nobodySeated')}
                off={off || taken === 0}
                onPress={() => act({ pad: 'save', change: { kind: 'clear', id: row.id } })}
                testID="demo.seatingPad.item.clear"
              />
            </>
          )}
          <Hair />
          <ActRow
            label={t(DELETES[item.kind])}
            glyph="x"
            off={off}
            onPress={() => act({ pad: 'ask', ask: { kind: 'delete', id: row.id } })}
            testID="demo.seatingPad.item.delete"
          />
        </View>
      )}
    </>
  );
}

function Shape({ shape }: { shape: TableShape | 'row' }) {
  return <SeatIcon shape={shape} size={useMarkSize(18)} ink={INK2} />;
}

/** The one thing an action asked for, with the way back to the others. */
function FormHead({
  title,
  pad,
  act,
  onSave,
}: {
  title: string;
  pad: Pad;
  act: (step: Step) => void;
  onSave?: () => void;
}) {
  const { t } = useSpeech();
  const heading = useArrival(false);
  const mark = useMarkSize(20);

  return (
    <View style={styles.head}>
      <Pressable
        onPress={() => act({ pad: 'page', page: 'actions' })}
        style={({ pressed }) => [styles.back, pressed && shared.pressed]}
        accessibilityRole="button"
        accessibilityLabel={t('seating.back')}
        testID="demo.seatingPad.item.back"
      >
        <KitMark name="back" size={mark} ink={tokens.colorInk} weight={2.4} />
      </Pressable>
      <PadFacts
        ref={heading}
        size={16}
        line={1.25}
        weight="bold"
        accessible
        accessibilityRole="header"
        style={shared.grow}
      >
        {title}
      </PadFacts>
      {onSave != null && (
        <BesideVerb>
          <VerbPill
            label={t('guestList.save')}
            said={`${t('guestList.save')}, ${title}`}
            off={!pad.floor.online}
            busy={busy(pad)}
            onPress={onSave}
            testID="demo.seatingPad.item.save"
          />
        </BesideVerb>
      )}
    </View>
  );
}

function Rename({ pad, plan, row, name, problem, act }: FormProps) {
  const speech = useSpeech();
  const { t } = speech;
  const { item } = row;
  const [typed, setTyped] = useState(item.kind === 'row' ? item.one.label : item.one.name);
  const [wrong, setWrong] = useState(problem);
  const [seen, setSeen] = useState(problem);
  if (seen !== problem) {
    setSeen(problem);
    setWrong(problem);
  }
  const label = t(item.kind === 'row' ? 'seating.label' : 'seating.name');
  const field = useRef<TextInputInstance>(null);
  useEffect(() => field.current?.focus(), []);

  return (
    <>
      <FormHead
        title={`${t('eventMessages.rename')} · ${name}`}
        pad={pad}
        act={act}
        onSave={() => act({ pad: 'rename', name: typed })}
      />
      <View style={styles.form}>
        <Labelled label={label}>
          <SizeField
            ref={field}
            label={label}
            value={typed}
            wrong={wrong != null}
            held={busy(pad)}
            onChange={(next) => {
              setTyped(next);
              setWrong(null);
            }}
            testID="demo.seatingPad.item.name"
          />
        </Labelled>
        {wrong != null && (
          <ErrorLine
            words={tied(
              problemWords(speech, plan, wrong, { kind: item.kind, placeId: row.id, name: typed }),
            )}
            testID="demo.seatingPad.item.error"
          />
        )}
      </View>
    </>
  );
}

function ShapeAndSeats({ pad, plan, row, problem, act }: FormProps) {
  const speech = useSpeech();
  const { t } = speech;
  const { system } = pad.floor;
  const { item } = row;
  const [draft, setDraft] = useState(() => shapeDraftOf(speech, item, system));
  const [checked, setChecked] = useState(false);
  const [stale, setStale] = useState(problem);
  const read = shapeRead(speech, item, draft, system);
  const { shape } = draft;
  const edit = (more: Partial<typeof draft>) => {
    setDraft((now) => ({ ...now, ...more }));
    setChecked(false);
    setStale(problem);
  };
  const save = () => {
    setChecked(true);
    if (read.change != null) {
      setStale(null);
      act({ pad: 'save', change: read.change });
    }
  };
  const refused = problem == null || problem === stale ? null : problem;

  return (
    <>
      <FormHead
        title={shape == null ? t('seating.seats') : story(t, 'shapeAndSeats')}
        pad={pad}
        act={act}
        onSave={save}
      />
      {shape != null && (
        <View accessibilityRole="radiogroup">
          {TABLE_SHAPES.map((one) => (
            <PickRow
              key={one}
              label={story(t, SHAPE_SHORT[one])}
              on={one === shape}
              lead={<Shape shape={one} />}
              onPress={() => edit(shapeDraftOf(speech, item, system, one, draft))}
              testID={`demo.seatingPad.item.shape.${one}`}
            />
          ))}
          <Hair />
        </View>
      )}
      <View style={styles.form}>
        {read.fields.map(({ key, label, unit, error }) => {
          const wrong = checked ? error : null;

          return (
            <View key={key} style={styles.field}>
              <Labelled label={label}>
                <SizeField
                  label={label}
                  numeric
                  value={draft[key]}
                  unit={unit}
                  wrong={wrong != null}
                  held={busy(pad)}
                  onChange={(typed) => edit({ [key]: typed })}
                  testID={`demo.seatingPad.item.${key}`}
                />
              </Labelled>
              {wrong != null && (
                <ErrorLine words={tied(wrong)} testID={`demo.seatingPad.item.${key}.error`} />
              )}
            </View>
          );
        })}
        {shape != null && !isRoundShape(shape) && read.sides != null && (
          <Words size={13} line={1.4} ink={INK2} figures accessible>
            {t('seating.endsLine', read.sides)}
          </Words>
        )}
        {system === 'us' && (
          <Words size={13} line={1.4} ink={INK2} accessible>
            {story(t, 'feetHint')}
          </Words>
        )}
        {refused != null && (
          <ErrorLine
            words={tied(
              problemWords(speech, plan, refused, {
                kind: item.kind,
                placeId: row.id,
                name: placeName(t, row),
              }),
            )}
            testID="demo.seatingPad.item.error"
          />
        )}
      </View>
    </>
  );
}

function SectionPage({ pad, plan, row, name, problem, act }: FormProps) {
  const speech = useSpeech();
  const { t } = speech;
  const { item } = row;
  const now = item.one.sectionId;
  const put = (sectionId: string | null) => () => {
    if (sectionId === now) act({ pad: 'page', page: 'actions' });
    else act({ pad: 'save', change: { kind: item.kind, id: row.id, changes: { sectionId } } });
  };

  return (
    <>
      <FormHead title={t('seating.section')} pad={pad} act={act} />
      <View accessibilityRole="radiogroup">
        {plan.sections.map(({ id, name: section, colour }) => (
          <PickRow
            key={id}
            label={section}
            on={id === now}
            lead={<Swatch colour={colour} />}
            off={!canChange(pad)}
            onPress={put(id)}
            testID={`demo.seatingPad.item.section.${id}`}
          />
        ))}
        <PickRow
          label={t('seating.noSection')}
          on={now == null}
          lead={<Swatch colour={null} />}
          off={!canChange(pad)}
          onPress={put(null)}
          testID="demo.seatingPad.item.section.none"
        />
      </View>
      <Foot>
        {problem != null && (
          <ErrorLine
            words={problemWords(speech, plan, problem, { kind: item.kind, placeId: row.id, name })}
          />
        )}
      </Foot>
    </>
  );
}

function Rotate({ pad, plan, row, name, problem, act }: FormProps) {
  const speech = useSpeech();
  const { t } = speech;
  const { item } = row;
  const { kind } = item;
  if (kind === 'seat') return null;
  const now = item.one.rotation;

  return (
    <>
      <FormHead title={story(t, 'rotate')} pad={pad} act={act} />
      {problem != null && (
        <Foot>
          <ErrorLine words={problemWords(speech, plan, problem, { kind, placeId: row.id, name })} />
        </Foot>
      )}
      <View accessibilityRole="radiogroup">
        {ROTATIONS.map((rotation) => (
          <PickRow
            key={rotation}
            label={t('seating.degrees', { n: rotation })}
            on={rotation === now}
            off={!canChange(pad)}
            onPress={() =>
              rotation === now
                ? act({ pad: 'page', page: 'actions' })
                : act({ pad: 'save', change: { kind, id: row.id, changes: { rotation } } })
            }
            testID={`demo.seatingPad.item.rotate.${rotation}`}
          />
        ))}
      </View>
      <Foot />
    </>
  );
}

function Foot({ children }: { children?: ReactNode }) {
  return <View style={styles.foot}>{children}</View>;
}

const styles = StyleSheet.create({
  head: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingLeft: 4,
    paddingRight: 12,
  },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  form: { gap: 14, paddingTop: 8, paddingBottom: 16, paddingHorizontal: 14 },
  field: { gap: 6 },
  foot: { paddingHorizontal: 14, paddingBottom: 8 },
});
