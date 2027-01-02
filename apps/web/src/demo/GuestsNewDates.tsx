import { useId, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { Chevron, RowWords, TextAction } from '../components/SettingsParts.tsx';
import type { DaySpan } from './daySpan.ts';
import { FIRST_ROWS, guestsAt } from './guests.ts';
import { type DatesTally, NDW, shortSpan } from './guestsNewDates.ts';
import { GW } from './guestsWords.ts';
import './guestsNewDates.css';

/** sc-219127: under the card, every Coming guest whose yes is not yet for the current dates. */
export function YetToConfirm({
  now,
  waiting,
  open,
  event,
  onOpen,
  onAll,
}: {
  now: DaySpan;
  waiting: DatesTally['waiting'];
  open: string | null;
  event: string;
  onOpen: (id: string) => void;
  onAll: (next: string) => void;
}) {
  const id = useId();
  const [all, setAll] = useState(false);
  const rows = all ? waiting : waiting.slice(0, FIRST_ROWS);
  const next = waiting[FIRST_ROWS];

  return (
    <section className="gs-group" aria-labelledby={id}>
      <h2 id={id} className="gs-group-head gs-dates-head" tabIndex={-1} data-focus="dates-heading">
        <span>
          {NDW.title(now)}
          <span className="gs-group-count"> · {NDW.parties(waiting.length)}</span>
        </span>
      </h2>
      <p className="desk-line">{shortSpan(now)}</p>
      {waiting.length === 0 && <p className="gs-dates-nobody">{NDW.nobody}</p>}
      <ul className="desk-rows gs-rows">
        {rows.map((guest) => {
          const asked = guest.newDates === 'asked';
          const status = asked ? NDW.asked : NDW.notAsked;

          return (
            <li key={guest.id}>
              <a
                href={guestsAt(event, { guest: guest.id })}
                className={guest.id === open ? 'desk-row gs-row is-on' : 'desk-row gs-row'}
                aria-label={`${guest.name}, ${status}`}
                aria-current={guest.id === open ? 'true' : undefined}
                data-focus={`dates:${guest.id}`}
                onClick={(click) => {
                  click.preventDefault();
                  onOpen(guest.id);
                }}
              >
                <span className={asked ? 'gs-lead gs-dates-asked' : 'gs-lead'}>
                  {asked ? (
                    <Glyph name="clock" size={22} weight={2} />
                  ) : (
                    <span className="gs-dates-ring" aria-hidden="true" />
                  )}
                </span>
                <span className="gs-row-mid">
                  <RowWords title={guest.name} lines={[status]} />
                </span>
                <Chevron />
              </a>
            </li>
          );
        })}
      </ul>
      {!all && next != null && (
        <TextAction
          label={GW.showAll(waiting.length)}
          onClick={() => {
            setAll(true);
            onAll(next.id);
          }}
        />
      )}
    </section>
  );
}
