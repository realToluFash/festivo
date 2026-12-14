package expo.modules.screenreaderfocus

import android.view.View
import android.view.ViewGroup
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** React Native moves TalkBack's focus but never reads where it is. */
class ScreenReaderFocusModule : Module() {
  private fun holds(view: View): Boolean {
    if (view.createAccessibilityNodeInfo().isAccessibilityFocused) return true
    if (view !is ViewGroup) return false

    return (0 until view.childCount).any { holds(view.getChildAt(it)) }
  }

  override fun definition() = ModuleDefinition {
    Name("ScreenReaderFocus")

    AsyncFunction("holds") { viewTag: Int ->
      val view = appContext.findView<View>(viewTag) ?: return@AsyncFunction false
      holds(view)
    }.runOnQueue(Queues.MAIN)
  }
}
