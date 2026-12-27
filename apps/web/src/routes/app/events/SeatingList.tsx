import {
  type ColleagueRing,
  type SeatingGuest,
  type SeatingNumbers,
  type SeatingPlan,
  chairChosenBy,
  chosenBy,
  ringsOnChair,
} from '@soirely/api-client';
import { chairsOf, listFormat, rowSeatsOf } from '@soirely/domain';
import { Fragment, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TextAction } from '../../../components/SettingsParts.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { sectionOf } from './seatingDraw.ts';
import { proposedAt, proposedChairWord } from './autoSeat.ts';
import { chairStateOf, takenAt } from './seatingGuests.ts';
import { type FloorItem, floorItems, itemName, seatsOf } from './seatingItems.ts';
import { sayChosen, useRings } from './seatingRings.ts';
import { type ShapeGlyph, ShapeTile } from './SeatingParts.tsx';
import { inReadingOrder } from './seatingSelection.ts';
import { NotesButton } from './SeatingNotes.tsx';
import { AccessRequests } from './SeatingRequests.tsx';
import { StateMark, chairStateWord, tableShapeWord } from './SeatingTables.tsx';

export type ListTab = 'space' | 'full' | 'all';

type T = ReturnType<typeof useTranslation>['t'];

/** The List's order is the room's reading order, the one Tab takes through the Floor plan. */
function inListOrder(plan: SeatingPlan): FloorItem[] {
  return inReadingOrder(floorItems(plan));
}

function glyphOf(item: FloorItem): ShapeGlyph {
  if (item.kind === 'row') return 'row';
  if (item.kind === 'seat') return 'seat1';
  return item.one.shape === 'rectangular' ? 'rect' : item.one.shape;
}

function shapeWord(t: T, item: FloorItem): string {
  if (item.kind === 'table') return tableShapeWord(t, item.one.shape);
  return item.kind === 'row'
    ? t('seating.rowOf', { count: item.one.seats })
    : t('seating.singleSeat');
}

function seatNumbers(item: FloorItem): number[] {
  return item.kind === 'table'
    ? chairsOf(item.one).map((chair) => chair.seat)
    : item.kind === 'row'
      ? rowSeatsOf(item.one).map((chair) => chair.seat)
      : [1];
}

/** Which tab the List opens on: With space, or All when nothing has space, so it never opens empty (sc-4016). */
export function openingTab(plan: SeatingPlan): ListTab {
  return inListOrder(plan).some((item) => takenAt(plan, item.one.id) < seatsOf(item))
    ? 'space'
    : 'all';
}

function seatedWords(t: T, plan: SeatingPlan, item: FloorItem): string {
  const names = plan.guests
    .filter((guest) => guest.seat?.id === item.one.id)
    .map((guest) => guest.fullName ?? t('seating.held'));

  if (names.length === 0) return t('seating.listNobodyYet');
  if (names.length <= 2) return listFormat(currentLocale(), { type: 'conjunction' }).format(names);
  return t('seating.listAndMore', {
    names: names.slice(0, 2).join(', '),
    count: names.length - 2,
  });
}

/** Colleagues' initials in their colours, in the order they chose; the words carry the same for a reader who cannot see them. */
function Whos({ rings }: { rings: readonly ColleagueRing[] }) {
  if (rings.length === 0) return null;

  return (
    <span className="st-whos" aria-hidden="true">
      {rings.map((ring) => (
        <span key={ring.userId} className={`st-who p${ring.tone}`}>
          {ring.initials}
        </span>
      ))}
    </span>
  );
}

/** What the List does to who sits where, as the Tables view does (sc-4013, sc-108939). */
interface ListActs {
  onPick: (item: FloorItem, seat: number) => void;
  onCancel: () => void;
  onSeat: (item: FloorItem, seat: number | null) => void;
  onSwap: (item: FloorItem, there: SeatingGuest) => void;
  onUnseat: (item: FloorItem, seat: number) => void;
  onUnseatAll: (item: FloorItem) => void;
  onMoveAll: (item: FloorItem) => void;
}

function ListRows({
  plan,
  item,
  isOpen,
  onToggle,
  canSeat,
  picking,
  picked,
  canSwap,
  readOnly,
  acts,
}: {
  plan: SeatingPlan;
  item: FloorItem;
  isOpen: boolean;
  onToggle: () => void;
  canSeat: boolean;
  picking: number | null;
  picked: string | null;
  canSwap: boolean;
  readOnly: boolean;
  acts: ListActs;
}) {
  const { t } = useTranslation();
  const requestGroup = useId();
  const id = item.one.id;
  const rings = useRings(id);
  const name = itemName(t, item);
  const taken = takenAt(plan, id);

  return (
    <Fragment>
      <tr className={isOpen ? 'is-open' : undefined}>
        <th scope="row">
          <button
            type="button"
            className="st-list-name"
            data-list-place={id}
            aria-expanded={isOpen}
            onClick={onToggle}
          >
            <ShapeTile glyph={glyphOf(item)} size={32} />
            <span className="st-row-words">
              <span className="st-row-name">{name}</span>
              <span className="st-row-line st-row-whos">
                {shapeWord(t, item)}
                <Whos rings={rings} />
              </span>
            </span>
            {rings.length > 0 && (
              <span className="desk-unseen">
                {chosenBy(sayChosen(t), currentLocale(), name, rings)}
              </span>
            )}
          </button>
        </th>
        <td>{sectionOf(plan, item.one)?.name ?? t('seating.noSection')}</td>
        <td className="st-num">{t('seating.takenOf', { taken, seats: seatsOf(item) })}</td>
        <td className="st-quiet">{seatedWords(t, plan, item)}</td>
        <td>
          {canSeat && (
            <button type="button" className="st-seat-here" onClick={() => acts.onSeat(item, null)}>
              {t('seating.seatHere')}
            </button>
          )}
        </td>
      </tr>
      {isOpen &&
        seatNumbers(item).map((seat) => {
          const unusable =
            item.kind === 'seat' ? item.one.unusable : item.one.unusableSeats.includes(seat);
          const { state, guest } = chairStateOf(plan, id, seat, unusable);
          const here = ringsOnChair(rings, seat);
          const who = state === 'taken' ? guest : null;
          const on = who != null && who.id === picked;
          const requestId =
            !readOnly && guest?.accessRequest ? `${requestGroup}-access-${seat}` : undefined;
          const canPick = !readOnly && who != null && (picking == null || on);
          const proposed =
            item.kind === 'table' && state === 'empty' ? proposedAt(plan, id, seat) : null;
          const word =
            proposed == null ? chairStateWord(t, state, guest) : proposedChairWord(t, proposed);

          return (
            <tr key={seat} className="st-chair-row">
              <td colSpan={4} aria-describedby={canPick ? undefined : requestId}>
                <span className="st-chair-cell">
                  <StateMark state={state} proposed={proposed != null} size={20} />
                  <span className="st-chair-number">{t('seating.seatN', { n: seat })}</span>
                  {canPick ? (
                    <button
                      type="button"
                      className={on ? 'st-chair-pick is-on' : 'st-chair-pick'}
                      data-chair={`${id}:${seat}`}
                      aria-pressed={on}
                      aria-describedby={requestId}
                      onClick={() => acts.onPick(item, seat)}
                    >
                      {word}
                    </button>
                  ) : (
                    <span className="st-row-name">{word}</span>
                  )}
                  {who != null && picking == null && <NotesButton guestId={who.id} />}
                  {!readOnly && who != null && picking == null && (
                    <TextAction
                      label={t('seating.unseat')}
                      onClick={() => acts.onUnseat(item, seat)}
                    />
                  )}
                  <Whos rings={here} />
                  {here.length > 0 && (
                    <span className="desk-unseen">
                      {chairChosenBy(
                        sayChosen(t),
                        currentLocale(),
                        t('seating.seatN', { n: seat }),
                        here,
                        seat,
                      )}
                    </span>
                  )}
                </span>
                {requestId != null && guest != null && (
                  <AccessRequests id={requestId} plan={plan} people={[guest]} at="chair" />
                )}
              </td>
              <td>
                {state === 'empty' && picking != null && !readOnly && (
                  <button
                    type="button"
                    className="st-seat-here"
                    onClick={() => acts.onSeat(item, seat)}
                  >
                    {t('seating.seatHere')}
                  </button>
                )}
                {!readOnly && who != null && !on && canSwap && (
                  <span className="st-chair-acts">
                    <button
                      type="button"
                      className="st-seat-here"
                      onClick={() => acts.onSwap(item, who)}
                    >
                      {t('seating.swapWith', { name: word })}
                    </button>
                    <TextAction label={t('seating.cancel')} onClick={acts.onCancel} />
                  </span>
                )}
              </td>
            </tr>
          );
        })}
      {isOpen && !readOnly && picking == null && taken > 0 && (
        <tr className="st-chair-row is-acts">
          <td colSpan={5}>
            <span className="st-chair-cell">
              <TextAction label={t('seating.unseatAll')} onClick={() => acts.onUnseatAll(item)} />
              <TextAction label={t('seating.moveAll')} onClick={() => acts.onMoveAll(item)} />
            </span>
          </td>
        </tr>
      )}
    </Fragment>
  );
}

/** The List (sc-4016): one row per table, row and single seat, with everything the Floor plan says about it, as a table with headers. */
export function ListView({
  plan,
  readOnly,
  picking,
  picked,
  canSwap,
  moving,
  ...acts
}: {
  plan: SeatingPlan;
  readOnly: boolean;
  /** Seats the picked party still needs, or null with nobody picked. */
  picking: number | null;
  /** The picked guest, outlined on their chair when they have one. */
  picked: string | null;
  /** A seated guest or a guest on their own is picked, so a Taken chair offers Swap with (sc-4013). */
  canSwap: boolean;
  moving: { id: string; seat: number } | null;
} & ListActs) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<ListTab>(() => openingTab(plan));
  const [open, setOpen] = useState<string | null>(null);
  const items = inListOrder(plan);
  const hasSpace = (item: FloorItem) => takenAt(plan, item.one.id) < seatsOf(item);
  const shown = items.filter((item) =>
    tab === 'all' ? true : tab === 'space' ? hasSpace(item) : !hasSpace(item),
  );
  const tabs: [ListTab, string, number][] = [
    ['space', t('seating.listWithSpace'), items.filter(hasSpace).length],
    ['full', t('seating.listFull'), items.filter((item) => !hasSpace(item)).length],
    ['all', t('seating.listAll'), items.length],
  ];
  const canSeat = (item: FloorItem) =>
    !readOnly &&
    (moving != null
      ? item.one.id !== moving.id && hasSpace(item)
      : picking != null && seatsOf(item) - takenAt(plan, item.one.id) >= picking);
  const nothing =
    items.length === 0 ? null : tab === 'full' ? t('seating.nothingFull') : t('seating.everyFull');

  return (
    <div className="st-view is-list">
      <div className="st-seg is-list" role="group" aria-label={t('seating.listShow')}>
        {tabs.map(([key, word, n]) => (
          <button
            key={key}
            type="button"
            aria-pressed={tab === key}
            className={tab === key ? 'st-seg-one is-on' : 'st-seg-one'}
            onClick={() => setTab(key)}
          >
            {t('seating.listTab', { word, n })}
          </button>
        ))}
      </div>
      {shown.length === 0 && nothing != null && <p className="st-list-empty">{nothing}</p>}
      <table className="st-table">
        <caption className="visually-hidden">{t('seating.listTable')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('seating.name')}</th>
            <th scope="col">{t('seating.section')}</th>
            <th scope="col">{t('seating.seats')}</th>
            <th scope="col">{t('seating.listSeated')}</th>
            <td />
          </tr>
        </thead>
        <tbody>
          {shown.map((item) => (
            <ListRows
              key={item.one.id}
              plan={plan}
              item={item}
              isOpen={open === item.one.id}
              onToggle={() => setOpen(open === item.one.id ? null : item.one.id)}
              canSeat={canSeat(item)}
              picking={picking}
              picked={picked}
              canSwap={canSwap}
              readOnly={readOnly}
              acts={acts}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** "{tables} tables · {seated} of {coming} seated · {free} seats free", from sc-103's numbers and never counted again here; a change is said politely (WCAG 2.2 SC 4.1.3). */
export function SummaryLine({ numbers }: { numbers: SeatingNumbers | null }) {
  const { t } = useTranslation();

  if (numbers == null) return null;
  const { plan, people } = numbers;

  return (
    <p className="st-summary" role="status" aria-live="polite">
      {t('seating.summaryLine', {
        tables: t('seating.summaryTables', { count: plan.tables }),
        seated: t('seating.summarySeated', {
          count: people.coming,
          seated: people.comingAndSeated,
        }),
        free: t('seating.summaryFree', { count: plan.free }),
      })}
    </p>
  );
}
