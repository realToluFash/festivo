import {
  AUTO_SENT,
  KIND_ORDER,
  MW,
  autoSentReach,
  autoSentTitle,
  filled,
  legendWord,
} from './messages.ts';
import { SAID_WORDS, SENT_WORDS } from './automaticMessages.ts';
import { DeliveryMark, LeadMark, Legend, ReachBar } from './MessagesParts.tsx';
import { Head } from './MessagesThread.tsx';
import type { Unreached } from './messages.ts';

const byName = (a: Unreached, b: Unreached): number => a.name.localeCompare(b.name, 'en');

/** A day's Reminders to answer, opened (sc-3974, #108088): a sent record with no body and no composer, its reach and every guest's delivery by name (pm, 29 Nov, on #108146). */
export function AutomaticSent({ loading = false }: { loading?: boolean }) {
  const reach = autoSentReach();
  const groups = [
    ...KIND_ORDER.map((kind) => ({
      key: kind,
      name: legendWord(kind),
      people: AUTO_SENT.unreached.filter((one) => one.kind === kind).sort(byName),
    })),
    { key: 'reached', name: MW.legendReached, people: AUTO_SENT.reached },
  ].filter((group) => group.people.length > 0);

  return (
    <div className="mg-in is-reached">
      <Head
        lead={<LeadMark lead={{ kind: 'auto' }} size={44} />}
        title={autoSentTitle()}
        line={`${MW.email} · ${AUTO_SENT.day}, ${AUTO_SENT.at}`}
      />
      <div className="mg-reached-body">
        <p className="mg-reached-line">
          {SENT_WORDS.what} <span className="am-pill">{SAID_WORDS.proposed}</span>
        </p>
        {loading ? (
          <Receipt />
        ) : (
          <>
            <h3 className="mg-reached-sum">
              {filled(MW.reached, { count: reach.reached, total: reach.of })}
            </h3>
            <ReachBar reach={reach} size="big" />
            <Legend reach={reach} />
            {groups.map((group) => (
              <section
                key={group.key}
                className="mg-group-of"
                aria-label={`${group.name} · ${group.people.length}`}
              >
                <h4 className="mg-group-head">
                  {group.name}
                  <span className="mg-section-count"> · {group.people.length}</span>
                </h4>
                <ul className="mg-people">
                  {group.people.map((person) => (
                    <Delivered key={person.id} person={person} />
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

/** The receipt while the deliveries load: the manual pane's quiet shapes, hidden from screen readers, no spinner (pm, 29 Nov, on #108146). */
function Receipt() {
  return (
    <div className="am-sent-bones" aria-hidden="true">
      <span className="am-sent-bone is-sum" />
      <span className="am-sent-bone is-bar" />
      {[0, 1, 2, 3].map((index) => (
        <span key={index} className="am-sent-person">
          <span className="am-sent-bone is-avatar" />
          <span className="am-sent-bone is-line" />
        </span>
      ))}
    </div>
  );
}

function Delivered({ person }: { person: Unreached }) {
  return (
    <li className="mg-person">
      <span className="mg-avatar is-40" aria-hidden="true">
        {person.initials}
      </span>
      <div className="mg-person-words">
        <p className="mg-person-name">{person.name}</p>
        <ul className="mg-person-lines">
          {person.lines.map((line) => (
            <li key={line.word}>
              <DeliveryMark kind={line.mark} />
              <span>
                <strong>{line.word}</strong>
                {line.why != null && ` · ${line.why}`}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}
