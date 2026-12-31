import type { NoticeEvidenceEntry, SupportInvoice, SupportNotice } from '@soirely/api-client';
import { useRef, useState } from 'react';

import { api } from '../../api.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { focusWhenFree } from '../../layers.ts';
import { useAnswers } from './supportCancellationAnswers.ts';
import { AnswersDialog, Listed, Typed, Written } from './supportCancellationForm.tsx';
import { useCancellationWords } from './supportCancellationWords.ts';
import './supportCancellation.css';

type Asking = { correcting: NoticeEvidenceEntry | null };

/** Written evidence of the cancellation notice for one Paddle transaction, on its row in Payments and invoices, with or without a case (sc-202823). */
export function NoticeEvidence({
  organisationId,
  invoice,
  notice,
  onSaved,
}: {
  organisationId: string;
  invoice: SupportInvoice;
  notice: SupportNotice;
  onSaved: () => void;
}) {
  const words = useCancellationWords();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [saved, setSaved] = useState('');
  const opener = useRef<HTMLButtonElement>(null);
  const { number } = invoice;

  return (
    <div className="sx-notice">
      <p className="sx-reads">
        <span className="sx-help">{words.say('notice.reads')} </span>
        {words.notice(notice.reads)}
      </p>
      {notice.entries.length > 0 && (
        <ul className="sx-list">
          {notice.entries.map((one) => (
            <Entry
              key={one.id}
              one={one}
              entries={notice.entries}
              onCorrect={() => setAsking({ correcting: one })}
            />
          ))}
        </ul>
      )}
      <button
        ref={opener}
        type="button"
        className="desk-text is-wraps"
        aria-label={words.say('notice.actName', { number })}
        onClick={() => setAsking({ correcting: null })}
      >
        {words.say('notice.act')}
      </button>
      <p role="status" className={saved === '' ? 'visually-hidden' : 'sx-help'}>
        {saved}
      </p>
      {asking != null && (
        <EvidenceDialog
          organisationId={organisationId}
          invoice={invoice}
          kinds={asking.correcting?.corrections ?? notice.kinds}
          correcting={asking.correcting}
          onDismiss={() => setAsking(null)}
          onSaved={() => {
            setSaved(
              words.say(asking.correcting == null ? 'notice.saved' : 'notice.corrected', {
                number,
              }),
            );
            setAsking(null);
            onSaved();
            focusWhenFree(() => opener.current);
          }}
        />
      )}
    </div>
  );
}

function Entry({
  one,
  entries,
  onCorrect,
}: {
  one: NoticeEvidenceEntry;
  entries: readonly NoticeEvidenceEntry[];
  onCorrect: () => void;
}) {
  const words = useCancellationWords();
  const wrong = entries.find(({ id }) => id === one.corrects);

  return (
    <li className="sx-entry">
      {one.superseded && (
        <span className="sx-look is-none">
          <Glyph name="minus" size={15} weight={2.6} />
          {words.say('notice.superseded')}
        </span>
      )}
      <span className={one.superseded ? 'sx-help' : undefined}>{words.evidence(one)}</span>
      {wrong != null && (
        <span className="sx-help">
          {words.say('notice.corrects', {
            name: words.evidenceName(wrong),
            at: words.at(wrong.at),
            why: one.wrong,
          })}
        </span>
      )}
      {!one.superseded && (
        <button
          type="button"
          className="desk-text is-wraps"
          aria-label={words.say('notice.correctName', {
            name: words.evidenceName(one),
            at: words.at(one.at),
          })}
          onClick={onCorrect}
        >
          {words.say('notice.correct')}
        </button>
      )}
    </li>
  );
}

function EvidenceDialog({
  organisationId,
  invoice,
  kinds,
  correcting,
  onDismiss,
  onSaved,
}: {
  organisationId: string;
  invoice: SupportInvoice;
  kinds: SupportNotice['kinds'];
  correcting: NoticeEvidenceEntry | null;
  onDismiss: () => void;
  onSaved: () => void;
}) {
  const words = useCancellationWords();
  const answers = useAnswers(correcting == null ? {} : { corrects: correcting.id });
  const { kind } = answers.form;

  return (
    <AnswersDialog
      title={
        correcting == null
          ? words.say('notice.title', { number: invoice.number })
          : words.say('notice.correctTitle')
      }
      verb={words.say('go.save')}
      answers={answers}
      loose={['corrects']}
      onDismiss={onDismiss}
      onConfirm={() =>
        answers.send(
          async () => api.addNoticeEvidence(organisationId, invoice.id, answers.form),
          onSaved,
        )
      }
    >
      {correcting != null && (
        <div className="sx-left">
          <p className="ct-strong">{words.say('notice.correcting')}</p>
          <p className="sx-reads">{words.evidence(correcting)}</p>
          <p className="sx-help">
            {words.say(
              correcting.kind === 'later_given' ? 'notice.correctingDay' : 'notice.correctingLine',
            )}
          </p>
        </div>
      )}
      <Listed
        answers={answers}
        name="kind"
        label={words.say('notice.what')}
        choices={kinds.map((one) => [one, words.say(`notice.kind.${one}`)] as const)}
      />
      {(kind === 'late' || kind === 'later_given') && (
        <Typed
          answers={answers}
          name="on"
          type="date"
          label={words.say(kind === 'late' ? 'notice.received' : 'notice.later')}
          help={kind === 'later_given' ? words.say('notice.laterHelp') : undefined}
        />
      )}
      <Written
        answers={answers}
        name="source"
        label={words.say('notice.source')}
        help={words.say('form.keptHelp')}
      />
      <Typed answers={answers} name="dated" type="date" label={words.say('notice.dated')} />
      {correcting != null && (
        <Written answers={answers} name="wrong" label={words.say('notice.wrong')} />
      )}
    </AnswersDialog>
  );
}
