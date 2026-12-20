package expo.modules.offlinebandguard

import com.facebook.react.uimanager.PointerEvents

internal const val UNSET_GUARD_DEADLINE = Long.MAX_VALUE

internal fun shouldHoldDown(eventTime: Long, deadline: Long): Boolean = eventTime < deadline

internal fun guardPointerEventsAt(now: Long, deadline: Long): PointerEvents =
  if (now < deadline) PointerEvents.BOX_ONLY else PointerEvents.NONE
