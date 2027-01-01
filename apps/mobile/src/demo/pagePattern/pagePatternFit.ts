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
  heading = '',
): number {
  const beside = 2 * tokens.spaceXl + tokens.sizeMark + tokens.spaceLg;
  const words = Math.max(
    ...labels.map((label) => longestWordAt(PROPOSED.typeControl.size * fontScale, label)),
  );
  const named = longestWordAt(tokens.typeRowTitle.size * fontScale, heading) + 2 * tokens.spaceXl;

  return Math.min(
    Math.max(PROPOSED.sizeMenu, words + beside, named),
    windowWidth - 2 * tokens.spaceXl,
  );
}

/** Whether any of the page's title has gone under the bar, when the menu names the page itself (PP-06). */
export function titleAway(scrolled: number, above: number, title: number): boolean {
  return title > 0 && scrolled > above;
}
