import { ApiError, type KeptServiceTap } from '@soirely/api-client';
import type {
  AskCount,
  FloorRead,
  GoingCounts,
  HeldChoice,
  NextHeld,
  NextLanded,
  RunOutGuest,
  RunOutPanelRead,
  ServiceFlags,
  ServicePlateRead,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import { flagWords } from './flagWords.ts';
import { itemName } from './goingWords.ts';

export type ChangedGuest = RunOutPanelRead['changed'][number];

export const COUNT_ORDER = ['choice', 'onTray', 'kitchen', 'toServe', 'served'] as const;

export type CountKey = (typeof COUNT_ORDER)[number];

export function shownCounts(counts: GoingCounts): CountKey[] {
  return COUNT_ORDER.filter((key) => key !== 'choice' || counts.choice > 0);
}

/** A bulk choice: `with` an item of the course, or null for Serve without; `ask` is Ask each guest (sc-59426). */
export interface BulkRow {
  with: string | null;
  ask: boolean;
  label: string;
  covers: number;
  stands: boolean;
}

export function runOutItem(t: TFunction, panel: RunOutPanelRead): string {
  return itemName(t, panel.item.name);
}

/** Serve {substitute} for each choice in the menu's order, then Serve without, then Ask each guest; the standing one is a line, and at most one row stands. */
export function bulkRows(t: TFunction, panel: RunOutPanelRead): BulkRow[] {
  const item = runOutItem(t, panel);
  const standing = panel.standing;
  const rows: BulkRow[] = [
    ...panel.choices.map((one) => ({
      with: one.key,
      ask: false,
      label: t('service.going.runOut.serve', { item: itemName(t, one.name) }),
      covers: one.covers,
      stands: false,
    })),
    {
      with: null,
      ask: false,
      label: t('service.going.runOut.without', { item }),
      covers: panel.without.covers,
      stands: false,
    },
    {
      with: null,
      ask: true,
      label: t('service.going.runOut.askEach'),
      covers: panel.ask.covers,
      stands: false,
    },
  ];
  const at =
    standing == null
      ? -1
      : rows.findIndex(
          (row) => row.ask === standing.ask && (row.ask || row.with === standing.with),
        );

  return rows.map((row, i) => (i === at ? { ...row, stands: true } : row));
}

/** Never a count of 0: a choice that changes nobody now asks about guests still to come. */
export function confirmTitle(t: TFunction, panel: RunOutPanelRead, row: BulkRow): string {
  if (row.ask)
    return row.covers > 0
      ? t('service.going.runOut.confirmAsk', { count: row.covers })
      : t('service.going.runOut.confirmAskLater');
  const item = runOutItem(t, panel);
  const choice = panel.choices.find((one) => one.key === row.with);
  if (row.with == null || choice == null)
    return row.covers > 0
      ? t('service.going.runOut.confirmWithout', { item, count: row.covers })
      : t('service.going.runOut.confirmWithoutLater', { item });
  const substitute = itemName(t, choice.name);

  return row.covers > 0
    ? t('service.going.runOut.confirmServe', { item, substitute, count: row.covers })
    : t('service.going.runOut.confirmServeLater', { item, substitute });
}

/** A Serve choice leaves guests asked at their tables as they are, and says so while anyone is asked. */
export function confirmNote(t: TFunction, panel: RunOutPanelRead, row: BulkRow): string {
  return !row.ask && panel.waiting.some((one) => one.askedAt != null)
    ? t('service.going.runOut.stayAsked')
    : '';
}

export function askCountLine(t: TFunction, asking: AskCount | null | undefined): string {
  return asking == null
    ? ''
    : t('service.going.runOut.askCount', { chosen: asking.chosen, count: asking.asked });
}

export function whereLine(t: TFunction, guest: RunOutGuest): string {
  const table = guest.table?.name ?? null;
  if (table == null) return guest.seat == null ? '' : t('service.floor.seat', { seat: guest.seat });

  return guest.seat == null ? table : t('service.going.runOut.where', { table, seat: guest.seat });
}

function allergensOnly(flags: ServiceFlags): ServiceFlags {
  return { ...flags, diet: [], dietOther: null };
}

/** A guest's flags as two lists, allergies first: an allergy is never shown like a diet. */
export function guestFlags(
  t: TFunction,
  flags: ServiceFlags,
): { allergy: string[]; diet: string[] } {
  return {
    allergy: flagWords(t, allergensOnly(flags), 'meal'),
    diet: flagWords(t, { ...flags, allergens: [], allergenOther: null }, 'meal'),
  };
}

export function guestSaid(t: TFunction, guest: RunOutGuest): string {
  const { allergy, diet } = guestFlags(t, guest.flags);

  return [guest.name, whereLine(t, guest), ...allergy, ...diet]
    .filter((one) => one !== '')
    .join(', ');
}

export interface GuestOption {
  with: string | null;
  label: string;
  refused: { line: string; note: string } | null;
}

function refusedWords(
  t: TFunction,
  guest: RunOutGuest,
  key: string,
  name: string,
): GuestOption['refused'] {
  const why = guest.refused[key];
  if (why == null) return null;
  if (why.why === 'allergen')
    return {
      line: t('service.going.runOut.notFor', {
        name: guest.name,
        flag: t(`guestNeeds.allergyName.${why.flag}`),
      }),
      note: '',
    };
  const first = guest.flags.allergens.find((code) => code !== 'other');
  const flag =
    first == null
      ? (flagWords(t, allergensOnly(guest.flags), 'meal')[0] ?? '')
      : t(`guestNeeds.allergyName.${first}`);

  return {
    line: t('service.going.runOut.notFor', { name: guest.name, flag }),
    note: t('service.going.runOut.notStated', { item: name }),
  };
}

/** Choose for {name}: the course's other items not already on their plate, then Serve without unless it would empty their order or is what they have now. */
export function guestOptions(
  t: TFunction,
  panel: RunOutPanelRead,
  guest: RunOutGuest | ChangedGuest,
): GuestOption[] {
  const now = 'with' in guest ? guest : null;
  const options: GuestOption[] = panel.choices
    .filter((one) => !guest.has.includes(one.key) && one.key !== now?.with)
    .map((one) => {
      const name = itemName(t, one.name);

      return {
        with: one.key,
        label: t('service.going.runOut.serve', { item: name }),
        refused: refusedWords(t, guest, one.key, name),
      };
    });
  const withoutNow = now != null && now.with == null;
  if (guest.emptied !== true && !withoutNow)
    options.push({
      with: null,
      label: t('service.going.runOut.without', { item: runOutItem(t, panel) }),
      refused: null,
    });

  return options;
}

export function nowLine(t: TFunction, panel: RunOutPanelRead, guest: ChangedGuest): string {
  return guest.with == null
    ? t('service.going.runOut.withoutNow', { item: runOutItem(t, panel) })
    : t('service.going.runOut.now', {
        item: itemName(
          t,
          guest.withName ?? panel.choices.find((one) => one.key === guest.with)?.name ?? null,
        ),
      });
}

/** What a refused choice says; `gone` when the item is no longer run out, so the panel has nothing left to choose. */
export function refusalOf(
  t: TFunction,
  error: unknown,
  { item, guest }: { item: string; guest: string | null },
): { line: string; gone: boolean } {
  if (error instanceof ApiError) {
    if (error.status === 403) return { line: t('service.going.runOut.noManage'), gone: false };
    if (error.is('item_not_run_out'))
      return { line: t('service.going.runOut.saidAvailable', { item }), gone: true };
    if (error.is('plate_stage_invalid') && guest != null)
      return { line: t('service.going.runOut.dishing', { name: guest }), gone: false };
  }

  return { line: t('service.going.failed'), gone: false };
}

export function landedLine(t: TFunction, one: NextLanded): string {
  const seat = t('service.floor.seat', { seat: one.seat });
  const item = one.item ?? t('service.floor.chefsChoiceInSentence');

  return one.with == null
    ? t('service.runOut.landedWithout', { seat, item })
    : t('service.runOut.landed', { seat, substitute: one.with, item });
}

/** A held guest's line while an item they wait on has run out: no time, because nobody knows one (sc-59384). */
export function heldRunOutLine(t: TFunction, items: readonly (string | null)[]): string {
  return items
    .map((item) => t('service.runOut.held', { item: item ?? t('service.floor.chefsChoice') }))
    .join(' · ');
}

export function keptRunOutSteps(kept: readonly KeptServiceTap[], read: FloorRead): number {
  if (kept.length === 0) return 0;
  const orders = new Set<string>();
  const plates = new Map<string, ServicePlateRead>();
  for (const course of read.courses) {
    for (const table of course.tables) {
      for (const { order } of table.guests) {
        if (order == null) continue;
        if (order.waitingForChoice?.length) orders.add(encodeURIComponent(order.id));
        for (const plate of [order, ...order.owed]) plates.set(encodeURIComponent(plate.id), plate);
      }
    }
  }

  return kept.filter(({ kind, path, body }) => {
    const [, , target, , takenOff] = path.split('/');
    if (kind === 'choice') return target != null && orders.has(target);
    if (kind === 'takeOff')
      return (
        takenOff != null && plates.get(takenOff)?.items.some((item) => item.state === 'runOut')
      );
    if (kind !== 'mark' || typeof body.plateId !== 'string') return false;
    const plate = plates.get(encodeURIComponent(body.plateId));

    return (
      plate != null &&
      (plate.trayId == null || target === encodeURIComponent(plate.trayId)) &&
      plate.items.some((item) => item.key === body.item && item.state === 'runOut')
    );
  }).length;
}

export function runOutRest(held: NextHeld): (string | null)[] {
  const waiting = held.order.waitingForChoice ?? [];

  return held.order.items.filter((item) => !waiting.includes(item.key)).map((item) => item.name);
}

/** What What's ready, now sends on the next tray: the Ready rest of the plate, since the server holds a Preparing item To follow with the run-out one (sc-59384). */
export function runOutNow(held: NextHeld): (string | null)[] {
  return held.order.items
    .filter((item) => !held.order.holding.includes(item.key))
    .map((item) => item.name);
}

/** The held guest's choices, as any held card offers them: What's ready, now only while something on the plate is Ready, since the server refuses it otherwise (sc-59384). */
export function runOutChoices(held: NextHeld): HeldChoice[] {
  if (runOutRest(held).length === 0) return [];

  return held.anyReady ? ['whatsReadyNow', 'waitForAll'] : ['waitForAll'];
}

/** What a held guest's choice does to their plate while an item has run out, as the demo's held card says it (sc-59384). */
export function heldRunOutResult(
  t: TFunction,
  held: NextHeld,
  list: (names: readonly (string | null)[]) => string,
): string | null {
  const item = list(held.runOut);
  const rest = runOutRest(held);
  if (rest.length === 0) return t('service.runOut.heldOnly', { item });
  if (held.order.choice === 'whatsReadyNow' && held.anyReady)
    return t('service.runOut.heldNow', { items: list(runOutNow(held)), item });
  if (held.order.choice === 'waitForAll') return t('service.runOut.heldWait');

  return null;
}
