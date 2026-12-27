package expo.modules.screenreaderfocus

import android.app.Activity
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import java.lang.ref.WeakReference

/** TalkBack can drop its focus when the app comes back to the front or the font size changes (sc-169092). */
internal class FocusKeeper {
  private val main = Handler(Looper.getMainLooper())
  private var kept = WeakReference<View>(null)
  private var keptLabel: CharSequence? = null
  private var keptPlace: Int? = null

  fun keep(activity: Activity?) {
    kept = WeakReference(null)
    keptLabel = null
    keptPlace = null
    val root = activity?.window?.decorView ?: return
    if (!talkBackOn(root.context)) return
    val view = focusedIn(root) ?: return
    kept = WeakReference(view)
    keptLabel = labelOf(view)
    keptPlace = labelled(root, keptLabel).indexOf(view).takeIf { it >= 0 }
  }

  fun restoreSoon(activity: Activity?) {
    val root = WeakReference(activity?.window?.decorView ?: return)
    for (delay in CHECKS) main.postDelayed({ root.get()?.let(::restore) }, delay)
  }

  fun stop() = main.removeCallbacksAndMessages(null)

  /** A root without window focus is under a sheet or the shade, where TalkBack's focus is not ours to move. */
  private fun restore(root: View) {
    if (!root.hasWindowFocus() || !talkBackOn(root.context)) return
    val target = kept.get()?.takeIf(::stillKept) ?: inPlace(root) ?: return
    if (focusedIn(target) != null) return
    target.performAccessibilityAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS, null)
  }

  /** A recycled view can be attached as another item, and one beneath a covering screen is hidden from TalkBack. */
  private fun stillKept(view: View) =
    view.isAttachedToWindow && view.isShown && view.isImportantForAccessibility &&
      labelOf(view)?.toString() == keptLabel?.toString()

  /** The view mounted in the kept one's place: the same label, in the same place among the views that share it. */
  private fun inPlace(root: View): View? {
    val place = keptPlace ?: return null
    return labelled(root, keptLabel).getOrNull(place)
  }

  /** In reading order: top to bottom, then left to right. */
  private fun labelled(root: View, label: CharSequence?): List<View> {
    if (label.isNullOrEmpty()) return emptyList()
    val found = mutableListOf<View>()
    collect(root, label.toString(), found)
    val origin = IntArray(2)
    val places = found.associateWith { view ->
      view.getLocationInWindow(origin)
      origin[1] to origin[0]
    }
    return found.sortedWith(compareBy<View>({ places.getValue(it).first }, { places.getValue(it).second }))
  }

  private fun collect(view: View, label: String, found: MutableList<View>) {
    if (view.visibility != View.VISIBLE) return
    if (view.isImportantForAccessibility && labelOf(view)?.toString() == label) found.add(view)
    if (view is ViewGroup) (0 until view.childCount).forEach { collect(view.getChildAt(it), label, found) }
  }

  private fun labelOf(view: View): CharSequence? {
    val info = view.createAccessibilityNodeInfo()
    return info.contentDescription ?: info.text
  }

  companion object {
    fun talkBackOn(context: Context): Boolean {
      val manager = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
      return manager?.isTouchExplorationEnabled == true
    }

    fun focusedIn(view: View): View? {
      if (view.createAccessibilityNodeInfo().isAccessibilityFocused) return view
      if (view !is ViewGroup) return null
      return (0 until view.childCount).firstNotNullOfOrNull { focusedIn(view.getChildAt(it)) }
    }

    private val CHECKS = longArrayOf(300, 800, 1500)
    val LAST_CHECK = CHECKS.last()
  }
}
