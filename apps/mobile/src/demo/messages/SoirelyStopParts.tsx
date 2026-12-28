import { View } from 'react-native';

import { Notice } from '../../components/Notice.tsx';
import { type SoirelyStop, noticeOf } from './SoirelyStop.ts';

export { StopRefusalLine } from '../../components/MessagesStop.tsx';

export function StopNotice({
  stop,
  testID,
}: {
  stop: SoirelyStop | null | undefined;
  testID: string;
}) {
  const notice = noticeOf(stop);
  if (notice == null) return null;

  return (
    <View testID={testID}>
      <Notice tone="attention" mark="!" title={notice.title} body={notice.body} />
    </View>
  );
}
