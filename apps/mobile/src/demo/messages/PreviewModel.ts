import { writtenTime } from '../clock.ts';
import {
  LANGUAGE_NAMES,
  LANGUAGE_NAMES_FR,
  LANGUAGE_NAMES_IN_SENTENCE,
} from '../settings/OrganisationWords.ts';
import { DAYS, EVENT, HOSTS, ORG, PREVIEW, type Token } from './MessagesSample.ts';
import { W, say } from './MessagesWords.ts';
import { FRENCH, PREVIEW_PEOPLE, type PreviewKey, type PreviewPerson } from './PreviewSample.ts';
import { PW, sayPreview } from './PreviewWords.ts';
import type { NoticeWords } from './NoticeStates.ts';
import { TOKEN_RUN } from './TokenText.ts';

/** Who the preview is for, whether Preview as is open, and whether it is still being filled in (`held`: as a board, it stays). */
export interface Previewing {
  who: PreviewKey;
  choosing: boolean;
  filling: boolean;
  held: boolean;
  /** It could not be filled in (offline, a timeout, a server error): Try again fills it in for the same guest. */
  failed?: boolean;
  /** The offline band is up, so its Try again is the screen's only one (sc-124562). `back`: its next press finds the connection. */
  offline?: Offline;
  /** The preview answers 404 for them: removed from the guest list while the host writes, or a companion. */
  gone?: readonly PreviewKey[];
  /** Out of Preview as, once the preview found they are no longer a guest. */
  dropped?: readonly PreviewKey[];
  /** The one the status line names, until the host picks someone or closes the preview. */
  goneSaid?: PreviewKey;
  /** Nobody was left in Preview as: the preview closed, and Preview is not offered. */
  nobodyLeft?: string;
}

export interface Offline {
  unanswered: number;
  back: boolean;
}

/** B's preview was Kwame Mensah's, and it still opens on him. */
export const FIRST_PREVIEW: Previewing = {
  who: 'kwame',
  choosing: false,
  filling: false,
  held: false,
};

/** No connection: the band is up, and the preview cannot be filled in either (sc-199878). */
export const OFFLINE_PREVIEW: Previewing = {
  ...FIRST_PREVIEW,
  failed: true,
  offline: { unanswered: 0, back: false },
};

/** How long a newly chosen guest's preview shows as shapes before it is filled in. */
export const FILLING_MS = 1200;

export const PREVIEW_AS: readonly PreviewPerson[] = Object.values(PREVIEW_PEOPLE).sort((a, b) =>
  a.name.localeCompare(b.name, 'en'),
);

const STARTS: Partial<Record<string, Partial<Previewing>>> = {
  previewAs: { choosing: true },
  previewGreetAs: { who: 'bisi' },
  previewChose: { who: 'camille' },
  previewLoading: { who: 'camille', filling: true, held: true },
  previewFailed: { who: 'camille', failed: true, offline: { unanswered: 0, back: false } },
  previewFailedNoBand: { who: 'camille', failed: true },
  previewGone: {
    who: 'amaka',
    gone: ['camille', 'lucia'],
    dropped: ['camille'],
    goneSaid: 'camille',
  },
  previewGoneLast: { nobodyLeft: 'Camille Dubois' },
  previewMarkup: { who: 'kemi' },
  previewFirstText: { who: 'amaka' },
};

/** What a `?state=` of sc-3960 adds to Messages: Insert open, or the person previewed. */
export function previewStart(state: string | null): { preview?: Previewing; inserting?: boolean } {
  if (state === 'insert') return { inserting: true };
  const start = state == null ? undefined : STARTS[state];

  return start == null ? {} : { preview: { ...FIRST_PREVIEW, ...start } };
}

export function previewOf(m: { preview?: Previewing | undefined }): Previewing {
  return m.preview ?? FIRST_PREVIEW;
}

export function previewOffOf(m: { preview?: Previewing | undefined }): string | undefined {
  const name = m.preview?.nobodyLeft;

  return name == null ? undefined : sayPreview.nobodyLeft(name);
}

/** Someone new is filled in first; choosing the one shown only closes Preview as, unless it had failed. */
export function chosen(now: Previewing, who: PreviewKey): Previewing {
  const { failed, goneSaid: _said, ...kept } = now;

  return {
    ...kept,
    who,
    choosing: false,
    filling: who !== now.who || failed === true,
    held: false,
  };
}

export function retried(now: Previewing): Previewing {
  const { failed: _failed, ...kept } = now;

  return { ...kept, filling: true };
}

/** While the band is up the alert has no Try again, whatever made the preview fail: the band's is the one. */
export function alertTriesAgain(now: Previewing): boolean {
  return now.failed === true && now.offline == null;
}

/** The connection is back: the band goes, and a preview that failed is filled in again for the same person. */
export function connectionBack(now: Previewing): Previewing {
  const { offline: _band, ...kept } = now;

  return kept.failed === true ? retried(kept) : kept;
}

/** The connection drops after the preview failed online: the band comes, and the alert's Try again goes. */
export function connectionDropped(now: Previewing): Previewing {
  return { ...now, offline: { unanswered: 0, back: false } };
}

/** The connection is back but nothing has asked yet: the band stays until its Try again is pressed. */
export function connectionFoundNext(now: Previewing): Previewing {
  return now.offline == null ? now : { ...now, offline: { ...now.offline, back: true } };
}

/** The band's Try again: with the connection back, one press does it all; still offline, nothing changes but the read-out. */
export function bandTried(now: Previewing): Previewing {
  if (now.offline == null) return now;
  if (now.offline.back) return connectionBack(now);

  return { ...now, offline: { ...now.offline, unanswered: now.offline.unanswered + 1 } };
}

/** Preview as's people: those in To, A to Z, without anyone the preview found is no longer a guest. */
export function previewAsLeft(now: Previewing): readonly PreviewPerson[] {
  return PREVIEW_AS.filter((person) => !(now.dropped ?? []).includes(person.key));
}

/** Once filled in: the page, or for someone no longer a guest (the 404), the first person left, A to Z, filled in next. Still offline, it fails for whoever it was. */
export function filledIn(was: Previewing): Previewing {
  if (was.offline != null && !was.offline.back) return { ...was, filling: false, failed: true };
  const { offline: _band, ...now } = was;
  if (!(now.gone ?? []).includes(now.who)) return { ...now, filling: false };
  const dropped = [...(now.dropped ?? []), now.who];
  const next = PREVIEW_AS.find((person) => !dropped.includes(person.key));

  if (next == null)
    return {
      ...FIRST_PREVIEW,
      gone: now.gone ?? [],
      dropped,
      nobodyLeft: PREVIEW_PEOPLE[now.who].name,
    };

  return { ...now, who: next.key, filling: true, dropped, goneSaid: now.who };
}

export type Reader = 'en' | 'fr';

const NAMES: Record<Reader, Record<string, string>> = {
  en: { ...LANGUAGE_NAMES, ...LANGUAGE_NAMES_IN_SENTENCE },
  fr: LANGUAGE_NAMES_FR,
};

export function languageName(code: string, reader: Reader = 'en'): string {
  return NAMES[reader][`languageNames.${code}`] ?? code;
}

export function languageNameInSentence(code: string, reader: Reader = 'en'): string {
  return NAMES[reader][`languageNamesInSentence.${code}`] ?? code;
}

export function optionOf(person: PreviewPerson, reader: Reader = 'en'): string {
  return sayPreview.option(person.name, languageName(person.language, reader));
}

/** The event's day in the guest's language by CLDR (sc-3960's AC); outside English a stand-in, so bracketed. */
function eventDay(person: PreviewPerson, options: Intl.DateTimeFormatOptions): string {
  const english = person.language === 'en';
  const words = new Intl.DateTimeFormat(english ? 'en-US' : person.language, {
    ...options,
    timeZone: 'UTC',
  }).format(new Date(`${DAYS.sched}T12:00:00Z`));

  return english ? words : `[${words}]`;
}

export function dateFor(person: PreviewPerson): string {
  return eventDay(person, { weekday: 'long', month: 'short', day: 'numeric' });
}

export function coverFor(person: PreviewPerson): string {
  const day = eventDay(person, { weekday: 'short', month: 'short', day: 'numeric' });

  return `${day} · ${writtenTime('18:00', person.language)} · The Ashcombe Rooms`;
}

const FILL: Record<Token, (person: PreviewPerson) => string> = {
  Greeting: (person) => person.greetAs ?? person.name,
  Event: () => EVENT,
  Date: dateFor,
  Hosts: () => HOSTS,
};

export function filledAs(text: string, person: PreviewPerson): string {
  return text.replace(TOKEN_RUN, (_, token: Token) => FILL[token](person));
}

export function greetingFor(person: PreviewPerson): string {
  return FILL.Greeting(person);
}

export function holdsToken(text: string, token: Token | null = null): boolean {
  return [...text.matchAll(TOKEN_RUN)].some((run) => token == null || run[1] === token);
}

/** Braces the host typed: a `{…}` left once the inserted tokens are taken out. */
export function typedBraces(text: string): boolean {
  return /\{[^{}]*\}/u.test(text.replace(TOKEN_RUN, ''));
}

/** Each token's line once, in the order it first stands, then the braces line while typed braces stand: the field says its lines, so they are not a stop of their own. */
export function fieldHint(named: readonly string[], braces: boolean): string | undefined {
  const lines = [
    ...named.map((token) => `${say.tokenName(token)}.`),
    ...(braces ? [PW.braces] : []),
  ];

  return lines.length > 0 ? lines.join(' ') : undefined;
}

export function languageLine(person: PreviewPerson, reader: Reader = 'en'): string {
  const language = languageNameInSentence(person.language, reader);
  if (person.from === 'chose') return sayPreview.chose(language);
  if (person.from === 'organisation') return sayPreview.organisation(language);

  return say.inLanguage(language);
}

/** The lines under the preview, in sc-3960's order. */
export function previewLines(text: string, person: PreviewPerson): string[] {
  const greeted =
    person.greetAs == null ? say.greetedAs(person.name) : sayPreview.greetedAs(person.greetAs);

  return [
    ...(holdsToken(text, 'Greeting') ? [greeted] : []),
    languageLine(person),
    W.onlyOurs,
    ...(typedBraces(text) ? [PW.braces] : []),
    ...(holdsToken(text) ? [] : [PW.noTokens]),
  ];
}

/** The email notice as sent: plain text, its links written out as "label: url" lines (GuestMessageNotice), so no button. */
export function noticeFor(person: PreviewPerson): {
  subject: string;
  body: string;
  button: string;
  text: string;
} {
  const french = person.language === 'fr';
  const subject = french ? FRENCH.noticeSubject : say.noticeSubject(EVENT, HOSTS);
  const body = french ? FRENCH.noticeBody : say.noticeBody(HOSTS, EVENT);
  const button = french ? FRENCH.readOnYourPage : W.readOnYourPage;
  const footer = french ? FRENCH.noticeFooter : say.noticeFooter(HOSTS);
  const dear = french ? FRENCH.dear : say.dear;
  const link = french ? FRENCH.noticeLink : say.noticeLink;
  const stopEmails = french ? FRENCH.stopEmails : say.stopEmails(ORG);
  const text = [
    dear(greetingFor(person)),
    body,
    link(button, PREVIEW.page),
    footer,
    link(stopEmails, PREVIEW.stopEmails),
  ].join('\n\n');

  return { subject, body, button, text };
}

/** Outside English, the bracketed stand-in. */
export function noticeWordsIn(language: string): NoticeWords {
  return language === 'fr' ? (_hosts, _event, link) => FRENCH.noticeSms(link) : say.noticeSms;
}
