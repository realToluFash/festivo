import type { CodeState } from './client.ts';

/** Cue links (sc-3896): one link for each owner name, and what each owner's page shows. */

/** `owner` is named as on their earliest item. `replacedAt` is when the owner's link was last replaced, RFC 3339 in the event zone's offset. */
export interface CueLink {
  owner: string;
  token: string;
  replacedAt: string | null;
}

export interface Cue {
  id: string;
  title: string;
  place: string | null;
  note: string | null;
  /** The expected start, rounded down to 5 minutes, RFC 3339 in the event zone's offset; before the night, the planned one. */
  startsAt: string;
}

export type CueTextChannel = 'whatsapp' | 'sms';

/** Text me before each cue (sc-14611). `text` is null for a cue no text was set aside for; `uncovered` when the credits ran out before one was; `waiting` when a refund or a reversal took its credits and others can still pay for it (sc-201663). */
export interface CueTexts {
  cues: {
    id: string;
    title: string;
    startsAt: string;
    text: 'sent' | 'held' | 'waiting' | 'uncovered' | 'none' | null;
  }[];
  running: boolean;
  country: string | null;
  host: string | null;
  on: { number: string; channel: CueTextChannel } | null;
  code: {
    number: string;
    changing: boolean;
    channel: CueTextChannel;
    cooldownSeconds: number;
    codeState: CodeState;
    unreachable: boolean;
    expiresAt: string | null;
    length: number;
  } | null;
  refused: 'credits' | null;
  preview: boolean;
}

/** What a refused Send code or Turn on texts says, as the problem's `reason`. */
export type CueTextRefusal =
  | 'number_stopped'
  | 'codes_today'
  | 'link_codes_spent'
  | 'no_credits'
  | 'no_country_price'
  | 'cannot_move'
  | 'too_close';

/** Each kind carries only what its page shows; `at` is the server's clock when it answered, in the event zone's offset. */
export type CuePage =
  | { kind: 'gone'; at: string }
  | { kind: 'ended'; name: string; locale: string; at: string }
  | {
      kind: 'allDone';
      eventId: string;
      name: string;
      locale: string;
      at: string;
      organisation: string;
    }
  | {
      kind: 'cues';
      eventId: string;
      name: string;
      locale: string;
      at: string;
      role: string | null;
      place: string | null;
      left: number;
      on: Cue;
      later: Cue[];
      texts: CueTexts | null;
    };

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value != null ? (value as Record<string, unknown>) : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

export function asCueLinks(body: unknown): CueLink[] | null {
  const links = record(body)?.links;
  if (!Array.isArray(links)) return null;
  const read = links.map((one): CueLink | null => {
    const link = record(one);
    const owner = text(link?.owner);
    const token = text(link?.token);
    if (link == null || owner == null || token == null) return null;

    return { owner, token, replacedAt: text(link.replacedAt) };
  });

  return read.every((one) => one != null) ? (read as CueLink[]) : null;
}

function channel(value: unknown): CueTextChannel | null {
  return value === 'whatsapp' || value === 'sms' ? value : null;
}

const TEXT_STATES = new Set(['sent', 'held', 'waiting', 'uncovered', 'none']);
const CODE_STATES = new Set(['live', 'expired', 'exhausted']);

export function asCueTexts(value: unknown): CueTexts | null {
  const texts = record(value);
  if (texts == null || !Array.isArray(texts.cues)) return null;

  const cues = texts.cues.map((one) => {
    const cue = record(one);
    const id = text(cue?.id);
    const title = text(cue?.title);
    const startsAt = text(cue?.startsAt);
    const state = cue?.text ?? null;
    if (id == null || title == null || startsAt == null) return null;
    if (state != null && !TEXT_STATES.has(String(state))) return null;

    return { id, title, startsAt, text: state as CueTexts['cues'][number]['text'] };
  });
  if (!cues.every((one) => one != null)) return null;

  const on = record(texts.on);
  const onChannel = channel(on?.channel);
  const onNumber = text(on?.number);
  const code = record(texts.code);
  const codeChannel = channel(code?.channel);
  const codeNumber = text(code?.number);
  const codeState = code?.codeState;

  return {
    cues,
    running: texts.running === true,
    country: text(texts.country),
    host: text(texts.host),
    on: onNumber == null || onChannel == null ? null : { number: onNumber, channel: onChannel },
    code:
      code == null ||
      codeNumber == null ||
      codeChannel == null ||
      !CODE_STATES.has(String(codeState))
        ? null
        : {
            number: codeNumber,
            changing: code.changing === true,
            channel: codeChannel,
            cooldownSeconds: typeof code.cooldownSeconds === 'number' ? code.cooldownSeconds : 0,
            codeState: codeState as CodeState,
            unreachable: code.unreachable === true,
            expiresAt: text(code.expiresAt),
            length: typeof code.length === 'number' ? code.length : 6,
          },
    refused: texts.refused === 'credits' ? 'credits' : null,
    preview: texts.preview === true,
  };
}

function asCue(value: unknown): Cue | null {
  const one = record(value);
  const id = text(one?.id);
  const title = text(one?.title);
  const startsAt = text(one?.startsAt);
  if (one == null || id == null || title == null || startsAt == null) return null;

  return { id, title, place: text(one.place), note: text(one.note), startsAt };
}

export function asCuePage(body: unknown): CuePage | null {
  const page = record(body);
  const at = text(page?.at);
  if (page == null || at == null) return null;
  if (page.kind === 'gone') return { kind: 'gone', at };

  const name = text(page.name);
  const locale = text(page.locale);
  if (name == null || locale == null) return null;
  if (page.kind === 'ended') return { kind: 'ended', name, locale, at };

  const eventId = text(page.eventId);
  if (eventId == null) return null;
  if (page.kind === 'allDone') {
    const organisation = text(page.organisation);

    return organisation == null
      ? null
      : { kind: 'allDone', eventId, name, locale, at, organisation };
  }
  if (page.kind !== 'cues' || typeof page.left !== 'number' || !Array.isArray(page.later))
    return null;

  const on = asCue(page.on);
  const later = page.later.map(asCue);
  if (on == null || !later.every((one) => one != null)) return null;

  return {
    kind: 'cues',
    eventId,
    name,
    locale,
    at,
    role: text(page.role),
    place: text(page.place),
    left: page.left,
    on,
    later: later as Cue[],
    texts: asCueTexts(page.texts),
  };
}
