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

  fun keep(activity: Activity?) {
    val root = activity?.window?.decorView ?: return
    if (!talkBackOn(root.context)) return
    val view = focusedIn(root) ?: return
    kept = WeakReference(view)
    keptLabel = labelOf(view)
  }

  fun restoreSoon(activity: Activity?) {
    val root = WeakReference(activity?.window?.decorView ?: return)
    for (delay in CHECKS) main.postDelayed({ root.get()?.let(::restore) }, delay)
  }

  fun stop() = main.removeCallbacksAndMessages(null)

  private fun restore(root: View) {
    if (!talkBackOn(root.context)) return
    val target = kept.get()?.takeIf { it.isAttachedToWindow } ?: labelled(root, keptLabel) ?: return
    if (holds(target)) return
    target.performAccessibilityAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS, null)
  }

  private fun talkBackOn(context: Context): Boolean {
    val manager = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
    return manager?.isTouchExplorationEnabled == true
  }

  private fun focusedIn(view: View): View? {
    if (view.createAccessibilityNodeInfo().isAccessibilityFocused) return view
    if (view !is ViewGroup) return null
    return (0 until view.childCount).firstNotNullOfOrNull { focusedIn(view.getChildAt(it)) }
  }

  private fun labelled(view: View, label: CharSequence?): View? {
    if (label.isNullOrEmpty() || view.visibility != View.VISIBLE) return null
    if (view.isImportantForAccessibility && labelOf(view)?.toString() == label.toString()) return view
    if (view !is ViewGroup) return null
    return (0 until view.childCount).firstNotNullOfOrNull { labelled(view.getChildAt(it), label) }
  }

  private fun labelOf(view: View): CharSequence? {
    val info = view.createAccessibilityNodeInfo()
    return info.contentDescription ?: info.text
  }

  companion object {
    private val CHECKS = longArrayOf(300, 800, 1500)
  }
}
