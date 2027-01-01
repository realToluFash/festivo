import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { Alert, Broken, Lead } from '../components/EventPageParts.tsx';
import { Glyph } from '../components/Glyph.tsx';
import { RowWords } from '../components/SettingsParts.tsx';
import { AnswersDialog, RemoveAsk } from './GuestAnswersDialogs.tsx';
import {
  type Answers,
  type Draft,
  type Pair,
  MOST_ANSWER,
  MOST_PAIRS,
  MOST_QUESTION,
  PRIVATE_REPLY,
  answersStart,
  backToDraft,
  chooseOne,
  draftClosed,
  draftOf,
  isFull,
  listClosed,
  mayAdd,
  removed,
  saved,
  shownToAll,
  wrongOf,
} from './guestAnswers.ts';
import { wordsIn } from './guestAnswersWords.ts';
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

const useWords = () => wordsIn(useTranslation().i18n.language);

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
    const next = saved(now);
    if (next.draft == null) onSaved?.();
    return next;
  });
}

/** A field that grows with its words; a question takes no line break. */
function Words({
  label,
  value,
  error,
  box,
  oneLine = false,
  reads = false,
  onChange,
}: {
  label: string;
  value: string;
  error: string | null;
  box?: RefObject<HTMLTextAreaElement | null>;
  oneLine?: boolean;
  /** Nothing more can be saved: the words can still be selected and copied. */
  reads?: boolean;
  onChange: (words: string) => void;
}) {
  const id = useId();
  const look = error != null ? ' is-wrong' : reads ? ' is-read' : '';

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label">
        {label}
      </label>
      <div className={`desk-box ev-note-box qa-words${oneLine ? ' qa-one-line' : ''}${look}`}>
        <textarea
          ref={box}
          id={id}
          value={value}
          rows={1}
          readOnly={reads}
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
  const GA = useWords();
  const { draft } = use.now;
  const question = useRef<HTMLTextAreaElement>(null);
  const answer = useRef<HTMLTextAreaElement>(null);
  if (draft == null) return null;
  const { failed } = draft;
  const ended = failed === 'role';
  const press = () => {
    save(use, onSaved);
    const first = wrongOf(draft.question, MOST_QUESTION) != null ? question : answer;
    if (first === question || wrongOf(draft.answer, MOST_ANSWER) != null) first.current?.focus();
  };
  const wrongQuestion = draft.tried ? wrongOf(draft.question, MOST_QUESTION) : null;
  const wrongAnswer = draft.tried ? wrongOf(draft.answer, MOST_ANSWER) : null;
  const again = (
    <button type="button" className="desk-text qa-again" onClick={press}>
      {GA.tryAgain}
    </button>
  );

  return (
    <AnswersDialog
      title={draft.from === 'reply' ? GA.showTitle : draft.id == null ? GA.add : GA.editTitle}
      forEvent
      dismiss={ended ? GA.close : GA.cancel}
      verb={ended ? null : GA.save}
      busy={draft.busy ? GA.saving : undefined}
      first={question}
      onDismiss={() => use.setNow(draftClosed)}
      onConfirm={press}
    >
      {failed === 'lost' && (
        <div className="notice notice-attention ev-notice" role="alert">
          <span className="mark mark-attention" aria-hidden="true">
            !
          </span>
          <div className="notice-body">
            <p>{GA.lost}</p>
            {again}
          </div>
        </div>
      )}
      {failed === 'refused' && <Broken action={again}>{GA.refused}</Broken>}
      {failed === 'role' && <Broken>{GA.role}</Broken>}
      {failed === 'full' && (
        <Broken
          action={
            <button
              type="button"
              className="desk-text qa-again"
              onClick={() => use.setNow(chooseOne)}
            >
              {GA.chooseOne}
            </button>
          }
        >
          {GA.full(MOST_PAIRS)}
        </Broken>
      )}
      <p className="desk-line qa-audience">{GA.notice}</p>
      <Words
        label={GA.question}
        value={draft.question}
        box={question}
        oneLine
        reads={ended}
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
        reads={ended}
        error={
          wrongAnswer == null
            ? null
            : wrongAnswer === 'blank'
              ? GA.blankAnswer
              : GA.longAnswer(MOST_ANSWER)
        }
        onChange={(words) => change(use, { answer: words })}
      />
    </AnswersDialog>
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
  const GA = useWords();
  const { now, setNow, later } = use;
  const { waiting } = now;
  const overDraft = waiting?.kind === 'draft';
  const close = () => setNow(overDraft ? backToDraft : listClosed);

  return (
    <AnswersDialog
      title={GA.title}
      verb={overDraft ? GA.backToDraft : GA.done}
      onDismiss={close}
      onConfirm={close}
    >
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
          {waiting?.kind === 'reply' && !isFull(now) && (
            <button
              type="button"
              className="desk-text"
              onClick={() => setNow((was) => shownToAll(was, waiting.answer))}
            >
              {GA.show}
            </button>
          )}
          {now.canChange && isFull(now) && <p className="desk-line">{GA.full(MOST_PAIRS)}</p>}
          {now.pairs.length === 0 ? (
            <p className="desk-line">{GA.empty}</p>
          ) : (
            <ul className="qa-list">
              {now.pairs.map((pair) => (
                <OnePair key={pair.id} pair={pair}>
                  {now.canChange && (
                    <div className="qa-acts">
                      {waiting == null && (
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
                      )}
                      <button
                        type="button"
                        className="desk-text"
                        aria-label={GA.removeOne(pair.question)}
                        onClick={() =>
                          setNow((was) => ({
                            ...was,
                            said: null,
                            removal: { id: pair.id, busy: false, failed: null },
                          }))
                        }
                      >
                        {GA.removeAsks}
                      </button>
                    </div>
                  )}
                </OnePair>
              ))}
            </ul>
          )}
          {waiting == null && mayAdd(now) && (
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
    </AnswersDialog>
  );
}

function Removing({ use }: { use: Use }) {
  const GA = useWords();
  const { pairs, removal } = use.now;
  const pair = pairs.find((one) => one.id === removal?.id);
  if (removal == null || pair == null) return null;
  const { failed } = removal;
  const ended = failed === 'role';

  return (
    <RemoveAsk
      title={GA.removeTitle}
      question={pair.question}
      line={GA.removeLine}
      failed={
        failed == null
          ? null
          : { refused: GA.removeRefused, lost: GA.removeLost, role: GA.removeRole }[failed]
      }
      keep={ended ? GA.close : GA.cancel}
      go={ended ? null : failed === 'lost' ? GA.tryAgain : GA.remove}
      busy={removal.busy ? GA.removing : undefined}
      onKeep={() => use.setNow((now) => ({ ...now, removal: null }))}
      onGo={() => {
        use.setNow((now) => ({ ...now, removal: { ...removal, busy: true, failed: null } }));
        use.later(removed);
      }}
    />
  );
}

/** One layer at a time: a list opened over a draft takes its place until the host comes back to it. */
function Layers({ use, onSaved }: { use: Use; onSaved?: () => void }) {
  const { now } = use;
  const listed = now.open && (now.draft == null || now.waiting != null);

  return (
    <>
      {listed || now.waiting?.kind === 'draft' ? (
        <List use={use} />
      ) : (
        now.draft != null && <Editor use={use} {...(onSaved == null ? {} : { onSaved })} />
      )}
      <Removing use={use} />
    </>
  );
}

/** Overview's row, under Guests can write, and the list it opens. */
export function GuestAnswersRow() {
  const GA = useWords();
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
      <Layers use={use} />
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
  const GA = useWords();
  const use = useAnswers();
  const { now, setNow } = use;

  return (
    <>
      {(now.canChange || now.draft != null) && (
        <button
          type="button"
          className="desk-text qa-show"
          onClick={() => setNow((was) => shownToAll(was, reply))}
        >
          {GA.show}
        </button>
      )}
      <Layers use={use} onSaved={() => tell(GA.saved)} />
    </>
  );
}
