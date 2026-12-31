package expo.modules.turnhold

import android.content.Context
import android.os.SystemClock
import android.view.ViewTreeObserver
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.views.ExpoView
import kotlin.math.roundToInt

// Longer than a heavy page takes to turn, which can pass 2 s. Below the 5 s Android waits for a turned window to draw.
private const val HOLD_LIMIT_MILLIS = 4000L

class PageSides(
  @Field val landscape: Boolean = false,
  @Field val left: Double = 0.0,
  @Field val right: Double = 0.0,
) : Record

class TurnHoldView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  var page: PageSides? = null

  private val hold = TurnHold(HOLD_LIMIT_MILLIS)
  private var observer: ViewTreeObserver? = null

  // Refusing the draw leaves the main thread free, so React can still mount the new margins.
  private val beforeDraw = ViewTreeObserver.OnPreDrawListener {
    val window = windowSides()
    window == null || !hold.holds(window, pageSides(), SystemClock.uptimeMillis())
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    observer = viewTreeObserver.also { it.addOnPreDrawListener(beforeDraw) }
  }

  override fun onDetachedFromWindow() {
    (observer?.takeIf { it.isAlive } ?: viewTreeObserver).removeOnPreDrawListener(beforeDraw)
    observer = null
    super.onDetachedFromWindow()
  }

  // The same bars as react-native-safe-area-context's insets, or the two sides never agree.
  private fun windowSides(): Sides? {
    val insets = ViewCompat.getRootWindowInsets(this)?.getInsets(
      WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
    ) ?: return null
    return Sides(rootView.width > rootView.height, insets.left, insets.right)
  }

  private fun pageSides(): Sides? = page?.let {
    val density = resources.displayMetrics.density
    Sides(it.landscape, (it.left * density).roundToInt(), (it.right * density).roundToInt())
  }
}

class TurnHoldModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("TurnHold")
    View(TurnHoldView::class) {
      Prop("page") { view: TurnHoldView, page: PageSides -> view.page = page }
    }
  }
}
