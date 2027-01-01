import { boardsOpen } from '../state/gate.ts';

export const BOARDS_OPEN = boardsOpen(__DEV__, process.env.EXPO_PUBLIC_ENVIRONMENT);
