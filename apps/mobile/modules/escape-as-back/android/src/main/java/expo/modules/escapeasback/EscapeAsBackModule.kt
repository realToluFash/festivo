package expo.modules.escapeasback

import android.content.Context
import android.view.KeyEvent
import android.view.Window
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.ComponentDialog
import androidx.activity.OnBackPressedCallback
import androidx.activity.findViewTreeOnBackPressedDispatcherOwner
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView

/** Android's Dialog cancels itself when Escape goes down, and React Native's Modal hears Escape only as it comes up, so the app was never told (sc-112028). */
class EscapeAsBackView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  /**
   * Set once what the window holds has closed and the window is only leaving: its Back goes
   * straight to the screen beneath, here rather than through JS. A closing window can keep focus
   * past the moment JS lets go of its Modal, and the Modal's close then reaches no one (sc-104924).
   * The window also stops taking focus, so input moves to the screen while the window can still
   * pass a Back on: one handed to it as it was torn down was lost (qa2 #126023).
   */
  var backBeneath = false
    set(value) {
      field = value
      passing.isEnabled = value
      leaving()
    }

  private val passing =
      object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() = passBack()
      }

  private var dialog: ComponentDialog? = null

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    val owner = rootView.findViewTreeOnBackPressedDispatcherOwner() as? ComponentDialog ?: return
    // Escape down closes a Dialog that is cancelable or closes on a touch outside.
    owner.setCancelable(false)
    owner.setCanceledOnTouchOutside(false)
    if (dialog === owner) return
    dialog = owner
    // Added after React Native's own, so it is asked first.
    owner.onBackPressedDispatcher.addCallback(owner, passing)
    val window = owner.window ?: return
    // React Native's key listener answers Back's key before any dispatcher callback is asked.
    window.callback = BackKeyBeneath(window.callback)
    leaving()
  }

  private fun leaving() {
    val window = dialog?.window ?: return
    val passThrough = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
    if (backBeneath) window.addFlags(passThrough) else window.clearFlags(passThrough)
  }

  private fun passBack() {
    (appContext.currentActivity as? ComponentActivity)?.onBackPressedDispatcher?.onBackPressed()
  }

  private inner class BackKeyBeneath(private val inner: Window.Callback) : Window.Callback by inner {
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
      if (!backBeneath || event.keyCode != KeyEvent.KEYCODE_BACK) {
        return inner.dispatchKeyEvent(event)
      }
      if (event.action == KeyEvent.ACTION_UP && !event.isCanceled) passBack()
      return true
    }
  }
}

class EscapeAsBackModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("EscapeAsBack")

    View(EscapeAsBackView::class) {
      Prop("backBeneath") { view: EscapeAsBackView, backBeneath: Boolean? ->
        view.backBeneath = backBeneath ?: false
      }
    }
  }
}
