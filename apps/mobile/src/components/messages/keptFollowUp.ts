export function keptFollowUp(
  followRecipients: number | undefined,
  kept: string | undefined,
): string | undefined {
  return followRecipients === 0 && kept != null && kept !== '' ? kept : undefined;
}
