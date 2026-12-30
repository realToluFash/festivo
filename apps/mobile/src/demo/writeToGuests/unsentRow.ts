import { messageSegments, upToVisible, visibleLength } from '@soirely/domain';

import { isBlank } from './writeRules.ts';
import { type Language, type Say, type Speech, story } from './writeWords.ts';

/** As many characters as a listener is read before who the message is to, the ellipsis one of them. */
const MOST = 80;
/** A pause sooner than this would leave too little of the message to know it by. */
const LEAST = 40;
const ELLIPSIS = '…';

/** The start of a message on one line, its fields by the names the composer gives them. */
export function openingOf(t: Say, wire: string): string {
  return messageSegments(wire)
    .map((part) => (part.kind === 'token' ? t(`eventMessages.token.${part.token}`) : part.text))
    .join('')
    .replace(/[^\S\u00A0\u202F]+/gu, ' ')
    .trim();
}

/** Titles, places and initials, whose full stop ends no sentence. */
const SHORT: Readonly<Record<Language, RegExp>> = {
  en: /(?:^|[\s(])(?:mrs?|ms|messrs|drs?|prof|revd?|hon|engr|barr|pst|alh|capt|sgt|lt|st|mt|vs|e\.g|i\.e|\p{L})\.$/iu,
  es: /(?:^|[\s(])(?:sras?|sres|srtas?|dra?s?|dres|dña|profa?|lic|ing|arq|mons|excm[oa]|ilm[oa]|st[oa]|avda?|pl?za|pl|ctra|urb|edif|p\.\s?ej|\p{L})\.$/iu,
  fr: /(?:^|[\s(])(?:mm|mr|mmes?|mlles?|drs?|prs?|prof|mgr|ste?|av|bd|boul|pl|rte|p\.\s?ex|\p{L})\.$/iu,
  pt: /(?:^|[\s(])(?:sras?|srs|srtas?|dra?s?|profa?s?|eng|arq|exm[oa]s?|ilm[oa]s?|st[oa]|av|pç|trav|estr|lg|p\.\s?ex|\p{L})\.$/iu,
};
/** Short only before a figure: "No. 12" goes on, and "No. We moved it." does not. */
const COUNTS: Readonly<Record<Language, RegExp>> = {
  en: /(?:^|[\s(])(?:[Nn]os?|[Tt]el|[Ee]xt|[Aa]pt|[Rr]m|[Aa]pprox|pp|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|Mon|Tues?|Wed|Thu(?:rs?)?|Fri|Sat|Sun)\.$/u,
  es: /(?:^|[\s(])(?:no|n[úu]ms?|nros?|tel|tfno|aprox|págs?|ene|feb|abr|jun|jul|ago|sept?|oct|nov|dic|lun|mié|jue|vie|sáb|dom)\.$/iu,
  fr: /(?:^|[\s(])(?:nos?|tél|env|janv|févr|avr|juil|sept|oct|nov|déc|lun|ven|sam|dim)\.$/iu,
  pt: /(?:^|[\s(])(?:nos?|n[úu]m|tel|telem|aprox|págs?|jan|fev|abr|jun|jul|ago|set|out|nov|dez|seg|sáb)\.$/iu,
};
const ENDS = /([.!?…]+)[”"’')\]]*(?:[ \u00A0\u202F]?»)?(?=\s|$)/gu;
const PAUSES = /[,;:](?=\s)/gu;
const GAPS = /\s+/gu;
const TRAILING = /[\s.,;:!?…–—-]+$/u;

const fits = (words: string) => visibleLength(words) <= MOST;

function firstSentence(text: string, language: Language): string {
  for (const { 0: end, 1: mark = '', index } of text.matchAll(ENDS)) {
    const upTo = text.slice(0, index + end.length);
    const after = text.slice(upTo.length);
    const goesOn = /[.…]$/u.test(mark) && /^\s+\p{Ll}/u.test(after);
    const short =
      mark === '.' &&
      (SHORT[language].test(upTo) ||
        (/^\s+\p{N}/u.test(after) && COUNTS[language].test(upTo)) ||
        !/\p{L}/u.test(upTo));
    if (!goesOn && !short) return upTo;
  }

  return text;
}

function lastCut(text: string, places: RegExp, least = 0): string | null {
  const cuts = [...upToVisible(text, MOST + 1).matchAll(places)]
    .filter(({ index }) => visibleLength(text.slice(0, index)) >= least)
    .map(({ index }) => text.slice(0, index).replace(TRAILING, ''))
    .filter((words) => /[\p{L}\p{N}]/u.test(words) && fits(words + ELLIPSIS));

  return cuts.length === 0 ? null : `${cuts.at(-1)}${ELLIPSIS}`;
}

/** What stands in for a first word too long to be read whole. */
function inItsPlace(t: Say, text: string): string {
  const first = text.split(/\s/u).find((one) => /[\p{L}\p{N}]/u.test(one)) ?? '';
  const word = first.replace(/^[^\p{L}\p{N}]+/u, '');
  if (/^(?:https?:\/\/|www\.)|^[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+(?:[/?#]|:\d)/iu.test(word))
    return story(t, 'aLink');

  return story(
    t,
    /^(?:mailto:)?[^\s@/]+@[^\s@/]+\.[^\s@/]+$/iu.test(word) ? 'anEmailAddress' : 'aLongWord',
  );
}

export function heardOf({ t, language }: Pick<Speech, 't' | 'language'>, text: string): string {
  if (fits(text)) return text;
  const sentence = firstSentence(text, language);

  return fits(sentence)
    ? sentence
    : (lastCut(text, PAUSES, LEAST) ?? lastCut(text, GAPS) ?? inItsPlace(t, text));
}

export interface UnsentRow {
  title: string;
  /** The message's own start, in place of a title. */
  opens: boolean;
  /** The first the row is heard as, up to who it is to. */
  heard: string;
}

export function unsentRow(speech: Speech, title: string, wire: string): UnsentRow {
  const { t } = speech;
  const opening = isBlank(title) ? openingOf(t, wire) : '';
  const shown = isBlank(title) ? opening || t('eventMessages.newMessage') : title;
  const heard = heardOf(speech, shown.trim());

  return {
    title: shown,
    opens: opening !== '',
    heard: /[.!?…][”"’')\]»\s]*$/u.test(heard) ? heard : `${heard}.`,
  };
}
