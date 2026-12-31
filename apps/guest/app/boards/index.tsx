import { Redirect } from 'expo-router';

import { BOARDS_OPEN } from '../../src/kit/build.ts';
import { BoardsScreen } from '../../src/screens/Boards.tsx';

export default function BoardsRoute() {
  return BOARDS_OPEN ? <BoardsScreen /> : <Redirect href="/" />;
}
