export type AnswerPart<Area extends string = string> =
  | { kind: 'text'; text: string }
  | { kind: 'guest'; ref: string }
  | { kind: 'area'; area: Area; text: string };

export type AnswerBlock<Area extends string = string> =
  | { kind: 'para'; parts: readonly AnswerPart<Area>[] }
  | { kind: 'list'; items: readonly (readonly AnswerPart<Area>[])[] };

/** Where an assistant answer's links may go: an area of this event that the person's navigation shows. */
export interface AnswerLinkScope<Area extends string = string> {
  eventId: string;
  areas: readonly Area[];
  origin: string;
}

const LIST_ITEM = /^\s*(?:[-*•]|\d{1,3}[.)])\s+/;
const INLINE = /!\[([^\]\n]*)\]\(([^)\s]*)[^)\n]*\)|\[([^\]\n]+)\]\(([^)\s]*)[^)\n]*\)/g;
const GUEST = /(?<![\p{L}\p{N}_])g\d+(?![\p{L}\p{N}_])/gu;

/** An answer as plain text with paragraphs and lists, and nothing else formatted (OWASP LLM05): a link is a link only into this event's shown areas, an image is its alt text and is never fetched, and anything else shows as written. */
export function answerBlocks<Area extends string>(
  text: string,
  scope: AnswerLinkScope<Area>,
): AnswerBlock<Area>[] {
  const blocks: AnswerBlock<Area>[] = [];

  for (const chunk of text.replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    let para: string[] = [];
    let items: string[] = [];
    const flushPara = () => {
      if (para.length > 0) blocks.push({ kind: 'para', parts: inline(para.join('\n'), scope) });
      para = [];
    };
    const flushList = () => {
      if (items.length > 0)
        blocks.push({ kind: 'list', items: items.map((item) => inline(item, scope)) });
      items = [];
    };

    for (const line of chunk.split('\n')) {
      if (line.trim() === '') continue;
      if (LIST_ITEM.test(line)) {
        flushPara();
        items.push(line.replace(LIST_ITEM, ''));
      } else if (items.length > 0 && /^\s+\S/.test(line)) {
        items[items.length - 1] += `\n${line.trim()}`;
      } else {
        flushList();
        para.push(line);
      }
    }
    flushPara();
    flushList();
  }

  return blocks;
}

function inline<Area extends string>(
  text: string,
  scope: AnswerLinkScope<Area>,
): AnswerPart<Area>[] {
  const parts: AnswerPart<Area>[] = [];
  let at = 0;

  for (const match of text.matchAll(INLINE)) {
    if (match.index > at) parts.push(...guests(text.slice(at, match.index)));
    const [, alt, , words, target] = match;
    if (alt != null) {
      parts.push(...guests(alt));
    } else {
      const area = answerLinkArea(target ?? '', scope);
      parts.push(
        ...(area == null
          ? guests(words ?? '')
          : [{ kind: 'area' as const, area, text: words ?? '' }]),
      );
    }
    at = match.index + match[0].length;
  }
  if (at < text.length) parts.push(...guests(text.slice(at)));

  return merged(parts);
}

function guests(text: string): AnswerPart<never>[] {
  const parts: AnswerPart<never>[] = [];
  let at = 0;

  for (const match of text.matchAll(GUEST)) {
    if (match.index > at) parts.push({ kind: 'text', text: text.slice(at, match.index) });
    parts.push({ kind: 'guest', ref: match[0] });
    at = match.index + match[0].length;
  }
  if (at < text.length) parts.push({ kind: 'text', text: text.slice(at) });

  return parts;
}

function merged<Area extends string>(parts: AnswerPart<Area>[]): AnswerPart<Area>[] {
  const out: AnswerPart<Area>[] = [];
  for (const part of parts) {
    const last = out.at(-1);
    if (part.kind === 'text' && last?.kind === 'text')
      out[out.length - 1] = { kind: 'text', text: last.text + part.text };
    else out.push(part);
  }

  return out;
}

/** The area a link opens, when it is this event's page or one of its areas the navigation shows; anything else, here or elsewhere, is null. */
export function answerLinkArea<Area extends string>(
  target: string,
  scope: AnswerLinkScope<Area>,
): Area | null {
  let url: URL;
  try {
    url = new URL(target, scope.origin);
  } catch {
    return null;
  }
  if (url.origin !== new URL(scope.origin).origin) return null;
  if (!['http:', 'https:'].includes(url.protocol)) return null;

  const path = url.pathname.replace(/\/+$/, '');
  const page = `/app/events/${encodeURIComponent(scope.eventId)}`;
  if (path === page) return scope.areas.find((one) => one === 'overview') ?? null;
  if (!path.startsWith(`${page}/`)) return null;

  const rest = path.slice(page.length + 1);

  return scope.areas.find((one) => one !== 'overview' && one === rest) ?? null;
}

/** A guest reference reads as the guest's name, or as a guest the person cannot see when it does not resolve. */
export function answerGuestName(
  ref: string,
  names: Readonly<Record<string, string>>,
  unseen: string,
): string {
  return names[ref] ?? unseen;
}

/** The answer's words as one line for the live region, links and guests as they read. */
export function answerSpokenText(
  blocks: readonly AnswerBlock[],
  names: Readonly<Record<string, string>>,
  unseen: string,
): string {
  const words = (part: AnswerPart) =>
    part.kind === 'guest' ? answerGuestName(part.ref, names, unseen) : part.text;

  return blocks
    .flatMap((block) =>
      block.kind === 'para'
        ? [block.parts.map(words).join('')]
        : block.items.map((item) => item.map(words).join('')),
    )
    .join(' ');
}
