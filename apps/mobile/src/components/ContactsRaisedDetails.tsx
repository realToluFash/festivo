import { AmberLine } from './Amber.tsx';
import { Text } from './Text.tsx';

export function ContactsRaisedDetails({ title, line }: { title: string; line: string }) {
  return (
    <>
      <Text size={15} weight="semibold" wholeLines={1.45} testID="guests.review.raised">
        {title}
      </Text>
      <AmberLine ink text={line} />
    </>
  );
}
