package expo.modules.screenreaderfocus

import android.app.Activity
import android.graphics.Rect
import android.view.View
import expo.modules.core.ModuleRegistry
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.ModulesProvider
import expo.modules.kotlin.modules.Module
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.lang.ref.WeakReference

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], shadows = [SheetTurnFocusTest.ShadowAppContext::class])
class TabCycleViewTest {
  private val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
  private val modules = object : ModulesProvider {
    override fun getModulesMap() = emptyMap<Class<out Module>, String?>()
  }
  private val view = TabCycleView(
    activity,
    AppContext(modules, ModuleRegistry(emptyList(), emptyList()), WeakReference(null)),
  )

  @Test
  fun `an Android layout pass keeps the pages and the tab bar where React Native put them`() {
    val hiddenPage = Rect(0, 0, 0, 0)
    val page = Rect(0, 0, 400, 440)
    val bar = Rect(0, 440, 400, 500)
    val placed = listOf(hiddenPage, page, bar)
    layOut(view, Rect(0, 0, 400, 500))
    val children = placed.map { bounds -> child().also { layOut(it, bounds) } }

    view.requestLayout()
    layOut(view, Rect(0, 0, 400, 500))

    assertEquals(placed, children.map(::boundsOf))
  }

  private fun child() = View(activity).also { view.addView(it) }

  private fun layOut(target: View, bounds: Rect) {
    target.measure(
      View.MeasureSpec.makeMeasureSpec(bounds.width(), View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec(bounds.height(), View.MeasureSpec.EXACTLY),
    )
    target.layout(bounds.left, bounds.top, bounds.right, bounds.bottom)
  }

  private fun boundsOf(target: View) = Rect(target.left, target.top, target.right, target.bottom)
}
