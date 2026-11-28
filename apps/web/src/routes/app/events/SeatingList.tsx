import type { SeatingNumbers, SeatingPlan } from '@soirely/api-client';
import { chairsOf, rowSeatsOf } from '@soirely/domain';
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sectionOf, usableSeats } from './seatingDraw.ts';
import { chairStateOf, takenAt } from './seatingGuests.ts';
import { type FloorItem, itemName } from './seatingItems.ts';
import { inCardOrder } from './SeatingCards.tsx';
import { StateMark, chairStateWord, tableShapeWord } from './SeatingTables.tsx';

export type ListTab = 'space' | 'full' | 'all';

type T = ReturnType<typeof useTranslation>['t'];

function seatsOf(item: FloorItem): number {
  return item.kind === 'seat' ? (item.one.unusable ? 0 : 1) : usableSeats(item.one);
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
  return inCardOrder(plan).some((item) => takenAt(plan, item.one.id) < seatsOf(item))
    ? 'space'
    : 'all';
}

function seatedWords(t: T, plan: SeatingPlan, item: FloorItem): string {
  const names = plan.guests
    .filter((guest) => guest.seat?.id === item.one.id)
    .map((guest) => guest.fullName ?? t('seating.held'));

  if (names.length === 0) return t('seating.listNobodyYet');
  if (names.length <= 2)
    return new Intl.ListFormat(undefined, { type: 'conjunction' }).format(names);
  return t('seating.listAndMore', { names: names.slice(0, 2).join(', '), n: names.length - 2 });
}

/** The List (sc-4016): one row per table, row and single seat, with everything the Floor plan says about it, as a table with headers. */
export function ListView({
  plan,
  readOnly,
  picking,
  moving,
  onSeat,
}: {
  plan: SeatingPlan;
  readOnly: boolean;
  /** Seats the picked party still needs, or null with nobody picked. */
  picking: number | null;
  moving: { id: string; seat: number } | null;
  onSeat: (item: FloorItem, seat: number | null) => void;
}) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<ListTab | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const tab = chosen ?? openingTab(plan);
  const items = inCardOrder(plan);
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
            onClick={() => setChosen(key)}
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
          {shown.map((item) => {
            const id = item.one.id;
            const isOpen = open === id;

            return (
              <Fragment key={id}>
                <tr className={isOpen ? 'is-open' : undefined}>
                  <th scope="row">
                    <button
                      type="button"
                      className="st-list-name"
                      aria-expanded={isOpen}
                      onClick={() => setOpen(isOpen ? null : id)}
                    >
                      <span className="st-row-words">
                        <span className="st-row-name">{itemName(t, item)}</span>
                        <span className="st-row-line">{shapeWord(t, item)}</span>
                      </span>
                    </button>
                  </th>
                  <td>{sectionOf(plan, item.one)?.name ?? t('seating.noSection')}</td>
                  <td className="st-num">
                    {t('seating.takenOf', { taken: takenAt(plan, id), seats: seatsOf(item) })}
                  </td>
                  <td className="st-quiet">{seatedWords(t, plan, item)}</td>
                  <td>
                    {canSeat(item) && (
                      <button
                        type="button"
                        className="st-seat-here"
                        onClick={() => onSeat(item, null)}
                      >
                        {t('seating.seatHere')}
                      </button>
                    )}
                  </td>
                </tr>
                {isOpen &&
                  seatNumbers(item).map((seat) => {
                    const unusable =
                      item.kind === 'seat'
                        ? item.one.unusable
                        : item.one.unusableSeats.includes(seat);
                    const { state, guest } = chairStateOf(plan, id, seat, unusable);

                    return (
                      <tr key={seat} className="st-chair-row">
                        <td colSpan={4}>
                          <span className="st-chair-cell">
                            <StateMark state={state} size={20} />
                            <span className="st-chair-number">
                              {t('seating.seatN', { n: seat })}
                            </span>
                            <span className="st-row-name">{chairStateWord(t, state, guest)}</span>
                          </span>
                        </td>
                        <td>
                          {state === 'empty' && picking != null && !readOnly && (
                            <button
                              type="button"
                              className="st-seat-here"
                              onClick={() => onSeat(item, seat)}
                            >
                              {t('seating.seatHere')}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </Fragment>
            );
          })}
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
