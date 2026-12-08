import { useLocalSearchParams } from 'expo-router';

import { EnquiryScreen } from '../../src/components/EnquiryScreen.tsx';

/** An enquiry's page; ?saved=1 says it was just saved. A link that swaps the id starts the page afresh. */
export default function EnquiryPage() {
  const { id = '', saved } = useLocalSearchParams<{ id?: string; saved?: string }>();

  return <EnquiryScreen key={id} id={id} saved={saved === '1'} />;
}
