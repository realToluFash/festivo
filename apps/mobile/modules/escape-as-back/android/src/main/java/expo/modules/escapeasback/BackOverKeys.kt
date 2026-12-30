package expo.modules.escapeasback

import android.os.Build
import android.view.Window
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.annotation.RequiresApi

/**
 * Android picks who hears a Back as its swipe starts, and the keyboard's own callback is first until its hide is
 * under way: a swipe hard after a choice went to the keys and was lost (qa2 #202482). This one outranks it.
 *
 * Not an OnBackAnimationCallback: Android drops the Back of one of those that is removed during the swipe, as
 * this is when the picker closes. Android holds it weakly, so the view keeps it.
 */
@RequiresApi(Build.VERSION_CODES.TIRAMISU)
internal class BackOverKeys(onBack: () -> Unit) {
  private val callback = OnBackInvokedCallback { onBack() }
  private var window: Window? = null

  fun hearOn(next: Window?) {
    if (next === window) return
    window?.onBackInvokedDispatcher?.unregisterOnBackInvokedCallback(callback)
    window = next
    next?.onBackInvokedDispatcher?.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_OVERLAY, callback)
  }
}
