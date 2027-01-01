import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { Alert, Broken, Lead } from '../components/EventPageParts.tsx';
import { Glyph } from '../components/Glyph.tsx';
import { Ask, Dialog, RowWords } from '../components/SettingsParts.tsx';
import {
  type Answers,
  type Draft,
  type Pair,
  MOST_ANSWER,
  MOST_PAIRS,
  MOST_QUESTION,
  PRIVATE_REPLY,
  answersStart,
  draftOf,
  mayAdd,
  removed,
  saved,
  wrongOf,
} from './guestAnswers.ts';
import { GA } from './guestAnswersWords.ts';
import './guestAnswers.css';

const ANSWER_MS = 700;

function useAnswers() {
  const [params] = useSearchParams();
  const [now, setNow] = useState(() => answersStart(params.get('answers')));
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    },
    [],
  );
  const later = (then: (now: Answers) => Answers) => {
    timer.current = window.setTimeout(() => setNow(then), ANSWER_MS);
  };

  return { now, setNow, later };
}

type Use = ReturnType<typeof useAnswers>;

const change = ({ setNow }: Use, over: Partial<Draft>) =>
  setNow((now) => (now.draft == null ? now : { ...now, draft: { ...now.draft, ...over } }));

function save(use: Use, onSaved?: () => void) {
  const { draft } = use.now;
  if (draft == null || draft.busy) return;
  const wrong =
    wrongOf(draft.question, MOST_QUESTION) != null || wrongOf(draft.answer, MOST_ANSWER) != null;
  change(use, wrong ? { tried: true, failed: null } : { tried: true, failed: null, busy: true });
  if (wrong) return;
  use.later((now) => {
    onSaved?.();
    return saved(now);
  });
}

const FAILED = { refused: GA.refused, full: GA.full(MOST_PAIRS), role: GA.role };

/** A field that grows with its words; a question takes no line break. */
function Words({
  label,
  value,
  error,
  box,
  oneLine = false,
  onChange,
}: {
  label: string;
  value: string;
  error: string | null;
  box?: RefObject<HTMLTextAreaElement | null>;
  oneLine?: boolean;
  onChange: (words: string) => void;
}) {
  const id = useId();
  const wrong = error == null ? '' : ' is-wrong';

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label">
        {label}
      </label>
      <div className={`desk-box ev-note-box qa-words${oneLine ? ' qa-one-line' : ''}${wrong}`}>
        <textarea
          ref={box}
          id={id}
          value={value}
          rows={1}
          aria-invalid={error != null}
          aria-describedby={error == null ? undefined : `${id}-wrong`}
          onKeyDown={(event) => {
            if (oneLine && event.key === 'Enter') event.preventDefault();
          }}
          onChange={(event) =>
            onChange(oneLine ? event.target.value.replace(/\n+/gu, ' ') : event.target.value)
          }
        />
      </div>
      {error != null && (
        <p id={`${id}-wrong`} className="desk-error" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {error}
        </p>
      )}
    </div>
  );
}

function Editor({ use, onSaved }: { use: Use; onSaved?: () => void }) {
  const { draft } = use.now;
  const question = useRef<HTMLTextAreaElement>(null);
  const answer = useRef<HTMLTextAreaElement>(null);
  if (draft == null) return null;
  const { failed } = draft;
  const press = () => {
    save(use, onSaved);
    const first = wrongOf(draft.question, MOST_QUESTION) != null ? question : answer;
    if (first === question || wrongOf(draft.answer, MOST_ANSWER) != null) first.current?.focus();
  };
  const wrongQuestion = draft.tried ? wrongOf(draft.question, MOST_QUESTION) : null;
  const wrongAnswer = draft.tried ? wrongOf(draft.answer, MOST_ANSWER) : null;
  const close = () => use.setNow((now) => ({ ...now, draft: null }));

  return (
    <Dialog
      title={draft.from === 'reply' ? GA.showTitle : draft.id == null ? GA.add : GA.editTitle}
      verb={GA.save}
      busy={draft.busy ? GA.saving : undefined}
      locked={draft.busy}
      first={question}
      onDismiss={close}
      onConfirm={press}
    >
      {failed === 'lost' && (
        <div className="notice notice-attention ev-notice" role="alert">
          <span className="mark mark-attention" aria-hidden="true">
            !
          </span>
          <div className="notice-body">
            <p>{GA.lost}</p>
            <button type="button" className="desk-text qa-again" onClick={press}>
              {GA.tryAgain}
            </button>
          </div>
        </div>
      )}
      {failed != null && failed !== 'lost' && (
        <Broken
          action={
            failed === 'refused' ? (
              <button type="button" className="desk-text qa-again" onClick={press}>
                {GA.tryAgain}
              </button>
            ) : undefined
          }
        >
          {FAILED[failed]}
        </Broken>
      )}
      <p className="desk-line qa-audience">{GA.notice}</p>
      <Words
        label={GA.question}
        value={draft.question}
        box={question}
        oneLine
        error={
          wrongQuestion == null
            ? null
            : wrongQuestion === 'blank'
              ? GA.blankQuestion
              : GA.longQuestion(MOST_QUESTION)
        }
        onChange={(words) => change(use, { question: words })}
      />
      <Words
        label={GA.answer}
        value={draft.answer}
        box={answer}
        error={
          wrongAnswer == null
            ? null
            : wrongAnswer === 'blank'
              ? GA.blankAnswer
              : GA.longAnswer(MOST_ANSWER)
        }
        onChange={(words) => change(use, { answer: words })}
      />
    </Dialog>
  );
}

function OnePair({ pair, children }: { pair: Pair; children?: ReactNode }) {
  return (
    <li className="qa-pair">
      <p className="qa-question">{pair.question}</p>
      <p className="qa-answer">{pair.answer}</p>
      {children}
    </li>
  );
}

function List({ use }: { use: Use }) {
  const { now, setNow, later } = use;
  const close = () => setNow((was) => ({ ...was, open: false, said: null }));

  return (
    <Dialog title={GA.title} verb={GA.done} cancel={false} onDismiss={close} onConfirm={close}>
      {now.load === 'loading' && (
        <p className="desk-line" role="status">
          {GA.loading}
        </p>
      )}
      {now.load === 'failed' && (
        <Broken
          action={
            <button
              type="button"
              className="desk-text qa-again"
              onClick={() => {
                setNow((was) => ({ ...was, load: 'loading' }));
                later((was) => ({ ...was, load: 'ready', pairs: answersStart('two').pairs }));
              }}
            >
              {GA.tryAgain}
            </button>
          }
        >
          {GA.failed}
        </Broken>
      )}
      {now.load === 'ready' && (
        <>
          {now.said != null && (
            <p className="qa-said" role="status">
              <Glyph name="tick" size={17} weight={2.4} />
              {GA[now.said]}
            </p>
          )}
          {now.canChange && !mayAdd(now) && <p className="desk-line">{GA.full(MOST_PAIRS)}</p>}
          {now.pairs.length === 0 ? (
            <p className="desk-line">{GA.empty}</p>
          ) : (
            <ul className="qa-list">
              {now.pairs.map((pair) => (
                <OnePair key={pair.id} pair={pair}>
                  {now.canChange && (
                    <div className="qa-acts">
                      <button
                        type="button"
                        className="desk-text"
                        aria-label={GA.editOne(pair.question)}
                        onClick={() =>
                          setNow((was) => ({ ...was, said: null, draft: draftOf(pair) }))
                        }
                      >
                        {GA.edit}
                      </button>
                      <button
                        type="button"
                        className="desk-text is-red"
                        aria-label={GA.removeOne(pair.question)}
                        onClick={() =>
                          setNow((was) => ({
                            ...was,
                            said: null,
                            removal: { id: pair.id, busy: false, failed: null },
                          }))
                        }
                      >
                        {GA.remove}
                      </button>
                    </div>
                  )}
                </OnePair>
              ))}
            </ul>
          )}
          {mayAdd(now) && (
            <button
              type="button"
              className="desk-text"
              onClick={() => setNow((was) => ({ ...was, said: null, draft: draftOf() }))}
            >
              <Glyph name="plus" size={17} weight={2.3} />
              {GA.add}
            </button>
          )}
        </>
      )}
    </Dialog>
  );
}

const NOT_REMOVED = { refused: GA.removeRefused, lost: GA.removeLost, role: GA.removeRole };

function Removing({ use }: { use: Use }) {
  const { removal } = use.now;
  if (removal == null) return null;
  const { failed } = removal;

  return (
    <Ask
      title={GA.removeTitle}
      {...(failed == null ? { line: GA.removeLine } : { failed: NOT_REMOVED[failed] })}
      keep={GA.cancel}
      go={failed === 'lost' ? GA.tryAgain : GA.remove}
      red={failed !== 'lost'}
      {...(removal.busy ? { busy: GA.removing } : {})}
      onKeep={() => use.setNow((now) => ({ ...now, removal: null }))}
      onGo={() => {
        use.setNow((now) => ({ ...now, removal: { ...removal, busy: true, failed: null } }));
        use.later(removed);
      }}
    />
  );
}

/** Overview's row, under Guests can write, and the list it opens. */
export function GuestAnswersRow() {
  const use = useAnswers();
  const { now } = use;
  const button = useRef<HTMLButtonElement>(null);
  const line =
    now.load === 'loading'
      ? GA.loading
      : now.load === 'failed'
        ? null
        : now.pairs.length === 0
          ? GA.empty
          : GA.count(now.pairs.length, MOST_PAIRS);

  return (
    <>
      <button
        ref={button}
        type="button"
        className="desk-row ev-detail qa-row"
        onClick={() => use.setNow((was) => ({ ...was, open: true }))}
      >
        <Lead name="info" />
        <RowWords title={GA.title} lines={line == null ? [] : [line]} />
        <Glyph name="chevron" size={18} weight={2.2} />
      </button>
      {now.load === 'failed' && <Alert>{GA.failed}</Alert>}
      {now.open && now.draft == null && <List use={use} />}
      {now.draft != null && <Editor use={use} />}
      <Removing use={use} />
    </>
  );
}

/** Under a host's sent reply to a matched guest, for a member with events.manage. */
export function ShowToEveryGuest({
  reply = PRIVATE_REPLY,
  tell,
}: {
  reply?: string;
  tell: (words: string) => void;
}) {
  const use = useAnswers();
  const { now, setNow } = use;
  if (!now.canChange) return null;

  return (
    <>
      <button
        type="button"
        className="desk-text qa-show"
        onClick={() =>
          setNow((was) => ({ ...was, draft: draftOf({ from: 'reply', answer: reply }) }))
        }
      >
        {GA.show}
      </button>
      {now.draft != null && <Editor use={use} onSaved={() => tell(GA.saved)} />}
    </>
  );
}
