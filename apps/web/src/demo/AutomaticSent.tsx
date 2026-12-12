import { Link } from 'react-router';

import { KIND_ORDER, MW, type AutoSendView, autoSendOf, legendWord } from './messages.ts';
import { BILLING_AT } from './MessagesHeld.tsx';
import { DeliveryMark } from './DeliveryMark.tsx';
import { LeadMark, Legend, ReachBar } from './MessagesParts.tsx';
import { Head } from './MessagesThread.tsx';
import type { BeforeSentKey, Unreached } from './messages.ts';

const byName = (a: Unreached, b: Unreached): number => a.name.localeCompare(b.name, 'en');

/** A day's automatic send, opened (sc-3974, #108088): a sent record with no body and no composer, its reach and every guest's delivery by name (pm, 29 Nov, on #108146); `both` when it went by email and by SMS (sc-112821); `before` for a day's Before you come (sc-4329). */
export function AutomaticSent({
  loading = false,
  both = false,
  before,
}: {
  loading?: boolean;
  both?: boolean;
  before?: BeforeSentKey | undefined;
}) {
  const sent = autoSendOf({ autoBoth: both, autoBefore: before });
  const reach = sent.reach;
  const groups = [
    ...KIND_ORDER.map((kind) => ({
      key: kind,
      name: legendWord(kind),
      people: sent.unreached.filter((one) => one.kind === kind).sort(byName),
    })),
    { key: 'reached', name: MW.legendReached, people: sent.reached },
  ].filter((group) => group.people.length > 0);

  return (
    <div className="mg-in is-reached">
      <Head
        lead={<LeadMark lead={{ kind: 'auto' }} size={44} />}
        title={sent.title}
        line={`${sent.channels} · ${sent.day}, ${sent.at}`}
      />
      <div className="mg-reached-body">
        <p className="mg-reached-line">{sent.what}</p>
        {loading ? (
          <Receipt />
        ) : (
          <>
            <h3 className="mg-reached-sum">{sent.sum}</h3>
            <ReachBar reach={reach} size="big" />
            <Legend reach={reach} />
            {sent.inset != null && <Waiting inset={sent.inset} />}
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

/** Above the list when its SMS and WhatsApp wait for credits, or never went (sc-4329). */
function Waiting({ inset }: { inset: NonNullable<AutoSendView['inset']> }) {
  const held = inset === 'held';

  return (
    <div className="am-inset am-sent-held">
      <p className="am-sent-held-words">
        <DeliveryMark kind={held ? 'held' : 'notsent'} />
        <span>
          <strong>{held ? MW.held : MW.notSentTooLate}</strong>
          <span className="am-sent-held-line">{held ? MW.heldNoCredits : MW.tooLateNoCredits}</span>
        </span>
      </p>
      {held && (
        <Link className="button am-sent-add" to={BILLING_AT}>
          {MW.addCredits}
        </Link>
      )}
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
                {line.under != null && <span className="am-sent-under">{line.under}</span>}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}
