package expo.modules.sheetdragguard

import android.annotation.SuppressLint
import android.content.Context
import android.util.Log
import android.view.MotionEvent
import com.facebook.react.uimanager.events.NativeGestureUtil
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

private const val DRAG_TRACE_TAG = "SoirelySheetDrag"

class SheetDragGuardView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  var stripHeight = 0f
  var touchSlop = 0f
  private val onSheetDrag by EventDispatcher()
  private var gesture: SheetDragGesture? = null
  private var intercepting = false

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    val density = resources.displayMetrics.density
    val action = event.actionMasked
    val downTime = event.downTime
    when (action) {
      MotionEvent.ACTION_DOWN -> {
        intercepting = false
        gesture = if (startsInDragStrip(event.y, top, stripHeight, density)) {
          SheetDragGesture(event.rawX, event.rawY, event.eventTime)
        } else {
          null
        }
        Log.d(
          DRAG_TRACE_TAG,
          "down=$downTime stripHit=${gesture != null} fromDp=${(event.y + top) / density} stripDp=$stripHeight",
        )
      }
      MotionEvent.ACTION_MOVE, MotionEvent.ACTION_UP -> gesture?.let { drag ->
        val dy = event.rawY - drag.y
        if (!intercepting && movesVertically(event.rawX - drag.x, dy, touchSlop * density)) {
          if (dy < 0) {
            gesture = null
          } else {
            intercepting = true
            if (action == MotionEvent.ACTION_MOVE) NativeGestureUtil.notifyNativeGestureStarted(this, event)
          }
        }
        if (gesture != null) {
          val screenOffset = event.rawY - event.y
          for (index in 0 until event.historySize) {
            drag.record(event.getHistoricalY(index) + screenOffset, event.getHistoricalEventTime(index))
          }
          if (action == MotionEvent.ACTION_MOVE) drag.record(event.rawY, event.eventTime)
          if (intercepting) {
            if (action == MotionEvent.ACTION_UP) {
              val vy = drag.releaseSpeed(event.rawY, event.eventTime) / density
              onSheetDrag(mapOf("phase" to "end", "dy" to dy / density, "vy" to vy))
              Log.d(
                DRAG_TRACE_TAG,
                "down=$downTime release travelDp=${dy / density} speedDpPerSec=${vy * 1000} samplesMsPx=${drag.traceSamples()}",
              )
            } else {
              onSheetDrag(mapOf("phase" to "move", "dy" to dy / density))
            }
          }
        }
      }
      MotionEvent.ACTION_CANCEL, MotionEvent.ACTION_POINTER_DOWN -> {
        if (intercepting && gesture != null) onSheetDrag(mapOf("phase" to "cancel"))
        gesture = null
      }
    }

    val handled = super.dispatchTouchEvent(event)
    when (action) {
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        if (action == MotionEvent.ACTION_CANCEL || !intercepting) {
          Log.d(DRAG_TRACE_TAG, "down=$downTime action=$action intercepted=$intercepting")
        }
        if (intercepting) NativeGestureUtil.notifyNativeGestureEnded(this, event)
        gesture = null
        intercepting = false
      }
    }
    return handled
  }

  override fun onInterceptTouchEvent(event: MotionEvent): Boolean = intercepting

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean =
    intercepting || gesture != null || super.onTouchEvent(event)

  override fun requestDisallowInterceptTouchEvent(disallowIntercept: Boolean) {
    // A child can ask during DOWN, before the parent has seen a direction.
    if (!disallowIntercept || gesture == null) super.requestDisallowInterceptTouchEvent(disallowIntercept)
  }

  override fun onDetachedFromWindow() {
    gesture = null
    intercepting = false
    super.onDetachedFromWindow()
  }
}

class SheetDragGuardModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SheetDragGuard")
    Constant("capturesDrag") { true }

    View(SheetDragGuardView::class) {
      Events("onSheetDrag")

      Prop("stripHeight") { view: SheetDragGuardView, stripHeight: Float ->
        view.stripHeight = stripHeight
      }
      Prop("touchSlop") { view: SheetDragGuardView, touchSlop: Float ->
        view.touchSlop = touchSlop
      }
    }
  }
}
