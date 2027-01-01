import { longestWordAt } from '../../kit/longestWord.ts';
import { tokens } from '../../theme/tokens.ts';
import { PROPOSED } from './pagePatternTokens.ts';

/** Whether the key facts stand side by side: each needs the room its longest word takes, or they stack (PP-02). */
export function factsAcross(room: number, needs: readonly number[], gap: number): boolean {
  return room === 0 || needs.reduce((sum, need) => sum + need, gap * (needs.length - 1)) <= room;
}

/** The actions menu's width: as drawn, or wide enough for its longest word at larger text, inside the window's edges (PP-05). */
export function actionsMenuWidth(
  labels: readonly string[],
  fontScale: number,
  windowWidth: number,
): number {
  const beside = 2 * tokens.spaceXl + tokens.sizeMark + tokens.spaceLg;
  const words = Math.max(
    ...labels.map((label) => longestWordAt(PROPOSED.typeControl.size * fontScale, label)),
  );

  return Math.min(Math.max(PROPOSED.sizeMenu, words + beside), windowWidth - 2 * tokens.spaceXl);
}
