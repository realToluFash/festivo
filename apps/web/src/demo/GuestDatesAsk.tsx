import { Glyph } from '../components/Glyph.tsx';
import { type DaySpan, oneDay, spanWords } from './daySpan.ts';
import { type Visit, readerTag } from './guest.ts';
import {
  type DateAnswer,
  companionWords,
  dateAsked,
  dateWords,
  filledDates,
} from './guestDatesAsk.ts';
import { DATE_WORDS } from './guestDatesWords.ts';
import { Notice, TextAction } from './GuestParts.tsx';
import './guestDatesAsk.css';

/** sc-219127: under the cover, above the guest's answer: the question, or what became of their answer to it. */
export function GuestDatesAsk({
  visit,
  onAnswer,
}: {
  visit: Visit;
  onAnswer: (answer: DateAnswer) => void;
}) {
  const { lang, datesSaid, datesNow, view } = visit;
  const ask = dateAsked(visit);
  const words = DATE_WORDS[lang];
  const said = (span: DaySpan) => spanWords(span, readerTag(lang));

  if (ask == null) {
    if (datesSaid == null || (view.kind !== 'recorded' && view.kind !== 'closed')) return null;
    if (datesSaid === 'thanks')
      return (
        <div className="gp-dates-thanks" role="status">
          <span className="gp-mark is-coming is-28" aria-hidden="true">
            <Glyph name="tick" size={17} weight={3} />
          </span>
          <div>
            <p className="gp-dates-thanked" tabIndex={-1} data-focus="datesSaid">
              {words.thanks}
            </p>
            {datesNow != null && <p className="gp-dates-now">{said(datesNow)}</p>}
          </div>
        </div>
      );

    return (
      <div tabIndex={-1} data-focus="datesSaid" className="gp-dates-told">
        <Notice kind="attention" alert>
          {datesSaid === 'started'
            ? words.started
            : words.movedAgain[datesNow != null && oneDay(datesNow) ? 'one' : 'many']}
        </Notice>
      </div>
    );
  }

  const labels = dateWords(lang, ask);
  const companions = companionWords(lang, visit.companionsComing);

  return (
    <section className="gp-dates" aria-labelledby="gp-dates-h">
      {ask.movedAgain && (
        <Notice kind="attention" alert>
          {labels.movedAgain}
        </Notice>
      )}
      <h2 id="gp-dates-h" className="gp-h2" tabIndex={-1} data-focus="datesHead">
        {labels.question}
      </h2>
      <dl className="gp-dates-list">
        <div>
          <dt>{labels.current}</dt>
          <dd className="gp-dates-now">{said(ask.current)}</dd>
        </div>
        <div>
          <dt>{labels.previous}</dt>
          <dd>{said(ask.agreed)}</dd>
        </div>
      </dl>
      <p className="gp-sub">
        {words.expecting}
        {companions != null && ` ${companions}`}
      </p>
      {ask.unconfirmed != null && (
        <Notice
          kind="broken"
          action={
            <TextAction focus="datesRetry" onClick={() => onAnswer(ask.unconfirmed ?? 'still')}>
              {words.retry}
            </TextAction>
          }
        >
          {`${filledDates(words.answered, { answer: words[ask.unconfirmed] })} ${words.unconfirmed}`}
        </Notice>
      )}
      <div className="gp-dates-answers">
        {(['still', 'cant'] as const).map((answer) => (
          <TextAction
            key={answer}
            focus={answer === 'still' ? 'datesStill' : 'datesCant'}
            busy={ask.busy === answer}
            off={ask.busy != null && ask.busy !== answer}
            onClick={() => onAnswer(answer)}
          >
            {words[answer]}
          </TextAction>
        ))}
      </div>
    </section>
  );
}
