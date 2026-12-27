package expo.modules.screenreaderfocus

import android.content.Context
import android.view.View
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/** Out of touch mode, Android focuses any control that turns focusable while nothing has focus, and React Native's ScrollView jumps to it (sc-214644). Tab, TalkBack and requestFocus still reach what is inside. */
class UnofferedFocusView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit

  override fun focusableViewAvailable(v: View) = Unit
}
