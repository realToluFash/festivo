import type { ViewStyle } from 'react-native';

import { SeatingRequestLines } from '../../components/seating/SeatingRequests.tsx';
import { type Seating, requestOf } from './SeatingModel.ts';
import { W } from './SeatingWords.ts';

export function AccessRequests({
  m,
  people,
  style,
  testID,
}: {
  m: Seating;
  people: readonly string[];
  style?: ViewStyle;
  testID: string;
}) {
  const requests = people.flatMap((name) => {
    const request = requestOf(m, name);
    return request == null ? [] : [{ id: name, name, request }];
  });

  return (
    <SeatingRequestLines
      requests={requests}
      showNames={people.length > 1}
      label={W.accessNeeds}
      requestLabel={(name, request) => `${W.accessNeeds}, ${name}: ${request}`}
      style={style}
      testID={testID}
    />
  );
}
