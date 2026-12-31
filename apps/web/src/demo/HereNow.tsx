import { useId } from 'react';

import { hereNow, herePick, hereSaid, pickedParty } from './hereNow.ts';
import { initials, membersOf } from './seating.ts';
import { useSeating } from './seatingContext.ts';
import { requestOf } from './seatingRequests.ts';
import { AccessRequests } from './SeatingRequests.tsx';

/** sc-221637: everyone let in without a seat, first on the Seat tab. Offline the rows are read and not pressed. */
export function HereNow() {
  const { ui, pick, held } = useSeating();
  const heading = useId();
  const guests = hereNow(ui);

  if (ui.here == null || guests.length === 0 || (ui.readOnly && !held)) return null;
  const { lang } = ui.here;
  const party = ui.picked?.startsWith('here:') === true ? pickedParty(ui, ui.picked) : null;
  const marked = new Set(party == null ? [] : membersOf(party));

  return (
    <section className="st-here" aria-labelledby={heading} lang={lang}>
      <h2 id={heading}>{hereSaid(lang, 'heading', { n: guests.length })}</h2>
      <ul className="st-rows" aria-labelledby={heading}>
        {guests.map(({ name, at }) => {
          const id = herePick(name);
          const lead = ui.picked === id && party != null;
          const asked = lead && membersOf(party).some((who) => requestOf(ui, who) != null);
          const words = (
            <>
              <span className="st-avatar" aria-hidden="true">
                {initials(name)}
              </span>
              <span className="st-row-words">
                <span className="st-row-name">{name}</span>
                <span className="st-row-line">{hereSaid(lang, 'arrived', { time: at })}</span>
              </span>
            </>
          );

          return (
            <li key={name} className="st-party-line">
              {held ? (
                <div className="st-party is-read">{words}</div>
              ) : (
                <button
                  type="button"
                  className={marked.has(name) ? 'st-party is-on' : 'st-party'}
                  aria-pressed={marked.has(name)}
                  aria-describedby={asked ? `${heading}-asked` : undefined}
                  data-party={id}
                  data-focus={id}
                  onClick={() => pick(lead ? null : id)}
                >
                  {words}
                </button>
              )}
              {lead && party != null && (
                <AccessRequests id={`${heading}-asked`} people={membersOf(party)} />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
