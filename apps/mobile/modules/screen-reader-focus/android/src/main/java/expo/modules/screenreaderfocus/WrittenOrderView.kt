package expo.modules.screenreaderfocus

import android.content.Context
import android.view.View
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/** Tab follows the order this view's controls are written in. Android takes two that overlap by a pixel, as rounding leaves them at some display sizes, for one line and sorts it by left edge, then width (sc-218994). */
class WrittenOrderView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit

  override fun addFocusables(views: ArrayList<View>, direction: Int, focusableMode: Int) {
    if (direction != View.FOCUS_FORWARD && direction != View.FOCUS_BACKWARD) {
      return super.addFocusables(views, direction, focusableMode)
    }

    val found = ArrayList<View>()
    super.addFocusables(found, direction, focusableMode)
    views.addAll(stopsAsWritten(found))
  }
}
