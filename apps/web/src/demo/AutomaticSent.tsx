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

/** A day's Reminders to answer, opened (sc-3974, #108088): a sent record with no body and no composer, its reach and each guest's delivery. */
export function AutomaticSent() {
  const reach = autoSentReach();
  const title = autoSentTitle();
  const groups = [
    ...KIND_ORDER.map((kind) => ({
      key: kind,
      name: legendWord(kind),
      people: AUTO_SENT.unreached.filter((one) => one.kind === kind),
      more: 0,
    })),
    {
      key: 'reached',
      name: MW.legendReached,
      people: AUTO_SENT.reachedShown,
      more: reach.reached - AUTO_SENT.reachedShown.length,
    },
  ].filter((group) => group.people.length > 0);

  return (
    <div className="mg-in is-reached">
      <Head
        lead={<LeadMark lead={{ kind: 'auto' }} size={44} />}
        title={title}
        line={`${MW.email} · ${AUTO_SENT.day}, ${AUTO_SENT.at}`}
      />
      <div className="mg-reached-body">
        <p className="mg-reached-line">
          {SENT_WORDS.what} <span className="am-pill">{SAID_WORDS.proposed}</span>
        </p>
        <h3 className="mg-reached-sum">
          {filled(MW.reached, { count: reach.reached, total: reach.of })}
        </h3>
        <ReachBar reach={reach} size="big" />
        <Legend reach={reach} />
        {groups.map((group) => {
          const count = group.people.length + group.more;

          return (
            <section
              key={group.key}
              className="mg-group-of"
              aria-label={`${group.name} · ${count}`}
            >
              <h4 className="mg-group-head">
                {group.name}
                <span className="mg-section-count"> · {count}</span>
              </h4>
              <ul className="mg-people">
                {group.people.map((person) => (
                  <Delivered key={person.id} person={person} />
                ))}
              </ul>
              {group.more > 0 && (
                <p className="mg-more">
                  {filled(SENT_WORDS.more, { count: group.more })}{' '}
                  <span className="am-pill">{SAID_WORDS.proposed}</span>
                </p>
              )}
            </section>
          );
        })}
      </div>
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
