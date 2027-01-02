export const CODE_LENGTH = 6;

/** What the boxes show, and whether the field holds more than that and must be put back to it. */
export function readCode(text: string, refused: string): { code: string; over: boolean } {
  const digits = text.replaceAll(/\D/gu, '');
  const code = (addedTo(refused, digits) ?? digits).slice(0, CODE_LENGTH);
  return { code, over: code !== digits || /\D$/u.test(text) };
}

/** The caret is hidden, so digits typed after a refusal may land before or inside the old ones. */
function addedTo(refused: string, digits: string): string | undefined {
  const added = digits.length - refused.length;
  if (refused === '' || added <= 0) return undefined;
  for (let at = refused.length; at >= 0; at -= 1) {
    if (digits.slice(0, at) + digits.slice(at + added) === refused) {
      return digits.slice(at, at + added);
    }
  }
  return undefined;
}
