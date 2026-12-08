package expo.modules.escapeasback

import android.content.Context
import android.os.SystemClock
import android.util.Log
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
   * Every Back the window is given goes straight to the screen's, here rather than through JS,
   * where whatever the window shows takes it first while it is open. A Back handed to JS as the
   * Modal's close is lost once JS lets go of the Modal before reading it, which a slow JS thread
   * makes likely while the window is still up (sc-104924, qa2 #126354).
   */
  var backBeneath = false
    set(value) {
      field = value
      passing.isEnabled = passes()
    }

  /**
   * Set once what the window holds has closed and the window is only leaving: its Back goes to the
   * screen beneath, and it stops taking focus and touches, so input moves to the screen while the
   * window can still pass a Back on: one handed to it as it was torn down was lost (qa2 #126023).
   */
  var leaving = false
    set(value) {
      field = value
      passing.isEnabled = passes()
      passThrough()
    }

  private fun passes() = backBeneath || leaving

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
    passThrough()
  }

  private fun passThrough() {
    val window = dialog?.window ?: return
    val passThrough = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
    if (leaving) window.addFlags(passThrough) else window.clearFlags(passThrough)
  }

  private fun passBack() {
    Log.d("sc104924", "passBack window=${System.identityHashCode(dialog?.window)} uptime=${SystemClock.uptimeMillis()}")
    val activity = appContext.currentActivity as? ComponentActivity
    Log.d("sc104924", "passBack enabledCallbacks=${activity?.onBackPressedDispatcher?.hasEnabledCallbacks()} sdk=${android.os.Build.VERSION.SDK_INT}")
    @Suppress("DEPRECATION")
    activity?.onBackPressed()
  }

  private inner class BackKeyBeneath(private val inner: Window.Callback) : Window.Callback by inner {
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
      val back = event.keyCode == KeyEvent.KEYCODE_BACK
      if (back) {
        Log.d(
            "sc104924",
            "key window=${System.identityHashCode(dialog?.window)} action=${event.action} canceled=${event.isCanceled} " +
                "eventTime=${event.eventTime} downTime=${event.downTime} uptime=${SystemClock.uptimeMillis()} " +
                "backBeneath=$backBeneath leaving=$leaving focused=${dialog?.window?.decorView?.hasWindowFocus()}")
      }
      // A window that loses focus while Back is down is sent the key's release as cancelled, and the
      // window that took focus is sent the release itself. React Native's Modal closes at either, so
      // one early Back on a menu still opening was heard twice (sc-104924, qa2 #126616).
      if (event.isCanceled && (back || event.keyCode == KeyEvent.KEYCODE_ESCAPE)) return true
      if (!passes() || !back) return inner.dispatchKeyEvent(event)
      if (event.action == KeyEvent.ACTION_UP) passBack()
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
      Prop("leaving") { view: EscapeAsBackView, leaving: Boolean? -> view.leaving = leaving ?: false }
    }
  }
}
