package expo.modules.screenreaderfocus

import android.app.Activity
import android.view.InputEvent
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.core.view.children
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
import org.robolectric.shadows.ShadowLooper
import java.lang.ref.WeakReference

/** A collapsed group of guests between the filter and the tab bar, its Show all a pixel over the last row as at 280 dpi. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], shadows = [SheetTurnFocusTest.ShadowAppContext::class])
class WrittenOrderTest {
  private val activity = Robolectric.buildActivity(Activity::class.java).setup().windowFocusChanged(true).get()
  private val modules = object : ModulesProvider {
    override fun getModulesMap() = emptyMap<Class<out Module>, String?>()
  }
  private val root = FrameLayout(activity).also(activity::setContentView)
  private val filter = stop("filter", root, 0, 0, 100, 40)
  private val tabBar = stop("tab bar", root, 0, 600, 400, 40)

  @Test
  fun `Android takes Show all before the row it overlaps without a written order`() {
    fill(FrameLayout(activity))

    assertEquals(listOf("filter", "heading", "guest 1", "Show all"), walk(from = filter, presses = 3))
  }

  @Test
  fun `Tab reaches Show all after the last guest and leaves the group`() {
    fill(written())

    assertEquals(ORDER, walk(from = filter, presses = ORDER.size - 1))
  }

  @Test
  fun `Shift-Tab retraces the group`() {
    fill(written())

    assertEquals(ORDER.reversed(), walk(from = tabBar, presses = ORDER.size - 1, KeyEvent.META_SHIFT_ON))
  }

  @Test
  fun `an indented companion comes before the Show all it overlaps`() {
    fill(written(), lastIndent = 40)

    assertEquals(ORDER, walk(from = filter, presses = ORDER.size - 1))
    assertEquals(ORDER.reversed(), walk(from = tabBar, presses = ORDER.size - 1, KeyEvent.META_SHIFT_ON))
  }

  @Test
  fun `Tab goes from one group's Show all to the next group's heading and back`() {
    fill(written())
    fill(written(), top = 264, named = "declined ")

    val declined = listOf("heading", "guest 1", "guest 2", "Show all").map { "declined $it" }
    val both = ORDER.dropLast(1) + declined + "tab bar"
    assertEquals(both, walk(from = filter, presses = both.size - 1))
    assertEquals(both.reversed(), walk(from = tabBar, presses = both.size - 1, KeyEvent.META_SHIFT_ON))
  }

  private fun written() = WrittenOrderView(
    activity,
    AppContext(modules, ModuleRegistry(emptyList(), emptyList()), WeakReference(null)),
  )

  private fun fill(group: ViewGroup, lastIndent: Int = 0, top: Int = 60, named: String = "") {
    root.addView(group, place(0, top, 400, 205))
    stop("${named}heading", group, 0, 0, 400, 40)
    stop("${named}guest 1", group, 0, 41, 400, 60)
    stop("${named}guest 2", group, lastIndent, 102, 400 - lastIndent, 60)
    stop("${named}Show all", group, 0, 161, 100, 44)
  }

  private fun walk(from: View, presses: Int, modifiers: Int = 0): List<String> {
    layOut()
    from.requestFocus()
    return buildList {
      add(focusedName())
      repeat(presses) {
        for (action in listOf(KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP)) {
          toWindow(KeyEvent(0, 0, action, KeyEvent.KEYCODE_TAB, 0, modifiers))
        }
        add(focusedName())
      }
    }
  }

  private fun focusedName() = root.findFocus()?.tag as String

  private fun toWindow(event: KeyEvent) {
    val window = root.rootView.parent
    window.javaClass.getMethod("dispatchInputEvent", InputEvent::class.java).invoke(window, event)
    ShadowLooper.idleMainLooper()
  }

  private fun stop(name: String, parent: ViewGroup, left: Int, top: Int, width: Int, height: Int) =
    View(activity).apply {
      tag = name
      isFocusable = true
      isFocusableInTouchMode = true
      parent.addView(this, place(left, top, width, height))
    }

  private fun place(left: Int, top: Int, width: Int, height: Int) =
    FrameLayout.LayoutParams(width, height).apply {
      leftMargin = left
      topMargin = top
    }

  private fun layOut() {
    root.measure(
      View.MeasureSpec.makeMeasureSpec(400, View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec(640, View.MeasureSpec.EXACTLY),
    )
    root.layout(0, 0, 400, 640)
    for (group in root.children.filterIsInstance<ViewGroup>()) {
      for (child in group.children) {
        val at = child.layoutParams as ViewGroup.MarginLayoutParams
        child.layout(at.leftMargin, at.topMargin, at.leftMargin + at.width, at.topMargin + at.height)
      }
    }
  }

  private companion object {
    val ORDER = listOf("filter", "heading", "guest 1", "guest 2", "Show all", "tab bar")
  }
}
