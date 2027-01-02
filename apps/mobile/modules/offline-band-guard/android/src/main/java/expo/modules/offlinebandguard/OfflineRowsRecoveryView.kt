package expo.modules.offlinebandguard

import android.content.Context
import android.view.View
import android.view.ViewTreeObserver
import com.facebook.react.views.scroll.ReactScrollView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

internal data class OfflineRowsPosition(val top: Int, val offset: Int) {
  fun recoveredOffset(nextTop: Int): Int? =
    if (offset > 0 && nextTop < top) (offset + nextTop - top).coerceAtLeast(0) else null
}

class OfflineRowsRecoveryView(context: Context, appContext: AppContext) :
  ExpoView(context, appContext) {
  var offline = false
    set(value) {
      field = value
      if (value && isAttachedToWindow) observeDraws()
    }

  private var observer: ViewTreeObserver? = null
  private var lastOfflinePosition: OfflineRowsPosition? = null
  private val beforeDraw = ViewTreeObserver.OnPreDrawListener {
    holdRows()
    true
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (offline) observeDraws()
  }

  override fun onDetachedFromWindow() {
    stopObserving()
    super.onDetachedFromWindow()
  }

  private fun observeDraws() {
    if (observer != null) return
    observer = viewTreeObserver.also { it.addOnPreDrawListener(beforeDraw) }
  }

  private fun stopObserving() {
    observer?.takeIf { it.isAlive }?.removeOnPreDrawListener(beforeDraw)
    observer = null
    lastOfflinePosition = null
  }

  private fun holdRows() {
    // Recovery requires the marker directly inside OfflineAnchoredRows, which must be
    // a direct child of the ReactScrollView content container.
    val rows = parent as? View
    val content = rows?.parent as? View
    val scroll = content?.parent as? ReactScrollView
    if (offline) {
      lastOfflinePosition = if (rows != null && scroll != null && isShown) {
        OfflineRowsPosition(rows.top, scroll.scrollY)
      } else null
      return
    }

    if (rows != null && scroll != null && isShown) {
      // Fabric may have already applied both its clamp and its row anchor before this draw.
      val target = lastOfflinePosition?.recoveredOffset(rows.top)
      if (target != null && target != scroll.scrollY) {
        scroll.scrollToPreservingMomentum(scroll.scrollX, target)
      }
    }
    stopObserving()
  }
}
