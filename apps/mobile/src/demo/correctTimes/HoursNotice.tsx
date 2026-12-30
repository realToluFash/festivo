import type { ComponentProps } from 'react';

import { useReadOut } from '../../components/ReadOut.tsx';
import { NoticeCard } from '../guestPage/GuestPageParts.tsx';

export function HoursNotice({
  urgent = false,
  ...notice
}: ComponentProps<typeof NoticeCard> & { urgent?: boolean }) {
  useReadOut(notice.title, { interrupts: urgent });

  return <NoticeCard {...notice} />;
}
