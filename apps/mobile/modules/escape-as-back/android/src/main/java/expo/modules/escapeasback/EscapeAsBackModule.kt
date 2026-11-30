package expo.modules.escapeasback

import android.app.Dialog
import android.content.Context
import androidx.activity.findViewTreeOnBackPressedDispatcherOwner
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView

/** Android's Dialog cancels itself when Escape goes down, and React Native's Modal hears Escape only as it comes up, so the app was never told (sc-112028). */
class EscapeAsBackView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    val dialog = rootView.findViewTreeOnBackPressedDispatcherOwner() as? Dialog ?: return
    // Escape down closes a Dialog that is cancelable or closes on a touch outside.
    dialog.setCancelable(false)
    dialog.setCanceledOnTouchOutside(false)
  }
}

class EscapeAsBackModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("EscapeAsBack")

    View(EscapeAsBackView::class) {}
  }
}
