package expo.modules.offlinebandguard

import android.annotation.SuppressLint
import android.content.Context
import android.os.SystemClock
import android.view.MotionEvent
import androidx.core.view.OneShotPreDrawListener
import com.facebook.react.uimanager.PointerEvents
import com.facebook.react.uimanager.ReactPointerEventsView
import com.facebook.react.uimanager.events.NativeGestureUtil
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

class OfflineBandGuardView(context: Context, appContext: AppContext) :
  ExpoView(context, appContext), ReactPointerEventsView {
  var durationMillis = 0
  var countTaps = false
  private val onTouchHeld by EventDispatcher()
  private var deadline = UNSET_GUARD_DEADLINE
  private var holding = false

  override val pointerEvents: PointerEvents
    get() = guardPointerEventsAt(SystemClock.uptimeMillis(), deadline)

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (deadline == UNSET_GUARD_DEADLINE) {
      OneShotPreDrawListener.add(this) { deadline = SystemClock.uptimeMillis() + durationMillis }
    }
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        if (!shouldHoldDown(event.eventTime, deadline)) return false
        holding = true
        // A down queued before expiry may reach React's hit test after expiry.
        NativeGestureUtil.notifyNativeGestureStarted(this, event)
        parent.requestDisallowInterceptTouchEvent(true)
        if (countTaps) onTouchHeld(emptyMap())
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        if (!holding) return false
        holding = false
        NativeGestureUtil.notifyNativeGestureEnded(this, event)
      }
      else -> if (!holding) return false
    }
    return true
  }
}

class OfflineBandGuardModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("OfflineBandGuard")
    Constant("hasRowsRecoveryView") { true }
    View(OfflineBandGuardView::class) {
      Events("onTouchHeld")
      Prop("durationMillis") { view: OfflineBandGuardView, durationMillis: Int ->
        view.durationMillis = durationMillis
      }
      Prop("countTaps") { view: OfflineBandGuardView, countTaps: Boolean ->
        view.countTaps = countTaps
      }
    }
    View(OfflineRowsRecoveryView::class) {
      Prop("offline") { view: OfflineRowsRecoveryView, offline: Boolean ->
        view.offline = offline
      }
    }
  }
}
