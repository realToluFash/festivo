package expo.modules.screenreaderfocus

import android.content.Context
import android.os.Build
import android.view.View
import android.widget.ScrollView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/** Out of touch mode, Android focuses any control that turns focusable while nothing has focus, and React Native's ScrollView jumps to it (sc-214644). Tab, TalkBack and requestFocus still reach what is inside. */
class UnofferedFocusView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit

  override fun focusableViewAvailable(v: View) = Unit

  /** The page's scroll view keeps the focus while the page loads, and Android would shade all of it (sc-217674). Android decides on the shade after this call. */
  override fun requestChildFocus(child: View?, focused: View?) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && focused is ScrollView) {
      focused.defaultFocusHighlightEnabled = false
    }
    super.requestChildFocus(child, focused)
  }
}
