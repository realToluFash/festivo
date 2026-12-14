package expo.modules.screenreaderfocus

import android.content.ComponentCallbacks
import android.content.Context
import android.content.res.Configuration
import android.view.View
import android.view.ViewGroup
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** React Native moves TalkBack's focus but never reads where it is. */
class ScreenReaderFocusModule : Module() {
  private val keeper = FocusKeeper()
  private var application: Context? = null
  private var fontScale = Float.NaN

  private val changes = object : ComponentCallbacks {
    override fun onConfigurationChanged(newConfig: Configuration) {
      if (newConfig.fontScale == fontScale) return
      fontScale = newConfig.fontScale
      val activity = appContext.currentActivity ?: return
      if (!activity.hasWindowFocus()) return
      keeper.keep(activity)
      keeper.restoreSoon(activity)
    }

    override fun onLowMemory() = Unit
  }

  private fun holds(view: View): Boolean {
    if (view.createAccessibilityNodeInfo().isAccessibilityFocused) return true
    if (view !is ViewGroup) return false

    return (0 until view.childCount).any { holds(view.getChildAt(it)) }
  }

  override fun definition() = ModuleDefinition {
    Name("ScreenReaderFocus")

    OnCreate {
      val context = appContext.reactContext?.applicationContext ?: return@OnCreate
      application = context
      fontScale = context.resources.configuration.fontScale
      context.registerComponentCallbacks(changes)
    }

    OnDestroy {
      application?.unregisterComponentCallbacks(changes)
      application = null
      keeper.stop()
    }

    OnActivityEntersBackground { keeper.keep(appContext.currentActivity) }

    OnActivityEntersForeground { keeper.restoreSoon(appContext.currentActivity) }

    AsyncFunction("holds") { viewTag: Int ->
      val view = appContext.findView<View>(viewTag) ?: return@AsyncFunction false
      holds(view)
    }.runOnQueue(Queues.MAIN)
  }
}
