import Foundation

func guardDeadlineAfterRefresh(
  current: TimeInterval,
  laidOutAt: TimeInterval,
  refreshTimestamp: TimeInterval,
  now: TimeInterval,
  duration: TimeInterval
) -> TimeInterval? {
  guard now < current else { return current }
  guard refreshTimestamp >= laidOutAt else { return nil }

  // The refresh can precede the presentation of this particular view update.
  return refreshTimestamp + duration + 0.050
}
