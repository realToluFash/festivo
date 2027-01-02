package expo.modules.offlinebandguard

import com.facebook.react.uimanager.PointerEvents
import java.util.concurrent.TimeUnit

internal const val UNSET_GUARD_DEADLINE = Long.MAX_VALUE

internal enum class GuardTimingSource(val logName: String, val renderingAllowanceMillis: Int) {
  DEMO("demo", 0),
  FENCE("fence", 0),
  COMMIT("commit", 90),
  PRE_DRAW("pre-draw", 100),
}

internal data class GuardDeadline(
  val source: GuardTimingSource,
  val signalNanos: Long,
  val offsetMillis: Int,
) {
  val releaseNanos = signalNanos + TimeUnit.MILLISECONDS.toNanos(offsetMillis.toLong())
}

internal fun guardDeadlineFrom(
  source: GuardTimingSource,
  signalNanos: Long,
  durationMillis: Int,
): GuardDeadline = GuardDeadline(source, signalNanos, durationMillis + source.renderingAllowanceMillis)

internal fun nextGuardDeadline(
  current: GuardDeadline,
  signal: GuardDeadline,
  now: Long,
): GuardDeadline {
  if (now >= current.releaseNanos || current.source == GuardTimingSource.FENCE) return current
  return when (signal.source) {
    GuardTimingSource.FENCE -> signal
    GuardTimingSource.COMMIT -> if (signal.releaseNanos < current.releaseNanos) signal else current
    else -> current
  }
}

internal fun shouldHoldDown(eventTime: Long, deadline: Long): Boolean = eventTime < deadline

internal fun guardPointerEventsAt(now: Long, deadline: Long): PointerEvents =
  if (now < deadline) PointerEvents.BOX_ONLY else PointerEvents.NONE
