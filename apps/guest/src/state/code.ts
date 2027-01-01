export const CODE_LENGTH = 6;

/** What the boxes show, and whether the field holds more than that and must be put back to it. */
export function readCode(text: string, refused: string): { code: string; over: boolean } {
  const digits = text.replaceAll(/\D/gu, '');
  const again = refused !== '' && digits.length > refused.length && digits.startsWith(refused);
  const code = (again ? digits.slice(refused.length) : digits).slice(0, CODE_LENGTH);
  return { code, over: code !== digits };
}
