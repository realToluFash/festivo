package expo.modules.sheetdragguard

import android.content.Context
import android.view.MotionEvent
import android.widget.ScrollView
import com.facebook.react.uimanager.TouchTargetHelper
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView

class SheetDragGuardView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  var stripHeight = 0f
  var touchSlop = 0f
  private var guardedScroll: ScrollView? = null
  private val targetCoordinates = FloatArray(2)
  private var downX = 0f
  private var downY = 0f

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    val action = event.actionMasked
    val handled = super.dispatchTouchEvent(event)
    when (action) {
      MotionEvent.ACTION_DOWN -> {
        releaseScroll()
        if (handled && startsInDragStrip(event.y, top, stripHeight, resources.displayMetrics.density)) {
          downX = event.rawX
          downY = event.rawY
          guardedScroll = TouchTargetHelper
              .findTargetPathAndCoordinatesForTouch(event.x, event.y, this, targetCoordinates)
              .firstNotNullOfOrNull { it.getView() as? ScrollView }
          // DOWN resets Android's interception flag, so set it after dispatch and before the first MOVE.
          guardedScroll?.requestDisallowInterceptTouchEvent(true)
        }
      }
      MotionEvent.ACTION_MOVE -> if (guardedScroll != null) {
        if (releasesOnRise(event.rawX - downX, event.rawY - downY, touchSlop, resources.displayMetrics.density)) {
          releaseScroll()
        }
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL, MotionEvent.ACTION_POINTER_DOWN -> releaseScroll()
    }
    return handled
  }

  private fun releaseScroll() {
    guardedScroll?.requestDisallowInterceptTouchEvent(false)
    guardedScroll = null
  }

  override fun onDetachedFromWindow() {
    releaseScroll()
    super.onDetachedFromWindow()
  }
}

class SheetDragGuardModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SheetDragGuard")

    View(SheetDragGuardView::class) {
      Prop("stripHeight") { view: SheetDragGuardView, stripHeight: Float ->
        view.stripHeight = stripHeight
      }
      Prop("touchSlop") { view: SheetDragGuardView, touchSlop: Float ->
        view.touchSlop = touchSlop
      }
    }
  }
}
