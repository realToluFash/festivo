import { HEAD_SCROLLS_FROM } from '../../layout/titleFit.ts';

export function conversationScrollsWhole(phone: boolean, fontScale: number): boolean {
  return phone && fontScale >= HEAD_SCROLLS_FROM;
}
