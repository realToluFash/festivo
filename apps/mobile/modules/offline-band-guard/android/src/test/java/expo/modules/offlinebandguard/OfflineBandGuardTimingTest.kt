package expo.modules.offlinebandguard

import com.facebook.react.uimanager.PointerEvents
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OfflineBandGuardTimingTest {
  private val deadline = 1500L
  private val preDraw = guardDeadlineFrom(GuardTimingSource.PRE_DRAW, 1_000_000_000L, 500)
  private val commit = guardDeadlineFrom(GuardTimingSource.COMMIT, 1_005_000_000L, 500)
  private val fence = guardDeadlineFrom(GuardTimingSource.FENCE, 1_080_000_000L, 500)

  @Test
  fun releasesExactly500MillisAfterAnObservedPresentation() {
    val deadline = fence.releaseNanos

    assertEquals(1_580_000_000L, deadline)
    assertTrue(shouldHoldDown(deadline - 1, deadline))
    assertFalse(shouldHoldDown(deadline, deadline))
  }

  @Test
  fun allowsRenderingTimeWhenThePresentationClockIsUnavailable() {
    assertEquals(1_595_000_000L, commit.releaseNanos)
    assertEquals(1_600_000_000L, preDraw.releaseNanos)
  }

  @Test
  fun fenceReplacesAnEarlierCommitSignal() {
    val afterCommit = nextGuardDeadline(preDraw, commit, commit.signalNanos)

    assertEquals(commit, afterCommit)
    assertEquals(fence, nextGuardDeadline(afterCommit, fence, fence.signalNanos))
  }

  @Test
  fun commitCannotReplaceAnObservedFenceEvenIfItWouldReleaseEarlier() {
    val laterFence = guardDeadlineFrom(GuardTimingSource.FENCE, 1_150_000_000L, 500)
    val afterFence = nextGuardDeadline(preDraw, laterFence, laterFence.signalNanos)

    assertEquals(fence, nextGuardDeadline(fence, commit, 1_160_000_000L))
    assertEquals(laterFence, afterFence)
    assertEquals(laterFence, nextGuardDeadline(afterFence, commit, 1_160_000_000L))
  }

  @Test
  fun commitCannotExtendThePreDrawDeadline() {
    val lateCommit = guardDeadlineFrom(GuardTimingSource.COMMIT, 1_020_000_000L, 500)

    assertEquals(preDraw, nextGuardDeadline(preDraw, lateCommit, lateCommit.signalNanos))
  }

  @Test
  fun lateSignalsCannotChangeAnExpiredDeadline() {
    val laterFence = guardDeadlineFrom(GuardTimingSource.FENCE, 1_150_000_000L, 500)

    assertEquals(commit, nextGuardDeadline(commit, laterFence, commit.releaseNanos))
    assertEquals(preDraw, nextGuardDeadline(preDraw, commit, preDraw.releaseNanos + 1))
  }

  @Test
  fun holdsOnlyDownsThatStartedBeforeTheDeadline() {
    assertTrue(shouldHoldDown(deadline - 1, deadline))
    assertFalse(shouldHoldDown(deadline, deadline))
    assertFalse(shouldHoldDown(deadline + 1, deadline))
  }

  @Test
  fun releasesHitTestingAtTheDeadline() {
    assertEquals(PointerEvents.BOX_ONLY, guardPointerEventsAt(deadline - 1, deadline))
    assertEquals(PointerEvents.NONE, guardPointerEventsAt(deadline, deadline))
    assertEquals(PointerEvents.NONE, guardPointerEventsAt(deadline + 1, deadline))
  }

  @Test
  fun holdsTouchesBeforeTheDeadlineIsSet() {
    val now = deadline + 1

    assertTrue(shouldHoldDown(now, UNSET_GUARD_DEADLINE))
    assertEquals(PointerEvents.BOX_ONLY, guardPointerEventsAt(now, UNSET_GUARD_DEADLINE))
  }
}
