import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { type DatesLeft, NOTHING_LEFT, leftBy } from '../editPart/DatesForm.tsx';
import type { Hold, Sent } from '../editPart/partForm.ts';
import { typeWords } from '../editPart/partLines.ts';
import { type Draft, type Field, settledIn, startsAt } from '../editPart/partRules.ts';
import type { Speech } from '../replyBy/replyByWords.ts';
import type { Lead } from './NewEventCards.tsx';
import {
  isTyped,
  needsFixing,
  refusedAt,
  stillRefused,
  summaryOf,
  wrongsOf,
} from './newEventRules.ts';
import { BLANK, ENQUIRY, enquired } from './newEventSample.ts';
import type { Answer, Start } from './newEventStates.ts';

export const CREATING_MS = 1200;
export const OPENING_MS = 1600;
/** A link to a passing state holds it long enough to be looked at. */
export const LINGERS_MS = 20000;

export type At = 'typing' | 'sending' | 'failed' | 'created';

const holdAt = (at: At): Hold => (at === 'sending' ? 'held' : at === 'created' ? 'locked' : 'none');

function openedAs({ opens, enquiry }: Start, speech: Speech) {
  const blank = enquiry ? enquired((type) => typeWords(speech, type)) : BLANK;
  const typed = opens.draft ?? blank;
  const moved = opens.starts == null ? null : startsAt(typed, opens.starts, speech.locale);
  const lead = enquiry ? ENQUIRY.lead : null;

  return {
    blank,
    lead,
    draft: moved?.draft ?? typed,
    left: moved == null ? NOTHING_LEFT : leftBy(speech, typed, moved),
    leads: lead == null ? null : { name: opens.noLead ? null : lead, was: lead },
  };
}

/** What is typed for a new event, what is wrong with it, and what comes of sending it. One press sends one request. */
export function useNewEvent({
  start,
  speech,
  onReadOnly,
  onOpen,
}: {
  start: Start;
  speech: Speech;
  onReadOnly: () => void;
  /** Created, and said so for long enough. */
  onOpen: (draft: Draft) => void;
}) {
  const { t, locale } = speech;
  const { opens } = start;
  const [first] = useState(() => openedAs(start, speech));
  const [draft, setDraft] = useState<Draft>(first.draft);
  const left = useState<DatesLeft>(first.left);
  const [, setLeft] = left;
  const [lead, setLead] = useState<Lead | null>(first.leads);
  const [refused, setRefused] = useState<ReadonlySet<string>>(() =>
    opens.refused ? refusedAt(first.draft) : new Set<string>(),
  );
  const [at, setAt] = useState<At>(opens.send ?? 'typing');
  const [answers] = useState<Answer[]>(() => [...(start.answers ?? [])]);
  const [sent, setSent] = useState<Sent | null>(null);
  const lingers = useRef(opens.send != null);
  const hold = holdAt(at);
  const wrongs = stillRefused(draft, refused);

  /** What the last press came to is about what stood there then. */
  const onTyped = () => setAt((now) => (now === 'failed' ? 'typing' : now));
  const onDraft = (change: Partial<Draft>) => {
    onTyped();
    if (change.zone == null || change.zone === draft.zone) {
      setDraft((last) => ({ ...last, ...change }));
      return;
    }
    const moved = settledIn({ ...draft, ...change }, ['starts', 'ends'], locale);
    setDraft(moved.draft);
    setLeft((last) => ({ ...last, changed: moved.changed }));
  };

  /** Whether it was sent. */
  const create = (): boolean => {
    if (hold !== 'none') return false;
    const all = wrongsOf(draft);
    const [wrong] = all;
    setRefused(refusedAt(draft));
    if (wrong == null) {
      setAt('sending');
      return true;
    }
    const summary = summaryOf(speech, all);
    setAt('typing');
    setSent({
      field: wrong.field,
      words: [
        ...(summary == null ? [needsFixing(speech, all)] : [summary.title, summary.line]),
        t(wrong.key, wrong.values ?? {}),
      ].join(' '),
    });

    return false;
  };

  const next = useRef<() => void>(() => undefined);
  useLayoutEffect(() => {
    next.current = () => {
      if (at === 'created') {
        onOpen(draft);
        return;
      }
      const answer = answers.shift();
      setAt(answer === 'readOnly' ? 'typing' : (answer ?? 'created'));
      if (answer === 'readOnly') onReadOnly();
    };
  });
  useEffect(() => {
    if (at !== 'sending' && at !== 'created') return undefined;
    const wait = setTimeout(
      () => next.current(),
      lingers.current ? LINGERS_MS : at === 'sending' ? CREATING_MS : OPENING_MS,
    );
    lingers.current = false;

    return () => clearTimeout(wait);
  }, [at]);

  return {
    /** As the page was when it opened, before anything was typed. */
    first,
    draft,
    onDraft,
    onTyped,
    left,
    lead,
    onLead: (name: string | null) => {
      onTyped();
      setLead((last) => ({ name, was: name ?? last?.name ?? last?.was ?? '' }));
    },
    typed: isTyped(draft, first.blank) || (lead?.name ?? null) !== first.lead,
    at,
    hold,
    sent,
    create,
    errorAt: (field: Field): string | null => {
      const wrong = wrongs.find((one) => one.field === field);

      return wrong == null ? null : t(wrong.key, wrong.values ?? {});
    },
    summary: summaryOf(speech, wrongs),
    fixing: needsFixing(speech, wrongs),
  };
}
