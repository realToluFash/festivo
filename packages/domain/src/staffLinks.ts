export function staffLinkOwed(link: string): boolean {
  return link === 'none' || link === 'copied' || link === 'shared';
}

interface StaffLinkTextRow {
  mobile: string | null;
  link: string;
  linkText: unknown;
}

export function staffLinkTextSummary(
  staff: readonly StaffLinkTextRow[],
): 'pending' | 'allSent' | null {
  const numbered = staff.filter((one) => one.mobile != null);
  if (numbered.some((one) => staffLinkOwed(one.link) && one.linkText != null)) return 'pending';
  return numbered.length > 0 &&
    numbered.every((one) => one.link === 'sent' || one.link === 'opened')
    ? 'allSent'
    : null;
}
