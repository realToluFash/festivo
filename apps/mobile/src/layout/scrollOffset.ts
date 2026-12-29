import { tokens } from '../theme/tokens.ts';

export function bottomScrollOffset(contentBottom: number, viewportHeight: number): number {
  return Math.max(0, contentBottom + tokens.spaceLg - viewportHeight);
}
