import { wallDayNumber } from '@soirely/domain';

import { type WhState, openCover } from '../whosHere/WhosHereModel.ts';
import { type Staffer, staffFacts, timeWords } from './overviewStagesRules.ts';

const DAY = 24 * 60;

function minutesOf(at: string, first: string, zone: string): number {
  const [hours = 0, minutes = 0] = timeWords(at, zone).split(':').map(Number);

  return (wallDayNumber(at, zone) - wallDayNumber(first, zone)) * DAY + hours * 60 + minutes;
}

/** Who’s here’s cover sheet on this page’s roster: the same people, numbered by their place in it, with the sheet open for the person the station is waiting on. */
export function coverSheetOf(
  staff: readonly Staffer[],
  station: string,
  now: string,
  event: { startsAt: string; endsAt: string; zone: string },
): WhState | null {
  const due = staffFacts(staff, now).nobodyOn.find((one) => one.station === station)?.due.id;
  const target = staff.findIndex((one) => one.id === due);
  if (target < 0) return null;
  const minutes = (at: string) => minutesOf(at, event.startsAt, event.zone);

  return openCover(
    {
      list: staff.map((one, index) => ({
        id: index + 1,
        name: one.name,
        phone: '',
        job: one.job,
        station: one.station ?? '',
        start: minutes(one.starts),
        end: minutes(one.ends),
        here: one.here,
      })),
      role: 'manage',
      leads: Object.fromEntries(
        staff.flatMap((one, index) => (one.leads == null ? [] : [[one.leads, index + 1]])),
      ),
      lostRead: null,
      away: false,
      clock: minutes(now),
      eventEnd: minutes(event.endsAt),
      ended: false,
      sheet: null,
      opener: '',
      toast: null,
      system: 'live',
      epic36: false,
      failNext: false,
    },
    target + 1,
  );
}

/** Whoever the sheet moved, by the roster's own id; null when it closed with nobody moved. */
export function movedIn(staff: readonly Staffer[], after: WhState): string | null {
  return after.toast?.kind === 'moved' ? (staff[after.toast.id - 1]?.id ?? null) : null;
}
