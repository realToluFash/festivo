import {
  INSERTABLE_TOKENS,
  type MessageSegment,
  type MessageToken,
  messageSegments,
  messageWire,
  tokensInOrder,
} from '@soirely/domain';

/** An inserted token's two edges: a word joiner, which no key types, so braces the host types stay text (sc-3960). */
export const EDGE = '⁠';

export type TokenNames = Readonly<Record<MessageToken, string>>;

function escaped(word: string): string {
  return word.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);
}

function runs(names: TokenNames): RegExp {
  const words = INSERTABLE_TOKENS.map((token) => escaped(names[token])).join('|');

  return new RegExp(`${EDGE}(${words})${EDGE}`, 'gu');
}

export function tokenText(token: MessageToken, names: TokenNames): string {
  return `${EDGE}${names[token]}${EDGE}`;
}

export function tokenSpans(text: string, names: TokenNames): { from: number; to: number }[] {
  return [...text.matchAll(runs(names))].map((match) => ({
    from: match.index,
    to: match.index + match[0].length,
  }));
}

/** The field's text as segments: only a token with both edges is one; anything else, braces included, is text. */
export function fieldSegments(text: string, names: TokenNames): MessageSegment[] {
  const segments: MessageSegment[] = [];
  let from = 0;
  const add = (words: string) => {
    const typed = words.replaceAll(EDGE, '');
    const last = segments.at(-1);
    if (typed === '') return;
    if (last?.kind === 'text') last.text += typed;
    else segments.push({ kind: 'text', text: typed });
  };

  for (const match of text.matchAll(runs(names))) {
    add(text.slice(from, match.index));
    const token = INSERTABLE_TOKENS.find((name) => names[name] === match[1]);
    if (token != null) segments.push({ kind: 'token', token });
    from = match.index + match[0].length;
  }
  add(text.slice(from));

  return segments;
}

/** What Send carries: the same wire the web sends. A message with no token is exactly as written. */
export function fieldWire(text: string, names: TokenNames): string {
  return messageWire(fieldSegments(text, names));
}

export function fieldOfWire(wire: string, names: TokenNames): string {
  return messageSegments(wire)
    .map((segment) =>
      segment.kind === 'token'
        ? tokenText(segment.token, names)
        : segment.text.replaceAll(EDGE, ''),
    )
    .join('');
}

/** Insert: the token goes at the caret (or over a selection), and the caret lands just after it. */
export function inserted(
  text: string,
  selection: { start: number; end: number },
  token: MessageToken,
  names: TokenNames,
): { text: string; caret: number } {
  const put = tokenText(token, names);

  return {
    text: `${text.slice(0, selection.start)}${put}${text.slice(selection.end)}`,
    caret: selection.start + put.length,
  };
}

export function outsideToken(text: string, at: number, names: TokenNames): number {
  const span = tokenSpans(text, names).find(({ from, to }) => at > from && at < to);
  if (span == null) return at;

  return at - span.from <= span.to - at ? span.from : span.to;
}

/** An edit that touches a token takes all of it; between two, Backspace and Delete leave the same text, so `backspace` says which. */
export function keepWhole(
  was: string,
  next: string,
  names: TokenNames,
  backspace = false,
): { text: string; caret: number } {
  let from = 0;
  const most = Math.min(was.length, next.length);
  while (from < most && was[from] === next[from]) from += 1;
  let back = 0;
  while (back < most - from && was[was.length - 1 - back] === next[next.length - 1 - back])
    back += 1;

  let start = from;
  let end = was.length - back;
  if (backspace && end - start === 1 && next.length === was.length - 1)
    while (start > 0 && was[start - 1] === was[start]) {
      start -= 1;
      end -= 1;
    }
  const typed = next.slice(from, next.length - back).replaceAll(EDGE, '');
  for (const span of tokenSpans(was, names)) {
    if (end > start ? span.from < end && span.to > start : start > span.from && start < span.to) {
      if (end > start) {
        start = Math.min(start, span.from);
        end = Math.max(end, span.to);
      } else {
        start = span.to;
        end = span.to;
      }
    }
  }

  return {
    text: `${was.slice(0, start)}${typed}${was.slice(end)}`,
    caret: start + typed.length,
  };
}

/** The Message field's hint: each token's line once, as its own sentence, in the order each first stands in the message. */
export function tokenHint(text: string, names: TokenNames, line: (name: string) => string): string {
  return tokensInOrder(fieldSegments(text, names))
    .map((token) => line(names[token]))
    .join(' ');
}

/** The hint, then the braces line while typed braces stand: the field says the line under it, which is no stop of its own. */
export function fieldHint(
  text: string,
  names: TokenNames,
  line: (name: string) => string,
  bracesLine: string | null,
): string {
  return [tokenHint(text, names, line), bracesLine ?? ''].filter((said) => said !== '').join(' ');
}

export function holdsBraces(text: string, names: TokenNames): boolean {
  return fieldSegments(text, names).some(
    (segment) => segment.kind === 'text' && /\{[^{}]*\}/u.test(segment.text),
  );
}
