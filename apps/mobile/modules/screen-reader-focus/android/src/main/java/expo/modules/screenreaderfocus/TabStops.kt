package expo.modules.screenreaderfocus

import android.view.View
import android.view.ViewGroup

/** What Android found focusable in this view, in the order it is drawn. */
internal fun View.stopsAsWritten(found: List<View>): List<View> {
  val focusable = found.toSet()
  return buildList { addStops(this@stopsAsWritten) { it in focusable } }
}

/** Adds the stops in [view], in the order they are drawn, leaving out what is hidden from sight or from TalkBack. */
internal fun MutableList<View>.addStops(view: View, isStop: (View) -> Boolean) {
  if (!view.isShown || view.importantForAccessibility == View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS) return
  if (isStop(view)) add(view)
  if (view is ViewGroup) {
    for (index in 0 until view.childCount) addStops(view.getChildAt(index), isStop)
  }
}
