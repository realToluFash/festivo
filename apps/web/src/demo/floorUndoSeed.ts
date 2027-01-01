import { type Outcome, type Step, logged, redone, restored, undone } from './floorHistory.ts';
import { type UndoLang, type UndoState, undoWords } from './floorUndo.ts';
import { type Item, AT_100, PRIYA, SW, YOU, freedParty, newItem, say } from './seating.ts';
import { type Ui, seated, seatedWords } from './seatingSeed.ts';

const ME = YOU.name;

/** What Undo or Redo leaves on the page: the items it put back chosen, or nothing chosen when it only removed; the status line says which. */
export function afterStep(now: Ui, out: Outcome, verb: 'undo' | 'redo'): Ui {
  const words = undoWords(now.undoLang);

  switch (out.kind) {
    case 'none':
      return now;
    case 'seatsChanged':
      return {
        ...now,
        hist: out.history,
        undo: null,
        bar: { kind: 'amber', words: SW.undoRefused, room: true },
      };
    case 'skippedAll':
      return {
        ...now,
        hist: out.history,
        undo: null,
        bar: { kind: 'amber', words: words.skipped(verb, out.skipped), room: true },
      };
    case 'done':
      return {
        ...now,
        plan: { ...now.plan, items: out.items },
        tray: out.tray,
        hist: out.history,
        chosen: out.back,
        chair: null,
        panel: null,
        notice: null,
        undo: null,
        hover: null,
        save: 'saving',
        bar:
          out.skipped.length > 0
            ? { kind: 'amber', words: words.skipped(verb, out.skipped), room: true }
            : { kind: 'undo', words: verb === 'undo' ? words.undone : words.redone, room: true },
      };
  }
}

export function undoOn(now: Ui): Ui {
  return afterStep(now, undone(now.hist, now.plan.items, now.tray, ME), 'undo');
}

export function redoOn(now: Ui): Ui {
  return afterStep(now, redone(now.hist, now.plan.items, now.tray, ME), 'redo');
}

/** The restore question on the status line; the plan's items are held until it is answered. */
export function keptBar(steps: readonly Step[], lang: UndoLang): Ui['bar'] {
  return { kind: 'amber', words: undoWords(lang).kept(steps.length), does: 'restore' };
}

/** Restore: the kept steps saved in order, then one step in the history whose Undo is on the status line. */
export function restoreOn(now: Ui): Ui {
  if (now.kept == null) return now;
  const { saved, dropped, ...out } = restored(now, now.kept.steps, ME);

  return {
    ...out,
    kept: null,
    save: 'saving',
    bar: {
      kind: dropped > 0 ? 'amber' : 'undo',
      words: undoWords(now.undoLang).restored(saved, dropped),
      does: 'undo',
      room: true,
    },
  };
}

export function discardOn(now: Ui): Ui {
  return { ...now, kept: null, bar: null };
}

function moved(ui: Ui, change: Record<string, Partial<Item>>): Ui {
  const items = ui.plan.items.map((item) =>
    change[item.id] == null ? item : { ...item, ...change[item.id] },
  );

  return logged(ui, { ...ui, plan: { ...ui.plan, items } }, ME);
}

/** A colleague's save, as sc-5028's live update brings it: a new version and, when the serialiser has one, their name. */
function theirs(ui: Ui, id: string, change: Partial<Item>, by: string | null = PRIYA.name): Ui {
  return {
    ...ui,
    plan: {
      ...ui.plan,
      items: ui.plan.items.map((item) =>
        item.id === id
          ? { ...item, ...change, version: (item.version ?? 1) + 1, changedBy: by }
          : item,
      ),
    },
  };
}

function settled(ui: Ui): Ui {
  return { ...ui, save: 'saved' };
}

/** The host dragged Tables 1 to 4 down a metre, as one step. */
function fourDown(ui: Ui): Ui {
  return moved(ui, { t1: { y: 720 }, t2: { y: 720 }, t3: { y: 720 }, t4: { y: 720 } });
}

/** Three tables dragged together, then a camera at 150% on them. */
function threeMoved(ui: Ui): Ui {
  return moved(ui, { t6: { y: 1160 }, t7: { y: 1160 }, t8: { y: 1160 } });
}

const ON_THREE = { s: 1.5 * AT_100, cx: 810, cy: 1020 };

function keptSteps(ui: Ui, many: boolean): Step[] {
  let made = moved(ui, { t4: { x: 1640, y: 680 } });

  made = moved(made, { t9: { x: 1600, y: 1120 } });
  made = moved(made, { t10: { x: 2020, y: 1060 } });
  if (many) {
    made = moved(made, { bar1: { x: 1760, y: 1620 } });
    made = moved(made, { bar2: { x: 2100, y: 1620 } });
  }
  return [...made.hist.past];
}

function keptDropped(ui: Ui, lang: UndoLang): Ui {
  const steps = keptSteps(ui, true);
  const since = theirs(ui, 't9', { x: 1560, rot: 15 });
  const gone = {
    ...since,
    plan: { ...since.plan, items: since.plan.items.filter((item) => item.id !== 'bar2') },
  };

  return settled(restoreOn({ ...gone, undoLang: lang, kept: { steps } }));
}

function skipOne(ui: Ui, lang: UndoLang, by: string | null = PRIYA.name): Ui {
  const one = theirs(fourDown({ ...ui, undoLang: lang }), 't4', { x: 1650 }, by);

  return settled(undoOn(one));
}

/** Each of sc-5029's `?state=`s, made by the same rules the buttons and keys use. */
export function undoSeedOf(ui: Ui, state: UndoState): Ui {
  switch (state) {
    case 'undoBoth': {
      const two = moved(moved(ui, { t9: { x: 1640, y: 1100 } }), { t4: { x: 1700, y: 760 } });

      return { ...settled(undoOn(two)), bar: null, chosen: [] };
    }
    case 'undoNone':
      return { ...ui, focus: 'undoButton' };
    case 'roomUndone':
      return { ...settled(undoOn(threeMoved(ui))), camera: ON_THREE };
    case 'roomRedone': {
      const back = undoOn(threeMoved(ui));

      return { ...settled(redoOn(back)), camera: { ...ON_THREE, cy: 1160 } };
    }
    case 'undoneAdd': {
      const table = { ...newItem('round', ui.plan.items, [1980, 1400]), id: 't11' };
      const added = logged(
        ui,
        { ...ui, plan: { ...ui.plan, items: [...ui.plan.items, table] } },
        ME,
      );

      return settled(undoOn(added));
    }
    case 'skipOne':
      return skipOne(ui, 'en');
    case 'skipOneFr':
      return { ...skipOne(ui, 'fr'), focus: 'undoButton' };
    case 'skipOnePt':
      return { ...skipOne(ui, 'pt'), focus: 'undoButton' };
    case 'skipNameless':
      return skipOne(ui, 'en', null);
    case 'skipDeleted': {
      const down = fourDown({ ...ui, undoLang: 'en' });
      const gone = {
        ...down,
        plan: { ...down.plan, items: down.plan.items.filter((item) => item.id !== 't4') },
      };

      return settled(undoOn(gone));
    }
    case 'skipMany': {
      const two = theirs(theirs(fourDown(ui), 't4', { x: 1650 }), 't3', { x: 1150 });

      return settled(undoOn(two));
    }
    case 'skipAll': {
      const two = moved(moved(ui, { t9: { x: 1640, y: 1100 } }), { t4: { x: 1700, y: 760 } });

      return settled(undoOn(theirs(two, 't4', { x: 1640, y: 700 })));
    }
    case 'undo412': {
      const one = moved(ui, { t4: { x: 1700, y: 760 } });
      const landed = theirs(one, 't4', { x: 1640, y: 700 });

      return {
        ...settled(landed),
        chosen: ['t4'],
        bar: { kind: 'amber', words: say(SW.moved, { name: PRIYA.name, table: 'Table 4' }) },
        rings: { t4: [{ who: PRIYA }] },
      };
    }
    case 'undoSeating':
    case 'undoSeatingDone': {
      const room = settled(moved(ui, { t4: { x: 1700, y: 760 } }));

      if (state === 'undoSeatingDone') return { ...room, bar: { kind: 'undo', words: SW.undone } };
      const kwame = room.tray.find((party) => party.id === 'kwame');
      const sat = seated(room.plan, room.tray, 'kwame', 't8');

      return {
        ...room,
        plan: sat.plan,
        tray: sat.tray,
        hover: 't8',
        undo: { plan: room.plan, tray: room.tray },
        bar:
          kwame == null
            ? null
            : { kind: 'undo', words: seatedWords(kwame, 'Table 8', false), does: 'undo' },
      };
    }
    case 'undoDeleteRefused': {
      const t8 = ui.plan.items.find((item) => item.id === 't8');
      const gone = logged(
        ui,
        {
          ...ui,
          plan: { ...ui.plan, items: ui.plan.items.filter((item) => item.id !== 't8') },
          tray: [
            ...ui.tray,
            ...(t8?.chairs ?? []).flatMap((chair) =>
              chair.who == null ? [] : [freedParty(chair.who)],
            ),
          ],
        },
        ME,
      );
      const first = t8?.chairs.find((chair) => chair.who != null)?.who ?? '';
      const since = {
        ...gone,
        tray: gone.tray.filter((party) => party.id !== `back-${first}`),
        plan: {
          ...gone.plan,
          items: gone.plan.items.map((item) =>
            item.id === 't10'
              ? {
                  ...item,
                  chairs: item.chairs.map((chair, i) =>
                    i === 0 ? { state: 'taken' as const, who: first } : chair,
                  ),
                }
              : item,
          ),
        },
      };

      return settled(undoOn(since));
    }
    case 'keptAsk': {
      const steps = keptSteps(ui, false);

      return { ...ui, kept: { steps }, bar: keptBar(steps, 'en') };
    }
    case 'keptRestored':
      return settled(restoreOn({ ...ui, kept: { steps: keptSteps(ui, false) } }));
    case 'keptDropped':
      return keptDropped(ui, 'en');
    case 'keptDroppedFr':
      return { ...keptDropped(ui, 'fr'), focus: 'undoButton' };
    case 'keptDroppedPt':
      return { ...keptDropped(ui, 'pt'), focus: 'undoButton' };
    case 'undoViewOnly':
      return { ...ui, readOnly: true, people: [YOU, PRIYA] };
  }
}
