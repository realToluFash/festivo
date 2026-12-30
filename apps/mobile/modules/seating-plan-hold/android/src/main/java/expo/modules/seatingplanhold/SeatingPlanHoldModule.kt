package expo.modules.seatingplanhold

import android.content.Context
import android.view.MotionEvent
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView

class SeatingPlanHoldView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val hold = PlanHold()

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))
  }

  // Fabric lays out the children. LinearLayout can overwrite their bounds.
  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    val action = event.actionMasked
    hold.touched(action)
    if (action == MotionEvent.ACTION_DOWN) parent?.requestDisallowInterceptTouchEvent(true)
    val handled = super.dispatchTouchEvent(event)
    if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
      parent?.requestDisallowInterceptTouchEvent(false)
    }
    return handled
  }

  override fun requestDisallowInterceptTouchEvent(disallowIntercept: Boolean) {
    if (hold.passesUp(disallowIntercept)) super.requestDisallowInterceptTouchEvent(disallowIntercept)
  }
}

class SeatingPlanHoldModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SeatingPlanHold")

    View(SeatingPlanHoldView::class) {}
  }
}
