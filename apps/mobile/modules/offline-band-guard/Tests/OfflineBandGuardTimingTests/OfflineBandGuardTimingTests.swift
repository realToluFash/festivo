import XCTest
@testable import OfflineBandGuardTiming

final class OfflineBandGuardTimingTests: XCTestCase {
  private func deadlineAfterRefresh(at timestamp: TimeInterval, deliveredAt now: TimeInterval) -> TimeInterval? {
    return guardDeadlineAfterRefresh(
      current: 1.600,
      laidOutAt: 1.000,
      refreshTimestamp: timestamp,
      now: now,
      duration: 0.500
    )
  }

  func testRefreshAtLayoutShortensDeadline() throws {
    let deadline = try XCTUnwrap(deadlineAfterRefresh(at: 1.000, deliveredAt: 1.016))
    XCTAssertEqual(1.550, deadline, accuracy: 0.000_001)
  }

  func testLaterRefreshExtendsUnexpiredDeadline() throws {
    let deadline = try XCTUnwrap(deadlineAfterRefresh(at: 1.080, deliveredAt: 1.096))
    XCTAssertEqual(1.630, deadline, accuracy: 0.000_001)
  }

  func testRefreshFromBeforeLayoutIsIgnoredWhileGuardIsActive() {
    XCTAssertNil(deadlineAfterRefresh(at: 0.999, deliveredAt: 1.016))
  }

  func testRefreshDeliveredAtExpiryKeepsDeadline() {
    XCTAssertEqual(1.600, deadlineAfterRefresh(at: 1.590, deliveredAt: 1.600))
  }

  func testRefreshAfterExpiryCannotRearmGuard() {
    XCTAssertEqual(1.600, deadlineAfterRefresh(at: 1.610, deliveredAt: 1.615))
  }
}
